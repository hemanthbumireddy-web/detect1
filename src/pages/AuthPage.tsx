import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { PublicNavbar } from '../layouts/AppLayout.tsx';
import { Button, Input, Surface } from '../components/ui/Primitives.tsx';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

const signUpSchema = loginSchema.extend({
  displayName: z.string().trim().min(2, 'Enter your name (at least 2 characters).').max(100),
});

const resetSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
});

type Mode = 'login' | 'signup' | 'reset';

export default function AuthPage() {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, sendPasswordReset } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [mode, setMode] = useState<Mode>('login');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  const loginForm = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const signUpForm = useForm<z.infer<typeof signUpSchema>>({
    resolver: zodResolver(signUpSchema),
  });

  const resetForm = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
  });

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
      navigate(returnTo, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : 'Authentication failed.';
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication > Sign-in method). You can enable it there or use Google Sign-In immediately.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email or password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists.';
    }
    return msg;
  };

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100 flex flex-col">
      <PublicNavbar />

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <Surface className="max-w-md w-full p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-lg bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              {mode === 'login'
                ? 'Sign in to TRACE'
                : mode === 'signup'
                ? 'Create your TRACE account'
                : 'Reset your password'}
            </h1>
            <p className="text-sm text-slate-400">
              {mode === 'reset'
                ? 'Enter your email address to receive a password recovery link.'
                : 'Authenticated identity protects report ownership, private clues, and safe recoveries.'}
            </p>
          </div>

          {mode !== 'reset' && (
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={handleGoogleSignIn}
                disabled={googleBusy}
              >
                {googleBusy ? 'Connecting to Google…' : 'Continue with Google'}
              </Button>

              <div className="relative flex items-center justify-center">
                <div className="border-t border-slate-800 w-full" />
                <span className="bg-[#0B1020] px-3 text-xs text-slate-500 whitespace-nowrap">
                  or with email
                </span>
                <div className="border-t border-slate-800 w-full" />
              </div>
            </>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="text-sm text-rose-200 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3.5 py-2.5"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="text-sm text-cyan-200 bg-cyan-950/40 border border-cyan-800/70 rounded-lg px-3.5 py-2.5"
            >
              {infoMsg}
            </div>
          )}

          {mode === 'login' && (
            <form
              className="space-y-4"
              onSubmit={loginForm.handleSubmit(async (data) => {
                setErrorMsg(null);
                setInfoMsg(null);
                try {
                  await signInWithEmail(data.email, data.password);
                  navigate(returnTo, { replace: true });
                } catch (err) {
                  setErrorMsg(formatAuthError(err));
                }
              })}
            >
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email address
                </label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  {...loginForm.register('email')}
                />
                {loginForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-400">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="login-password" className="block text-xs font-medium text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setInfoMsg(null);
                      setMode('reset');
                    }}
                    className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  {...loginForm.register('password')}
                />
                {loginForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-rose-400">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={loginForm.formState.isSubmitting}
              >
                {loginForm.formState.isSubmitting ? 'Signing in…' : 'Sign In'}
              </Button>
            </form>
          )}

          {mode === 'signup' && (
            <form
              className="space-y-4"
              onSubmit={signUpForm.handleSubmit(async (data) => {
                setErrorMsg(null);
                setInfoMsg(null);
                try {
                  await signUpWithEmail(data.email, data.password, data.displayName);
                  setInfoMsg('Account created. Check your inbox to verify your email, then continue.');
                  navigate(returnTo, { replace: true });
                } catch (err) {
                  setErrorMsg(formatAuthError(err));
                }
              })}
            >
              <div>
                <label htmlFor="signup-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full name
                </label>
                <Input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Alex Rivera"
                  {...signUpForm.register('displayName')}
                />
                {signUpForm.formState.errors.displayName && (
                  <p className="mt-1 text-xs text-rose-400">
                    {signUpForm.formState.errors.displayName.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email address
                </label>
                <Input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  {...signUpForm.register('email')}
                />
                {signUpForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-400">
                    {signUpForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="signup-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <Input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  {...signUpForm.register('password')}
                />
                {signUpForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-rose-400">
                    {signUpForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={signUpForm.formState.isSubmitting}
              >
                {signUpForm.formState.isSubmitting ? 'Creating account…' : 'Create Account'}
              </Button>
            </form>
          )}

          {mode === 'reset' && (
            <form
              className="space-y-4"
              onSubmit={resetForm.handleSubmit(async (data) => {
                setErrorMsg(null);
                setInfoMsg(null);
                try {
                  await sendPasswordReset(data.email);
                  setInfoMsg('Password recovery instructions sent to your email.');
                } catch (err) {
                  setErrorMsg(formatAuthError(err));
                }
              })}
            >
              <div>
                <label htmlFor="reset-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Account email address
                </label>
                <Input
                  id="reset-email"
                  type="email"
                  placeholder="you@example.com"
                  {...resetForm.register('email')}
                />
                {resetForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-rose-400">
                    {resetForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                disabled={resetForm.formState.isSubmitting}
              >
                {resetForm.formState.isSubmitting ? 'Sending…' : 'Send Recovery Email'}
              </Button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-800/80 text-center text-xs text-slate-400">
            {mode === 'login' ? (
              <>
                New to TRACE?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setMode('signup');
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setMode('login');
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-medium cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </Surface>
      </div>
    </div>
  );
}
