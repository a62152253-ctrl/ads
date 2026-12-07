import { useEffect, useMemo, useState } from 'react';
import {
  AI_CATEGORY_LABELS,
  AI_PROVIDER_DIRECTORY,
  COMPAT_PROVIDER_CONFIGS,
  CURATED_GEMINI_MODELS,
  CURATED_GROQ_MODELS,
  OLLAMA_LIGHTEST_FALLBACK_NAME,
  clearCompatApiKey,
  clearGeminiApiKey,
  clearGroqApiKey,
  ensurePuterSdkLoaded,
  formatAiProviderDisplayLabel,
  getAiProviderPreference,
  getCachedLiveCompatModels,
  getCachedLiveGeminiModels,
  getCachedLiveGroqModels,
  getCompatApiKey,
  getCompatCustomBaseUrl,
  getCompatModelId,
  getGeminiApiKey,
  getGeminiModelId,
  getGroqApiKey,
  getGroqModelId,
  getOllamaBaseUrlPreference,
  getOllamaModelId,
  isCompatConfigured,
  isCompatPersistedLocally,
  isCompatProviderId,
  isGeminiConfigured,
  isGeminiPersistedLocally,
  isGroqConfigured,
  isGroqPersistedLocally,
  isPuterAvailable,
  isPuterSignedIn,
  isSpecificProviderConfigured,
  maskCompatApiKey,
  maskGeminiKey,
  maskGroqKey,
  probeLocalOllamaHealth,
  setAiProviderPreference,
  setCompatApiKey,
  setCompatCustomBaseUrl,
  setCompatModelId,
  setGeminiApiKey,
  setGeminiModelId,
  setGroqApiKey,
  setGroqModelId,
  setOllamaBaseUrlPreference,
  setOllamaModelId,
  startOpenRouterPkceLogin,
  testCompatProviderConnection,
  testGeminiConnection,
  testGroqConnection,
  type AiCategoryId,
  type AiProviderId,
  type OllamaHealthStatus,
} from '../canvas/ai/puterAiClient';

interface HomeAiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

interface ProviderModelItem {
  id: string;
  label: string;
  hint: string;
}

export function HomeAiSettingsModal({
  open,
  onClose,
  onUpdated,
}: HomeAiSettingsModalProps) {
  const [provider, setProvider] = useState<AiProviderId>(() => getAiProviderPreference());
  const [activeCategory, setActiveCategory] = useState<AiCategoryId>(() => {
    const cur = getAiProviderPreference();
    return AI_PROVIDER_DIRECTORY.find((p) => p.id === cur)?.category ?? 'free';
  });
  const [searchQuery, setSearchQuery] = useState('');

  // Unified BYOK input & status state for whichever non-puter/non-ollama provider is selected
  const [keyInput, setKeyInput] = useState('');
  const [persistLocal, setPersistLocal] = useState(false);
  const [selectedModel, setSelectedModel] = useState('');
  const [customBaseUrl, setCustomBaseUrl] = useState(() => getCompatCustomBaseUrl());
  const [modelsVersion, setModelsVersion] = useState(0);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  // Ollama state
  const [ollamaUrl, setOllamaUrl] = useState(() => getOllamaBaseUrlPreference());
  const [ollamaModel, setOllamaModel] = useState(() => getOllamaModelId() ?? '');
  const [ollamaHealth, setOllamaHealth] = useState<OllamaHealthStatus | null>(null);
  const [probingOllama, setProbingOllama] = useState(false);

  // Puter state
  const [puterStatus, setPuterStatus] = useState<'ready' | 'signed_in' | 'loading' | 'unavailable'>('loading');

  const syncFormForProvider = (target: AiProviderId) => {
    setKeyInput('');
    setStatusMessage(null);
    if (target === 'gemini') {
      setPersistLocal(isGeminiPersistedLocally());
      setSelectedModel(getGeminiModelId());
    } else if (target === 'groq') {
      setPersistLocal(isGroqPersistedLocally());
      setSelectedModel(getGroqModelId());
    } else if (isCompatProviderId(target)) {
      setPersistLocal(isCompatPersistedLocally(target));
      setSelectedModel(getCompatModelId(target));
      if (target === 'custom') {
        setCustomBaseUrl(getCompatCustomBaseUrl());
      }
    } else if (target === 'ollama') {
      setOllamaUrl(getOllamaBaseUrlPreference());
      setOllamaModel(getOllamaModelId() ?? '');
    }
  };

  useEffect(() => {
    if (!open) return;
    const cur = getAiProviderPreference();
    setProvider(cur);
    setActiveCategory(AI_PROVIDER_DIRECTORY.find((p) => p.id === cur)?.category ?? 'free');
    setSearchQuery('');
    syncFormForProvider(cur);

    if (isPuterAvailable()) {
      setPuterStatus(isPuterSignedIn() ? 'signed_in' : 'ready');
    } else {
      setPuterStatus('loading');
      void ensurePuterSdkLoaded(5000)
        .then(() => setPuterStatus(isPuterSignedIn() ? 'signed_in' : 'ready'))
        .catch(() => setPuterStatus('unavailable'));
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const visibleProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return AI_PROVIDER_DIRECTORY.filter(
        (p) =>
          p.label.toLowerCase().includes(q) ||
          p.shortLabel.toLowerCase().includes(q) ||
          p.freeBadge.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q),
      );
    }
    return AI_PROVIDER_DIRECTORY.filter((p) => p.category === activeCategory);
  }, [activeCategory, searchQuery]);

  const activeMeta = useMemo(
    () => AI_PROVIDER_DIRECTORY.find((p) => p.id === provider) ?? AI_PROVIDER_DIRECTORY[0],
    [provider],
  );

  const activeModelsList = useMemo<ProviderModelItem[]>(() => {
    void modelsVersion;
    if (provider === 'gemini') {
      const live = getCachedLiveGeminiModels();
      const src = live.length > 0 ? live : [...CURATED_GEMINI_MODELS];
      return src.map((m) => ({ id: m.id, label: m.label, hint: m.tag }));
    }
    if (provider === 'groq') {
      const live = getCachedLiveGroqModels();
      const src = live.length > 0 ? live : CURATED_GROQ_MODELS;
      return src.map((m) => ({ id: m.id, label: m.label, hint: m.speedHint }));
    }
    if (isCompatProviderId(provider)) {
      return getCachedLiveCompatModels(provider).map((m) => ({
        id: m.id,
        label: m.label,
        hint: m.tag,
      }));
    }
    return [];
  }, [provider, modelsVersion]);

  if (!open) return null;

  const selectProvider = (next: AiProviderId) => {
    setProvider(next);
    setAiProviderPreference(next);
    const meta = AI_PROVIDER_DIRECTORY.find((p) => p.id === next);
    if (meta) setActiveCategory(meta.category);
    syncFormForProvider(next);
    onUpdated();
  };

  const getActiveConfiguredState = (): {
    configured: boolean;
    masked: string;
    keyHint: string;
    signupUrl?: string;
    signupLabel?: string;
    allowEmptyKey?: boolean;
  } => {
    if (provider === 'gemini') {
      const k = getGeminiApiKey();
      return {
        configured: isGeminiConfigured(),
        masked: k ? maskGeminiKey(k) : '',
        keyHint: 'AIza...',
        signupUrl: 'https://aistudio.google.com/apikey',
        signupLabel: 'aistudio.google.com',
      };
    }
    if (provider === 'groq') {
      const k = getGroqApiKey();
      return {
        configured: isGroqConfigured(),
        masked: k ? maskGroqKey(k) : '',
        keyHint: 'gsk_...',
        signupUrl: 'https://console.groq.com/keys',
        signupLabel: 'console.groq.com',
      };
    }
    if (isCompatProviderId(provider)) {
      const cfg = COMPAT_PROVIDER_CONFIGS[provider];
      return {
        configured: isCompatConfigured(provider),
        masked: getCompatApiKey(provider) ? maskCompatApiKey(provider) : '',
        keyHint: cfg.keyPrefixHint,
        signupUrl: cfg.signupUrl,
        signupLabel: cfg.signupLabel,
        allowEmptyKey: cfg.allowEmptyKey,
      };
    }
    return { configured: true, masked: '', keyHint: '' };
  };

  const handleModelChange = (nextModel: string) => {
    setSelectedModel(nextModel);
    if (provider === 'gemini') setGeminiModelId(nextModel);
    else if (provider === 'groq') setGroqModelId(nextModel);
    else if (isCompatProviderId(provider)) setCompatModelId(provider, nextModel);
    onUpdated();
  };

  const handleOpenRouterOAuthConnect = async () => {
    setTesting(true);
    setStatusMessage(null);
    try {
      await startOpenRouterPkceLogin({
        persistLocal,
        onCancel: () => {
          setTesting(false);
        },
        onSuccess: async (key) => {
          setTesting(true);
          try {
            const check = await testCompatProviderConnection('openrouter', key);
            setAiProviderPreference('openrouter');
            const modelChoice =
              check.models.some((m) => m.id === 'openrouter/free')
                ? 'openrouter/free'
                : check.sampleModel ?? check.models[0]?.id ?? 'openrouter/free';
            setSelectedModel(modelChoice);
            setCompatModelId('openrouter', modelChoice);
            setKeyInput('');
            setModelsVersion((v) => v + 1);
            setStatusMessage({
              ok: true,
              text: check.ok
                ? `Połączono przez OAuth z OpenRouter (${check.modelCount} modeli · wybrano ${modelChoice}).`
                : 'Połączono z OpenRouter przez OAuth (Google / konto).',
            });
            onUpdated();
          } finally {
            setTesting(false);
          }
        },
        onError: (msg) => {
          setStatusMessage({ ok: false, text: msg });
          setTesting(false);
        },
      });
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Nie udało się otworzyć logowania OpenRouter.',
      });
      setTesting(false);
    }
  };

  const handlePersistToggle = (persist: boolean) => {
    setPersistLocal(persist);
    if (provider === 'gemini') {
      const k = getGeminiApiKey();
      if (k) setGeminiApiKey(k, persist);
    } else if (provider === 'groq') {
      const k = getGroqApiKey();
      if (k) setGroqApiKey(k, persist);
    } else if (isCompatProviderId(provider)) {
      const k = getCompatApiKey(provider);
      if (k) setCompatApiKey(provider, k, persist);
    }
  };

  const handleClearKey = () => {
    if (provider === 'gemini') clearGeminiApiKey();
    else if (provider === 'groq') clearGroqApiKey();
    else if (isCompatProviderId(provider)) clearCompatApiKey(provider);
    setKeyInput('');
    setStatusMessage({ ok: true, text: `Usunięto klucz dla ${activeMeta.label}.` });
    setModelsVersion((v) => v + 1);
    onUpdated();
  };

  const handleSaveAndTestByok = async () => {
    if (provider === 'custom') {
      setCompatCustomBaseUrl(customBaseUrl);
    }

    const activeState = getActiveConfiguredState();
    const typedKey = keyInput.trim();
    const existingKey =
      provider === 'gemini'
        ? getGeminiApiKey()
        : provider === 'groq'
          ? getGroqApiKey() ?? ''
          : isCompatProviderId(provider)
            ? getCompatApiKey(provider)
            : '';
    const keyToUse = typedKey || existingKey;

    if (!activeState.allowEmptyKey && !keyToUse) {
      setStatusMessage({
        ok: false,
        text: `Wpisz klucz API (${activeState.keyHint}).`,
      });
      return;
    }

    if (typedKey) {
      if (provider === 'gemini') setGeminiApiKey(typedKey, persistLocal);
      else if (provider === 'groq') setGroqApiKey(typedKey, persistLocal);
      else if (isCompatProviderId(provider)) setCompatApiKey(provider, typedKey, persistLocal);
    }

    setTesting(true);
    setStatusMessage(null);
    try {
      if (provider === 'gemini') {
        const res = await testGeminiConnection(keyToUse);
        if (!res.ok) {
          setStatusMessage({ ok: false, text: res.error || 'Błąd połączenia z Gemini.' });
          return;
        }
        const kept = res.models.some((m) => m.id === selectedModel)
          ? selectedModel
          : res.sampleModel ?? res.models[0]?.id ?? 'gemini-2.5-flash';
        setSelectedModel(kept);
        setGeminiModelId(kept);
        setKeyInput('');
        setModelsVersion((v) => v + 1);
        setStatusMessage({
          ok: true,
          text: `Połączono z Google Gemini (${res.modelCount} modeli · ${res.latencyMs}ms).`,
        });
      } else if (provider === 'groq') {
        const res = await testGroqConnection(keyToUse);
        setSelectedModel(res.activeModel);
        setKeyInput('');
        setModelsVersion((v) => v + 1);
        setStatusMessage({ ok: true, text: res.message });
      } else if (isCompatProviderId(provider)) {
        const res = await testCompatProviderConnection(
          provider,
          keyToUse,
          provider === 'custom' ? customBaseUrl : undefined,
        );
        if (!res.ok) {
          setStatusMessage({
            ok: false,
            text: res.error || `Błąd połączenia z ${activeMeta.label}.`,
          });
          return;
        }
        const kept = res.models.some((m) => m.id === selectedModel)
          ? selectedModel
          : res.sampleModel ?? res.models[0]?.id ?? COMPAT_PROVIDER_CONFIGS[provider].defaultModel;
        setSelectedModel(kept);
        setCompatModelId(provider, kept);
        setKeyInput('');
        setModelsVersion((v) => v + 1);
        setStatusMessage({
          ok: true,
          text: `Połączono z ${activeMeta.shortLabel} (${res.modelCount} modeli · ${res.latencyMs}ms).`,
        });
      }
      setAiProviderPreference(provider);
      onUpdated();
    } catch (err) {
      setStatusMessage({
        ok: false,
        text: err instanceof Error ? err.message : `Błąd połączenia z ${activeMeta.label}.`,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleProbeOllama = async () => {
    setOllamaBaseUrlPreference(ollamaUrl);
    setProbingOllama(true);
    try {
      const res = await probeLocalOllamaHealth(2500);
      setOllamaHealth(res);
      if (res.available && res.lightestModel && !ollamaModel) {
        setOllamaModel(res.lightestModel.name);
        setOllamaModelId(res.lightestModel.name);
      }
      onUpdated();
    } finally {
      setProbingOllama(false);
    }
  };

  const byokState = getActiveConfiguredState();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-settings-title"
        onClick={(e) => e.stopPropagation()}
        className="animate-studio-pop relative w-full max-w-2xl overflow-hidden rounded-3xl border border-white/10 bg-[#10121e] p-5 shadow-2xl sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/60 to-transparent"
        />

        {/* Header */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="ai-settings-title" className="text-base font-bold text-white">
                Silniki AI Studio
              </h2>
              <span className="rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-indigo-200">
                {formatAiProviderDisplayLabel(provider)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              13 dostawców podzielonych na przejrzyste kategorie · klucze zostają wyłącznie w przeglądarce.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zamknij ustawienia AI"
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Category Filter Bar + Compact Search (max 4-5 items visible at once) */}
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {AI_CATEGORY_LABELS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setActiveCategory(cat.id);
                  setSearchQuery('');
                }}
                className={[
                  'flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition-all',
                  !searchQuery.trim() && activeCategory === cat.id
                    ? 'border-indigo-400/70 bg-indigo-500/20 text-white shadow-sm'
                    : 'border-white/10 bg-[#080910]/60 text-slate-300 hover:border-white/25',
                ].join(' ')}
              >
                <span className="truncate">{cat.label}</span>
                <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[9.5px] text-slate-300">
                  {cat.badge}
                </span>
              </button>
            ))}
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Szukaj AI..."
            aria-label="Szukaj dostawcy AI"
            className="w-full rounded-xl border border-white/10 bg-[#080910]/80 px-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none focus:border-indigo-400 sm:w-40"
          />
        </div>

        {/* Master-Detail Split: Left shows ONLY current category (4-5 items), Right configures ONLY active AI */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[224px_1fr]">
          {/* Left Rail */}
          <div className="space-y-1.5">
            {visibleProviders.length === 0 ? (
              <p className="rounded-xl border border-white/10 bg-[#080910]/60 p-3 text-xs text-slate-400">
                Brak dopasowanych silników AI.
              </p>
            ) : (
              visibleProviders.map((item) => {
                const isSelected = provider === item.id;
                const configured = isSpecificProviderConfigured(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectProvider(item.id)}
                    className={[
                      'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all',
                      isSelected
                        ? 'border-indigo-400/80 bg-indigo-500/18 text-white shadow-md shadow-indigo-500/10'
                        : 'border-white/[0.08] bg-[#080910]/65 text-slate-300 hover:border-white/20',
                    ].join(' ')}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <span>{item.icon}</span>
                        <span className="truncate">{item.shortLabel}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-400">
                        {item.freeBadge}
                      </div>
                    </div>
                    <span
                      title={configured ? 'Skonfigurowane / gotowe' : 'Wymaga klucza'}
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        configured ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                  </button>
                );
              })
            )}
          </div>

          {/* Right Detail Panel */}
          <div className="flex flex-col justify-between space-y-3 rounded-2xl border border-white/[0.08] bg-[#080910]/80 p-4 text-xs">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base">{activeMeta.icon}</span>
                    <h3 className="text-sm font-bold text-white">{activeMeta.label}</h3>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    {activeMeta.description}
                    {byokState.signupUrl && (
                      <>
                        {' '}
                        Klucz:{' '}
                        <a
                          href={byokState.signupUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-300 underline hover:text-sky-200"
                        >
                          {byokState.signupLabel ?? byokState.signupUrl}
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-[10px] font-medium text-slate-200">
                  {activeMeta.freeBadge}
                </span>
              </div>

              {provider === 'puter' && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2">
                    <span className="font-semibold text-white">Status Puter.js SDK</span>
                    <span
                      className={[
                        'rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold',
                        puterStatus === 'signed_in' || puterStatus === 'ready'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : puterStatus === 'loading'
                            ? 'bg-slate-700 text-slate-300'
                            : 'bg-amber-500/15 text-amber-300',
                      ].join(' ')}
                    >
                      {puterStatus === 'signed_in'
                        ? 'Połączono z kontem Puter'
                        : puterStatus === 'ready'
                          ? 'SDK załadowane'
                          : puterStatus === 'loading'
                            ? 'Ładowanie SDK...'
                            : 'Offline / CDN zablokowane'}
                    </span>
                  </div>
                  {typeof window !== 'undefined' && window.puter?.auth?.signIn && !isPuterSignedIn() && (
                    <button
                      type="button"
                      onClick={() => {
                        void window.puter?.auth?.signIn?.().then(() => {
                          setPuterStatus(isPuterSignedIn() ? 'signed_in' : 'ready');
                          onUpdated();
                        });
                      }}
                      className="rounded-xl bg-[#6965db] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5753d0]"
                    >
                      Połącz konto Puter
                    </button>
                  )}
                </div>
              )}

              {provider === 'ollama' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Adres lokalnej Ollamy
                    </label>
                    <input
                      type="url"
                      value={ollamaUrl}
                      onChange={(e) => setOllamaUrl(e.target.value)}
                      placeholder="http://127.0.0.1:11434"
                      className="w-full rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                  </div>
                  {ollamaHealth && (
                    <div
                      className={[
                        'rounded-xl border px-3 py-2 text-[11px]',
                        ollamaHealth.available
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                          : 'border-amber-500/35 bg-amber-500/10 text-amber-200',
                      ].join(' ')}
                    >
                      {ollamaHealth.available
                        ? `Połączono (${ollamaHealth.models.length} modeli). Najlżejszy: ${ollamaHealth.lightestModel?.name ?? OLLAMA_LIGHTEST_FALLBACK_NAME}`
                        : `Nie wykryto Ollamy (${ollamaHealth.error ?? 'sprawdź czy działa'})`}
                    </div>
                  )}
                  {ollamaHealth?.models && ollamaHealth.models.length > 0 && (
                    <select
                      value={ollamaModel}
                      onChange={(e) => {
                        setOllamaModel(e.target.value);
                        setOllamaModelId(e.target.value);
                        onUpdated();
                      }}
                      aria-label="Model Ollama"
                      className="w-full rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-400"
                    >
                      {ollamaHealth.models.map((m) => (
                        <option key={m.name} value={m.name}>
                          {m.name} ({m.sizeLabel})
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleProbeOllama()}
                      disabled={probingOllama}
                      className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      {probingOllama ? 'Skanowanie...' : 'Sprawdź lokalną Ollamę'}
                    </button>
                  </div>
                </div>
              )}

              {provider !== 'puter' && provider !== 'ollama' && (
                <div className="space-y-3 pt-1">
                  {provider === 'openrouter' && (
                    <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/10 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11.5px] font-bold text-white">
                            Logowanie jednym kliknięciem (jak Puter)
                          </div>
                          <div className="text-[10.5px] text-slate-300">
                            Zaloguj się przez Google lub konto OpenRouter bez kopiowania kluczy.
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={testing}
                          onClick={() => void handleOpenRouterOAuthConnect()}
                          className="shrink-0 rounded-xl bg-gradient-to-r from-[#6965db] to-indigo-500 px-3.5 py-2 text-[11px] font-semibold text-white shadow-sm hover:from-[#5753d0] hover:to-indigo-400 disabled:opacity-60"
                        >
                          {testing ? 'Łączenie...' : '🔐 Połącz z OpenRouter (Google)'}
                        </button>
                      </div>
                    </div>
                  )}

                  {provider === 'custom' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                        OpenAI-compatible Base URL (`/v1`)
                      </label>
                      <input
                        type="url"
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                        onBlur={() => {
                          setCompatCustomBaseUrl(customBaseUrl);
                          onUpdated();
                        }}
                        placeholder="http://127.0.0.1:1234/v1 lub https://api.together.xyz/v1"
                        className="w-full rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Klucz API {byokState.allowEmptyKey ? '(opcjonalny lokalnie)' : ''}
                    </span>
                    {byokState.masked && (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10.5px] text-emerald-300">
                        {byokState.masked}
                      </span>
                    )}
                  </div>

                  <input
                    type="password"
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value)}
                    placeholder={
                      byokState.masked
                        ? `Zapisano (${byokState.masked}) — wpisz nowy klucz aby zastąpić`
                        : `Wklej klucz (${byokState.keyHint})`
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                  />

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={
                        activeModelsList.some((m) => m.id === selectedModel)
                          ? selectedModel
                          : activeModelsList[0]?.id ?? selectedModel
                      }
                      onChange={(e) => handleModelChange(e.target.value)}
                      aria-label={`Model ${activeMeta.shortLabel}`}
                      className="rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-xs text-slate-200 outline-none focus:border-indigo-400"
                    >
                      {activeModelsList.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.hint}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d17] px-3 py-2 text-[11px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={persistLocal}
                        onChange={(e) => handlePersistToggle(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-900 text-indigo-500"
                      />
                      <span>Zapamiętaj w localStorage</span>
                    </label>
                  </div>

                  {statusMessage && (
                    <p
                      className={[
                        'rounded-xl border px-3 py-2 text-[11px]',
                        statusMessage.ok
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                          : 'border-rose-500/30 bg-rose-500/10 text-rose-200',
                      ].join(' ')}
                    >
                      {statusMessage.text}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {byokState.masked && (
                      <button
                        type="button"
                        onClick={handleClearKey}
                        className="rounded-xl border border-rose-500/35 px-3 py-1.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/10"
                      >
                        Usuń klucz
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSaveAndTestByok()}
                      disabled={testing}
                      className="ml-auto rounded-xl bg-gradient-to-r from-[#6965db] to-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:from-[#5753d0] hover:to-indigo-400 disabled:opacity-60"
                    >
                      {testing ? 'Testowanie...' : `Zapisz i testuj ${activeMeta.shortLabel}`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
