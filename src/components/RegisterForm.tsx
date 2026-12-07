import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { AuthApiError } from '../services/authService';
import type { RegisterFormValues, ValidationErrors } from '../types/auth';
import {
  generateStrongPassword,
  getPasswordRequirements,
  getPasswordStrength,
  hasValidationErrors,
  validateRegister,
} from '../utils/validation';
import { FormField } from './FormField';

interface RegisterFormProps {
  onSwitchToLogin: () => void;
  sharedEmail?: string;
  onEmailChange?: (email: string) => void;
}

const STRENGTH_COLORS: Record<number, string> = {
  0: 'bg-slate-800',
  1: 'bg-rose-500',
  2: 'bg-amber-500',
  3: 'bg-sky-500',
  4: 'bg-emerald-500',
};

const UserIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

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

export function RegisterForm({
  onSwitchToLogin,
  sharedEmail,
  onEmailChange,
}: RegisterFormProps) {
  const { register } = useAuth();
  const [values, setValues] = useState<RegisterFormValues>(() => ({
    name: '',
    email: sharedEmail ?? '',
    password: '',
    confirmPassword: '',
    acceptTerms: false,
  }));
  const [errors, setErrors] = useState<ValidationErrors<RegisterFormValues>>(
    {},
  );
  const [touched, setTouched] = useState<
    Partial<Record<keyof RegisterFormValues, boolean>>
  >({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedGenerated, setCopiedGenerated] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);

  useEffect(() => {
    if (sharedEmail !== undefined && sharedEmail !== values.email) {
      setValues((prev) => ({ ...prev, email: sharedEmail }));
    }
    // Sync only when external sharedEmail updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedEmail]);

  useEffect(() => {
    if (!termsModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTermsModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [termsModalOpen]);

  const strength = useMemo(
    () => getPasswordStrength(values.password),
    [values.password],
  );

  const requirements = useMemo(
    () => getPasswordRequirements(values.password),
    [values.password],
  );

  const updateField = <K extends keyof RegisterFormValues>(
    field: K,
    value: RegisterFormValues[K],
  ) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    setApiError(null);
    if (field === 'email' && typeof value === 'string') {
      onEmailChange?.(value);
    }

    if (touched[field]) {
      const nextErrors = validateRegister(nextValues);
      setErrors((prev) => ({
        ...prev,
        [field]: nextErrors[field],
        ...(field === 'password' && touched.confirmPassword
          ? { confirmPassword: nextErrors.confirmPassword }
          : {}),
      }));
    }
  };

  const handleGeneratePassword = async () => {
    const generated = generateStrongPassword(14);
    const nextValues = {
      ...values,
      password: generated,
      confirmPassword: generated,
    };
    setValues(nextValues);
    setApiError(null);
    const nextErrors = validateRegister(nextValues);
    setErrors((prev) => ({
      ...prev,
      password: nextErrors.password,
      confirmPassword: nextErrors.confirmPassword,
    }));

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(generated);
        setCopiedGenerated(true);
        window.setTimeout(() => setCopiedGenerated(false), 2200);
      }
    } catch {
      // Clipboard might be restricted; field is already populated
    }
  };

  const handleBlur = (field: keyof RegisterFormValues) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const nextErrors = validateRegister(values);
    setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApiError(null);
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
      acceptTerms: true,
    });

    const validationErrors = validateRegister(values);
    setErrors(validationErrors);
    if (hasValidationErrors(validationErrors)) {
      return;
    }

    setIsSubmitting(true);
    try {
      await register({
        name: values.name,
        email: values.email,
        password: values.password,
      });
    } catch (error) {
      if (error instanceof AuthApiError) {
        setApiError(error.message);
        if (error.fieldErrors) {
          setErrors((prev) => ({ ...prev, ...error.fieldErrors }));
        }
      } else {
        setApiError('Wystąpił nieoczekiwany błąd podczas rejestracji.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {apiError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300"
          >
            {apiError}
          </div>
        )}

        <FormField
          id="register-name"
          label="Imię / nazwa użytkownika"
          type="text"
          autoComplete="name"
          placeholder="Jan Kowalski"
          leftIcon={UserIcon}
          value={values.name}
          onChange={(e) => updateField('name', e.target.value)}
          onBlur={() => handleBlur('name')}
          error={errors.name}
          disabled={isSubmitting}
        />

        <FormField
          id="register-email"
          label="Adres e-mail"
          type="email"
          autoComplete="email"
          placeholder="jan.kowalski@example.com"
          leftIcon={MailIcon}
          value={values.email}
          onChange={(e) => updateField('email', e.target.value)}
          onBlur={() => handleBlur('email')}
          error={errors.email}
          disabled={isSubmitting}
        />

        <div className="space-y-2">
          <FormField
            id="register-password"
            label="Hasło"
            isPassword
            autoComplete="new-password"
            placeholder="Min. 8 znaków, 1 wielka litera i 1 cyfra"
            leftIcon={LockIcon}
            labelAction={
              <button
                type="button"
                onClick={() => void handleGeneratePassword()}
                disabled={isSubmitting}
                className="rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-300 transition hover:bg-indigo-500/20 disabled:opacity-50"
              >
                {copiedGenerated ? '✓ Skopiowano silne hasło' : '⚡ Generuj silne hasło'}
              </button>
            }
            value={values.password}
            onChange={(e) => updateField('password', e.target.value)}
            onBlur={() => handleBlur('password')}
            error={errors.password}
            disabled={isSubmitting}
          />

          {values.password && (
            <div className="space-y-2 rounded-xl border border-white/[0.07] bg-[#080910]/60 p-2.5">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((level) => (
                  <div
                    key={level}
                    className={[
                      'h-1.5 rounded-full transition-colors',
                      strength.score >= level
                        ? STRENGTH_COLORS[strength.score]
                        : 'bg-slate-800',
                    ].join(' ')}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">
                  Siła hasła:{' '}
                  <span className="font-semibold text-slate-200">
                    {strength.label}
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[11px]">
                {requirements.map((req) => (
                  <div
                    key={req.id}
                    className={[
                      'flex items-center gap-1.5 transition-colors',
                      req.met ? 'text-emerald-300' : 'text-slate-500',
                    ].join(' ')}
                  >
                    <span aria-hidden="true">{req.met ? '✓' : '○'}</span>
                    <span className="truncate">{req.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <FormField
          id="register-confirm-password"
          label="Powtórz hasło"
          isPassword
          autoComplete="new-password"
          placeholder="Wpisz hasło ponownie"
          leftIcon={LockIcon}
          value={values.confirmPassword}
          onChange={(e) => updateField('confirmPassword', e.target.value)}
          onBlur={() => handleBlur('confirmPassword')}
          error={errors.confirmPassword}
          disabled={isSubmitting}
        />

        <div className="space-y-1">
          <label className="inline-flex cursor-pointer items-start gap-2.5 text-sm text-slate-300 select-none">
            <input
              type="checkbox"
              checked={values.acceptTerms}
              onChange={(e) => updateField('acceptTerms', e.target.checked)}
              onBlur={() => handleBlur('acceptTerms')}
              disabled={isSubmitting}
              className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500/40"
            />
            <span className="text-xs leading-relaxed text-slate-300">
              Akceptuję{' '}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setTermsModalOpen(true);
                }}
                className="font-semibold text-indigo-400 underline decoration-indigo-400/40 underline-offset-2 hover:text-indigo-300"
              >
                regulamin serwisu oraz politykę prywatności
              </button>
              .
            </span>
          </label>
          {errors.acceptTerms && (
            <p role="alert" className="text-xs text-rose-400">
              {errors.acceptTerms}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-[#6965db] to-violet-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all hover:brightness-110 focus:outline-none focus:ring-4 focus:ring-indigo-500/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting && (
            <span
              aria-hidden="true"
              className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
            />
          )}
          {isSubmitting ? 'Tworzenie konta...' : 'Utwórz konto'}
        </button>

        <p className="pt-1 text-center text-sm text-slate-400">
          Masz już konto?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="font-medium text-indigo-400 transition-colors hover:text-indigo-300"
          >
            Zaloguj się
          </button>
        </p>
      </form>

      {termsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setTermsModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="terms-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="animate-studio-pop relative w-full max-w-md rounded-2xl border border-white/10 bg-[#10121e] p-6 text-slate-200 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 id="terms-modal-title" className="text-base font-bold text-white">
                Regulamin i Prywatność Studio
              </h3>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs leading-relaxed text-slate-300">
              <p>
                <strong className="text-white">1. Dane i sesje:</strong> Konto zapisuje nazwę, e-mail oraz skrót hasła (bcrypt/Argon2) w lokalnej bazie SQLite. Tokeny autoryzacji są przechowywane wyłącznie w postaci skrótu SHA-256.
              </p>
              <p>
                <strong className="text-white">2. Tablice i WAL:</strong> Szkice zapisują się lokalnie w IndexedDB/WAL przeglądarki oraz — po zapisaniu — na Twoim koncie w bazie SQLite. Możesz w każdej chwili usunąć konto lub unieważnić aktywne sesje.
              </p>
              <p>
                <strong className="text-white">3. AI i klucze BYOK:</strong> Klucze API (Gemini, Groq, OpenRouter, Mistral, Cerebras, OpenAI, Claude, DeepSeek itd.) oraz ustawienia Ollama pozostają wyłącznie w pamięci Twojej przeglądarki i nie są wysyłane do serwera PHP.
              </p>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  updateField('acceptTerms', true);
                  setTermsModalOpen(false);
                }}
                className="rounded-xl bg-[#6965db] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5753d0]"
              >
                Akceptuję i zamknij
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
