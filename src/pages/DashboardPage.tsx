import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, PlusCircle, SearchCheck, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  listUserMatches,
  listUserRecoveries,
  listUserReports,
} from '../services/firestoreService.ts';
import type { ItemReport, MatchRecord, RecoveryRecord } from '../types/trace.ts';
import { Button, ItemImage, Surface } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

export default function DashboardPage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    setLoading(true);
    Promise.all([
      listUserReports(user.uid),
      listUserMatches(user.uid),
      listUserRecoveries(user.uid),
    ])
      .then(([rep, mat, rec]) => {
        if (!active) return;
        setReports(rep);
        setMatches(mat);
        setRecoveries(rec);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const activeLost = reports.filter((r) => r.reportType === 'lost' && r.status !== 'closed');
  const activeFound = reports.filter((r) => r.reportType === 'found' && r.status !== 'closed');
  const openMatches = matches.filter((m) => m.status !== 'rejected');
  const completedRecoveries = recoveries.filter((r) => r.status === 'successfully_recovered');
  const activeRecoveries = recoveries.filter(
    (r) => r.status !== 'closed' && r.status !== 'successfully_recovered'
  );

  // Recommended actions derived strictly from actual user records
  const recommendedActions: Array<{ title: string; detail: string; link: string; cta: string }> = [];
  if (reports.length === 0) {
    recommendedActions.push({
      title: 'Submit your first item report',
      detail: 'Report a lost belonging or log an item you found so AI matching can begin.',
      link: '/report/lost',
      cta: 'Report Lost Item',
    });
  } else {
    const openReport = reports.find((r) => r.status === 'open');
    if (openReport) {
      recommendedActions.push({
        title: `Run Match Intelligence on "${openReport.itemName}"`,
        detail: 'Compare this report against opposite-type listings in your city and category.',
        link: `/reports/${openReport.reportId}`,
        cta: 'Analyze Matches',
      });
    }
    const pendingMatch = matches.find((m) => m.status === 'pending');
    if (pendingMatch) {
      recommendedActions.push({
        title: `Review candidate match (${pendingMatch.score}/100)`,
        detail: `${pendingMatch.lostItemName} matched with ${pendingMatch.foundItemName}.`,
        link: `/matches/${pendingMatch.matchId}`,
        cta: 'Review Match',
      });
    }
    if (activeRecoveries.length > 0) {
      recommendedActions.push({
        title: `Coordinate recovery for "${activeRecoveries[0].itemName}"`,
        detail: `Current status: ${activeRecoveries[0].status.replace(/_/g, ' ')}.`,
        link: `/matches/${activeRecoveries[0].matchId}`,
        cta: 'Open Recovery',
      });
    }
  }

  return (
    <WorkspaceLayout>
      <div className="space-y-8">
        {/* Header & Quick Actions */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Welcome back, {user?.displayName || 'Member'}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Live summary of your lost &amp; found reports, AI matches, and recovery progress.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/report/lost">
              <Button size="sm">
                <PlusCircle className="w-4 h-4 mr-2" />
                Report Lost
              </Button>
            </Link>
            <Link to="/report/found">
              <Button variant="secondary" size="sm">
                <ShieldCheck className="w-4 h-4 mr-2" />
                Report Found
              </Button>
            </Link>
            <Link to="/matches">
              <Button variant="secondary" size="sm">
                <SearchCheck className="w-4 h-4 mr-2" />
                View Matches
              </Button>
            </Link>
            <Link to="/explore">
              <Button variant="ghost" size="sm">
                <Compass className="w-4 h-4 mr-2" />
                Explore
              </Button>
            </Link>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-xl p-4"
          >
            {error}
          </div>
        )}

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <Surface className="p-5">
            <p className="text-xs text-slate-400">Total Reports</p>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {loading ? '…' : reports.length}
            </p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-slate-400">Active Lost</p>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {loading ? '…' : activeLost.length}
            </p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-slate-400">Active Found</p>
            <p className="mt-2 font-display text-2xl font-bold text-white tabular-nums">
              {loading ? '…' : activeFound.length}
            </p>
          </Surface>
          <Surface className="p-5">
            <p className="text-xs text-slate-400">Potential AI Matches</p>
            <p className="mt-2 font-display text-2xl font-bold text-violet-300 tabular-nums">
              {loading ? '…' : openMatches.length}
            </p>
          </Surface>
          <Surface className="p-5 col-span-2 lg:col-span-1">
            <p className="text-xs text-slate-400">Recoveries (Active / Done)</p>
            <p className="mt-2 font-display text-2xl font-bold text-cyan-300 tabular-nums">
              {loading ? '…' : `${activeRecoveries.length} / ${completedRecoveries.length}`}
            </p>
          </Surface>
        </div>

        {/* Main 2-column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: My Reports */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Your Reports</h2>
              <Link to="/report/lost" className="text-xs text-cyan-400 hover:text-cyan-300">
                New report
              </Link>
            </div>

            {loading ? (
              <Surface className="p-6 space-y-3">
                <div className="h-12 bg-slate-800/50 rounded-lg animate-pulse" />
                <div className="h-12 bg-slate-800/50 rounded-lg animate-pulse" />
              </Surface>
            ) : reports.length === 0 ? (
              <Surface className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-white">No reports created yet</p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Submit a lost or found item report to activate Vision Detective analysis and AI
                  match discovery.
                </p>
                <div className="pt-2 flex justify-center gap-3">
                  <Link to="/report/lost">
                    <Button size="sm">Report Lost Item</Button>
                  </Link>
                  <Link to="/report/found">
                    <Button variant="secondary" size="sm">
                      Report Found Item
                    </Button>
                  </Link>
                </div>
              </Surface>
            ) : (
              <Surface className="divide-y divide-slate-800/80">
                {reports.slice(0, 8).map((rep) => (
                  <Link
                    key={rep.reportId}
                    to={`/reports/${rep.reportId}`}
                    className="flex items-center justify-between gap-4 p-4 hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <ItemImage
                        src={rep.imageURL}
                        alt={rep.itemName}
                        className="w-12 h-12 rounded-lg shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{rep.itemName}</p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {rep.reportType === 'lost' ? 'Lost' : 'Found'} · {rep.category} ·{' '}
                          {rep.city} · {formatDateTime(rep.createdAt)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-cyan-300 capitalize whitespace-nowrap shrink-0">
                      {rep.status}
                    </span>
                  </Link>
                ))}
              </Surface>
            )}
          </div>

          {/* Right: Recommended Actions & Recovery Progress */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-white">Recommended Actions</h2>
              {recommendedActions.length === 0 ? (
                <Surface className="p-6">
                  <p className="text-sm text-slate-400">
                    All active reports are up to date. Browse Explore or check AI Matches for new
                    candidates.
                  </p>
                </Surface>
              ) : (
                <div className="space-y-3">
                  {recommendedActions.map((act) => (
                    <Surface key={act.title} className="p-5 space-y-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{act.title}</p>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">{act.detail}</p>
                      </div>
                      <Link to={act.link} className="inline-flex items-center text-xs font-medium text-cyan-400 hover:text-cyan-300">
                        {act.cta}
                        <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                      </Link>
                    </Surface>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-white">Recovery Progress</h2>
              {recoveries.length === 0 ? (
                <Surface className="p-6">
                  <p className="text-xs text-slate-400">
                    No active recovery workflows yet. Recoveries begin once ownership verification
                    is approved for a match.
                  </p>
                </Surface>
              ) : (
                <Surface className="divide-y divide-slate-800/80">
                  {recoveries.map((rec) => (
                    <Link
                      key={rec.recoveryId}
                      to={`/matches/${rec.matchId}`}
                      className="block p-4 hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium text-white truncate">{rec.itemName}</p>
                        <span className="text-xs text-violet-300 capitalize whitespace-nowrap">
                          {rec.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      {rec.lastActionNote && (
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                          {rec.lastActionNote}
                        </p>
                      )}
                    </Link>
                  ))}
                </Surface>
              )}
            </div>
          </div>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
