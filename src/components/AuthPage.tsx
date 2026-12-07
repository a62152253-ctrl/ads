import { useEffect, useState } from 'react';
import { parseShareLinkFromLocation } from '../canvas/collaboration/ShareLinkManager';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import type { AuthMode } from '../types/auth';
import { AuthShowcase } from './AuthShowcase';
import { LoginForm } from './LoginForm';
import { RegisterForm } from './RegisterForm';

export function AuthPage() {
  const { enterGuestMode } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [sharedEmail, setSharedEmail] = useState('');
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [copiedPhpCmd, setCopiedPhpCmd] = useState(false);

  const shareInvite = typeof window !== 'undefined' ? parseShareLinkFromLocation() : null;

  useEffect(() => {
    const controller = new AbortController();
    authService
      .checkHealth(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setBackendStatus('online');
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) setBackendStatus('offline');
      });
    return () => controller.abort();
  }, []);

  const retryHealthCheck = () => {
    setBackendStatus('checking');
    authService
      .checkHealth()
      .then(() => setBackendStatus('online'))
      .catch(() => setBackendStatus('offline'));
  };

  const handleCopyPhpCommand = async () => {
    try {
      await navigator.clipboard?.writeText('php -S 127.0.0.1:8095 router.php');
      setCopiedPhpCmd(true);
      window.setTimeout(() => setCopiedPhpCmd(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080910] px-4 py-10 text-slate-100">
      {/* Subtle architectural grid & aurora backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/4 h-[34rem] w-[34rem] -translate-x-1/2 rounded-full bg-indigo-600/20 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 right-1/5 h-[28rem] w-[28rem] rounded-full bg-emerald-500/10 blur-[120px]"
      />

      <div className="relative z-10 grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Left Interactive Studio Showcase */}
        <AuthShowcase />

        {/* Right Auth Card */}
        <section className="relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-[#10121e]/92 p-6 shadow-2xl shadow-black/60 backdrop-blur-2xl sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent"
          />

          <header className="mb-5 text-center">
            <div className="mb-2 flex flex-col items-center lg:hidden">
              <div
                className="bg-gradient-to-r from-white to-indigo-300 bg-clip-text text-4xl font-bold tracking-wide text-transparent"
                style={{ fontFamily: '"Caveat", cursive' }}
              >
                ExcaliCanvas
              </div>
              <div className="mt-1.5 flex flex-wrap justify-center gap-1.5 text-[10px] font-semibold text-indigo-300">
                <span className="rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5">
                  AI 16-Stage
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-slate-300">
                  555+ Smart Bloków
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-slate-300">
                  WAL + SQLite
                </span>
              </div>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {mode === 'login' ? 'Witaj z powrotem' : 'Rozpocznij za darmo'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              {mode === 'login'
                ? 'Zaloguj się, aby otworzyć swoje tablice i studio AI.'
                : 'Utwórz konto, aby zapisywać tablice i korzystać z chmury.'}
            </p>
          </header>

          {shareInvite && (
            <div className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
              <span className="font-semibold">🔗 Zaproszenie do pokoju współpracy</span>
              <p className="mt-0.5 text-[11px] text-emerald-200/80">
                Zaloguj się lub otwórz Tryb Lokalny poniżej, aby natychmiast dołączyć do zaszyfrowanej tablicy ({shareInvite.roomId}).
              </p>
            </div>
          )}

          {backendStatus === 'offline' && (
            <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">⚠ Backend PHP/SQLite nie odpowiada</span>
                <button
                  type="button"
                  onClick={retryHealthCheck}
                  className="rounded-md border border-amber-400/30 px-2 py-0.5 text-[10px] font-semibold hover:bg-amber-400/15"
                >
                  Sprawdź ponownie
                </button>
              </div>
              <p className="mt-1 text-[11px] text-amber-100/80">
                Możesz od razu użyć <strong>Trybu Lokalnego</strong> poniżej lub uruchomić serwer:
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-black/40 px-2.5 py-1 font-mono text-[10px] text-amber-100">
                <span className="truncate">php -S 127.0.0.1:8095 router.php</span>
                <button
                  type="button"
                  onClick={() => void handleCopyPhpCommand()}
                  className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[10px] hover:bg-white/20"
                >
                  {copiedPhpCmd ? 'Skopiowano' : 'Kopiuj'}
                </button>
              </div>
            </div>
          )}

          <div
            role="tablist"
            aria-label="Tryb autoryzacji"
            className="mb-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/10 bg-[#080910]/80 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => setMode('login')}
              className={[
                'rounded-xl py-2 text-sm font-semibold transition-all',
                mode === 'login'
                  ? 'bg-gradient-to-r from-[#6965db] to-indigo-500 text-white shadow-md shadow-indigo-500/25'
                  : 'text-slate-400 hover:text-slate-200',
              ].join(' ')}
            >
              Logowanie
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => setMode('register')}
              className={[
                'rounded-xl py-2 text-sm font-semibold transition-all',
                mode === 'register'
                  ? 'bg-gradient-to-r from-[#6965db] to-indigo-500 text-white shadow-md shadow-indigo-500/25'
                  : 'text-slate-400 hover:text-slate-200',
              ].join(' ')}
            >
              Rejestracja
            </button>
          </div>

          {mode === 'login' ? (
            <LoginForm
              onSwitchToRegister={() => setMode('register')}
              sharedEmail={sharedEmail}
              onEmailChange={setSharedEmail}
            />
          ) : (
            <RegisterForm
              onSwitchToLogin={() => setMode('login')}
              sharedEmail={sharedEmail}
              onEmailChange={setSharedEmail}
            />
          )}

          <div className="mt-5 border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={enterGuestMode}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-slate-200 transition-all hover:border-indigo-400/45 hover:bg-indigo-500/10 hover:text-white"
            >
              <span aria-hidden="true">⚡</span>
              <span>Kontynuuj bez logowania (Lokalne Studio)</span>
            </button>
            <p className="mt-2 text-center text-[10.5px] text-slate-500">
              Lokalne tablice i szkice WAL zapisują się bezpiecznie w pamięci Twojej przeglądarki.
            </p>
          </div>

          <footer className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-slate-500">
            <span>ExcaliCanvas Studio 2.0</span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={[
                  'h-1.5 w-1.5 rounded-full',
                  backendStatus === 'online'
                    ? 'bg-emerald-400'
                    : backendStatus === 'offline'
                      ? 'bg-amber-400'
                      : 'animate-pulse bg-slate-400',
                ].join(' ')}
              />
              {backendStatus === 'online'
                ? 'SQLite API online'
                : backendStatus === 'offline'
                  ? 'API offline'
                  : 'Łączenie z API...'}
            </span>
          </footer>
        </section>
      </div>
    </main>
  );
}
