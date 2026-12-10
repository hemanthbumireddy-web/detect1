import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, CheckCircle2, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  createVerificationClaim,
  getMatchById,
  getOwnReportSecret,
  getRecoveryByMatchId,
  getReportById,
  getVerificationByMatchId,
  listRecoveryEvents,
  reviewVerificationDecision,
  submitAdditionalEvidence,
  updateMatchStatus,
  updateRecoveryAndLogEvent,
} from '../services/firestoreService.ts';
import {
  evaluateVerificationWithAgent,
  generateRecoveryPlanWithAgent,
} from '../services/api.ts';
import {
  recoveryArrangementSchema,
  verificationFormSchema,
  type RecoveryArrangementInput,
  type VerificationFormInput,
} from '../lib/validation.ts';
import type {
  ItemReport,
  MatchRecord,
  RecoveryEvent,
  RecoveryPlanResult,
  RecoveryRecord,
  RecoveryStatus,
  VerificationEvaluationResult,
  VerificationRecord,
} from '../types/trace.ts';
import { Button, Input, ItemImage, Surface, Textarea } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

const RECOVERY_STAGES: Array<{ key: RecoveryStatus; label: string }> = [
  { key: 'match_detected', label: 'Match detected' },
  { key: 'verification_initiated', label: 'Verification initiated' },
  { key: 'verification_completed', label: 'Verification completed' },
  { key: 'recovery_arranged', label: 'Recovery arranged' },
  { key: 'successfully_recovered', label: 'Successfully recovered' },
  { key: 'closed', label: 'Closed' },
];

export default function MatchDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [lostReport, setLostReport] = useState<ItemReport | null>(null);
  const [foundReport, setFoundReport] = useState<ItemReport | null>(null);
  const [verification, setVerification] = useState<VerificationRecord | null>(null);
  const [recovery, setRecovery] = useState<RecoveryRecord | null>(null);
  const [events, setEvents] = useState<RecoveryEvent[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [agentEval, setAgentEval] = useState<VerificationEvaluationResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [recoveryPlan, setRecoveryPlan] = useState<RecoveryPlanResult | null>(null);
  const [planningRecovery, setPlanningRecovery] = useState(false);
  const [timelineMessage, setTimelineMessage] = useState('');

  const verificationForm = useForm<VerificationFormInput>({
    resolver: zodResolver(verificationFormSchema) as never,
    defaultValues: {
      evidenceSummary: '',
      identifyingMarks: '',
      purchaseOrContextProof: '',
    },
  });

  const arrangementForm = useForm<RecoveryArrangementInput>({
    resolver: zodResolver(recoveryArrangementSchema),
    defaultValues: {
      suggestedMeetingSpot: '',
      proposedTimeWindow: '',
    },
  });

  const loadWorkflow = async () => {
    if (!id || !user?.uid) return;
    setLoading(true);
    setError(null);
    try {
      const m = await getMatchById(id);
      if (!m) {
        setError('Match record not found or you do not have access.');
        return;
      }
      setMatch(m);

      const [lostR, foundR, ver, rec] = await Promise.all([
        getReportById(m.lostReportId),
        getReportById(m.foundReportId),
        getVerificationByMatchId(user.uid, m.matchId),
        getRecoveryByMatchId(user.uid, m.matchId),
      ]);

      setLostReport(lostR);
      setFoundReport(foundR);
      setVerification(ver);
      setRecovery(rec);

      if (ver) {
        verificationForm.reset({
          evidenceSummary: ver.evidenceSummary || '',
          identifyingMarks: ver.identifyingMarks || '',
          purchaseOrContextProof: ver.purchaseOrContextProof || '',
        });
        setReviewerNotes(ver.reviewerNotes || '');
      }

      if (rec) {
        arrangementForm.reset({
          suggestedMeetingSpot: rec.suggestedMeetingSpot || '',
          proposedTimeWindow: rec.proposedTimeWindow || '',
        });
        const evts = await listRecoveryEvents(rec.recoveryId);
        setEvents(evts);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load match workflow.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkflow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.uid]);

  const isClaimant = Boolean(user?.uid && match?.lostUserId === user.uid);
  const isFinder = Boolean(user?.uid && match?.foundUserId === user.uid);

  const handleClaimSubmit = async (data: VerificationFormInput) => {
    if (!match || !user?.uid) return;
    setError(null);
    try {
      let evalResult: VerificationEvaluationResult | undefined;
      try {
        evalResult = await evaluateVerificationWithAgent({
          itemName: match.lostItemName,
          publicDescription: foundReport?.description || lostReport?.description || match.explanation,
          evidenceSummary: data.evidenceSummary,
          identifyingMarks: data.identifyingMarks,
          purchaseOrContextProof: data.purchaseOrContextProof,
        });
        setAgentEval(evalResult);
      } catch {
        // Proceed with verification submission even if AI pre-evaluation fails
      }

      if (!verification) {
        await createVerificationClaim({
          match,
          claimantId: user.uid,
          input: data,
          evaluation: evalResult,
        });
      } else {
        await submitAdditionalEvidence({
          verification,
          claimantId: user.uid,
          input: data,
          evaluation: evalResult,
        });
      }
      await loadWorkflow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit verification evidence.');
    }
  };

  const handleFinderAgentReview = async () => {
    if (!verification || !match || !foundReport) return;
    setEvaluating(true);
    setError(null);
    try {
      const secret = await getOwnReportSecret(foundReport.reportId).catch(() => null);
      const privateClues = secret
        ? `${secret.privateDetails} ${secret.serialOrMarkings || ''}`.trim()
        : undefined;
      const result = await evaluateVerificationWithAgent({
        itemName: match.foundItemName,
        publicDescription: foundReport.description,
        evidenceSummary: verification.evidenceSummary,
        identifyingMarks: verification.identifyingMarks,
        purchaseOrContextProof: verification.purchaseOrContextProof,
        reviewerPrivateClues: privateClues,
      });
      setAgentEval(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification Agent analysis failed.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleFinderDecision = async (
    decision: 'evidence_requested' | 'verified' | 'rejected'
  ) => {
    if (!verification || !match || !user?.uid) return;
    setReviewBusy(true);
    setError(null);
    try {
      let plan: RecoveryPlanResult | undefined;
      if (decision === 'verified' && foundReport) {
        try {
          plan = await generateRecoveryPlanWithAgent({
            itemName: match.lostItemName,
            category: foundReport.category,
            city: foundReport.city,
            approximateLocation: foundReport.approximateLocation,
            custodyStatus: foundReport.custodyStatus,
          });
        } catch {
          // Default safe public checklist will be used
        }
      }

      await reviewVerificationDecision({
        verification,
        match,
        finderId: user.uid,
        reviewStatus: decision,
        reviewerNotes,
        evaluation: agentEval || undefined,
        recoveryPlan: plan,
      });

      await loadWorkflow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record verification decision.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleGenerateRecoveryPlan = async () => {
    if (!match || !foundReport) return;
    setPlanningRecovery(true);
    setError(null);
    try {
      const plan = await generateRecoveryPlanWithAgent({
        itemName: match.lostItemName,
        category: foundReport.category,
        city: foundReport.city,
        approximateLocation: foundReport.approximateLocation,
        custodyStatus: foundReport.custodyStatus,
      });
      setRecoveryPlan(plan);
      if (plan.suggestedMeetingSpots[0]) {
        arrangementForm.setValue('suggestedMeetingSpot', plan.suggestedMeetingSpots[0]);
      }
      if (plan.recommendedTimeWindow) {
        arrangementForm.setValue('proposedTimeWindow', plan.recommendedTimeWindow);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery Coordinator failed to plan.');
    } finally {
      setPlanningRecovery(false);
    }
  };

  const handleArrangeRecovery = async (data: RecoveryArrangementInput) => {
    if (!recovery || !user?.uid) return;
    setError(null);
    try {
      await updateRecoveryAndLogEvent({
        recovery,
        actorId: user.uid,
        actorName: user.displayName || 'Participant',
        status: 'recovery_arranged',
        suggestedMeetingSpot: data.suggestedMeetingSpot,
        proposedTimeWindow: data.proposedTimeWindow,
        message: `Proposed public exchange at "${data.suggestedMeetingSpot}" during "${data.proposedTimeWindow}".`,
      });
      await loadWorkflow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update recovery arrangement.');
    }
  };

  const handleRecoveryProgress = async (nextStatus: RecoveryStatus, msg: string) => {
    if (!recovery || !user?.uid) return;
    setError(null);
    try {
      await updateRecoveryAndLogEvent({
        recovery,
        actorId: user.uid,
        actorName: user.displayName || 'Participant',
        status: nextStatus,
        message: msg,
      });
      setTimelineMessage('');
      await loadWorkflow();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update recovery status.');
    }
  };

  return (
    <WorkspaceLayout>
      <div className="space-y-8">
        <Link
          to="/matches"
          className="inline-flex items-center text-xs font-medium text-slate-400 hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
          Back to AI Matches
        </Link>

        {error && (
          <div role="alert" className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800 rounded-xl p-4">
            {error}
          </div>
        )}

        {loading ? (
          <Surface className="h-64 animate-pulse" />
        ) : !match ? (
          <Surface className="p-8 text-sm text-slate-400">Match could not be loaded.</Surface>
        ) : (
          <>
            {/* Match Comparison Header */}
            <Surface className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
                <div>
                  <p className="text-xs font-medium text-cyan-400">
                    {match.confidenceLabel} · {match.locationCompatibility} · {match.timeCompatibility}
                  </p>
                  <h1 className="font-display text-2xl font-bold text-white mt-1">
                    {match.lostItemName} ↔ {match.foundItemName}
                  </h1>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-slate-500">Weighted Compatibility Score</p>
                  <p className="font-display text-2xl font-bold text-white tabular-nums">
                    {match.score} / 100
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-400">Lost Report</p>
                  <ItemImage
                    src={match.lostImageURL}
                    alt={match.lostItemName}
                    className="aspect-[4/3] w-full rounded-xl"
                  />
                  <p className="text-sm font-semibold text-white">{match.lostItemName}</p>
                  {lostReport && (
                    <p className="text-xs text-slate-400 leading-relaxed">{lostReport.description}</p>
                  )}
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-medium text-slate-400">Found Report</p>
                  <ItemImage
                    src={match.foundImageURL}
                    alt={match.foundItemName}
                    className="aspect-[4/3] w-full rounded-xl"
                  />
                  <p className="text-sm font-semibold text-white">{match.foundItemName}</p>
                  {foundReport && (
                    <p className="text-xs text-slate-400 leading-relaxed">{foundReport.description}</p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-sm text-slate-300 leading-relaxed">{match.explanation}</p>
                {match.status === 'pending' && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={async () => {
                      await updateMatchStatus(match.matchId, 'rejected');
                      setMatch({ ...match, status: 'rejected' });
                    }}
                  >
                    Dismiss Match
                  </Button>
                )}
              </div>
            </Surface>

            {/* Ownership Verification Section */}
            <Surface className="p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-violet-400">
                    Stage 03 · Ownership Verification Agent
                  </p>
                  <h2 className="font-display text-xl font-bold text-white mt-0.5">
                    Ownership Verification
                  </h2>
                </div>
                <span className="text-xs font-medium text-cyan-300 capitalize">
                  Status: {(verification?.reviewStatus || 'pending').replace(/_/g, ' ')}
                </span>
              </div>

              {isClaimant && (!verification || verification.reviewStatus === 'evidence_requested') && (
                <form
                  onSubmit={verificationForm.handleSubmit(handleClaimSubmit)}
                  className="space-y-4"
                >
                  <p className="text-sm text-slate-300">
                    Provide private details not disclosed publicly (serial fragments, contents inside,
                    distinctive wear, or purchase/context proof) so the finder can verify ownership.
                  </p>

                  {verification?.reviewerNotes && (
                    <div className="bg-[#060913] border border-cyan-800/60 rounded-lg p-3.5 text-xs text-cyan-200">
                      Finder note: {verification.reviewerNotes}
                    </div>
                  )}

                  <div>
                    <label htmlFor="evidenceSummary" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Ownership evidence summary *
                    </label>
                    <Textarea
                      id="evidenceSummary"
                      rows={3}
                      placeholder="Describe specific hidden features, contents, or identifying attributes..."
                      {...verificationForm.register('evidenceSummary')}
                    />
                    {verificationForm.formState.errors.evidenceSummary && (
                      <p className="mt-1 text-xs text-rose-400">
                        {verificationForm.formState.errors.evidenceSummary.message}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="identifyingMarks" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Hidden marks / serial fragment
                      </label>
                      <Input
                        id="identifyingMarks"
                        placeholder="e.g., Initials J.K. inside pocket"
                        {...verificationForm.register('identifyingMarks')}
                      />
                    </div>
                    <div>
                      <label htmlFor="purchaseOrContextProof" className="block text-xs font-medium text-slate-300 mb-1.5">
                        Purchase or context proof
                      </label>
                      <Input
                        id="purchaseOrContextProof"
                        placeholder="e.g., Bought Oct 2025, receipt available"
                        {...verificationForm.register('purchaseOrContextProof')}
                      />
                    </div>
                  </div>

                  <Button type="submit" disabled={verificationForm.formState.isSubmitting}>
                    {verificationForm.formState.isSubmitting
                      ? 'Submitting Evidence…'
                      : verification
                      ? 'Submit Requested Evidence'
                      : 'Submit Ownership Verification'}
                  </Button>
                </form>
              )}

              {verification && (
                <div className="space-y-4 pt-2 border-t border-slate-800/80">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="bg-[#060913] border border-slate-800 rounded-lg p-4 space-y-2">
                      <p className="text-xs font-medium text-slate-400">Claimant Evidence</p>
                      <p className="text-slate-200">{verification.evidenceSummary}</p>
                      {verification.identifyingMarks && (
                        <p className="text-xs text-slate-400">
                          Marks: {verification.identifyingMarks}
                        </p>
                      )}
                      {verification.purchaseOrContextProof && (
                        <p className="text-xs text-slate-400">
                          Context: {verification.purchaseOrContextProof}
                        </p>
                      )}
                    </div>

                    <div className="bg-[#060913] border border-slate-800 rounded-lg p-4 space-y-2">
                      <p className="text-xs font-medium text-violet-300">
                        Verification Agent Structured Assessment
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {agentEval?.summary ||
                          verification.agentRecommendation ||
                          'Run Verification Agent analysis to compare submitted clues against your private notes.'}
                      </p>
                      {(agentEval?.missingInformation || verification.missingInformation || []).length >
                        0 && (
                        <p className="text-xs text-amber-300">
                          Suggested follow-ups:{' '}
                          {(agentEval?.missingInformation || verification.missingInformation || []).join(
                            ' · '
                          )}
                        </p>
                      )}
                      <p className="text-xs text-slate-500">
                        {agentEval?.confidenceNote ||
                          verification.agentConfidenceNote ||
                          'Final ownership confirmation is strictly manual.'}
                      </p>
                    </div>
                  </div>

                  {isFinder &&
                    verification.reviewStatus !== 'verified' &&
                    verification.reviewStatus !== 'rejected' && (
                      <div className="space-y-4 pt-3">
                        <div className="flex flex-wrap gap-3">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => void handleFinderAgentReview()}
                            disabled={evaluating}
                          >
                            <Sparkles className="w-4 h-4 mr-2 text-violet-400" />
                            {evaluating
                              ? 'Comparing Clues…'
                              : 'Run AI Verification Assistant'}
                          </Button>
                        </div>

                        <div>
                          <label htmlFor="reviewerNotes" className="block text-xs font-medium text-slate-300 mb-1.5">
                            Reviewer notes (shared with claimant if requesting more info)
                          </label>
                          <Textarea
                            id="reviewerNotes"
                            rows={2}
                            value={reviewerNotes}
                            onChange={(e) => setReviewerNotes(e.target.value)}
                            placeholder="Optional note or follow-up question..."
                          />
                        </div>

                        <div className="flex flex-wrap gap-3">
                          <Button
                            type="button"
                            onClick={() => void handleFinderDecision('verified')}
                            disabled={reviewBusy}
                          >
                            <ShieldCheck className="w-4 h-4 mr-2" />
                            Verify Ownership &amp; Start Recovery
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void handleFinderDecision('evidence_requested')}
                            disabled={reviewBusy}
                          >
                            Request More Evidence
                          </Button>
                          <Button
                            type="button"
                            variant="danger"
                            onClick={() => void handleFinderDecision('rejected')}
                            disabled={reviewBusy}
                          >
                            Reject Claim
                          </Button>
                        </div>
                      </div>
                    )}

                  {isFinder && !verification && (
                    <p className="text-xs text-slate-400">
                      Waiting for the lost-item owner to submit ownership evidence.
                    </p>
                  )}
                </div>
              )}

              {!verification && isFinder && (
                <p className="text-sm text-slate-400">
                  The lost-item owner has not submitted verification evidence for this match yet.
                </p>
              )}
            </Surface>

            {/* Recovery Coordinator Section */}
            {recovery && (
              <Surface className="p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-cyan-400">
                      Stage 04 · Recovery Coordinator Agent
                    </p>
                    <h2 className="font-display text-xl font-bold text-white mt-0.5">
                      Safe Public Recovery Coordination
                    </h2>
                  </div>
                  <span className="text-xs font-medium text-violet-300 capitalize">
                    {recovery.status.replace(/_/g, ' ')}
                  </span>
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {RECOVERY_STAGES.map((st, idx) => {
                    const currentIdx = RECOVERY_STAGES.findIndex((s) => s.key === recovery.status);
                    const reached = idx <= currentIdx;
                    return (
                      <div
                        key={st.key}
                        className={`px-3 py-2 rounded-lg border text-xs ${
                          reached
                            ? 'bg-cyan-950/40 border-cyan-700/60 text-cyan-200'
                            : 'bg-[#060913] border-slate-800 text-slate-500'
                        }`}
                      >
                        {st.label}
                      </div>
                    );
                  })}
                </div>

                {recovery.status !== 'closed' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs text-slate-400">
                        Personal phone numbers and private addresses remain off-platform. Arrange a
                        staffed public handoff spot below.
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleGenerateRecoveryPlan()}
                        disabled={planningRecovery}
                      >
                        <MapPin className="w-4 h-4 mr-2 text-cyan-400" />
                        {planningRecovery
                          ? 'Planning Safe Venues…'
                          : 'Suggest Safe Public Venues'}
                      </Button>
                    </div>

                    {recoveryPlan && (
                      <div className="bg-[#060913] border border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                        <p className="font-medium text-cyan-300">
                          Recommended Public Exchange Venues
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-slate-300">
                          {recoveryPlan.suggestedMeetingSpots.map((spot) => (
                            <li key={spot}>{spot}</li>
                          ))}
                        </ul>
                        <p className="text-slate-400 pt-1">{recoveryPlan.coordinatorGuidance}</p>
                      </div>
                    )}

                    <form
                      onSubmit={arrangementForm.handleSubmit(handleArrangeRecovery)}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                    >
                      <div>
                        <label htmlFor="suggestedMeetingSpot" className="block text-xs font-medium text-slate-300 mb-1.5">
                          Public meeting location *
                        </label>
                        <Input
                          id="suggestedMeetingSpot"
                          placeholder="e.g., Central Station Lost & Found Desk"
                          {...arrangementForm.register('suggestedMeetingSpot')}
                        />
                      </div>
                      <div>
                        <label htmlFor="proposedTimeWindow" className="block text-xs font-medium text-slate-300 mb-1.5">
                          Daytime time window *
                        </label>
                        <Input
                          id="proposedTimeWindow"
                          placeholder="e.g., Saturday 11:00 AM - 1:00 PM"
                          {...arrangementForm.register('proposedTimeWindow')}
                        />
                      </div>
                      <div className="sm:col-span-2 flex flex-wrap gap-3">
                        <Button type="submit" size="sm" disabled={arrangementForm.formState.isSubmitting}>
                          Save Meeting Arrangement
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void handleRecoveryProgress(
                              'successfully_recovered',
                              'Item handoff completed and confirmed.'
                            )
                          }
                        >
                          <CheckCircle2 className="w-4 h-4 mr-1.5 text-emerald-400" />
                          Mark Successfully Recovered
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void handleRecoveryProgress('closed', 'Recovery workflow closed.')
                          }
                        >
                          Close Recovery
                        </Button>
                      </div>
                    </form>
                  </div>
                )}

                {recovery.safetyChecklist && recovery.safetyChecklist.length > 0 && (
                  <div className="bg-[#060913] border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <p className="text-xs font-medium text-slate-300">Handoff Safety Checklist</p>
                    <ul className="text-xs text-slate-400 space-y-1 list-disc pl-4">
                      {recovery.safetyChecklist.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Timeline Events */}
                <div className="pt-4 border-t border-slate-800/80 space-y-4">
                  <p className="text-sm font-semibold text-white">Coordination Log</p>
                  {events.length === 0 ? (
                    <p className="text-xs text-slate-500">No coordination updates logged yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {events.map((ev) => (
                        <div
                          key={ev.eventId}
                          className="bg-[#060913] border border-slate-800/80 rounded-lg px-4 py-3 text-xs"
                        >
                          <div className="flex items-center justify-between text-slate-400 mb-1">
                            <span className="font-medium text-slate-200">{ev.actorName}</span>
                            <span className="tabular-nums">{formatDateTime(ev.createdAt)}</span>
                          </div>
                          <p className="text-slate-300">{ev.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {recovery.status !== 'closed' && (
                    <div className="flex gap-2">
                      <Input
                        aria-label="Send recovery coordination message"
                        placeholder="Add a coordination note (no personal phone/address)..."
                        value={timelineMessage}
                        onChange={(e) => setTimelineMessage(e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!timelineMessage.trim()}
                        onClick={() =>
                          void handleRecoveryProgress(recovery.status, timelineMessage.trim())
                        }
                      >
                        Send Update
                      </Button>
                    </div>
                  )}
                </div>
              </Surface>
            )}
          </>
        )}
      </div>
    </WorkspaceLayout>
  );
}
