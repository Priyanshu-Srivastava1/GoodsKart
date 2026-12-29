'use client';

import { adminLoginSchema, fieldErrors } from '@goodskart/validation';
import { ApiError } from '@goodskart/api-client';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/layout/Logo';
import { Button, Field } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { googleIdToken } from '@/lib/google';

/** The driver/supplier website. NEXT_PUBLIC_WEBSITE_URL on the live site; locally port 3000 on this same computer. */
function websiteUrl(): string {
  if (process.env.NEXT_PUBLIC_WEBSITE_URL) return process.env.NEXT_PUBLIC_WEBSITE_URL;
  if (typeof window === 'undefined') return 'http://localhost:3000';
  return `${window.location.protocol}//${window.location.hostname}:3000`;
}

/** Google's own four-colour "G", which its sign-in button rules ask for. */
function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export default function AdminLoginPage() {
  const router = useRouter();
  const { status, signIn } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string>();
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState<'password' | 'google'>();
  const [site, setSite] = useState('http://localhost:3000');
  useEffect(() => setSite(websiteUrl()), []);

  useEffect(() => {
    if (status === 'signedIn') router.replace('/overview');
  }, [status, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(undefined);
    const parsed = adminLoginSchema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setLoading('password');
    try {
      const session = await api.auth.adminLogin(parsed.data.email, parsed.data.password);
      signIn(session);
      router.replace('/overview');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(undefined);
    }
  };

  const google = async () => {
    setServerError(undefined);
    setErrors({});
    setLoading('google');
    try {
      const idToken = await googleIdToken();
      if (!idToken) return;
      signIn(await api.auth.adminGoogle(idToken));
      router.replace('/overview');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(undefined);
    }
  };

  return (
    <div className="grid min-h-screen bg-navy lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden px-14 py-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-40 top-1/3 size-[520px] rounded-full bg-primary/25 blur-3xl" aria-hidden />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'repeating-linear-gradient(135deg, #fff 0 1px, transparent 1px 56px)' }}
          aria-hidden
        />
        <Logo inverse />
        <span className="relative mt-16 inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-white/80">
          <span className="size-1.5 rounded-full bg-success" /> India&apos;s truck marketplace
        </span>
        <h1 className="relative mt-6 text-5xl font-extrabold leading-[1.05] tracking-tight xl:text-6xl">
          Every truck.
          <br />
          <span className="text-[#7EA2FF]">Every lane.</span>
        </h1>
        <p className="relative mt-5 max-w-md text-lg text-white/65">
          One console for bookings, drivers, suppliers and payouts, from Mumbai to Guwahati.
        </p>
        <p className="relative mt-auto flex items-center gap-2 text-sm text-white/50">
          <ShieldCheck className="size-4" /> Restricted to Apna Vahaan operations staff
        </p>
      </section>

      <section className="flex items-center justify-center bg-surface px-6 py-12 lg:rounded-l-[36px]">
        <div className="w-full max-w-[440px]">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          <div className="mb-8 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm">
            <p className="font-semibold text-ink">Driver or supplier? This is not your sign-in.</p>
            <p className="mt-1 text-muted">This page is only for Apna Vahaan staff. Drivers and suppliers sign in with their mobile number on the website.</p>
            <a href={site} className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white hover:opacity-90">
              Open the Apna Vahaan website <ArrowRight className="size-4" />
            </a>
          </div>
          <p className="eyebrow text-primary">Staff only</p>
          <h2 className="mt-2 text-4xl font-bold tracking-tight">Sign in to Admin</h2>
          <p className="mt-2 text-muted">Use your operations account to continue.</p>

          <form onSubmit={submit} className="mt-10 space-y-5" noValidate>
            <Field
              label="Work email"
              type="email"
              autoComplete="username"
              placeholder="you@goodskart.in"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={errors.email}
            />
            <div className="relative">
              <Field
                label="Password"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                error={errors.password}
                className="pr-12"
              />
              <button
                type="button"
                onClick={() => setShow((s) => !s)}
                className="absolute right-3 top-[38px] grid size-8 place-items-center rounded-lg text-subtle hover:text-ink"
                aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {serverError ? (
              <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
                {serverError}
              </p>
            ) : null}
            <Button type="submit" loading={loading === 'password'} disabled={!!loading} className="h-13 w-full text-[15px]">
              Sign in <ArrowRight className="size-4" />
            </Button>
          </form>
          <div className="my-6 flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
          </div>
          <Button variant="secondary" onClick={google} loading={loading === 'google'} disabled={!!loading} className="h-13 w-full text-[15px]">
            {loading === 'google' ? null : <GoogleLogo />}
            Continue with Google
          </Button>
          <p className="mt-8 text-center text-sm text-muted">Trouble signing in? Contact your operations lead.</p>
        </div>
      </section>
    </div>
  );
}
