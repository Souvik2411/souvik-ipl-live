import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { checkPassword, loginSchema, registerSchema } from '@ipl/shared';
import { AuthLayout, Field, inputClass } from '../components/AuthLayout';
import { ApiRequestError } from '../lib/api';
import { useAdminLogin, useLogin, useRegister } from '../lib/queries';

type Mode = 'login' | 'register' | 'admin';

const COPY: Record<Mode, { title: string; subtitle: string; cta: string; busy: string }> = {
  login: { title: 'Welcome back', subtitle: 'Log in to catch up on your teams.', cta: 'Log in', busy: 'Logging in…' },
  register: { title: 'Create your account', subtitle: 'Pick a username to start following teams.', cta: 'Create account', busy: 'Creating account…' },
  admin: { title: 'Admin sign in', subtitle: 'Manage teams and the live match.', cta: 'Sign in', busy: 'Signing in…' },
};

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid: boolean;
  describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className={`${inputClass} pr-11`}
        required
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-ink-3 hover:text-ink"
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
          <circle cx="12" cy="12" r="3" />
          {show && <path d="M3 3l18 18" />}
        </svg>
      </button>
    </div>
  );
}

export function AuthPage({ mode }: { mode: Mode }) {
  const navigate = useNavigate();
  const login = useLogin();
  const register = useRegister();
  const adminLogin = useAdminLogin();
  const mutation = mode === 'register' ? register : mode === 'admin' ? adminLogin : login;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ username?: string; password?: string; form?: string }>({});
  const [touchedPassword, setTouchedPassword] = useState(false);

  const checks = checkPassword(password, username);
  const copy = COPY[mode];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Same Zod schema as the server: instant feedback, and the server still enforces it.
    const parsed = (mode === 'register' ? registerSchema : loginSchema).safeParse({ username, password });
    if (!parsed.success) {
      const fieldErrors: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as 'username' | 'password';
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      setTouchedPassword(true);
      return;
    }
    setErrors({});
    try {
      await mutation.mutateAsync(parsed.data);
      navigate(mode === 'admin' ? '/admin' : '/', { replace: true });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'USERNAME_TAKEN') setErrors({ username: err.message });
        else if (err.fields) setErrors({ username: err.fields.username?.[0], password: err.fields.password?.[0] });
        else setErrors({ form: err.message });
      } else {
        setErrors({ form: 'Something went wrong. Please try again.' });
      }
    }
  }

  return (
    <AuthLayout eyebrow={mode === 'admin' ? 'Admin' : undefined}>
      <div className="w-full max-w-sm">
        <h2 className="text-2xl font-black">{copy.title}</h2>
        <p className="mt-1 text-sm text-ink-3">{copy.subtitle}</p>

        {mode !== 'admin' && (
          <nav className="mt-6 grid grid-cols-2 rounded-lg bg-canvas p-1 text-sm" aria-label="Log in or register">
            <Link
              to="/login"
              replace
              aria-current={mode === 'login' ? 'page' : undefined}
              className={`rounded-md py-2 text-center font-bold ${mode === 'login' ? 'bg-brand text-white shadow-sm' : 'text-ink-2 hover:text-ink'}`}
            >
              Log in
            </Link>
            <Link
              to="/register"
              replace
              aria-current={mode === 'register' ? 'page' : undefined}
              className={`rounded-md py-2 text-center font-bold ${mode === 'register' ? 'bg-brand text-white shadow-sm' : 'text-ink-2 hover:text-ink'}`}
            >
              Register
            </Link>
          </nav>
        )}

        <form onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          {errors.form && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {errors.form}
            </p>
          )}

          <Field label="Username" id="username" error={errors.username}>
            <input
              id="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? 'username-error' : undefined}
              className={inputClass}
              required
              autoFocus
            />
          </Field>

          <Field label="Password" id="password" error={mode === 'register' ? undefined : errors.password}>
            <PasswordInput
              id="password"
              value={password}
              onChange={(v) => {
                setPassword(v);
                setTouchedPassword(true);
              }}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              invalid={!!errors.password}
              describedBy={mode === 'register' ? 'password-rules' : undefined}
            />
          </Field>

          {mode === 'register' && (
            <ul id="password-rules" className="space-y-1 text-sm" aria-label="Password requirements">
              {checks
                .filter((c) => c.id !== 'maxLength' || !c.ok)
                .map((c) => {
                  const state = !touchedPassword ? 'idle' : c.ok ? 'ok' : 'bad';
                  return (
                    <li key={c.id} className={`flex items-center gap-2 ${state === 'ok' ? 'text-won' : state === 'bad' ? 'text-red-700' : 'text-ink-3'}`}>
                      <span aria-hidden className="w-4 text-center font-black">
                        {state === 'ok' ? '✓' : state === 'bad' ? '✕' : '•'}
                      </span>
                      {c.label}
                      <span className="sr-only">{state === 'ok' ? '(met)' : '(not met)'}</span>
                    </li>
                  );
                })}
            </ul>
          )}

          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-brand-600 disabled:opacity-60"
          >
            {mutation.isPending ? copy.busy : copy.cta}
          </button>
        </form>

        {mode === 'admin' && (
          <p className="mt-8 text-sm text-ink-3">
            Not an admin?{' '}
            <Link to="/login" className="font-bold text-brand hover:underline">
              Go to the fan login
            </Link>
          </p>
        )}
      </div>
    </AuthLayout>
  );
}
