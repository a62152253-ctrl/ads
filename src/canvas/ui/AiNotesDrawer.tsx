import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent } from 'react';
import { computeCollisionFreeEdgeLabels } from '../connectors/ElbowRouting';
import { AutonomousCanvasAgent } from '../ai/pipeline/AutonomousAgent';
import {
  estimatePipelineRunCostAndDuration,
  suggestContextAwareAiPrompts,
} from '../ai/pipeline/intentGlossaryAndExamples';
import type {
  FinalDeliveryResult,
  PipelineAdaptiveMode,
  PipelineProgressEvent,
  VisibleCanvasStateInput,
} from '../ai/pipeline/types';
import {
  buildCatalogPromptSummary,
  createAgentExecutionContext,
  executeCanvasToolCall,
  extractToolCallsFromTextFallback,
  findFreeSpace,
  formatSpatialContextForAi,
  type AgentCanvasState,
} from '../ai/canvasTools';
import { selectRelevantCanvasTools } from '../ai/dynamicToolSelector';
import { executeWorkspaceAiToolCall, isWorkspaceAiTool } from '../ai/workspaceAiTools';
import {
  captureSceneWatermark,
  reconcileProposedWithLiveScene,
  type SceneWatermark,
} from '../../core/commands/UnifiedCommandEngine';
import { SemanticCanvasMemory } from '../../intelligence/memory/SemanticCanvasMemory';
import {
  applyPartialDiffSelection,
  buildAiDiffSummary,
  type AiDiffSummary,
} from '../../intelligence/diff/AiDiffPreview';
import { AiDiffPreviewModal } from './AiDiffPreviewModal';
import {
  buildConversationalAiMessages,
  createQuickNoteFromChatText,
  parseConversationalAiReply,
  type AiAssistantMode,
  type AiChatTurn,
} from '../ai/noteGenerator';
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
  ensureActiveAiProviderReady,
  ensurePuterSdkLoaded,
  extractCanvasTextSummary,
  formatAiProviderDisplayLabel,
  formatPuterError,
  getAiProviderMeta,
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
  getOllamaModelId,
  isCompatPersistedLocally,
  isCompatProviderId,
  isGeminiPersistedLocally,
  isGroqPersistedLocally,
  isPuterAvailable,
  isPuterSignedIn,
  isSpecificProviderConfigured,
  maskCompatApiKey,
  maskGeminiKey,
  maskGroqKey,
  probeLocalOllamaHealth,
  registerPuterModelCatalog,
  resolveActiveProviderModelString,
  runPuterAiAgentChat,
  setAiProviderPreference,
  setCompatApiKey,
  setCompatCustomBaseUrl,
  setCompatModelId,
  setGeminiApiKey,
  setGeminiModelId,
  setGroqApiKey,
  setGroqModelId,
  setOllamaModelId,
  startOpenRouterPkceLogin,
  testCompatProviderConnection,
  testGeminiConnection,
  testGroqConnection,
  type AiCategoryId,
  type AiProviderId,
  type OllamaHealthStatus,
  type OllamaModelInfo,
  type PuterAiContentPart,
} from '../ai/puterAiClient';
import { fetchGeminiAvailableModels, normalizeGeminiKeyInput } from '../ai/geminiByokClient';
import { fetchGroqAvailableModels, normalizeGroqKeyInput } from '../ai/groqByokClient';
import {
  fetchCompatAvailableModels,
  normalizeCompatKeyInput,
} from '../ai/openAiCompatByokClient';
import { ensureSmartAssetsReady } from '../smart/lazyCatalog';
import type { BaseElement, CameraState, ThemeMode, ToolId } from '../core/types';

export interface AgentCanvasPatch {
  elements?: BaseElement[];
  selectedIds?: string[];
  camera?: CameraState;
  theme?: ThemeMode;
  activeTool?: ToolId;
  toast?: string;
  watermark?: SceneWatermark;
  label?: string;
}

interface AiNotesDrawerProps {
  open: boolean;
  isGuest?: boolean;
  theme: ThemeMode;
  activeTool?: ToolId;
  elements: BaseElement[];
  selectedElements: BaseElement[];
  camera: CameraState;
  messages: AiChatTurn[];
  initialMode?: AiAssistantMode;
  initialAutoPrompt?: string | null;
  initialAutoOffline?: boolean;
  initialAutoTier?: PipelineAdaptiveMode;
  onConsumeInitialAutoPrompt?: () => void;
  onMessagesChange: (next: AiChatTurn[]) => void;
  onClose: () => void;
  onInsertElements: (elements: BaseElement[], message?: string) => void;
  onApplyAgentState?: (patch: AgentCanvasPatch) => void;
  onCommitAtomicDelivery?: (delivery: FinalDeliveryResult) => boolean;
  onCaptureWatermark?: () => SceneWatermark;
  onPipelineProgress?: (progress: PipelineProgressEvent | null) => void;
  onInspectPipelineResult?: (result: FinalDeliveryResult) => void;
  getLiveVisibleState?: () => VisibleCanvasStateInput;
  pipelineAbortRef?: { current: AbortController | null };
}

const QUICK_PROMPTS = [
  { label: '💻 Plik IDE na Canvas', prompt: 'Utwórz prawdziwy plik src/LoginForm.tsx z formularzem logowania w IDE i wrzuć jego klikalny link na tablicę Canvas.' },
  { label: '🧩 Rozbuduj po prawej', prompt: 'Spójrz na obecną tablicę i dodaj po prawej pasujący brakujący komponent Smart + połącz go strzałką.' },
  { label: '📐 Wyrównaj i zamknij w ramce', prompt: 'Uporządkuj obecne lub zaznaczone elementy, wyrównaj je równo i zamknij we wspólnej ramce z tytułem.' },
  { label: '🎨 Nadaj kod HTML+CSS', prompt: 'Dla zaznaczonego elementu (lub pierwszego bloku) stwórz estetyczny nowoczesny widget HTML+CSS przez narzędzie set_element_frontend_code.' },
  { label: '📋 Podsumuj jako notatki', prompt: 'Podsumuj zawartość tablicy i stwórz uporządkowane kolorowe notatki (wnioski, checklisty zadań, ryzyka z tagami) obok sceny.' },
  { label: '📌 Tablica Kanban notatek', prompt: 'Stwórz przejrzystą tablicę notatek Kanban (Pomysły, Zadania z checklistami, Wnioski i Ryzyka) dla obecnego projektu.' },
  { label: '📊 Analiza SWOT', prompt: 'Utwórz macierz analizy SWOT 2x2 w ramkach (Mocne strony, Słabe strony, Szanse, Zagrożenia) z konkretnymi punktami.' },
  { label: '📊 Wykres + dopasuj widok', prompt: 'Narysuj wykres słupkowy postępu kwartalnego Q1-Q4 na wolnym miejscu i dopasuj kamerę do całej sceny.' },
  { label: '🔍 Oceń bez zmian', prompt: 'Przeanalizuj mój obecny diagram i powiedz co warto poprawić lub uprościć (odpowiedz tylko w czacie).' },
];

export function AiNotesDrawer({
  open,
  isGuest = false,
  theme,
  activeTool,
  elements,
  selectedElements,
  camera,
  messages,
  initialMode = 'topic',
  initialAutoPrompt = null,
  initialAutoOffline = false,
  initialAutoTier,
  onConsumeInitialAutoPrompt,
  onMessagesChange,
  onClose,
  onInsertElements,
  onApplyAgentState,
  onCommitAtomicDelivery,
  onCaptureWatermark,
  onPipelineProgress,
  onInspectPipelineResult,
  getLiveVisibleState,
  pipelineAbortRef,
}: AiNotesDrawerProps) {
  const [input, setInput] = useState('');
  const [includeContext, setIncludeContext] = useState(true);
  const [autoCreateNotes, setAutoCreateNotes] = useState(true);
  const [wrapFrame, setWrapFrame] = useState(true);
  const [useStagingAgent, setUseStagingAgent] = useState(true);
  const [pipelineMode, setPipelineMode] = useState<PipelineAdaptiveMode>('auto');
  const [previewDiffBeforeApply, setPreviewDiffBeforeApply] = useState(false);
  const [pendingDiffModal, setPendingDiffModal] = useState<{
    title: string;
    summary: AiDiffSummary;
    baseWatermark: SceneWatermark;
    selectedIds?: string[];
    camera?: CameraState;
    theme?: ThemeMode;
    activeTool?: ToolId;
    toast?: string;
  } | null>(null);
  const semanticMemoryRef = useRef(new SemanticCanvasMemory());
  const handledAutoPromptRef = useRef<string | null>(null);
  const autoRunnerRef = useRef<{
    send: (p: string) => Promise<void>;
    offline: (p: string) => Promise<void>;
  } | null>(null);
  const [stageProgress, setStageProgress] = useState<PipelineProgressEvent | null>(null);
  const pipelineResultsMapRef = useRef<Map<string, FinalDeliveryResult>>(new Map());
  const localAbortRef = useRef<AbortController | null>(null);

  const [puterReady, setPuterReady] = useState(() => isPuterAvailable());
  const [signedIn, setSignedIn] = useState(() => isPuterSignedIn());
  const [aiProvider, setAiProvider] = useState<AiProviderId>(() => getAiProviderPreference());
  const [aiPickerOpen, setAiPickerOpen] = useState(false);
  const [aiConfigOpen, setAiConfigOpen] = useState(() => {
    const p = getAiProviderPreference();
    return p !== 'puter' && p !== 'ollama' && !isSpecificProviderConfigured(p);
  });
  const [pickerCategory, setPickerCategory] = useState<AiCategoryId>(
    () => getAiProviderMeta(getAiProviderPreference()).category,
  );
  const [pickerSearch, setPickerSearch] = useState('');

  // Single unified BYOK config state (renders ONLY for the active provider)
  const [byokKeyInput, setByokKeyInput] = useState('');
  const [byokPersistLocal, setByokPersistLocal] = useState(false);
  const [byokModel, setByokModel] = useState(() => {
    const p = getAiProviderPreference();
    if (p === 'gemini') return getGeminiModelId();
    if (p === 'groq') return getGroqModelId();
    if (isCompatProviderId(p)) return getCompatModelId(p);
    return '';
  });
  const [customBaseUrlInput, setCustomBaseUrlInput] = useState(() => getCompatCustomBaseUrl());
  const [modelsRev, setModelsRev] = useState(0);
  const [byokTestStatus, setByokTestStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [byokTesting, setByokTesting] = useState(false);
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([]);
  const [ollamaModel, setOllamaModel] = useState<string>(() => getOllamaModelId() || OLLAMA_LIGHTEST_FALLBACK_NAME);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaHealthStatus | null>(null);
  const [ollamaProbing, setOllamaProbing] = useState(false);
  const [autoOllamaRescue, setAutoOllamaRescue] = useState(true);
  const [attachedImageDataUrl, setAttachedImageDataUrl] = useState<string | null>(null);
  const [toolRoundStatus, setToolRoundStatus] = useState<string | null>(null);
  const [voiceListening, setVoiceListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastFailedPromptRef = useRef<string>('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<{ stop?: () => void } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const contextPromptChips = useMemo(() => suggestContextAwareAiPrompts(elements), [elements]);
  const liveEstimate = useMemo(
    () => (input.trim() ? estimatePipelineRunCostAndDuration(input, false) : null),
    [input],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    setPuterReady(isPuterAvailable());
    setSignedIn(isPuterSignedIn());
    const syncDrawerForProvider = (target: AiProviderId) => {
      setByokKeyInput('');
      setByokTestStatus(null);
      if (target === 'gemini') {
        setByokPersistLocal(isGeminiPersistedLocally());
        setByokModel(getGeminiModelId());
      } else if (target === 'groq') {
        setByokPersistLocal(isGroqPersistedLocally());
        setByokModel(getGroqModelId());
      } else if (isCompatProviderId(target)) {
        setByokPersistLocal(isCompatPersistedLocally(target));
        setByokModel(getCompatModelId(target));
        if (target === 'custom') setCustomBaseUrlInput(getCompatCustomBaseUrl());
      }
    };

    const pref = getAiProviderPreference();
    setAiProvider(pref);
    setPickerCategory(getAiProviderMeta(pref).category);
    syncDrawerForProvider(pref);

    if (pref === 'gemini' && getGeminiApiKey()) {
      void fetchGeminiAvailableModels(getGeminiApiKey())
        .then(() => {
          if (!cancelled) setModelsRev((v) => v + 1);
        })
        .catch(() => {});
    } else if (pref === 'groq' && getGroqApiKey()) {
      void fetchGroqAvailableModels(getGroqApiKey() ?? undefined)
        .then(() => {
          if (!cancelled) setModelsRev((v) => v + 1);
        })
        .catch(() => {});
    } else if (isCompatProviderId(pref) && isSpecificProviderConfigured(pref)) {
      void fetchCompatAvailableModels(pref)
        .then(() => {
          if (!cancelled) setModelsRev((v) => v + 1);
        })
        .catch(() => {});
    }
    setTimeout(() => inputRef.current?.focus(), 20);
    void ensureSmartAssetsReady();
    void probeLocalOllamaHealth(1400).then((health) => {
      if (cancelled) return;
      setOllamaStatus(health);
      if (health.available && health.models.length > 0) {
        setOllamaModels(health.models);
        const saved = getOllamaModelId();
        const chosen =
          (saved && health.models.some((m) => m.name === saved) ? saved : health.lightestModel?.name) ??
          health.models[0].name;
        setOllamaModel(chosen);
      }
    });

    if (pref !== 'puter') {
      return () => {
        cancelled = true;
      };
    }

    // Preload Puter SDK and cache the live model list silently so clicking Send keeps user-gesture popup activation
    void (async () => {
      try {
        const puter = window.puter?.ai?.chat
          ? window.puter
          : await ensurePuterSdkLoaded();
        if (cancelled) return;
        setPuterReady(true);
        setSignedIn(isPuterSignedIn());
        if (puter.ai.listModels) {
          const remote = await puter.ai.listModels();
          if (cancelled) return;
          registerPuterModelCatalog(remote);
        }
      } catch {
        // Ignore silent preload failures; explicit errors appear if user runs online chat
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (initialMode === 'brainstorm' && selectedElements.length > 0 && !input.trim()) {
      setInput('Rozwiń zaznaczony element o 4 powiązane notatki na tablicy.');
    }
  }, [open, initialMode, selectedElements.length]);

  useEffect(() => {
    if (!open || !initialAutoPrompt || loading) return;
    const promptToRun = initialAutoPrompt.trim();
    if (!promptToRun || handledAutoPromptRef.current === promptToRun) return;
    handledAutoPromptRef.current = promptToRun;
    if (initialAutoTier) {
      setPipelineMode(initialAutoTier);
    }
    const useOffline = Boolean(initialAutoOffline);
    window.setTimeout(() => {
      onConsumeInitialAutoPrompt?.();
      if (useOffline) {
        void autoRunnerRef.current?.offline(promptToRun);
      } else {
        void autoRunnerRef.current?.send(promptToRun);
      }
    }, 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialAutoPrompt, initialAutoOffline, initialAutoTier]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, loading]);

  if (!open) return null;

  const isDark = theme === 'dark';
  const selectedIds = selectedElements.map((e) => e.id);
  const canvasSummary = extractCanvasTextSummary(elements, selectedIds);

  const getLayoutContext = () => {
    const cx = (window.innerWidth / 2 - camera.scrollX) / camera.zoom;
    const cy = (window.innerHeight / 2 - camera.scrollY) / camera.zoom;
    return {
      cx,
      cy,
      layoutOptions: {
        originX: cx - 320,
        originY: cy - 160,
        wrapInFrame: wrapFrame,
        connectArrows: selectedElements.length > 0,
        anchorElement: selectedElements[0] ?? null,
        theme,
      },
    };
  };

  const handleConnectPuter = async () => {
    setError(null);
    const directAbortCtrl = new AbortController();
    localAbortRef.current = directAbortCtrl;
    if (pipelineAbortRef) pipelineAbortRef.current = directAbortCtrl;
    setLoading(true);
    try {
      // Preserve synchronous user-gesture when Puter SDK is already preloaded in window
      const signInPromise =
        window.puter?.auth?.signIn && !window.puter.auth.isSignedIn?.()
          ? window.puter.auth.signIn()
          : null;
      const puter = window.puter?.ai?.chat
        ? window.puter
        : await ensurePuterSdkLoaded();
      setPuterReady(true);
      if (signInPromise) {
        await signInPromise;
      } else if (puter.auth?.signIn && !puter.auth.isSignedIn?.()) {
        await puter.auth.signIn();
      }
      setSignedIn(isPuterSignedIn());
      if (puter.ai.listModels) {
        const remote = await puter.ai.listModels();
        registerPuterModelCatalog(remote);
      }
    } catch (err) {
      setError(formatPuterError(err));
    } finally {
      setLoading(false);
    }
  };

  const selectActiveProvider = (next: AiProviderId) => {
    setAiProvider(next);
    setAiProviderPreference(next);
    setAiPickerOpen(false);
    setPickerSearch('');
    setByokKeyInput('');
    setByokTestStatus(null);
    setError(null);
    if (next === 'gemini') {
      setByokPersistLocal(isGeminiPersistedLocally());
      setByokModel(getGeminiModelId());
    } else if (next === 'groq') {
      setByokPersistLocal(isGroqPersistedLocally());
      setByokModel(getGroqModelId());
    } else if (isCompatProviderId(next)) {
      setByokPersistLocal(isCompatPersistedLocally(next));
      setByokModel(getCompatModelId(next));
      if (next === 'custom') setCustomBaseUrlInput(getCompatCustomBaseUrl());
    } else if (next === 'ollama') {
      void handleProbeOllama(false);
    }
    if (next !== 'puter' && next !== 'ollama' && !isSpecificProviderConfigured(next)) {
      setAiConfigOpen(true);
    } else if (next === 'ollama' && !ollamaStatus?.available) {
      setAiConfigOpen(true);
    }
  };

  const commitActiveByokKey = (targetProvider: AiProviderId, rawKey: string): boolean => {
    if (targetProvider === 'gemini') {
      const clean = normalizeGeminiKeyInput(rawKey);
      if (!clean) return false;
      setGeminiApiKey(clean, byokPersistLocal);
      setByokKeyInput('');
      setError(null);
      setModelsRev((v) => v + 1);
      void fetchGeminiAvailableModels(clean)
        .then((list) => {
          setModelsRev((v) => v + 1);
          setByokTestStatus({ ok: true, text: `✓ Aktywny klucz Gemini (${list.length} modeli)` });
        })
        .catch((err) => setByokTestStatus({ ok: false, text: formatPuterError(err) }));
      return true;
    }
    if (targetProvider === 'groq') {
      const clean = normalizeGroqKeyInput(rawKey);
      if (!clean) return false;
      setGroqApiKey(clean, byokPersistLocal);
      setByokKeyInput('');
      setError(null);
      setModelsRev((v) => v + 1);
      void fetchGroqAvailableModels(clean)
        .then((list) => {
          setModelsRev((v) => v + 1);
          setByokTestStatus({ ok: true, text: `✓ Aktywny klucz Groq (${list.length} modeli)` });
        })
        .catch((err) => setByokTestStatus({ ok: false, text: formatPuterError(err) }));
      return true;
    }
    if (isCompatProviderId(targetProvider)) {
      const clean = normalizeCompatKeyInput(rawKey);
      if (!clean && !COMPAT_PROVIDER_CONFIGS[targetProvider].allowEmptyKey) return false;
      if (clean) setCompatApiKey(targetProvider, clean, byokPersistLocal);
      if (targetProvider === 'custom') setCompatCustomBaseUrl(customBaseUrlInput);
      setByokKeyInput('');
      setError(null);
      setModelsRev((v) => v + 1);
      void fetchCompatAvailableModels(targetProvider, clean || undefined)
        .then((list) => {
          setModelsRev((v) => v + 1);
          setByokTestStatus({
            ok: true,
            text: `✓ ${COMPAT_PROVIDER_CONFIGS[targetProvider].shortLabel} (${list.length} modeli)`,
          });
        })
        .catch((err) => setByokTestStatus({ ok: false, text: formatPuterError(err) }));
      return true;
    }
    return false;
  };

  const handleTestActiveByokKey = async () => {
    setError(null);
    setByokTestStatus(null);
    const target = aiProvider;
    const typed = byokKeyInput.trim();
    if (target === 'custom') {
      setCompatCustomBaseUrl(customBaseUrlInput);
    }

    if (target === 'gemini') {
      const cand = normalizeGeminiKeyInput(typed) || getGeminiApiKey();
      if (!cand) {
        setError('Wklej klucz Google Gemini (AIza...) aby go przetestować.');
        return;
      }
      if (typed) setGeminiApiKey(cand, byokPersistLocal);
      setByokTesting(true);
      try {
        const res = await testGeminiConnection(cand);
        if (!res.ok) {
          const msg = res.error || 'Błąd połączenia z Google Gemini API.';
          setByokTestStatus({ ok: false, text: msg });
          setError(msg);
          return;
        }
        const nextM = res.models.some((m) => m.id === byokModel)
          ? byokModel
          : res.sampleModel ?? res.models[0]?.id ?? 'gemini-2.5-flash';
        setByokModel(nextM);
        setGeminiModelId(nextM);
        setByokKeyInput('');
        setModelsRev((v) => v + 1);
        setByokTestStatus({
          ok: true,
          text: `✓ Gemini gotowe (${res.modelCount} modeli · ${res.latencyMs}ms)`,
        });
      } finally {
        setByokTesting(false);
      }
      return;
    }

    if (target === 'groq') {
      const cand = normalizeGroqKeyInput(typed) || getGroqApiKey() || '';
      if (!cand) {
        setError('Wklej klucz Groq (gsk_...) aby go przetestować.');
        return;
      }
      if (typed) setGroqApiKey(cand, byokPersistLocal);
      setByokTesting(true);
      try {
        const check = await testGroqConnection(cand);
        setByokModel(check.activeModel);
        setByokKeyInput('');
        setModelsRev((v) => v + 1);
        setByokTestStatus({ ok: true, text: `✓ ${check.message}` });
      } catch (err) {
        const msg = formatPuterError(err);
        setByokTestStatus({ ok: false, text: msg });
        setError(msg);
      } finally {
        setByokTesting(false);
      }
      return;
    }

    if (isCompatProviderId(target)) {
      const cfg = COMPAT_PROVIDER_CONFIGS[target];
      const cand = normalizeCompatKeyInput(typed) || getCompatApiKey(target);
      if (!cfg.allowEmptyKey && !cand) {
        setError(`Wklej klucz ${cfg.label} (${cfg.keyPrefixHint}) aby przetestować.`);
        return;
      }
      if (typed) setCompatApiKey(target, cand, byokPersistLocal);
      setByokTesting(true);
      try {
        const check = await testCompatProviderConnection(
          target,
          cand,
          target === 'custom' ? customBaseUrlInput : undefined,
        );
        if (!check.ok) {
          const msg = check.error || `Błąd połączenia z ${cfg.label}.`;
          setByokTestStatus({ ok: false, text: msg });
          setError(msg);
          return;
        }
        const nextM = check.models.some((m) => m.id === byokModel)
          ? byokModel
          : check.sampleModel ?? check.models[0]?.id ?? cfg.defaultModel;
        setByokModel(nextM);
        setCompatModelId(target, nextM);
        setByokKeyInput('');
        setModelsRev((v) => v + 1);
        setByokTestStatus({
          ok: true,
          text: `✓ ${cfg.shortLabel} (${check.modelCount} modeli · ${check.latencyMs}ms)`,
        });
      } finally {
        setByokTesting(false);
      }
    }
  };

  const handleProbeOllama = async (switchToProvider = false) => {
    setOllamaProbing(true);
    try {
      const health = await probeLocalOllamaHealth(2200);
      setOllamaStatus(health);
      if (health.available && health.models.length > 0) {
        setOllamaModels(health.models);
        const lightest = health.lightestModel?.name ?? health.models[0].name;
        const nextModel = getOllamaModelId() && health.models.some((m) => m.name === getOllamaModelId())
          ? getOllamaModelId()!
          : lightest;
        setOllamaModel(nextModel);
        setOllamaModelId(nextModel);
        setError(null);
        if (switchToProvider) {
          setAiProvider('ollama');
          setAiProviderPreference('ollama');
        }
      } else if (switchToProvider) {
        setError(
          `Lokalna Ollama nie odpowiada na porcie 11434 (${health.error ?? 'brak połączenia'}). Uruchom w terminalu: ollama run ${OLLAMA_LIGHTEST_FALLBACK_NAME}`,
        );
      }
    } finally {
      setOllamaProbing(false);
    }
  };

  const downscaleImageFileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Nie udało się odczytać obrazka.'));
      reader.onload = () => {
        const rawUrl = String(reader.result ?? '');
        const img = new Image();
        img.onerror = () => resolve(rawUrl);
        img.onload = () => {
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });

  const handleComposerPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        e.preventDefault();
        void downscaleImageFileToDataUrl(file).then((url) => {
          setAttachedImageDataUrl(url);
          if (!input.trim()) {
            setInput('Przeanalizuj załączony zrzut ekranu i utwórz z niego edytowalne elementy oraz diagram na tablicy.');
          }
        });
        break;
      }
    }
  };

  const handleImageInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void downscaleImageFileToDataUrl(file).then((url) => {
      setAttachedImageDataUrl(url);
      if (!input.trim()) {
        setInput('Odtwórz ten zrzut ekranu jako edytowalne karty/UI na tablicy.');
      }
    });
    e.target.value = '';
  };

  const toggleVoiceDictation = () => {
    if (voiceListening) {
      speechRecRef.current?.stop?.();
      speechRecRef.current = null;
      setVoiceListening(false);
      return;
    }
    const win = window as unknown as Record<string, unknown>;
    const SpeechCtor = (win.SpeechRecognition ?? win.webkitSpeechRecognition) as
      | (new () => {
          lang: string;
          interimResults: boolean;
          continuous: boolean;
          onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
          onerror: (() => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        })
      | undefined;
    if (!SpeechCtor) {
      setError('Twoja przeglądarka nie obsługuje dyktowania głosowego (Web Speech API).');
      return;
    }
    const rec = new SpeechCtor();
    rec.lang = 'pl-PL';
    rec.interimResults = true;
    rec.continuous = false;
    const baseText = input.trim();
    rec.onresult = (ev) => {
      let transcript = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        transcript += ev.results[i][0]?.transcript ?? '';
      }
      setInput(baseText ? `${baseText} ${transcript.trim()}` : transcript.trim());
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => {
      setVoiceListening(false);
      speechRecRef.current = null;
    };
    speechRecRef.current = rec;
    setVoiceListening(true);
    rec.start();
  };

  const handleRunOfflineFallback = async (promptOverride?: string) => {
    const promptToRun = (promptOverride ?? lastFailedPromptRef.current ?? input).trim();
    if (!promptToRun || loading) return;
    setError(null);
    setLoading(true);
    setToolRoundStatus('⚡ Lokalny silnik offline (bez API)...');
    try {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
      const liveInitial: VisibleCanvasStateInput = getLiveVisibleState
        ? getLiveVisibleState()
        : { elements, files: {}, selectedIds, camera, viewportWidth: vw, viewportHeight: vh, theme, activeTool };
      const agent = new AutonomousCanvasAgent();
      const delivery = await agent.runPipeline({
        prompt: promptToRun,
        visibleState: liveInitial,
        useOffline: true,
        wrapInFrame: wrapFrame,
        autoFocusViewport: true,
        pipelineMode,
        getLiveVisibleState,
        onProgress: (evt) => {
          setStageProgress(evt);
          onPipelineProgress?.(evt);
        },
      });
      if (delivery.success && !delivery.cancelled && onCommitAtomicDelivery) {
        onCommitAtomicDelivery(delivery);
      } else if (delivery.success && delivery.finalElements && onApplyAgentState) {
        onApplyAgentState({
          elements: delivery.finalElements,
          selectedIds: delivery.finalSelectedIds,
          camera: delivery.finalCamera,
          theme: delivery.finalTheme,
          activeTool: delivery.finalTool,
          toast: delivery.summary,
        });
      }
      const botTurn: AiChatTurn = {
        id: `ai_${Date.now()}_offline`,
        role: 'assistant',
        text: delivery.replyText,
        createdAt: Date.now(),
        modelLabel: '⚡ Lokalny Silnik Offline (bez API)',
        createdCount: delivery.generationResult?.createdElementIds.length ?? 0,
        createdSummary: delivery.summary,
      };
      onMessagesChange([...messages, botTurn]);
    } catch (err) {
      setError(formatPuterError(err));
    } finally {
      setLoading(false);
      setStageProgress(null);
      setToolRoundStatus(null);
      onPipelineProgress?.(null);
    }
  };

  const sendMessage = async (customText?: string, forceProvider?: AiProviderId, forceOllamaModel?: string) => {
    const textToSend = (customText ?? input).trim();
    const attachedImg = attachedImageDataUrl;
    if ((!textToSend && !attachedImg) || loading) return;
    const effectivePrompt =
      textToSend || 'Przeanalizuj ten zrzut ekranu i utwórz edytowalne elementy oraz połączenia na tablicy.';
    lastFailedPromptRef.current = effectivePrompt;

    const chosenProvider = forceProvider ?? aiProvider;
    if (
      chosenProvider !== 'puter' &&
      chosenProvider !== 'ollama' &&
      byokKeyInput.trim() &&
      chosenProvider === aiProvider
    ) {
      commitActiveByokKey(chosenProvider, byokKeyInput);
    }

    setError(null);
    setToolRoundStatus(null);
    if (!customText) setInput('');
    if (attachedImg) setAttachedImageDataUrl(null);

    const userTurn: AiChatTurn = {
      id: `ai_${Date.now()}_u`,
      role: 'user',
      text: attachedImg ? `🖼 [Załączono zrzut ekranu]\n${effectivePrompt}` : effectivePrompt,
      createdAt: Date.now(),
    };
    const nextHistory = [...messages, userTurn];
    onMessagesChange(nextHistory);

    // Primary 16-Stage Isolated Invisible Staging Pipeline (skipped when attaching Vision screenshot OR asking AI to read/create/edit real Workspace/IDE/Note/DB/Keep/Project objects)
    const isDiagramOnlyIntent =
      /\b(diagram|schemat|erd|architektur|flowchart|wizualiz|narysuj)\b/i.test(effectivePrompt) &&
      !/\b(plik|ide|workspace:\/\/|keep|rekord|kamie[nń]\s+milow)\b/i.test(effectivePrompt);
    const wantsWorkspaceTools =
      !isDiagramOnlyIntent &&
      /(plik|file|\bide\b|workspace:\/\/|\bkeep\b|(?:poka[zż]|wylistuj|lista|odczytaj|sprawd[zź]|stworz|stw[oó]rz|utw[oó]rz|dodaj|edytuj|zmie[nń]|zaktualizuj|popraw|napisz|wygeneruj)\s+(?:mi\s+|moje\s+|te[nń]?\s+)?(?:prawdziw[yąe]\s+)?(?:w\s+)?(?:plik|notatk|baz[ęeyaą]\s+danych|baz[ęey]|rekord|projekt|keep|kamie[nń]))/i.test(
        effectivePrompt,
      );
    if (useStagingAgent && autoCreateNotes && !attachedImg && !wantsWorkspaceTools) {
      const abortCtrl = new AbortController();
      localAbortRef.current = abortCtrl;
      if (pipelineAbortRef) pipelineAbortRef.current = abortCtrl;
      setLoading(true);
      setStageProgress(null);

      try {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
        const liveInitial: VisibleCanvasStateInput = getLiveVisibleState
          ? getLiveVisibleState()
          : {
              elements,
              files: {},
              selectedIds,
              camera,
              viewportWidth: vw,
              viewportHeight: vh,
              theme,
              activeTool,
            };

        let runProvider: AiProviderId = chosenProvider;
        let resolvedModelId =
          runProvider === 'ollama'
            ? `ollama:${forceOllamaModel || ollamaModel || ollamaStatus?.lightestModel?.name || OLLAMA_LIGHTEST_FALLBACK_NAME}`
            : resolveActiveProviderModelString(runProvider);
        let usedAutoOllamaRescue = false;

        try {
          if (runProvider === 'ollama') {
            const h = await probeLocalOllamaHealth(1800);
            setOllamaStatus(h);
            if (!h.available) {
              throw new Error(`Lokalna Ollama nie odpowiada (${h.error ?? 'port 11434'}).`);
            }
            const lightest = forceOllamaModel || (h.models.some((m) => m.name === ollamaModel) ? ollamaModel : h.lightestModel?.name) || OLLAMA_LIGHTEST_FALLBACK_NAME;
            resolvedModelId = `ollama:${lightest}`;
          } else if (runProvider !== 'puter') {
            setAiProviderPreference(runProvider);
            await ensureActiveAiProviderReady();
          } else if (typeof window === 'undefined' || !window.puter?.ai?.chat) {
            await ensurePuterSdkLoaded();
            setPuterReady(true);
          }
        } catch (readyErr) {
          if (autoOllamaRescue && runProvider !== 'ollama') {
            const h = await probeLocalOllamaHealth(1500);
            if (h.available && h.lightestModel) {
              runProvider = 'ollama';
              resolvedModelId = `ollama:${h.lightestModel.name}`;
              usedAutoOllamaRescue = true;
              setOllamaStatus(h);
              setOllamaModels(h.models);
              setToolRoundStatus(`🦙 Chmura niedostępna — ratunek najlżejszą Ollamą (${h.lightestModel.name})...`);
            } else {
              throw readyErr;
            }
          } else {
            throw readyErr;
          }
        }

        const autonomousAgent = new AutonomousCanvasAgent();
        let delivery = await autonomousAgent.runPipeline({
          prompt: effectivePrompt,
          visibleState: liveInitial,
          historyTurns: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          modelId: resolvedModelId,
          useOffline: false,
          requirePuterAi: true,
          wrapInFrame: wrapFrame,
          autoFocusViewport: true,
          maxCorrectionLoops: 2,
          pipelineMode,
          disableOllamaRescue: !autoOllamaRescue,
          signal: abortCtrl.signal,
          getLiveVisibleState,
          onProgress: (evt) => {
            setStageProgress(evt);
            onPipelineProgress?.(evt);
          },
        });

        // If cloud LLM call failed mid-stage, automatically retry once with user's lightest Ollama only if Stage 03 didn't already rescue via Ollama
        const alreadyRescuedWithOllama = String(delivery.modelUsed ?? '')
          .toLowerCase()
          .includes('ollama');
        if (
          !delivery.success &&
          !delivery.cancelled &&
          autoOllamaRescue &&
          runProvider !== 'ollama' &&
          !alreadyRescuedWithOllama
        ) {
          const h = await probeLocalOllamaHealth(900);
          if (h.available && h.lightestModel) {
            runProvider = 'ollama';
            resolvedModelId = `ollama:${h.lightestModel.name}`;
            usedAutoOllamaRescue = true;
            setToolRoundStatus(`🦙 Przełączono awaryjnie na Ollamę (${h.lightestModel.name})...`);
            delivery = await autonomousAgent.runPipeline({
              prompt: effectivePrompt,
              visibleState: liveInitial,
              historyTurns: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
              modelId: resolvedModelId,
              useOffline: false,
              requirePuterAi: true,
              wrapInFrame: wrapFrame,
              autoFocusViewport: true,
              maxCorrectionLoops: 2,
              pipelineMode,
              disableOllamaRescue: true,
              signal: abortCtrl.signal,
              getLiveVisibleState,
              onProgress: (evt) => {
                setStageProgress(evt);
                onPipelineProgress?.(evt);
              },
            });
          }
        }

        setPuterReady(isPuterAvailable());
        setSignedIn(isPuterSignedIn());

        if (!delivery.success && !delivery.cancelled) {
          const formattedErr = formatPuterError(delivery.error || 'Błąd połączenia z AI');
          setError(formattedErr);
          const failedStage = delivery.stages.find((s) => s.status === 'failed');
          const failBotId = `ai_${Date.now()}_bot16_err`;
          pipelineResultsMapRef.current.set(failBotId, delivery);
          const failTurn: AiChatTurn = {
            id: failBotId,
            role: 'assistant',
            text: `⚠️ ${formattedErr}${failedStage ? `\n(Przerwano na: ${failedStage.title})` : ''}`,
            createdAt: Date.now(),
            modelLabel: `${formatAiProviderDisplayLabel(runProvider, resolvedModelId)} · Błąd etapu`,
            createdCount: 0,
            createdSummary: delivery.summary || 'Błąd potoku (płótno nienaruszone)',
            pipelineMetrics: {
              runId: delivery.runId,
              stagesCompleted: delivery.stages.filter((s) => s.status === 'completed').length,
              visualScore: delivery.verification?.visualReport.visualScore ?? 0,
              structuralScore: delivery.verification?.structuralReport.score ?? 0,
              overallScore: delivery.verification?.overallScore ?? 0,
              durationMs: delivery.durationMs,
              singleUndoStep: false,
            },
          };
          onMessagesChange([...nextHistory, failTurn]);
          return;
        }

        let delivered = false;
        if (
          delivery.success &&
          !delivery.cancelled &&
          delivery.finalElements &&
          (previewDiffBeforeApply ||
            delivery.finalElements.some((el) => el.isDeleted))
        ) {
          const liveNow = getLiveVisibleState ? getLiveVisibleState().elements : elements;
          const wm =
            onCaptureWatermark?.() ??
            captureSceneWatermark(liveInitial.elements, liveInitial.revision ?? 0, '');
          const diffSummary = buildAiDiffSummary({
            baseElements: liveNow,
            proposedElements: delivery.finalElements,
          });
          setPendingDiffModal({
            title: `Podgląd zmian AI (${delivery.executedMode ?? pipelineMode})`,
            summary: diffSummary,
            baseWatermark: wm,
            selectedIds: delivery.finalSelectedIds,
            camera: delivery.finalCamera,
            theme: delivery.finalTheme,
            activeTool: delivery.finalTool,
            toast: delivery.summary,
          });
          delivered = true;
        } else if (delivery.success && !delivery.cancelled && onCommitAtomicDelivery) {
          delivered = onCommitAtomicDelivery(delivery);
        } else if (delivery.success && delivery.finalElements && onApplyAgentState) {
          onApplyAgentState({
            elements: delivery.finalElements,
            selectedIds: delivery.finalSelectedIds,
            camera: delivery.finalCamera,
            theme: delivery.finalTheme,
            activeTool: delivery.finalTool,
            toast: delivery.summary,
            label: `AI: ${delivery.plan?.title ?? effectivePrompt.slice(0, 40)}`,
          });
          delivered = true;
        }

        const botId = `ai_${Date.now()}_bot16`;
        pipelineResultsMapRef.current.set(botId, delivery);

        if (delivery.finalElements && !delivered && !delivery.cancelled) {
          setError(
            delivery.error ||
              'Nie udało się zapisać wygenerowanych zmian na płótnie (konflikt z aktywną sceną).',
          );
        }

        const activeLbl = usedAutoOllamaRescue
          ? `🦙 Awaryjna Ollama (${resolvedModelId.replace(/^ollama:/, '')}) · ${delivery.executedMode ?? '16-Stage'} (${delivery.durationMs}ms)`
          : `${formatAiProviderDisplayLabel(runProvider, resolvedModelId)} · ${delivery.executedMode ?? '16-Stage'} (${delivery.durationMs}ms)`;

        const displayReplyText =
          delivery.finalElements && !delivered && !delivery.cancelled && !delivery.replyText.startsWith('⚠️')
            ? `⚠️ Zmiany nie zostały zatwierdzone na płótnie.\n\n${delivery.replyText}`
            : delivery.replyText;

        const botTurn: AiChatTurn = {
          id: botId,
          role: 'assistant',
          text: displayReplyText,
          createdAt: Date.now(),
          modelLabel: activeLbl,
          createdCount: delivered ? (delivery.generationResult?.createdElementIds.length ?? 0) : 0,
          createdSummary: delivery.cancelled
            ? 'Anulowano (widoczna tablica nienaruszona)'
            : delivered
              ? delivery.summary
              : !delivery.committedToVisibleCanvas && delivery.intent?.requiresCanvasMutation
                ? 'Brak zmian na płótnie (odpowiedź tylko tekstowa)'
                : delivery.error || delivery.summary,
          pipelineMetrics: {
            runId: delivery.runId,
            stagesCompleted: delivery.stages.filter((s) => s.status === 'completed').length,
            visualScore: delivery.verification?.visualReport.visualScore ?? 0,
            structuralScore: delivery.verification?.structuralReport.score ?? 0,
            overallScore: delivery.verification?.overallScore ?? 0,
            durationMs: delivery.durationMs,
            singleUndoStep: delivery.registeredSingleUndoStep,
          },
        };
        onMessagesChange([...nextHistory, botTurn]);
      } catch (err) {
        setError(formatPuterError(err));
      } finally {
        setLoading(false);
        setStageProgress(null);
        setToolRoundStatus(null);
        onPipelineProgress?.(null);
        localAbortRef.current = null;
        if (pipelineAbortRef) pipelineAbortRef.current = null;
      }
      return;
    }

    const directAbortCtrl = new AbortController();
    localAbortRef.current = directAbortCtrl;
    if (pipelineAbortRef) pipelineAbortRef.current = directAbortCtrl;
    setLoading(true);
    try {
      const liveSnap = getLiveVisibleState?.();
      const baseElements = liveSnap?.elements ?? elements;
      const baseSelectedIds = liveSnap?.selectedIds ?? selectedIds;
      const baseWatermark =
        onCaptureWatermark?.() ??
        captureSceneWatermark(baseElements, liveSnap?.revision ?? 0, '');

      semanticMemoryRef.current.syncFromScene(baseElements, effectivePrompt);
      const semanticContext = includeContext
        ? semanticMemoryRef.current.buildPromptMemoryContext(effectivePrompt, baseSelectedIds)
        : '';

      const agentState: AgentCanvasState = {
        elements: baseElements,
        selectedIds: baseSelectedIds,
        camera: liveSnap?.camera ?? camera,
        viewportWidth: liveSnap?.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1280),
        viewportHeight: liveSnap?.viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 720),
        theme: liveSnap?.theme ?? theme,
        activeTool: liveSnap?.activeTool ?? activeTool,
      };
      const execCtx = createAgentExecutionContext(agentState);
      const spatialContext = includeContext
        ? `${formatSpatialContextForAi(agentState)}${semanticContext ? `\n\n${semanticContext}` : ''}`
        : '';
      const catalogSummary = autoCreateNotes ? buildCatalogPromptSummary() : '';
      const selElements = baseElements.filter((e) => baseSelectedIds.includes(e.id));
      const dynamicSelection = selectRelevantCanvasTools(effectivePrompt, {
        hasSelection: baseSelectedIds.length > 0,
        elementCount: baseElements.length,
        selectedTypes: selElements.map((e) => e.type),
        selectedHasFrontendCode: selElements.some((e) => Boolean((e.customData as { frontendCode?: { enabled?: boolean } } | undefined)?.frontendCode?.enabled)),
        mode: pipelineMode === 'auto' ? 'smart' : pipelineMode,
        includeWorkspaceTools: true,
        maxTools:
          chosenProvider === 'groq' || chosenProvider === 'ollama'
            ? 14
            : chosenProvider === 'puter'
              ? undefined
              : 24,
      });

      const promptMsgs = buildConversationalAiMessages(
        messages,
        effectivePrompt,
        canvasSummary,
        includeContext,
        autoCreateNotes,
        {
          spatialContext,
          catalogSummary,
          toolsEnabled: autoCreateNotes,
        },
      );

      if (attachedImg && promptMsgs.length > 0) {
        const lastIdx = promptMsgs.length - 1;
        const lastMsg = promptMsgs[lastIdx];
        const txt = typeof lastMsg.content === 'string' ? lastMsg.content : effectivePrompt;
        const multiContent: PuterAiContentPart[] = [
          {
            type: 'text',
            text: `${txt}\n(Użytkownik załączył zrzut ekranu — odwzoruj elementy widoczne na obrazku na tablicy za pomocą Smart Blocków i Custom HTML+CSS.)`,
          },
          { type: 'image_url', image_url: { url: attachedImg } },
        ];
        promptMsgs[lastIdx] = { ...lastMsg, content: multiContent };
      }

      const targetModelStr =
        chosenProvider === 'ollama'
          ? `ollama:${forceOllamaModel || ollamaModel || ollamaStatus?.lightestModel?.name || OLLAMA_LIGHTEST_FALLBACK_NAME}`
          : resolveActiveProviderModelString(chosenProvider);

      const { text: rawReply, nativeToolCallsExecuted, usage, modelUsed: actualModelUsed } = await runPuterAiAgentChat(
        promptMsgs,
        targetModelStr,
        autoCreateNotes
          ? {
              tools: dynamicSelection.tools,
              maxToolRounds: 6,
              provider: chosenProvider,
              signal: directAbortCtrl.signal,
              disableOllamaRescue: !autoOllamaRescue,
              onToolRoundProgress: (info) => {
                setToolRoundStatus(
                  info.toolName
                    ? `🔧 ${info.toolName} (runda ${info.round})`
                    : info.message ?? null,
                );
              },
              onToolCall: (toolName, args) =>
                isWorkspaceAiTool(toolName)
                  ? executeWorkspaceAiToolCall(toolName, args, execCtx, { isGuest })
                  : executeCanvasToolCall(toolName, args, execCtx),
            }
          : {
              provider: chosenProvider,
              signal: directAbortCtrl.signal,
              disableOllamaRescue: !autoOllamaRescue,
              onToolRoundProgress: (info) => setToolRoundStatus(info.message ?? null),
            },
      );
      setPuterReady(true);
      setSignedIn(isPuterSignedIn());

      const { cx, cy, layoutOptions } = getLayoutContext();
      let cleanChatText = rawReply.replace(/```(?:json)?\s*[\s\S]*?```/gi, '').trim();
      let createdSummary: string | undefined;
      let createdCount = 0;

      if (autoCreateNotes && nativeToolCallsExecuted === 0) {
        const fallbackCalls = extractToolCallsFromTextFallback(rawReply);
        if (fallbackCalls.length > 0) {
          for (const call of fallbackCalls) {
            if (isWorkspaceAiTool(call.name)) {
              await executeWorkspaceAiToolCall(call.name, call.args, execCtx, { isGuest });
            } else {
              executeCanvasToolCall(call.name, call.args, execCtx);
            }
          }
        } else {
          const parsed = parseConversationalAiReply(rawReply, layoutOptions, cx, cy);
          cleanChatText = parsed.chatText;
          createdSummary = parsed.createdSummary;
          createdCount = parsed.createdElements.length;
          if (parsed.createdElements.length > 0) {
            execCtx.state.elements.push(...parsed.createdElements);
            execCtx.lastCreatedIds.push(
              ...parsed.createdElements.filter((e) => e.type !== 'frame').map((e) => e.id),
            );
            execCtx.changedElements = true;
          }
        }
      }

      if (execCtx.changedElements) {
        execCtx.state.elements = computeCollisionFreeEdgeLabels(execCtx.state.elements);
      }

      const okLogs = execCtx.logs.filter((l) => l.ok);
      if (okLogs.length > 0 && !createdSummary) {
        createdSummary = okLogs.slice(0, 3).map((l) => l.summary).join(' · ');
        createdCount = execCtx.lastCreatedIds.length || okLogs.length;
      }
      if (!cleanChatText && okLogs.length > 0) {
        cleanChatText = `Wykonano na tablicy: ${okLogs.map((l) => l.summary).join('; ')}.`;
      }

      const toolsUsed = Array.from(new Set(okLogs.map((l) => l.tool)));
      if (okLogs.length > 0) {
        semanticMemoryRef.current.recordIntentChange(
          effectivePrompt,
          execCtx.lastCreatedIds,
          createdSummary ?? `${okLogs.length} operacji narzędziowych`,
        );
      }
      const providerBadge = formatAiProviderDisplayLabel(chosenProvider, actualModelUsed);
      const botTurn: AiChatTurn = {
        id: `ai_${Date.now()}_b`,
        role: 'assistant',
        text: cleanChatText || rawReply.trim(),
        createdAt: Date.now(),
        modelLabel: `${providerBadge} (${dynamicSelection.tools.length}/${dynamicSelection.totalAvailable} narzędzi · ${usage.totalTokens} tok)`,
        createdCount,
        createdSummary,
        toolsUsed: toolsUsed.length > 0 ? toolsUsed : undefined,
      };
      onMessagesChange([...nextHistory, botTurn]);

      if (
        execCtx.changedElements
        || execCtx.changedSelection
        || execCtx.changedCamera
        || execCtx.changedTheme
        || execCtx.changedTool
      ) {
        const nextSel = execCtx.changedSelection
          ? execCtx.state.selectedIds
          : execCtx.lastCreatedIds.length > 0
            ? execCtx.lastCreatedIds
            : undefined;
        const liveNow = getLiveVisibleState?.().elements ?? baseElements;
        const recon = execCtx.changedElements
          ? reconcileProposedWithLiveScene({
              watermark: baseWatermark,
              liveElements: liveNow,
              proposedElements: execCtx.state.elements,
              source: 'ai',
              conflictPolicy: 'rebase_disjoint',
            })
          : null;

        if (
          recon &&
          (previewDiffBeforeApply || recon.conflicts.length > 0 || recon.aiDeletedIds.length > 0) &&
          execCtx.changedElements
        ) {
          const diffSummary = buildAiDiffSummary({
            baseElements: liveNow,
            proposedElements: recon.mergedElements,
            conflicts: recon.conflicts,
            lockedBlockedIds: recon.lockedBlockedIds,
          });
          setPendingDiffModal({
            title:
              recon.conflicts.length > 0
                ? '⚠ Równoczesna zmiana — Zatwierdź lub scal zmiany AI'
                : 'Podgląd zmian AI (Diff Preview)',
            summary: diffSummary,
            baseWatermark,
            selectedIds: nextSel,
            camera: execCtx.changedCamera ? execCtx.state.camera : undefined,
            theme: execCtx.changedTheme ? execCtx.state.theme : undefined,
            activeTool: execCtx.changedTool ? execCtx.state.activeTool : undefined,
            toast: createdSummary,
          });
        } else if (onApplyAgentState) {
          onApplyAgentState({
            elements: execCtx.changedElements ? execCtx.state.elements : undefined,
            selectedIds: nextSel,
            camera: execCtx.changedCamera ? execCtx.state.camera : undefined,
            theme: execCtx.changedTheme ? execCtx.state.theme : undefined,
            activeTool: execCtx.changedTool ? execCtx.state.activeTool : undefined,
            toast: createdSummary,
            watermark: baseWatermark,
            label: `AI Tools: ${effectivePrompt.slice(0, 40)}`,
          });
        } else if (execCtx.changedElements) {
          const added = execCtx.state.elements.slice(baseElements.length);
          if (added.length > 0) onInsertElements(added, createdSummary);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Przerwano generowanie AI.');
      } else {
        setError(formatPuterError(err));
      }
    } finally {
      setLoading(false);
      setToolRoundStatus(null);
      localAbortRef.current = null;
      if (pipelineAbortRef) pipelineAbortRef.current = null;
    }
  };

  autoRunnerRef.current = {
    send: (p) => sendMessage(p),
    offline: (p) => handleRunOfflineFallback(p),
  };

  const handlePinMessageAsNote = (turnText: string) => {
    const slot = findFreeSpace(
      {
        elements,
        selectedIds,
        camera,
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
        viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
        theme,
        activeTool,
      },
      240,
      180,
      { relation: 'viewport' },
    );
    const note = createQuickNoteFromChatText(turnText, slot.x, slot.y, 'summary');
    onInsertElements([note], 'Przypięto odpowiedź AI jako notatkę na tablicy');
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  const cardBg = isDark
    ? 'border-[#363640] bg-[#1b1b22]/96 text-slate-100'
    : 'border-slate-200 bg-white/96 text-slate-800';

  return (
    <aside
      className={`absolute top-16 right-3 z-30 flex h-[calc(100vh-6.2rem)] w-[408px] max-w-[94vw] flex-col rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${cardBg}`}
    >
      {/* Header + Compact Single-Bar Active Provider Switcher */}
      {(() => {
        const activeMeta = getAiProviderMeta(aiProvider);
        const activeConfigured =
          aiProvider === 'puter'
            ? signedIn || puterReady
            : aiProvider === 'ollama'
              ? Boolean(ollamaStatus?.available)
              : isSpecificProviderConfigured(aiProvider);
        const activeMasked =
          aiProvider === 'gemini'
            ? getGeminiApiKey()
              ? maskGeminiKey(getGeminiApiKey())
              : ''
            : aiProvider === 'groq'
              ? getGroqApiKey()
                ? maskGroqKey(getGroqApiKey()!)
                : ''
              : isCompatProviderId(aiProvider)
                ? maskCompatApiKey(aiProvider)
                : '';
        const activeModels: Array<{ id: string; label: string; hint: string }> = (() => {
          void modelsRev;
          if (aiProvider === 'gemini') {
            const live = getCachedLiveGeminiModels();
            const src = live.length > 0 ? live : [...CURATED_GEMINI_MODELS];
            return src.map((m) => ({ id: m.id, label: m.label, hint: m.tag }));
          }
          if (aiProvider === 'groq') {
            const live = getCachedLiveGroqModels();
            const src = live.length > 0 ? live : CURATED_GROQ_MODELS;
            return src.map((m) => ({ id: m.id, label: m.label, hint: m.speedHint }));
          }
          if (isCompatProviderId(aiProvider)) {
            return getCachedLiveCompatModels(aiProvider).map((m) => ({
              id: m.id,
              label: m.label,
              hint: m.tag,
            }));
          }
          return [];
        })();
        const filteredDirectory = pickerSearch.trim()
          ? AI_PROVIDER_DIRECTORY.filter((p) => {
              const q = pickerSearch.trim().toLowerCase();
              return (
                p.shortLabel.toLowerCase().includes(q) ||
                p.label.toLowerCase().includes(q) ||
                p.freeBadge.toLowerCase().includes(q)
              );
            })
          : AI_PROVIDER_DIRECTORY.filter((p) => p.category === pickerCategory);
        const currentShortModel =
          aiProvider === 'ollama'
            ? ollamaModel
            : aiProvider === 'puter'
              ? 'Auto'
              : (byokModel.split('/').pop() || byokModel);

        return (
          <>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded-md bg-gradient-to-r from-[#6965db] to-indigo-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {activeMeta.icon} {activeMeta.shortLabel}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      activeConfigured
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {aiProvider === 'puter'
                      ? signedIn
                        ? 'Połączono ✓'
                        : puterReady
                          ? 'SDK gotowe'
                          : 'Wymaga Puter'
                      : aiProvider === 'ollama'
                        ? ollamaStatus?.available
                          ? 'Lokalna ✓'
                          : 'Sprawdź 11434'
                        : activeConfigured
                          ? activeMasked
                            ? `${activeMasked} ✓`
                            : 'Gotowe ✓'
                          : 'Wymaga klucza'}
                  </span>
                </div>
                <h2 className="mt-1 text-sm font-bold">Rozmawiaj i twórz notatki</h2>
              </div>
              <div className="flex items-center gap-1">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onMessagesChange([]);
                      setError(null);
                    }}
                    title="Wyczyść historię rozmowy"
                    className="rounded-lg px-2 py-1 text-[11px] opacity-65 hover:bg-slate-500/15 hover:opacity-100"
                  >
                    Wyczyść
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg px-2 py-1 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Single compact bar: 1 active engine selector + 1 gear toggle (never 10 buttons on 1 panel) */}
            <div className="relative mb-2 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAiPickerOpen((v) => !v)}
                  className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    aiPickerOpen
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : isDark
                        ? 'border-slate-700 bg-[#14141d] hover:border-slate-500'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <span>{activeMeta.icon}</span>
                    <span className="truncate">{activeMeta.shortLabel}</span>
                    <span className="truncate font-normal opacity-60">· {currentShortModel}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        activeConfigured ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                    />
                    <span className="text-[10px] opacity-70">{aiPickerOpen ? '▲' : '▾'}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAiConfigOpen((v) => !v);
                    setAiPickerOpen(false);
                  }}
                  title="Konfiguruj aktywny silnik AI"
                  className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    aiConfigOpen
                      ? 'border-indigo-500 bg-indigo-500/15 text-[#6965db]'
                      : isDark
                        ? 'border-slate-700 opacity-80 hover:opacity-100'
                        : 'border-slate-200 opacity-80 hover:opacity-100'
                  }`}
                >
                  ⚙ {aiConfigOpen ? 'Ukryj' : 'Klucz'}
                </button>
              </div>

              {/* Categorized Floating AI Picker Popover (max 4-5 per category, closes on select) */}
              {aiPickerOpen && (
                <div
                  className={`absolute left-0 right-0 top-10 z-40 rounded-2xl border p-2.5 shadow-2xl ${
                    isDark
                      ? 'border-slate-700 bg-[#151520] text-slate-100'
                      : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <div className="mb-2 grid grid-cols-3 gap-1">
                    {AI_CATEGORY_LABELS.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setPickerCategory(cat.id);
                          setPickerSearch('');
                        }}
                        className={`truncate rounded-lg border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                          !pickerSearch.trim() && pickerCategory === cat.id
                            ? 'border-indigo-500 bg-indigo-500/15 text-[#6965db]'
                            : isDark
                              ? 'border-slate-700/80 opacity-75 hover:opacity-100'
                              : 'border-slate-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="search"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Filtruj z 13 silników AI..."
                    className={`mb-2 w-full rounded-lg border px-2.5 py-1 text-[11px] outline-none ${
                      isDark
                        ? 'border-slate-700 bg-[#1b1b26] text-slate-100'
                        : 'border-slate-200 bg-slate-50 text-slate-900'
                    }`}
                  />
                  <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
                    {filteredDirectory.map((entry) => {
                      const ready =
                        entry.id === 'puter'
                          ? signedIn || puterReady
                          : entry.id === 'ollama'
                            ? Boolean(ollamaStatus?.available)
                            : isSpecificProviderConfigured(entry.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => selectActiveProvider(entry.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                            aiProvider === entry.id
                              ? 'border-indigo-500 bg-indigo-500/15'
                              : isDark
                                ? 'border-slate-800 bg-[#1a1a25]/60 hover:border-slate-600'
                                : 'border-slate-100 bg-slate-50/70 hover:border-slate-300'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold">
                              <span>{entry.icon}</span>
                              <span className="truncate">{entry.label}</span>
                            </div>
                            <div className="truncate text-[9.5px] opacity-65">{entry.freeBadge}</div>
                          </div>
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              ready ? 'bg-emerald-500' : 'bg-slate-400/50'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Collapsible 1-Provider Configuration Panel */}
              {aiConfigOpen && aiProvider === 'puter' && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-xl border p-2 text-[11px] ${
                    isDark ? 'border-slate-700/80 bg-[#13131b]' : 'border-slate-200 bg-slate-50/90'
                  }`}
                >
                  <span className="text-[10.5px] opacity-80">Darmowa chmura GPT / Gemini / Claude bez klucza.</span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleConnectPuter()}
                    className="shrink-0 rounded-lg bg-[#6965db] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#5753d0] disabled:opacity-50"
                  >
                    {signedIn ? 'Odśwież' : 'Połącz Puter'}
                  </button>
                </div>
              )}

              {aiConfigOpen && aiProvider === 'ollama' && (
                <div
                  className={`space-y-1.5 rounded-xl border p-2 text-[11px] ${
                    isDark ? 'border-slate-700/80 bg-[#13131b]' : 'border-slate-200 bg-slate-50/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <select
                      aria-label="Model Ollama"
                      value={ollamaModels.some((m) => m.name === ollamaModel) ? ollamaModel : ollamaModels[0]?.name ?? ollamaModel}
                      onChange={(e) => {
                        setOllamaModel(e.target.value);
                        setOllamaModelId(e.target.value);
                      }}
                      className={`min-w-0 flex-1 rounded-lg border px-1.5 py-1 text-[10px] font-semibold ${
                        isDark ? 'border-slate-700 bg-[#1b1b24] text-slate-200' : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      {ollamaModels.length > 0 ? (
                        ollamaModels.map((m, idx) => (
                          <option key={m.name} value={m.name}>
                            {idx === 0 ? `✨ Najlżejszy: ${m.name} (${m.sizeLabel})` : `${m.name} (${m.sizeLabel})`}
                          </option>
                        ))
                      ) : (
                        <option value={OLLAMA_LIGHTEST_FALLBACK_NAME}>
                          {OLLAMA_LIGHTEST_FALLBACK_NAME} (domyślny lekki)
                        </option>
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={ollamaProbing}
                      onClick={() => void handleProbeOllama(false)}
                      className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {ollamaProbing ? '...' : 'Wykryj'}
                    </button>
                  </div>
                  <div className="text-[10px] opacity-80">
                    {ollamaStatus?.available ? (
                      <span className="font-semibold text-emerald-500">
                        ✓ Ollama aktywna · najlżejszy: {ollamaStatus.lightestModel?.name ?? ollamaModel}
                      </span>
                    ) : (
                      <span className="text-amber-500">
                        ⚠ Uruchom w terminalu: <code>ollama run {OLLAMA_LIGHTEST_FALLBACK_NAME}</code>
                      </span>
                    )}
                  </div>
                </div>
              )}

              {aiConfigOpen && aiProvider !== 'puter' && aiProvider !== 'ollama' && (
                <div
                  className={`space-y-1.5 rounded-xl border p-2 text-[11px] ${
                    isDark ? 'border-slate-700/80 bg-[#13131b]' : 'border-slate-200 bg-slate-50/90'
                  }`}
                >
                  {aiProvider === 'openrouter' && (
                    <button
                      type="button"
                      disabled={byokTesting}
                      onClick={() => {
                        setByokTesting(true);
                        setError(null);
                        void startOpenRouterPkceLogin({
                          persistLocal: byokPersistLocal,
                          onCancel: () => {
                            setByokTesting(false);
                          },
                          onSuccess: async (key) => {
                            try {
                              const check = await testCompatProviderConnection('openrouter', key);
                              setAiProviderPreference('openrouter');
                              const chosen = check.models.some((m) => m.id === 'openrouter/free')
                                ? 'openrouter/free'
                                : check.sampleModel ?? check.models[0]?.id ?? 'openrouter/free';
                              setByokModel(chosen);
                              setCompatModelId('openrouter', chosen);
                              setByokKeyInput('');
                              setModelsRev((v) => v + 1);
                              setByokTestStatus({
                                ok: true,
                                text: check.ok
                                  ? `✓ OpenRouter OAuth (${chosen})`
                                  : '✓ Połączono z OpenRouter (OAuth)',
                              });
                            } finally {
                              setByokTesting(false);
                            }
                          },
                          onError: (msg) => {
                            setError(msg);
                            setByokTestStatus({ ok: false, text: msg });
                            setByokTesting(false);
                          },
                        }).catch((err) => {
                          setError(formatPuterError(err));
                          setByokTesting(false);
                        });
                      }}
                      className="w-full rounded-lg bg-gradient-to-r from-[#6965db] to-indigo-500 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:from-[#5753d0] hover:to-indigo-400 disabled:opacity-60"
                    >
                      {byokTesting ? 'Łączenie z OpenRouter...' : '🔐 Połącz z OpenRouter (Google / 1 klik)'}
                    </button>
                  )}

                  {aiProvider === 'custom' && (
                    <input
                      type="url"
                      aria-label="Custom OpenAI Base URL"
                      value={customBaseUrlInput}
                      onChange={(e) => setCustomBaseUrlInput(e.target.value)}
                      onBlur={() => setCompatCustomBaseUrl(customBaseUrlInput)}
                      placeholder="Base URL np. http://127.0.0.1:1234/v1"
                      className={`w-full rounded-lg border px-2 py-1 text-[10.5px] outline-none ${
                        isDark ? 'border-slate-700 bg-[#1b1b24] text-slate-100' : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                  )}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="password"
                      aria-label={`Klucz API ${activeMeta.shortLabel}`}
                      value={byokKeyInput}
                      onChange={(e) => setByokKeyInput(e.target.value)}
                      onBlur={() => {
                        if (byokKeyInput.trim().length >= 16) {
                          commitActiveByokKey(aiProvider, byokKeyInput);
                        }
                      }}
                      placeholder={
                        activeMasked
                          ? `Aktywny (${activeMasked}) — podmień klucz...`
                          : isCompatProviderId(aiProvider)
                            ? `Wklej klucz (${COMPAT_PROVIDER_CONFIGS[aiProvider].keyPrefixHint})`
                            : aiProvider === 'gemini'
                              ? 'Wklej klucz Gemini (AIza...)'
                              : 'Wklej klucz Groq (gsk_...)'
                      }
                      className={`min-w-0 flex-1 rounded-lg border px-2 py-1 text-[11px] outline-none ${
                        isDark ? 'border-slate-700 bg-[#1b1b24] text-slate-100' : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!commitActiveByokKey(aiProvider, byokKeyInput)) {
                          setError(`Wklej poprawny klucz ${activeMeta.shortLabel} przed zapisaniem.`);
                        }
                      }}
                      className="rounded-lg bg-[#6965db] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#5753d0]"
                    >
                      Zapisz
                    </button>
                    <button
                      type="button"
                      disabled={byokTesting}
                      onClick={() => void handleTestActiveByokKey()}
                      title="Zweryfikuj klucz i odśwież listę modeli"
                      className="rounded-lg border border-indigo-400/50 bg-indigo-500/10 px-2 py-1 text-[10px] font-semibold text-[#6965db] hover:bg-indigo-500/20 disabled:opacity-50"
                    >
                      {byokTesting ? '...' : 'Testuj'}
                    </button>
                    {activeMasked && (
                      <button
                        type="button"
                        onClick={() => {
                          if (aiProvider === 'gemini') clearGeminiApiKey();
                          else if (aiProvider === 'groq') clearGroqApiKey();
                          else if (isCompatProviderId(aiProvider)) clearCompatApiKey(aiProvider);
                          setByokKeyInput('');
                          setByokTestStatus(null);
                          setModelsRev((v) => v + 1);
                        }}
                        title="Usuń zapisany klucz"
                        className="rounded-lg border border-rose-500/40 px-2 py-1 text-[10px] text-rose-500 hover:bg-rose-500/10"
                      >
                        Usuń
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <select
                      aria-label={`Model ${activeMeta.shortLabel}`}
                      value={activeModels.some((m) => m.id === byokModel) ? byokModel : activeModels[0]?.id ?? byokModel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setByokModel(val);
                        if (aiProvider === 'gemini') setGeminiModelId(val);
                        else if (aiProvider === 'groq') setGroqModelId(val);
                        else if (isCompatProviderId(aiProvider)) setCompatModelId(aiProvider, val);
                      }}
                      className={`min-w-0 flex-1 rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold ${
                        isDark ? 'border-slate-700 bg-[#1b1b24] text-slate-200' : 'border-slate-300 bg-white text-slate-800'
                      }`}
                    >
                      {activeModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.hint}
                        </option>
                      ))}
                    </select>
                    <label
                      className="flex shrink-0 cursor-pointer items-center gap-1 text-[10px] opacity-80"
                      title="Zapisz klucz w localStorage przeglądarki"
                    >
                      <input
                        type="checkbox"
                        checked={byokPersistLocal}
                        onChange={(e) => {
                          const persist = e.target.checked;
                          setByokPersistLocal(persist);
                          if (aiProvider === 'gemini') {
                            const cur = getGeminiApiKey();
                            if (cur) setGeminiApiKey(cur, persist);
                          } else if (aiProvider === 'groq') {
                            const cur = getGroqApiKey();
                            if (cur) setGroqApiKey(cur, persist);
                          } else if (isCompatProviderId(aiProvider)) {
                            const cur = getCompatApiKey(aiProvider);
                            if (cur) setCompatApiKey(aiProvider, cur, persist);
                          }
                        }}
                        className="accent-[#6965db]"
                      />
                      <span>Zapamiętaj</span>
                    </label>
                  </div>
                  {byokTestStatus && (
                    <div
                      className={`rounded-lg px-2 py-1 text-[10px] ${
                        byokTestStatus.ok
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-rose-500/15 text-rose-500'
                      }`}
                    >
                      {byokTestStatus.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        );
      })()}

      {/* Chat context toggles */}
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] opacity-80">
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={includeContext}
            onChange={(e) => setIncludeContext(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>
            Widzi tablicę ({selectedElements.length > 0 ? `zazn. ${selectedElements.length}` : `${elements.length} el.`})
          </span>
        </label>
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={autoCreateNotes}
            onChange={(e) => setAutoCreateNotes(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>Pełny dostęp do narzędzi</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1">
          <input
            type="checkbox"
            checked={wrapFrame}
            onChange={(e) => setWrapFrame(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>Ramka</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1" title="Używa izolowanej niewidzialnej tablicy roboczej i adaptacyjnego potoku weryfikacji">
          <input
            type="checkbox"
            checked={useStagingAgent}
            onChange={(e) => setUseStagingAgent(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>Staging AI</span>
        </label>
        <label className="flex cursor-pointer items-center gap-1" title="Podgląd dodawanych, zmienianych i usuwanych obiektów przed zapisaniem">
          <input
            type="checkbox"
            checked={previewDiffBeforeApply}
            onChange={(e) => setPreviewDiffBeforeApply(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>Diff Preview</span>
        </label>
        <label
          className="flex cursor-pointer items-center gap-1"
          title="Jeśli Puter AI lub Groq zawiedzie, automatycznie spróbuje wykonać zapytanie na najlżejszym lokalnym modelu Ollamy"
        >
          <input
            type="checkbox"
            checked={autoOllamaRescue}
            onChange={(e) => setAutoOllamaRescue(e.target.checked)}
            className="accent-emerald-500"
          />
          <span>🦙 Auto-Ollama</span>
        </label>
        <select
          aria-label="Tryb potoku AI"
          value={pipelineMode}
          onChange={(e) => setPipelineMode(e.target.value as PipelineAdaptiveMode)}
          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
            isDark ? 'border-slate-700 bg-[#131319] text-slate-200' : 'border-slate-300 bg-white text-slate-700'
          }`}
          title="4 poziomy pracy AI: Instant / Smart / Advanced / Autonomous"
        >
          <option value="auto">Tryb: Auto</option>
          <option value="instant">⚡ Instant (szybka edycja)</option>
          <option value="smart">🧠 Smart (notatki i proste diagramy)</option>
          <option value="advanced">🏗 Advanced (złożona architektura)</option>
          <option value="autonomous">🚀 Autonomous (pełne 16 etapów)</option>
        </select>
      </div>
      <AiDiffPreviewModal
        open={Boolean(pendingDiffModal)}
        title={pendingDiffModal?.title ?? 'Podgląd zmian AI'}
        summary={pendingDiffModal?.summary ?? null}
        theme={theme}
        onCancel={() => setPendingDiffModal(null)}
        onAccept={(finalSummary) => {
          if (!pendingDiffModal) return;
          const liveNow = getLiveVisibleState?.().elements ?? elements;
          const patched = applyPartialDiffSelection(liveNow, finalSummary);
          onApplyAgentState?.({
            elements: patched,
            selectedIds: pendingDiffModal.selectedIds,
            camera: pendingDiffModal.camera,
            theme: pendingDiffModal.theme,
            activeTool: pendingDiffModal.activeTool,
            toast:
              pendingDiffModal.toast ??
              `Zastosowano ${finalSummary.acceptedCount} zatwierdzonych zmian AI`,
            label: 'AI Diff Apply',
          });
          setPendingDiffModal(null);
        }}
      />

      {/* Message stream */}
      <div
        ref={scrollRef}
        className={`mb-2.5 flex-1 space-y-2.5 overflow-y-auto rounded-xl border p-2.5 ${
          isDark ? 'border-slate-700/70 bg-[#131319]' : 'border-slate-200 bg-slate-50/75'
        }`}
      >
        {messages.length === 0 && (
          <div className="rounded-xl border border-indigo-400/25 bg-indigo-500/5 p-3 text-xs leading-relaxed">
            <p className="font-semibold text-[#6965db]">Cześć! Pogadajmy o Twojej tablicy.</p>
            <p className="mt-1 text-[11px] opacity-80">
              Możesz zapytać o architekturę, podsumować tablicę, poprosić o kolorowe notatki albo wspólny diagram — a każdą moją odpowiedź możesz jednym kliknięciem przypiąć na płótno.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? 'rounded-br-sm bg-[#6965db] text-white shadow-sm'
                    : isDark
                      ? 'rounded-bl-sm border border-slate-700 bg-[#23232d] text-slate-100'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800 shadow-sm'
                }`}
              >
                {msg.text}

                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {msg.toolsUsed.map((tool) => (
                      <span
                        key={tool}
                        className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#6965db]"
                      >
                        🔧 {tool}
                      </span>
                    ))}
                  </div>
                )}

                {msg.createdSummary && (
                  <div className="mt-2 rounded-lg bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-600">
                    ✓ {msg.createdSummary}
                  </div>
                )}
              </div>

              {!isUser && (
                <div className="mt-1 flex items-center gap-2 px-1 text-[10px] opacity-65">
                  {msg.modelLabel && <span>{msg.modelLabel}</span>}
                  <button
                    type="button"
                    onClick={() => handlePinMessageAsNote(msg.text)}
                    className="font-semibold text-[#6965db] hover:underline"
                  >
                    📌 Przypnij jako notatkę
                  </button>
                  {pipelineResultsMapRef.current.has(msg.id) && onInspectPipelineResult && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = pipelineResultsMapRef.current.get(msg.id);
                        if (res) onInspectPipelineResult(res);
                      }}
                      className="font-semibold text-emerald-500 hover:underline"
                    >
                      🔬 Inspekcja 16 etapów
                      {msg.pipelineMetrics?.overallScore !== undefined
                        ? ` (${msg.pipelineMetrics.overallScore}/100)`
                        : ''}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-start">
            <div
              className={`rounded-2xl rounded-bl-sm border px-3 py-2 text-xs italic opacity-85 ${
                isDark ? 'border-slate-700 bg-[#23232d]' : 'border-slate-200 bg-white'
              }`}
            >
              {toolRoundStatus
                ? toolRoundStatus
                : `${formatAiProviderDisplayLabel(aiProvider)} myśli i przygotowuje odpowiedź...`}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mb-2 rounded-xl border border-rose-400/50 bg-rose-500/10 p-2 text-[11px] text-rose-500">
          <p className="font-medium break-words">{error}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {aiProvider !== 'puter' && aiProvider !== 'ollama' && (
              <button
                type="button"
                disabled={byokTesting}
                onClick={() => {
                  setAiConfigOpen(true);
                  void handleTestActiveByokKey();
                }}
                className="rounded bg-[#6965db] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#5753d0] disabled:opacity-50"
              >
                {byokTesting ? 'Testowanie...' : `Testuj ${getAiProviderMeta(aiProvider).shortLabel} i odśwież modele`}
              </button>
            )}
            {aiProvider === 'puter' && !signedIn && (
              <button
                type="button"
                onClick={() => void handleConnectPuter()}
                className="rounded bg-[#6965db] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#5753d0]"
              >
                Połącz Puter
              </button>
            )}
            {ollamaStatus?.available ? (
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  void sendMessage(
                    lastFailedPromptRef.current || input,
                    'ollama',
                    ollamaStatus.lightestModel?.name ?? ollamaModel,
                  )
                }
                className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                🦙 Ratuj najlżejszą Ollamą ({ollamaStatus.lightestModel?.name ?? ollamaModel})
              </button>
            ) : (
              <button
                type="button"
                disabled={ollamaProbing}
                onClick={() => void handleProbeOllama(true)}
                className="rounded border border-emerald-500/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-500 hover:bg-emerald-500/10"
              >
                🦙 Wykryj Ollamę
              </button>
            )}
            {Boolean(lastFailedPromptRef.current || input.trim()) && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleRunOfflineFallback()}
                className="rounded border border-indigo-400/50 px-2 py-0.5 text-[10px] font-semibold text-[#6965db] hover:bg-indigo-500/10 disabled:opacity-50"
              >
                ⚡ Wykonaj lokalnie (Offline AI)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Smart Context & Quick prompt chips */}
      <div className="mb-1.5 flex gap-1 overflow-x-auto pb-0.5">
        {contextPromptChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            disabled={loading}
            title={chip.reason}
            onClick={() => void sendMessage(chip.prompt)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition-colors ${
              isDark
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200 hover:bg-[#6965db] hover:text-white'
                : 'border-indigo-300/70 bg-indigo-50 text-indigo-700 hover:bg-[#6965db] hover:text-white'
            }`}
          >
            {chip.label}
          </button>
        ))}
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp.label}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(qp.prompt)}
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-colors ${
              isDark
                ? 'bg-[#262630] text-slate-200 hover:bg-[#6965db] hover:text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-[#6965db] hover:text-white'
            }`}
          >
            {qp.label}
          </button>
        ))}
      </div>

      {liveEstimate && useStagingAgent && (
        <div className="mb-1 flex items-center justify-between px-1 text-[10px] opacity-75">
          <span>
            🧠 {liveEstimate.complexityLabel}
          </span>
          <span className="font-mono text-[#6965db]">~{liveEstimate.estimatedSeconds}s (16 etapów)</span>
        </div>
      )}

      {attachedImageDataUrl && (
        <div className="mb-1.5 flex items-center justify-between gap-2 rounded-lg border border-indigo-400/40 bg-indigo-500/10 px-2 py-1 text-[10px]">
          <div className="flex items-center gap-2">
            <img
              src={attachedImageDataUrl}
              alt="Podgląd zrzutu"
              className="h-7 w-10 rounded border border-indigo-300/40 object-cover"
            />
            <span className="font-semibold text-[#6965db]">🖼 Zrzut ekranu gotowy do analizy Vision AI</span>
          </div>
          <button
            type="button"
            onClick={() => setAttachedImageDataUrl(null)}
            className="font-bold opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Chat composer */}
      <div
        className={`flex items-end gap-1.5 rounded-xl border p-1.5 ${
          isDark ? 'border-slate-700 bg-[#121218]' : 'border-slate-300 bg-slate-50'
        }`}
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageInputChange}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          title="Załącz zrzut ekranu (możesz też nacisnąć Ctrl+V w polu tekstu)"
          className="shrink-0 rounded-lg px-1.5 py-2 text-xs opacity-75 hover:bg-indigo-500/15 hover:opacity-100"
        >
          🖼
        </button>
        <button
          type="button"
          onClick={toggleVoiceDictation}
          title={voiceListening ? 'Zatrzymaj nagrywanie głosu' : 'Podyktuj polecenie głosem (PL)'}
          className={`shrink-0 rounded-lg px-1.5 py-2 text-xs transition-colors ${
            voiceListening
              ? 'animate-pulse bg-rose-500/20 text-rose-500'
              : 'opacity-75 hover:bg-indigo-500/15 hover:opacity-100'
          }`}
        >
          🎙
        </button>
        <textarea
          ref={inputRef}
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={handleComposerPaste}
          onKeyDown={handleInputKeyDown}
          placeholder="Napisz do AI lub wklej zrzut Ctrl+V..."
          className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-xs outline-none"
        />
        {loading && stageProgress ? (
          <button
            type="button"
            onClick={() => localAbortRef.current?.abort()}
            className="shrink-0 rounded-lg bg-rose-500 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-rose-600"
          >
            Anuluj ({stageProgress.currentStage}/16)
          </button>
        ) : (
          <button
            type="button"
            disabled={loading || (!input.trim() && !attachedImageDataUrl)}
            onClick={() => void sendMessage()}
            className="shrink-0 rounded-lg bg-[#6965db] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#5753d0] disabled:opacity-45"
          >
            Wyślij
          </button>
        )}
      </div>
    </aside>
  );
}
