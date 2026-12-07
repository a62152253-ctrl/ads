import { useEffect, useState } from 'react';
import { AuthPage } from './components/AuthPage';
import { HomePage } from './components/HomePage';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';

function AppRouter() {
  const { hasWorkspaceAccess, isInitializing } = useAuth();
  const [pkcePopupPending, setPkcePopupPending] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.has('code') && params.get('openrouter_pkce') === '1';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has('code')) return;
    let cancelled = false;
    void import('./canvas/ai/openAiCompatByokClient')
      .then(({ completeOpenRouterPkceCallbackFromUrl }) => completeOpenRouterPkceCallbackFromUrl())
      .then((res) => {
        if (!cancelled && res.handled && !res.isPopup) {
          setPkcePopupPending(false);
        }
      })
      .catch(() => {
        if (!cancelled) setPkcePopupPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isInitializing || pkcePopupPending) return;

    const targetPath = hasWorkspaceAccess ? '/home' : '/';
    if (window.location.pathname !== targetPath) {
      const nextUrl = `${targetPath}${window.location.search}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
    }
  }, [hasWorkspaceAccess, isInitializing, pkcePopupPending]);

  if (pkcePopupPending) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080910] px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#10121e]/90 px-5 py-4 text-sm text-slate-300 shadow-xl">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-400/30 border-t-indigo-400" />
          Kończenie połączenia z OpenRouter...
        </div>
      </main>
    );
  }

  if (isInitializing) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080910] px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#10121e]/90 px-5 py-4 text-sm text-slate-300 shadow-xl">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-400/30 border-t-indigo-400" />
          Sprawdzanie sesji...
        </div>
      </main>
    );
  }

  return hasWorkspaceAccess ? <HomePage /> : <AuthPage />;
}

export function App() {
  return (
    <ErrorBoundary title="Błąd aplikacji Excali Studio">
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
