import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AuthApiError, authService } from '../services/authService';
import type {
  AuthSessionInfo,
  ProfileFormValues,
  UpdateProfilePayload,
  User,
  ValidationErrors,
} from '../types/auth';
import {
  getPasswordStrength,
  hasValidationErrors,
  validateProfileUpdate,
} from '../utils/validation';
import { FormField } from './FormField';

interface HomeAccountModalProps {
  open: boolean;
  user: User;
  accessToken: string | null;
  cloudBoardCount: number;
  cloudElementCount: number;
  onClose: () => void;
  onUpdateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  onDeleteAccount: (currentPassword: string) => Promise<void>;
}

type AccountTab = 'profile' | 'sessions' | 'danger';

const STRENGTH_COLORS: Record<number, string> = {
  0: 'bg-slate-800',
  1: 'bg-rose-500',
  2: 'bg-amber-500',
  3: 'bg-sky-500',
  4: 'bg-emerald-500',
};

function formatDateTime(raw: string): string {
  if (!raw) return '—';
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HomeAccountModal({
  open,
  user,
  accessToken,
  cloudBoardCount,
  cloudElementCount,
  onClose,
  onUpdateProfile,
  onDeleteAccount,
}: HomeAccountModalProps) {
  const [tab, setTab] = useState<AccountTab>('profile');
  const [values, setValues] = useState<ProfileFormValues>({
    name: user.name,
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [fieldErrors, setFieldErrors] = useState<ValidationErrors<ProfileFormValues>>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [sessions, setSessions] = useState<AuthSessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [sessionsMsg, setSessionsMsg] = useState<string | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab('profile');
    setValues({
      name: user.name,
      currentPassword: '',
      newPassword: '',
      confirmNewPassword: '',
    });
    setFieldErrors({});
    setProfileError(null);
    setProfileSavedMsg(null);
    setSessionsMsg(null);
    setSessionsError(null);
    setDeletePassword('');
    setDeleteError(null);
  }, [open, user.name]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || tab !== 'sessions' || !accessToken) return;
    const controller = new AbortController();
    setLoadingSessions(true);
    setSessionsError(null);
    authService
      .listSessions(accessToken, controller.signal)
      .then((list) => setSessions(list))
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSessionsError(
          err instanceof Error ? err.message : 'Nie udało się pobrać listy sesji.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSessions(false);
      });
    return () => controller.abort();
  }, [open, tab, accessToken]);

  const strength = useMemo(
    () => getPasswordStrength(values.newPassword),
    [values.newPassword],
  );

  if (!open) return null;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSavedMsg(null);

    const validation = validateProfileUpdate(values);
    setFieldErrors(validation);
    if (hasValidationErrors(validation)) return;

    setIsSavingProfile(true);
    try {
      await onUpdateProfile({
        name: values.name.trim(),
        ...(values.newPassword
          ? {
              currentPassword: values.currentPassword,
              newPassword: values.newPassword,
            }
          : {}),
      });
      setValues((prev) => ({
        ...prev,
        currentPassword: '',
        newPassword: '',
        confirmNewPassword: '',
      }));
      setFieldErrors({});
      setProfileSavedMsg('Zapisano ustawienia konta.');
    } catch (err) {
      if (err instanceof AuthApiError) {
        setProfileError(err.message);
        if (err.fieldErrors) {
          setFieldErrors((prev) => ({ ...prev, ...err.fieldErrors }));
        }
      } else {
        setProfileError(
          err instanceof Error ? err.message : 'Nie udało się zapisać profilu.',
        );
      }
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogoutOthers = async () => {
    if (!accessToken) return;
    setRevokingOthers(true);
    setSessionsError(null);
    setSessionsMsg(null);
    try {
      const res = await authService.logoutOtherSessions(accessToken);
      const updated = await authService.listSessions(accessToken);
      setSessions(updated);
      setSessionsMsg(
        res.revokedCount > 0
          ? `Unieważniono inne sesje (${res.revokedCount}).`
          : 'Nie było innych aktywnych sesji.',
      );
    } catch (err) {
      setSessionsError(
        err instanceof Error ? err.message : 'Nie udało się unieważnić innych sesji.',
      );
    } finally {
      setRevokingOthers(false);
    }
  };

  const handleDelete = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (!deletePassword) {
      setDeleteError('Wpisz swoje obecne hasło, aby potwierdzić usunięcie konta.');
      return;
    }
    setIsDeletingAccount(true);
    try {
      await onDeleteAccount(deletePassword);
      onClose();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Nie udało się usunąć konta.',
      );
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-studio-pop relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#10121e] p-6 shadow-2xl"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent"
        />

        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-sm font-bold text-white shadow">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <h2 id="account-modal-title" className="text-base font-bold text-white">
                Ustawienia konta
              </h2>
              <p className="text-xs text-slate-400">
                {user.email} · {cloudBoardCount} tablic · {cloudElementCount} el.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij ustawienia konta"
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Sekcje ustawień konta"
          className="mb-5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#080910]/85 p-1 text-xs"
        >
          {(
            [
              { id: 'profile', label: 'Profil i hasło' },
              { id: 'sessions', label: 'Aktywne sesje' },
              { id: 'danger', label: 'Konto i dane' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={[
                'rounded-lg py-1.5 font-semibold transition-all',
                tab === item.id
                  ? 'bg-[#6965db] text-white shadow'
                  : 'text-slate-400 hover:text-slate-200',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'profile' && (
          <form onSubmit={(e) => void handleSaveProfile(e)} noValidate className="space-y-3.5 text-sm">
            <FormField
              id="profile-name"
              label="Nazwa użytkownika"
              type="text"
              value={values.name}
              onChange={(e) => {
                setValues((prev) => ({ ...prev, name: e.target.value }));
                setProfileSavedMsg(null);
              }}
              error={fieldErrors.name}
              disabled={isSavingProfile}
            />

            <div className="border-t border-white/[0.08] pt-3">
              <p className="mb-2.5 text-xs font-semibold text-slate-400">
                Zmiana hasła (opcjonalnie)
              </p>
              <div className="space-y-3">
                <FormField
                  id="profile-current-password"
                  label="Obecne hasło"
                  isPassword
                  autoComplete="current-password"
                  placeholder="Wpisz obecne hasło"
                  value={values.currentPassword}
                  onChange={(e) =>
                    setValues((prev) => ({ ...prev, currentPassword: e.target.value }))
                  }
                  error={fieldErrors.currentPassword}
                  disabled={isSavingProfile}
                />

                <div className="space-y-2">
                  <FormField
                    id="profile-new-password"
                    label="Nowe hasło"
                    isPassword
                    autoComplete="new-password"
                    placeholder="Min. 8 znaków, 1 wielka litera, 1 cyfra"
                    value={values.newPassword}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, newPassword: e.target.value }))
                    }
                    error={fieldErrors.newPassword}
                    disabled={isSavingProfile}
                  />
                  {values.newPassword && (
                    <div className="space-y-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((lvl) => (
                          <div
                            key={lvl}
                            className={[
                              'h-1.5 rounded-full transition-colors',
                              strength.score >= lvl
                                ? STRENGTH_COLORS[strength.score]
                                : 'bg-slate-800',
                            ].join(' ')}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Siła nowego hasła:{' '}
                        <span className="font-semibold text-slate-200">
                          {strength.label}
                        </span>
                      </p>
                    </div>
                  )}
                </div>

                {values.newPassword && (
                  <FormField
                    id="profile-confirm-new-password"
                    label="Powtórz nowe hasło"
                    isPassword
                    autoComplete="new-password"
                    placeholder="Wpisz nowe hasło ponownie"
                    value={values.confirmNewPassword}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        confirmNewPassword: e.target.value,
                      }))
                    }
                    error={fieldErrors.confirmNewPassword}
                    disabled={isSavingProfile}
                  />
                )}
              </div>
            </div>

            {profileError && (
              <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {profileError}
              </p>
            )}
            {profileSavedMsg && (
              <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {profileSavedMsg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
              >
                Zamknij
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="rounded-xl bg-[#6965db] px-4 py-2 text-xs font-semibold text-white hover:bg-[#5753d0] disabled:opacity-60"
              >
                {isSavingProfile ? 'Zapisywanie...' : 'Zapisz zmiany'}
              </button>
            </div>
          </form>
        )}

        {tab === 'sessions' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                Aktywne tokeny dostępu powiązane z Twoim kontem SQLite.
              </p>
              <button
                type="button"
                onClick={() => void handleLogoutOthers()}
                disabled={revokingOthers || sessions.length <= 1}
                className="shrink-0 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-45"
              >
                {revokingOthers ? 'Wylogowywanie...' : 'Wyloguj inne urządzenia'}
              </button>
            </div>

            {sessionsError && (
              <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {sessionsError}
              </p>
            )}
            {sessionsMsg && (
              <p className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {sessionsMsg}
              </p>
            )}

            {loadingSessions ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#080910]/60 p-6 text-center text-xs text-slate-400">
                Ładowanie sesji...
              </div>
            ) : sessions.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#080910]/60 p-6 text-center text-xs text-slate-400">
                Brak aktywnych sesji.
              </div>
            ) : (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#080910]/70 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <span>Sesja #{s.id}</span>
                        {s.isCurrent && (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            Bieżąca
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Utworzono: {formatDateTime(s.createdAt)}
                      </p>
                    </div>
                    <div className="text-right text-[11px] text-slate-400">
                      <div>Wygasa</div>
                      <div className="font-mono text-[10.5px] text-slate-300">
                        {formatDateTime(s.expiresAt)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'danger' && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-white/[0.08] bg-[#080910]/70 p-4 text-slate-300">
              <div className="font-semibold text-white">Informacje o koncie</div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                <div>Utworzono: {formatDateTime(user.createdAt ?? '')}</div>
                <div>Rola: {user.role || 'user'}</div>
                <div>Tablice w chmurze: {cloudBoardCount}</div>
                <div>Łącznie elementów: {cloudElementCount}</div>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleDelete(e)}
              className="space-y-3 rounded-2xl border border-rose-500/35 bg-rose-500/5 p-4"
            >
              <div>
                <h3 className="text-sm font-bold text-rose-300">Usunięcie konta</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-rose-200/80">
                  Ta operacja trwale usunie Twoje konto, wszystkie aktywne sesje oraz wszystkie tablice zapisane w bazie SQLite.
                </p>
              </div>
              <FormField
                id="delete-account-password"
                label="Potwierdź obecnym hasłem"
                isPassword
                placeholder="Wpisz hasło"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                error={deleteError ?? undefined}
                disabled={isDeletingAccount}
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={isDeletingAccount}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-60"
                >
                  {isDeletingAccount ? 'Usuwanie konta...' : 'Trwale usuń konto'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
