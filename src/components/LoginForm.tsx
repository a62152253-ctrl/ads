import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuthApiError, rememberedEmailStorage } from '../services/authService';
import type { LoginPayload, ValidationErrors } from '../types/auth';
import { hasValidationErrors, validateLogin } from '../utils/validation';
import { FormField } from './FormField';

interface LoginFormProps {
  onSwitchToRegister: () => void;
  sharedEmail?: string;
  onEmailChange?: (email: string) => void;
}

const MailIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);

const LockIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

export function LoginForm({
  onSwitchToRegister,
  sharedEmail,
  onEmailChange,
}: LoginFormProps) {
  const { login } = useAuth();
  const [lastSavedEmail] = useState(() => rememberedEmailStorage.getLastEmail());
  const [values, setValues] = useState<LoginPayload>(() => ({
    email: sharedEmail || rememberedEmailStorage.getLastEmail(),
    password: '',
    rememberMe: true,
  }));
  const [errors, setErrors] = useState<ValidationErrors<LoginPayload>>({});
  const [touched, setTouched] = useState<
    Partial<Record<keyof LoginPayload, boolean>>
  >({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [retrySecondsLeft, setRetrySecondsLeft] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (sharedEmail !== undefined && sharedEmail !== values.email) {
      setValues((prev) => ({ ...prev, email: sharedEmail }));
    }
    // Sync only when external sharedEmail updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedEmail]);

  useEffect(() => {
    if (retrySecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setRetrySecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retrySecondsLeft]);

  const updateField = <K extends keyof LoginPayload>(
    field: K,
    value: LoginPayload[K],
  ) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    setApiError(null);
    if (field === 'email' && typeof value === 'string') {
      onEmailChange?.(value);
    }

    if (touched[field]) {
      const nextErrors = validateLogin(nextValues);
      setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
    }
  };

  const handleBlur = (field: keyof LoginPayload) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const nextErrors = validateLogin(values);
    setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (retrySecondsLeft > 0) return;

    setApiError(null);
    setTouched({ email: true, password: true });

    const validationErrors = validateLogin(values);
    setErrors(validationErrors);
    if (hasValidationErrors(validationErrors)) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login(values);
    } catch (error) {
      if (error instanceof AuthApiError) {
        setApiError(error.message);
        if (error.fieldErrors) {
          setErrors((prev) => ({ ...prev, ...error.fieldErrors }));
        }
        if (error.status === 429 && error.retryAfterSeconds) {
          setRetrySecondsLeft(error.retryAfterSeconds);
        }
      } else {
        setApiError('Wystąpił nieoczekiwany błąd podczas logowania.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCountdown = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return mins > 0
      ? `${mins}m ${String(rem).padStart(2, '0')}s`
      : `${rem}s`;
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {apiError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300"
        >
          <p>{apiError}</p>
          {retrySecondsLeft > 0 && (
            <p className="mt-1 font-mono text-xs text-rose-200">
              Odblokowanie za: {formatCountdown(retrySecondsLeft)}
            </p>
          )}
        </div>
      )}

      <FormField
        id="login-email"
        label="Adres e-mail"
        type="email"
        autoComplete="email"
        placeholder="jan.kowalski@example.com"
        leftIcon={MailIcon}
        labelAction={
          lastSavedEmail && values.email !== lastSavedEmail ? (
            <button
              type="button"
              onClick={() => updateField('email', lastSavedEmail)}
              className="rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-300 transition hover:bg-indigo-500/20"
            >
              Użyj: {lastSavedEmail}
            </button>
          ) : undefined
        }
        value={values.email}
        onChange={(e) => updateField('email', e.target.value)}
        onBlur={() => handleBlur('email')}
        error={errors.email}
        disabled={isSubmitting}
      />

      <FormField
        id="login-password"
        label="Hasło"
        isPassword
        autoComplete="current-password"
        placeholder="••••••••"
        leftIcon={LockIcon}
        value={values.password}
        onChange={(e) => updateField('password', e.target.value)}
        onBlur={() => handleBlur('password')}
        error={errors.password}
        disabled={isSubmitting}
      />

      <div className="flex items-center justify-between pt-0.5">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-300 select-none">
          <input
            type="checkbox"
            checked={Boolean(values.rememberMe)}
            onChange={(e) => updateField('rememberMe', e.target.checked)}
            disabled={isSubmitting}
            className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500/40"
          />
          <span>Zapamiętaj mnie (7 dni)</span>
        </label>
        <span className="text-[11px] text-slate-500">Sesja SQLite</span>
      </div>

      <button
        type="submit"
        disabled={isSubmitting || retrySecondsLeft > 0}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-[#6965db] to-violet-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all hover:brightness-110 focus:outline-none focus:ring-4 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting && (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
          />
        )}
        {retrySecondsLeft > 0
          ? `Odczekaj ${formatCountdown(retrySecondsLeft)}`
          : isSubmitting
            ? 'Logowanie...'
            : 'Zaloguj się'}
      </button>

      <p className="pt-1 text-center text-sm text-slate-400">
        Nie masz jeszcze konta?{' '}
        <button
          type="button"
          onClick={onSwitchToRegister}
          className="font-medium text-indigo-400 transition-colors hover:text-indigo-300"
        >
          Zarejestruj się
        </button>
      </p>
    </form>
  );
}
