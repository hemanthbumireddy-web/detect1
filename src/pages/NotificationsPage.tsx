import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { WorkspaceLayout } from '../layouts/AppLayout.tsx';
import {
  markNotificationRead,
  subscribeUserNotifications,
} from '../services/firestoreService.ts';
import type { NotificationRecord } from '../types/trace.ts';
import { Button, Surface } from '../components/ui/Primitives.tsx';
import { formatDateTime } from '../lib/utils.ts';

export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    setLoading(true);
    const unsub = subscribeUserNotifications(
      user.uid,
      (items) => {
        const sorted = [...items].sort((a, b) => {
          const getMs = (v: unknown) =>
            v && typeof v === 'object' && 'toMillis' in v
              ? (v as { toMillis: () => number }).toMillis()
              : 0;
          return getMs(b.createdAt) - getMs(a.createdAt);
        });
        setNotifications(sorted);
        setLoading(false);
      },
      (err) => {
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
        setLoading(false);
      }
    );
    return unsub;
  }, [user?.uid]);

  const unreadItems = notifications.filter((n) => !n.read);
  const visible = filter === 'unread' ? unreadItems : notifications;

  const markAllRead = async () => {
    await Promise.all(unreadItems.map((n) => markNotificationRead(n.notificationId)));
  };

  return (
    <WorkspaceLayout>
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Notification Center
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Real-time alerts from AI match discovery, verification reviews, and recovery updates.
            </p>
          </div>
          {unreadItems.length > 0 && (
            <Button variant="secondary" size="sm" onClick={() => void markAllRead()}>
              <CheckCheck className="w-4 h-4 mr-2" />
              Mark All Read ({unreadItems.length})
            </Button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#0B1020] border border-slate-800 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              filter === 'all' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              filter === 'unread' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Unread ({unreadItems.length})
          </button>
        </div>

        {error && (
          <div role="alert" className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800 rounded-xl p-4">
            {error}
          </div>
        )}

        {loading ? (
          <Surface className="p-6 h-40 animate-pulse" />
        ) : visible.length === 0 ? (
          <Surface className="p-10 text-center space-y-3">
            <Bell className="w-7 h-7 text-slate-500 mx-auto" aria-hidden="true" />
            <p className="text-base font-semibold text-white">No notifications yet</p>
            <p className="text-sm text-slate-400">
              Notifications are generated automatically when matches, verifications, or recovery
              steps occur.
            </p>
          </Surface>
        ) : (
          <Surface className="divide-y divide-slate-800/80">
            {visible.map((n) => (
              <div
                key={n.notificationId}
                className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  !n.read ? 'bg-violet-950/15' : ''
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-cyan-400 capitalize">{n.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatDateTime(n.createdAt)}</span>
                    {!n.read && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-violet-300 font-medium">Unread</span>
                      </>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-white">{n.title}</p>
                  <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {n.linkPath && (
                    <Link
                      to={n.linkPath}
                      onClick={() => {
                        if (!n.read) void markNotificationRead(n.notificationId);
                      }}
                    >
                      <Button size="sm" variant="secondary">
                        Open
                      </Button>
                    </Link>
                  )}
                  {!n.read && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void markNotificationRead(n.notificationId)}
                    >
                      Mark Read
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </Surface>
        )}
      </div>
    </WorkspaceLayout>
  );
}
