import React, { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { MailCheck, RefreshCw } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { Button } from './ui/Primitives.tsx';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, authReady, resendVerification, refreshUser, signOutUser } = useAuth();
  const location = useLocation();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!authReady) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  }

  if (!user.emailVerified) {
    return (
      <div className="max-w-lg mx-auto my-16 px-4">
        <div className="bg-[#0B1020] border border-slate-800 rounded-xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
            <MailCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white">Verify your email to continue</h1>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              For account integrity and item ownership security, TRACE requires a verified email
              before creating reports or initiating claims. Check your inbox at{' '}
              <span className="text-slate-200 font-medium">{user.email}</span>, or sign in with
              Google for instant verification.
            </p>
          </div>

          {statusMessage && (
            <p className="text-sm text-cyan-300 bg-cyan-950/40 border border-cyan-800/60 rounded-lg px-3 py-2">
              {statusMessage}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={async () => {
                setBusy(true);
                try {
                  await refreshUser();
                  setStatusMessage('Verification status refreshed.');
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
            >
              <RefreshCw className="w-4 h-4 mr-2" />
              I Verified My Email
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                setBusy(true);
                try {
                  await resendVerification();
                  setStatusMessage('Verification email sent. Check your inbox or spam folder.');
                } catch (err) {
                  setStatusMessage(
                    err instanceof Error ? err.message : 'Unable to resend verification email.'
                  );
                } finally {
                  setBusy(false);
                }
              }}
              disabled={busy}
            >
              Resend Email
            </Button>
            <Button type="button" variant="ghost" onClick={() => void signOutUser()}>
              Sign Out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
