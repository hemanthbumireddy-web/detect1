import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Save, UserCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  listUserRecoveries,
  listUserReports,
  updateUserProfile,
} from '../services/firestoreService.ts';
import type { ItemReport, RecoveryRecord } from '../types/trace.ts';
import { Button, Input, Surface } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

export default function ProfilePage() {
  const { user, profile, reloadProfile, signOutUser } = useAuth();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(
    profile?.displayName || user?.displayName || ''
  );
  const [city, setCity] = useState(profile?.city || '');
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true
  );
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [reports, setReports] = useState<ItemReport[]>([]);
  const [recoveries, setRecoveries] = useState<RecoveryRecord[]>([]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setCity(profile.city || '');
      setNotificationsEnabled(profile.notificationsEnabled);
    }
  }, [profile]);

  useEffect(() => {
    if (!user?.uid) return;
    Promise.all([listUserReports(user.uid), listUserRecoveries(user.uid)])
      .then(([rep, rec]) => {
        setReports(rep);
        setRecoveries(rec);
      })
      .catch(() => {
        // Non-blocking history read
      });
  }, [user?.uid]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !displayName.trim()) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      await updateUserProfile(user.uid, {
        displayName,
        city,
        notificationsEnabled,
      });
      await reloadProfile();
      setStatusMessage('Profile and notification preferences saved.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceLayout>
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Profile &amp; Settings
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Manage your identity preferences, report archive, and recovery history.
            </p>
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              await signOutUser();
              navigate('/');
            }}
          >
            <LogOut className="w-4 h-4 mr-2" />
            Sign Out
          </Button>
        </div>

        {/* Account Form */}
        <Surface className="p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-4">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-full object-cover border border-slate-700"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300">
                <UserCheck className="w-6 h-6" />
              </div>
            )}
            <div>
              <p className="text-base font-semibold text-white">
                {displayName || user?.displayName || 'TRACE Member'}
              </p>
              <p className="text-xs text-slate-400">{user?.email}</p>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="profile-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Display name
                </label>
                <Input
                  id="profile-name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor="profile-city" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Default city
                </label>
                <Input
                  id="profile-city"
                  placeholder="e.g., Seattle"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            </div>

            <label className="flex items-center gap-3 text-sm text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-slate-700 bg-[#060913] text-violet-600"
              />
              Enable in-app notifications for AI matches, verification requests, and recoveries
            </label>

            {statusMessage && (
              <p role="status" className="text-xs text-cyan-300">
                {statusMessage}
              </p>
            )}

            <Button type="submit" size="sm" disabled={saving}>
              <Save className="w-4 h-4 mr-2" />
              {saving ? 'Saving…' : 'Save Preferences'}
            </Button>
          </form>
        </Surface>

        {/* Report & Recovery History */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Surface className="p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Report History ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <p className="text-xs text-slate-500">No reports submitted yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {reports.map((r) => (
                  <Link
                    key={r.reportId}
                    to={`/reports/${r.reportId}`}
                    className="block py-3 hover:text-cyan-300 transition-colors"
                  >
                    <p className="text-sm font-medium text-white truncate">{r.itemName}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {r.reportType} · {r.status} · {formatDateTime(r.createdAt)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </Surface>

          <Surface className="p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-white">
              Recovery History ({recoveries.length})
            </h2>
            {recoveries.length === 0 ? (
              <p className="text-xs text-slate-500">No recovery records yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {recoveries.map((rec) => (
                  <Link
                    key={rec.recoveryId}
                    to={`/matches/${rec.matchId}`}
                    className="block py-3 hover:text-cyan-300 transition-colors"
                  >
                    <p className="text-sm font-medium text-white truncate">{rec.itemName}</p>
                    <p className="text-xs text-slate-400 mt-0.5 capitalize">
                      {rec.status.replace(/_/g, ' ')} · {formatDateTime(rec.updatedAt)}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </Surface>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
