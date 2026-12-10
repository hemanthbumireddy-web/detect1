import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Camera, CheckCircle2, Lock, Sparkles, Upload } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import { ITEM_CATEGORIES, type ReportType } from '../types/trace.ts';
import { reportFormSchema, type ReportFormInput } from '../lib/validation.ts';
import { fileToBase64 } from '../lib/utils.ts';
import {
  analyzeImageWithVisionAgent,
  analyzeMatchesForReport,
  uploadItemImage,
} from '../services/api.ts';
import {
  createReport,
  getReportById,
  saveDiscoveredMatch,
} from '../services/firestoreService.ts';
import { Button, Input, Select, Surface, Textarea } from '../components/ui/Primitives.tsx';

export default function ReportFormPage({ reportType }: { reportType: ReportType }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [imagePreview, setImagePreview] = useState<string>('');
  const [uploadedImageURL, setUploadedImageURL] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiSummary, setAiSummary] = useState<string>('');
  const [aiTags, setAiTags] = useState<string[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittingStatus, setSubmittingStatus] = useState<string>('');

  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<ReportFormInput>({
    resolver: zodResolver(reportFormSchema) as never,
    defaultValues: {
      reportType,
      itemName: '',
      category: 'Electronics',
      description: '',
      color: '',
      brand: '',
      city: '',
      approximateLocation: '',
      eventTimestamp: new Date().toISOString().slice(0, 16),
      distinctiveFeatures: '',
      custodyStatus: reportType === 'found' ? 'In my possession' : '',
      privateDetails: '',
      serialOrMarkings: '',
    },
  });

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setAiError(null);

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setUploadError('Please select a JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Image must be 4 MB or smaller.');
      return;
    }

    try {
      setUploadProgress('Preparing image…');
      const dataUrl = await fileToBase64(file);
      setImagePreview(dataUrl);

      setUploadProgress('Validating & uploading image…');
      const uploaded = await uploadItemImage({
        filename: file.name,
        mimeType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        dataBase64: dataUrl,
      });
      setUploadedImageURL(uploaded.imageURL);
      setUploadProgress('Image uploaded securely.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed.');
      setUploadProgress('');
    }
  };

  const handleVisionAnalyze = async () => {
    if (!uploadedImageURL && !imagePreview) {
      setAiError('Upload a photo first so Vision Detective can inspect it.');
      return;
    }
    setAiError(null);
    setAiAnalyzing(true);
    try {
      const analysis = await analyzeImageWithVisionAgent({
        imageURL: uploadedImageURL || undefined,
        imageBase64: !uploadedImageURL ? imagePreview : undefined,
        userHint: getValues('itemName') || undefined,
      });

      if (!getValues('itemName')) {
        setValue('itemName', analysis.suggestedItemName, { shouldValidate: true });
      }
      setValue('category', analysis.category, { shouldValidate: true });
      if (!getValues('color') && analysis.dominantColors.length > 0) {
        setValue('color', analysis.dominantColors.join(', '), { shouldValidate: true });
      }
      if (!getValues('brand') && analysis.brandDetected && !analysis.brandDetected.toLowerCase().includes('unbranded')) {
        setValue('brand', analysis.brandDetected);
      }
      if (!getValues('description')) {
        setValue('description', analysis.suggestedDescription, { shouldValidate: true });
      }
      if (!getValues('distinctiveFeatures') && analysis.visibleFeatures.length > 0) {
        setValue('distinctiveFeatures', analysis.visibleFeatures.join('; '));
      }

      setAiSummary(analysis.suggestedDescription);
      setAiTags([analysis.itemType, ...analysis.dominantColors, ...analysis.visibleFeatures].slice(0, 10));
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Vision Detective analysis failed.');
    } finally {
      setAiAnalyzing(false);
    }
  };

  const nextFromStep1 = () => {
    if (reportType === 'found' && !uploadedImageURL) {
      setUploadError('Found item reports require a clear photograph to assist matching.');
      return;
    }
    setStep(2);
  };

  const nextFromStep2 = async () => {
    const valid = await trigger([
      'itemName',
      'category',
      'description',
      'color',
      'city',
      'approximateLocation',
      'eventTimestamp',
    ]);
    if (valid) setStep(3);
  };

  const onSubmit = async (data: ReportFormInput) => {
    if (!user?.uid) return;
    setSubmitError(null);
    try {
      setSubmittingStatus('Saving report to Cloud Firestore…');
      const reportId = await createReport({
        uid: user.uid,
        input: { ...data, reportType },
        imageURL: uploadedImageURL,
        aiSummary,
        aiTags,
      });

      setSubmittingStatus('Running Match Intelligence scan…');
      try {
        const candidates = await analyzeMatchesForReport(reportId);
        const sourceReport = await getReportById(reportId);
        if (sourceReport && candidates.length > 0) {
          for (const candidate of candidates.slice(0, 5)) {
            await saveDiscoveredMatch({
              actorUid: user.uid,
              candidate,
            });
          }
        }
      } catch {
        // Report creation succeeded even if no matches exist yet or AI scan is skipped
      }

      navigate(`/reports/${reportId}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit report.');
      setSubmittingStatus('');
    }
  };

  const isLost = reportType === 'lost';

  return (
    <WorkspaceLayout>
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <p className="text-xs font-medium text-cyan-400 mb-1">
            {isLost ? 'Lost Item Intake' : 'Found Item Intake'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {isLost ? 'Report a Lost Item' : 'Report a Found Item'}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {isLost
              ? 'Provide visual details, last known location, and optional private ownership clues kept hidden from the public.'
              : 'Log an item you found so TRACE can match it privately with its rightful owner without exposing sensitive details.'}
          </p>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { num: 1, label: '01. Photo & AI Vision' },
            { num: 2, label: '02. Item & Location' },
            { num: 3, label: '03. Private Clues' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => setStep(s.num as 1 | 2 | 3)}
              className={`px-3 py-2.5 rounded-lg text-xs font-medium text-left border transition-colors cursor-pointer ${
                step === s.num
                  ? 'bg-violet-600/15 border-violet-500/50 text-white'
                  : step > s.num
                  ? 'bg-[#0B1020] border-cyan-500/30 text-cyan-300'
                  : 'bg-[#0B1020] border-slate-800 text-slate-400'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* STEP 1: Photo & Vision Detective */}
          {step === 1 && (
            <Surface className="p-6 sm:p-8 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Upload Item Photograph {isLost ? '(Optional)' : '(Required)'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    JPEG, PNG, or WEBP up to 4 MB. Vision Detective extracts structured attributes
                    to populate your report automatically.
                  </p>
                </div>
                <Camera className="w-5 h-5 text-slate-500 shrink-0" aria-hidden="true" />
              </div>

              <label
                htmlFor="item-photo-input"
                className="flex flex-col items-center justify-center border border-dashed border-slate-700 hover:border-cyan-400/70 rounded-xl p-8 bg-[#060913] cursor-pointer transition-colors"
              >
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Selected item preview"
                    className="max-h-64 rounded-lg object-contain mb-4"
                  />
                ) : (
                  <Upload className="w-8 h-8 text-slate-500 mb-3" aria-hidden="true" />
                )}
                <span className="text-sm font-medium text-slate-200">
                  {imagePreview ? 'Replace photograph' : 'Select photograph from device'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Validated on server before storage
                </span>
                <input
                  id="item-photo-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                />
              </label>

              {uploadProgress && (
                <p className="text-xs text-cyan-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {uploadProgress}
                </p>
              )}

              {uploadError && (
                <p role="alert" className="text-xs text-rose-400">
                  {uploadError}
                </p>
              )}

              {aiError && (
                <p role="alert" className="text-xs text-rose-400">
                  {aiError}
                </p>
              )}

              {aiTags.length > 0 && (
                <div className="bg-[#060913] border border-slate-800 rounded-lg p-4 space-y-2">
                  <p className="text-xs font-medium text-cyan-400">
                    Vision Detective Extracted Attributes
                  </p>
                  <p className="text-xs text-slate-300">{aiTags.join(' · ')}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleVisionAnalyze()}
                  disabled={aiAnalyzing || (!uploadedImageURL && !imagePreview)}
                >
                  <Sparkles className="w-4 h-4 mr-2 text-violet-400" />
                  {aiAnalyzing ? 'Analyzing photo…' : 'Analyze Photo with Vision Detective'}
                </Button>

                <Button type="button" onClick={nextFromStep1}>
                  Continue to Item Details
                </Button>
              </div>
            </Surface>
          )}

          {/* STEP 2: Item & Location */}
          {step === 2 && (
            <Surface className="p-6 sm:p-8 space-y-5">
              <h2 className="font-display text-lg font-semibold text-white">
                Item Identity, Location &amp; Time
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="itemName" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {isLost ? 'Item name *' : 'Item name or approximate identity *'}
                  </label>
                  <Input
                    id="itemName"
                    placeholder="e.g., Matte black wireless headphones"
                    {...register('itemName')}
                  />
                  {errors.itemName && (
                    <p className="mt-1 text-xs text-rose-400">{errors.itemName.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="category" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Category *
                  </label>
                  <Select id="category" {...register('category')}>
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </Select>
                  {errors.category && (
                    <p className="mt-1 text-xs text-rose-400">{errors.category.message}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="description" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Public description *
                </label>
                <Textarea
                  id="description"
                  rows={4}
                  placeholder="Describe appearance, material, condition, and context (avoid putting secret serial numbers here)..."
                  {...register('description')}
                />
                {errors.description && (
                  <p className="mt-1 text-xs text-rose-400">{errors.description.message}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="color" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Primary color(s) *
                  </label>
                  <Input id="color" placeholder="e.g., Charcoal black, silver" {...register('color')} />
                  {errors.color && (
                    <p className="mt-1 text-xs text-rose-400">{errors.color.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="brand" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Brand (optional)
                  </label>
                  <Input id="brand" placeholder="e.g., Sony, Apple, Bellroy" {...register('brand')} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="city" className="block text-xs font-medium text-slate-300 mb-1.5">
                    City *
                  </label>
                  <Input id="city" placeholder="e.g., Seattle" {...register('city')} />
                  {errors.city && (
                    <p className="mt-1 text-xs text-rose-400">{errors.city.message}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="approximateLocation" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {isLost ? 'Last known location *' : 'General area found *'}
                  </label>
                  <Input
                    id="approximateLocation"
                    placeholder="e.g., Central Station concourse"
                    {...register('approximateLocation')}
                  />
                  {errors.approximateLocation && (
                    <p className="mt-1 text-xs text-rose-400">
                      {errors.approximateLocation.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="eventTimestamp" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Date &amp; approximate time *
                  </label>
                  <Input
                    id="eventTimestamp"
                    type="datetime-local"
                    {...register('eventTimestamp')}
                  />
                  {errors.eventTimestamp && (
                    <p className="mt-1 text-xs text-rose-400">{errors.eventTimestamp.message}</p>
                  )}
                </div>
              </div>

              {!isLost && (
                <div>
                  <label htmlFor="custodyStatus" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Current custody status *
                  </label>
                  <Select id="custodyStatus" {...register('custodyStatus')}>
                    <option value="In my possession">In my possession</option>
                    <option value="Turned in to venue lost & found">
                      Turned in to venue lost &amp; found
                    </option>
                    <option value="With local transit or security desk">
                      With local transit or security desk
                    </option>
                  </Select>
                </div>
              )}

              <div className="flex items-center justify-between pt-3">
                <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button type="button" onClick={() => void nextFromStep2()}>
                  Continue to Verification Clues
                </Button>
              </div>
            </Surface>
          )}

          {/* STEP 3: Distinctive Features & Private Verification Details */}
          {step === 3 && (
            <Surface className="p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Distinctive Characteristics &amp; Private Clues
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Private ownership details are stored in an isolated owner-only collection and
                    are never visible in public search or to other users.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="distinctiveFeatures"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Visible distinctive characteristics (public)
                </label>
                <Textarea
                  id="distinctiveFeatures"
                  rows={3}
                  placeholder="e.g., Minor scuff on left hinge, navy paracord zipper pull..."
                  {...register('distinctiveFeatures')}
                />
              </div>

              <div>
                <label
                  htmlFor="privateDetails"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  {isLost
                    ? 'Private identifying details for ownership verification (hidden)'
                    : 'Private verification reference note (hidden from claimants)'}
                </label>
                <Textarea
                  id="privateDetails"
                  rows={3}
                  placeholder={
                    isLost
                      ? 'e.g., Lockscreen wallpaper photo, contents inside pocket, engraving inside band...'
                      : 'e.g., Specific engraving or item inside pocket that only the real owner would know...'
                  }
                  {...register('privateDetails')}
                />
              </div>

              <div>
                <label
                  htmlFor="serialOrMarkings"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Serial number / partial ID reference (hidden)
                </label>
                <Input
                  id="serialOrMarkings"
                  placeholder="Optional serial or unique identifier"
                  {...register('serialOrMarkings')}
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3.5 py-2.5"
                >
                  {submitError}
                </div>
              )}

              {submittingStatus && (
                <p className="text-xs text-cyan-300">{submittingStatus}</p>
              )}

              <div className="flex items-center justify-between pt-3">
                <Button type="button" variant="ghost" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting
                    ? 'Submitting Report…'
                    : isLost
                    ? 'Submit Lost Item Report'
                    : 'Submit Found Item Report'}
                </Button>
              </div>
            </Surface>
          )}
        </form>
      </div>
    </WorkspaceLayout>
  );
}
