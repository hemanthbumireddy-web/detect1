import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Lock, SearchCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { PublicNavbar, WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  deleteReport,
  getOwnReportSecret,
  getReportById,
  saveDiscoveredMatch,
  updateReportStatus,
} from '../services/firestoreService.ts';
import { analyzeMatchesForReport, type EnrichedMatchCandidate } from '../services/api.ts';
import type { ItemReport, ReportSecret } from '../types/trace.ts';
import { Button, ItemImage, Surface } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

export default function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [report, setReport] = useState<ItemReport | null>(null);
  const [secret, setSecret] = useState<ReportSecret | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<EnrichedMatchCandidate[]>([]);
  const [savedMatchIds, setSavedMatchIds] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getReportById(id)
      .then(async (rep) => {
        if (!active) return;
        setReport(rep);
        if (rep && user?.uid && rep.userId === user.uid) {
          const sec = await getOwnReportSecret(rep.reportId).catch(() => null);
          if (active) setSecret(sec);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, user?.uid]);

  const isOwner = Boolean(user?.uid && report?.userId === user.uid);

  const handleRunMatchScan = async () => {
    if (!report || !user?.uid) return;
    setScanning(true);
    setScanError(null);
    try {
      const candidates = await analyzeMatchesForReport(report.reportId);
      setDiscovered(candidates);
      const idMap: Record<string, string> = {};
      for (const c of candidates) {
        const matchId = await saveDiscoveredMatch({ actorUid: user.uid, candidate: c });
        idMap[`${c.lostReportId}_${c.foundReportId}`] = matchId;
      }
      setSavedMatchIds(idMap);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Match Intelligence scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const body = loading ? (
    <Surface className="p-8 h-64 animate-pulse" />
  ) : error || !report ? (
    <Surface className="p-8 space-y-4">
      <p className="text-base font-semibold text-white">{error || 'Report not found'}</p>
      <Link to="/explore">
        <Button variant="secondary" size="sm">
          Back to Explore
        </Button>
      </Link>
    </Surface>
  ) : (
    <div className="space-y-8">
      <Link
        to="/explore"
        className="inline-flex items-center text-xs font-medium text-slate-400 hover:text-white"
      >
        <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
        Back to Reports Directory
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <Surface className="overflow-hidden aspect-[4/3]">
            <ItemImage src={report.imageURL} alt={report.itemName} className="w-full h-full object-cover" />
          </Surface>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <Surface className="p-6 sm:p-8 space-y-5">
            <div>
              <p className="text-xs font-medium text-cyan-400 mb-1">
                {report.reportType === 'lost' ? 'Lost Item' : 'Found Item'} · {report.category} ·{' '}
                <span className="capitalize">{report.status}</span>
              </p>
              <h1 className="font-display text-2xl font-bold text-white">{report.itemName}</h1>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">{report.description}</p>

            <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-800/80 text-xs">
              <div>
                <dt className="text-slate-500">Color</dt>
                <dd className="text-slate-200 mt-0.5 font-medium">{report.color}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Brand</dt>
                <dd className="text-slate-200 mt-0.5 font-medium">
                  {report.brand || 'Not specified'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">City &amp; Area</dt>
                <dd className="text-slate-200 mt-0.5 font-medium">
                  {report.city} · {report.approximateLocation}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Reported Event Time</dt>
                <dd className="text-slate-200 mt-0.5 font-medium tabular-nums">
                  {formatDateTime(report.eventTimestamp)}
                </dd>
              </div>
              {report.custodyStatus && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Custody Status</dt>
                  <dd className="text-slate-200 mt-0.5 font-medium">{report.custodyStatus}</dd>
                </div>
              )}
              {report.distinctiveFeatures && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Distinctive Features</dt>
                  <dd className="text-slate-200 mt-0.5">{report.distinctiveFeatures}</dd>
                </div>
              )}
            </dl>

            {report.aiTags && report.aiTags.length > 0 && (
              <div className="pt-4 border-t border-slate-800/80">
                <p className="text-xs text-slate-500 mb-1">Vision Detective Tags</p>
                <p className="text-xs text-slate-300">{report.aiTags.join(' · ')}</p>
              </div>
            )}

            {isOwner && (
              <div className="pt-4 border-t border-slate-800/80 flex flex-wrap gap-3">
                <Button onClick={() => void handleRunMatchScan()} disabled={scanning}>
                  <SearchCheck className="w-4 h-4 mr-2" />
                  {scanning ? 'Scanning Database with Gemini…' : 'Run AI Match Scan'}
                </Button>
                {report.status !== 'closed' && (
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      await updateReportStatus(report.reportId, 'closed');
                      setReport({ ...report, status: 'closed' });
                    }}
                  >
                    Close Report
                  </Button>
                )}
                <Button
                  variant="danger"
                  onClick={async () => {
                    await deleteReport(report.reportId);
                    navigate('/dashboard');
                  }}
                >
                  <Trash2 className="w-4 h-4 mr-1.5" />
                  Delete
                </Button>
              </div>
            )}
          </Surface>

          {isOwner && secret && (
            <Surface className="p-6 space-y-2 border-cyan-800/40">
              <div className="flex items-center gap-2 text-xs font-medium text-cyan-400">
                <Lock className="w-4 h-4" />
                Private Ownership Clues (Visible Only To You)
              </div>
              <p className="text-sm text-slate-200">{secret.privateDetails}</p>
              {secret.serialOrMarkings && (
                <p className="text-xs text-slate-400 font-mono">
                  Reference: {secret.serialOrMarkings}
                </p>
              )}
            </Surface>
          )}
        </div>
      </div>

      {/* Match Scan Results */}
      {scanError && (
        <div role="alert" className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800 rounded-xl p-4">
          {scanError}
        </div>
      )}

      {isOwner && !scanning && discovered.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display text-xl font-bold text-white">
            AI Match Candidates Discovered ({discovered.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {discovered.map((m) => {
              const key = `${m.lostReportId}_${m.foundReportId}`;
              const matchId = savedMatchIds[key];
              return (
                <Surface key={key} className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-cyan-300">{m.confidenceLabel}</span>
                    <span className="font-mono text-sm font-semibold text-white tabular-nums">
                      Score: {m.score}/100
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {m.lostItemName} ↔ {m.foundItemName}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      {m.locationCompatibility} · {m.timeCompatibility}
                    </p>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{m.explanation}</p>
                  {m.matchedAttributes.length > 0 && (
                    <p className="text-xs text-slate-400">
                      Signals: {m.matchedAttributes.join(' · ')}
                    </p>
                  )}
                  {matchId && (
                    <Link to={`/matches/${matchId}`}>
                      <Button size="sm">Open Match &amp; Verification</Button>
                    </Link>
                  )}
                </Surface>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  if (user && user.emailVerified) {
    return <WorkspaceLayout>{body}</WorkspaceLayout>;
  }

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      <PublicNavbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">{body}</main>
    </div>
  );
}
