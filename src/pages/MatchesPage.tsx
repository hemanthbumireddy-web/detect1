import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, SearchCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  listUserMatches,
  listUserReports,
  saveDiscoveredMatch,
  updateMatchStatus,
} from '../services/firestoreService.ts';
import { analyzeMatchesForReport } from '../services/api.ts';
import type { ConfidenceLabel, ItemReport, MatchRecord } from '../types/trace.ts';
import { Button, ItemImage, Select, Surface } from '../components/ui/Primitives.tsx';

export default function MatchesPage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string>('');
  const [confidenceFilter, setConfidenceFilter] = useState<'all' | ConfidenceLabel>('all');

  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const loadData = async () => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const [m, r] = await Promise.all([
        listUserMatches(user.uid),
        listUserReports(user.uid),
      ]);
      setMatches(m.sort((a, b) => b.score - a.score));
      const openReps = r.filter((item) => item.status !== 'closed');
      setReports(openReps);
      if (openReps.length > 0 && !selectedReportId) {
        setSelectedReportId(openReps[0].reportId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load matches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const handleRunScan = async () => {
    if (!selectedReportId || !user?.uid) return;
    setScanning(true);
    setError(null);
    setScanNotice(null);
    try {
      const candidates = await analyzeMatchesForReport(selectedReportId);
      if (candidates.length === 0) {
        setScanNotice('No compatible candidates passed deterministic and semantic checks yet.');
      } else {
        for (const c of candidates) {
          await saveDiscoveredMatch({ actorUid: user.uid, candidate: c });
        }
        setScanNotice(`Match Intelligence evaluated ${candidates.length} candidate(s).`);
        await loadData();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run match scan.');
    } finally {
      setScanning(false);
    }
  };

  const filteredMatches = matches.filter((m) =>
    confidenceFilter === 'all' ? true : m.confidenceLabel === confidenceFilter
  );

  return (
    <WorkspaceLayout>
      <div className="space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              AI Match Discovery
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Weighted compatibility scores combine deterministic location/time/category checks
              with Gemini semantic evaluation (not calibrated probabilities).
            </p>
          </div>

          {reports.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Select report to scan for matches"
                className="w-64"
                value={selectedReportId}
                onChange={(e) => setSelectedReportId(e.target.value)}
              >
                {reports.map((r) => (
                  <option key={r.reportId} value={r.reportId}>
                    {r.reportType === 'lost' ? 'Lost: ' : 'Found: '}
                    {r.itemName}
                  </option>
                ))}
              </Select>
              <Button onClick={() => void handleRunScan()} disabled={scanning}>
                <SearchCheck className="w-4 h-4 mr-2" />
                {scanning ? 'Scanning…' : 'Analyze Report'}
              </Button>
            </div>
          )}
        </div>

        {/* Confidence Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0B1020] border border-slate-800 rounded-lg w-fit">
          {(['all', 'Strong match', 'Possible match', 'Low-confidence match'] as const).map(
            (label) => (
              <button
                key={label}
                type="button"
                onClick={() => setConfidenceFilter(label)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  confidenceFilter === label
                    ? 'bg-violet-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label === 'all' ? 'All Matches' : label}
              </button>
            )
          )}
        </div>

        {error && (
          <div role="alert" className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800 rounded-xl p-4">
            {error}
          </div>
        )}

        {scanNotice && (
          <div role="status" className="text-sm text-cyan-200 bg-cyan-950/40 border border-cyan-800 rounded-xl p-4">
            {scanNotice}
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            <Surface className="h-44 animate-pulse" />
            <Surface className="h-44 animate-pulse" />
          </div>
        ) : filteredMatches.length === 0 ? (
          <Surface className="p-10 text-center space-y-3">
            <p className="text-base font-semibold text-white">No candidate matches found yet</p>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Run Match Intelligence on one of your open reports above, or check back as new lost
              and found reports arrive.
            </p>
            <div className="pt-2">
              <Link to="/explore">
                <Button variant="secondary" size="sm">
                  Browse Public Directory
                </Button>
              </Link>
            </div>
          </Surface>
        ) : (
          <div className="space-y-4">
            {filteredMatches.map((m) => (
              <Surface key={m.matchId} className="p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-3 grid grid-cols-2 gap-2">
                    <ItemImage
                      src={m.lostImageURL}
                      alt={m.lostItemName}
                      className="aspect-square rounded-lg w-full"
                    />
                    <ItemImage
                      src={m.foundImageURL}
                      alt={m.foundItemName}
                      className="aspect-square rounded-lg w-full"
                    />
                  </div>

                  <div className="lg:col-span-6 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="text-cyan-300 font-medium">{m.confidenceLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">Status: {m.status.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.locationCompatibility}</span>
                    </div>

                    <h2 className="font-display text-lg font-semibold text-white">
                      {m.lostItemName} ↔ {m.foundItemName}
                    </h2>

                    <p className="text-sm text-slate-300 leading-relaxed">{m.explanation}</p>

                    <p className="text-xs text-slate-400">
                      {m.timeCompatibility}
                      {m.matchedAttributes.length > 0 &&
                        ` · Signals: ${m.matchedAttributes.join(', ')}`}
                    </p>
                  </div>

                  <div className="lg:col-span-3 flex flex-col items-start lg:items-end justify-between gap-4">
                    <div className="lg:text-right">
                      <p className="text-xs text-slate-500">Compatibility Score</p>
                      <p className="font-display text-2xl font-bold text-white tabular-nums">
                        {m.score} / 100
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {m.status === 'pending' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            await updateMatchStatus(m.matchId, 'rejected');
                            setMatches((prev) =>
                              prev.map((item) =>
                                item.matchId === m.matchId ? { ...item, status: 'rejected' } : item
                              )
                            );
                          }}
                        >
                          Reject
                        </Button>
                      )}
                      <Link to={`/matches/${m.matchId}`}>
                        <Button size="sm">
                          Verify &amp; Recover
                          <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
