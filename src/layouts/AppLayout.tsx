import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  SearchCheck,
  ShieldCheck,
  UserCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { subscribeUserNotifications } from '../services/firestoreService.ts';
import type { NotificationRecord } from '../types/trace.ts';
import { Button } from '../components/ui/Primitives.tsx';
import { cn } from '../lib/utils.ts';

export function PublicNavbar() {
  const { user, authReady } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-[#060913]/90 backdrop-blur-md border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          TRACE
        </Link>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
        >
          <a
            href="/#how-it-works"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            How It Works
          </a>
          <a
            href="/#ai-matching"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            AI Matching
          </a>
          <a
            href="/#trust-safety"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Trust &amp; Safety
          </a>
          <Link
            to="/explore"
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Explore
          </Link>
        </nav>

        <div className="hidden md:flex items-center gap-3 shrink-0">
          {authReady && user ? (
            <Link to="/dashboard">
              <Button size="sm">Open Dashboard</Button>
            </Link>
          ) : (
            <Link to="/auth">
              <Button size="sm">Sign In</Button>
            </Link>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 min-h-[40px] min-w-[40px] flex items-center justify-center"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-800 bg-[#0B1020] px-4 py-4 space-y-3">
          <a
            href="/#how-it-works"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm text-slate-200"
          >
            How It Works
          </a>
          <a
            href="/#ai-matching"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm text-slate-200"
          >
            AI Matching
          </a>
          <a
            href="/#trust-safety"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm text-slate-200"
          >
            Trust &amp; Safety
          </a>
          <Link
            to="/explore"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm text-slate-200"
          >
            Explore Reports
          </Link>
          <div className="pt-2 border-t border-slate-800">
            <Link to={user ? '/dashboard' : '/auth'} onClick={() => setMobileOpen(false)}>
              <Button className="w-full">{user ? 'Open Dashboard' : 'Sign In'}</Button>
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { user, signOutUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    if (!user?.uid || !user.emailVerified) return;
    const unsub = subscribeUserNotifications(
      user.uid,
      (items: NotificationRecord[]) => {
        setUnreadCount(items.filter((i) => !i.read).length);
      },
      () => {
        // Handled cleanly in notifications page if needed
      }
    );
    return unsub;
  }, [user?.uid, user?.emailVerified]);

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/explore', label: 'Explore Reports', icon: Compass },
    { to: '/matches', label: 'AI Matches', icon: SearchCheck },
    { to: '/report/lost', label: 'Report Lost', icon: PlusCircle },
    { to: '/report/found', label: 'Report Found', icon: ShieldCheck },
    {
      to: '/notifications',
      label: unreadCount > 0 ? `Notifications (${unreadCount})` : 'Notifications',
      icon: Bell,
    },
    { to: '/profile', label: 'Profile & Settings', icon: UserCircle },
  ];

  const pageTitleMap: Record<string, string> = {
    '/dashboard': 'Workspace / Overview',
    '/explore': 'Workspace / Explore Reports',
    '/matches': 'Workspace / AI Match Discovery',
    '/report/lost': 'Workspace / Report Lost Item',
    '/report/found': 'Workspace / Report Found Item',
    '/notifications': 'Workspace / Notification Center',
    '/profile': 'Workspace / Profile & Settings',
  };

  const breadcrumb =
    pageTitleMap[location.pathname] ||
    (location.pathname.startsWith('/matches/')
      ? 'Workspace / Match & Recovery Detail'
      : location.pathname.startsWith('/reports/')
      ? 'Workspace / Report Detail'
      : 'Workspace');

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#080C18] shrink-0">
        <div className="h-16 px-6 flex items-center border-b border-slate-800/80">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap"
          >
            TRACE
          </Link>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                    isActive
                      ? 'bg-violet-600/15 text-white border border-violet-500/30'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                  )
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-200 truncate">
                {user?.displayName || 'Member'}
              </p>
              <p className="text-xs text-slate-500 truncate">{user?.email || ''}</p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await signOutUser();
                navigate('/');
              }}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors cursor-pointer"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#060913]/90 backdrop-blur-md flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/60 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Toggle workspace menu"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="text-sm text-slate-400 truncate">{breadcrumb}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link to="/report/lost">
              <Button size="sm">Report Lost Item</Button>
            </Link>
          </div>
        </header>

        {mobileMenu && (
          <div className="lg:hidden border-b border-slate-800 bg-[#0B1020] px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenu(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium',
                      isActive
                        ? 'bg-violet-600/15 text-white'
                        : 'text-slate-300 hover:bg-slate-800/50'
                    )
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
            <button
              type="button"
              onClick={async () => {
                await signOutUser();
                navigate('/');
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-300 hover:bg-slate-800/50"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
