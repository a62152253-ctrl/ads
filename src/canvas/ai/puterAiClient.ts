import type { BaseElement } from '../core/types';
import { getSmartBlockPayload } from '../smart/coreRegistry';
import { redactSensitiveTextForAi } from '../../core/permissions/AiPrivacyGuard';
import type { PuterToolDefinition } from './canvasToolDefinitions';
import {
  extractJsonBlock,
  repairAndParseJsonObject,
  stripReasoningThinkTags,
} from './jsonRepair';
import {
  formatAiProviderDisplayLabel,
  getConfiguredModelForProvider,
  resolveActiveProviderModelString,
} from './aiProviderSummary';
import {
  CURATED_GROQ_MODELS,
  GROQ_DEFAULT_MODEL,
  GroqApiError,
  callGroqChatCompletionRaw,
  clearGroqApiKey,
  fetchGroqAvailableModels,
  getAiProviderPreference,
  getCachedLiveGroqModels,
  getGroqApiKey,
  getGroqFallbackCandidates,
  getGroqModelId,
  isGroqConfigured,
  isGroqPersistedLocally,
  maskGroqKey,
  setAiProviderPreference,
  setGroqApiKey,
  setGroqModelId,
  testGroqConnection,
  type AiProviderId,
} from './groqByokClient';
import {
  CURATED_GEMINI_MODELS,
  GEMINI_DEFAULT_MODEL,
  GeminiApiError,
  callGeminiChatCompletionRaw,
  clearGeminiApiKey,
  fetchGeminiAvailableModels,
  getCachedLiveGeminiModels,
  getGeminiApiKey,
  getGeminiFallbackCandidates,
  getGeminiModelId,
  isGeminiConfigured,
  isGeminiPersistedLocally,
  maskGeminiKey,
  normalizeGeminiModelId,
  sanitizeGeminiApiErrorText,
  sanitizeJsonSchemaForGemini,
  sanitizeToolsForGemini,
  setGeminiApiKey,
  setGeminiModelId,
  testGeminiConnection,
  type GeminiModelOption,
} from './geminiByokClient';
import {
  COMPAT_PROVIDER_CONFIGS,
  COMPAT_PROVIDER_IDS,
  CompatAiApiError,
  callCompatChatCompletionRaw,
  clearCompatApiKey,
  completeOpenRouterPkceCallbackFromUrl,
  computePkceS256Challenge,
  buildOpenRouterPkceAuthUrl,
  exchangeOpenRouterPkceCode,
  fetchCompatAvailableModels,
  generatePkceVerifier,
  getCachedLiveCompatModels,
  getCompatApiKey,
  getCompatCustomBaseUrl,
  getCompatFallbackCandidates,
  getCompatModelId,
  isCompatConfigured,
  isCompatPersistedLocally,
  isCompatProviderId,
  maskCompatApiKey,
  sanitizeCompatApiErrorText,
  setCompatApiKey,
  setCompatCustomBaseUrl,
  setCompatModelId,
  startOpenRouterPkceLogin,
  testCompatProviderConnection,
  type AiCategoryId,
  type CompatModelOption,
  type CompatProviderConfig,
  type CompatProviderId,
} from './openAiCompatByokClient';
import {
  OLLAMA_LIGHTEST_FALLBACK_NAME,
  callOllamaChatCompletionRaw,
  getOllamaBaseUrlPreference,
  getOllamaModelId,
  pickLightestOllamaModel,
  probeLocalOllamaHealth,
  setOllamaBaseUrlPreference,
  setOllamaModelId,
  type OllamaHealthStatus,
  type OllamaModelInfo,
} from './ollamaClient';

export {
  CURATED_GROQ_MODELS,
  GROQ_DEFAULT_MODEL,
  GroqApiError,
  OLLAMA_LIGHTEST_FALLBACK_NAME,
  clearGroqApiKey,
  fetchGroqAvailableModels,
  getAiProviderPreference,
  getCachedLiveGroqModels,
  getGroqApiKey,
  getGroqFallbackCandidates,
  getGroqModelId,
  getOllamaBaseUrlPreference,
  getOllamaModelId,
  isGroqConfigured,
  isGroqPersistedLocally,
  maskGroqKey,
  pickLightestOllamaModel,
  probeLocalOllamaHealth,
  setAiProviderPreference,
  setGroqApiKey,
  setGroqModelId,
  setOllamaBaseUrlPreference,
  setOllamaModelId,
  testGroqConnection,
  type AiProviderId,
  type OllamaHealthStatus,
  type OllamaModelInfo,
  CURATED_GEMINI_MODELS,
  GEMINI_DEFAULT_MODEL,
  GeminiApiError,
  clearGeminiApiKey,
  fetchGeminiAvailableModels,
  getCachedLiveGeminiModels,
  getGeminiApiKey,
  getGeminiFallbackCandidates,
  getGeminiModelId,
  isGeminiConfigured,
  isGeminiPersistedLocally,
  maskGeminiKey,
  sanitizeJsonSchemaForGemini,
  sanitizeToolsForGemini,
  setGeminiApiKey,
  setGeminiModelId,
  testGeminiConnection,
  type GeminiModelOption,
  COMPAT_PROVIDER_CONFIGS,
  COMPAT_PROVIDER_IDS,
  CompatAiApiError,
  clearCompatApiKey,
  completeOpenRouterPkceCallbackFromUrl,
  computePkceS256Challenge,
  buildOpenRouterPkceAuthUrl,
  exchangeOpenRouterPkceCode,
  fetchCompatAvailableModels,
  generatePkceVerifier,
  getCachedLiveCompatModels,
  getCompatApiKey,
  getCompatCustomBaseUrl,
  getCompatFallbackCandidates,
  getCompatModelId,
  isCompatConfigured,
  isCompatPersistedLocally,
  isCompatProviderId,
  maskCompatApiKey,
  setCompatApiKey,
  setCompatCustomBaseUrl,
  setCompatModelId,
  startOpenRouterPkceLogin,
  testCompatProviderConnection,
  type AiCategoryId,
  type CompatModelOption,
  type CompatProviderConfig,
  type CompatProviderId,
  stripReasoningThinkTags,
  extractJsonBlock,
  repairAndParseJsonObject,
  getConfiguredModelForProvider,
  resolveActiveProviderModelString,
  formatAiProviderDisplayLabel,
};

export interface UnifiedAiProviderEntry {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  icon: string;
  category: AiCategoryId;
  freeBadge: string;
  description: string;
}

export const AI_CATEGORY_LABELS: readonly { id: AiCategoryId; label: string; badge: string }[] = [
  { id: 'free', label: 'Darmowe & Szybkie', badge: '4' },
  { id: 'free_tier', label: 'Free Tier & Trial', badge: '4' },
  { id: 'pro_local', label: 'Flagowe & Lokalne', badge: '5' },
];

export const AI_PROVIDER_DIRECTORY: readonly UnifiedAiProviderEntry[] = [
  {
    id: 'puter',
    label: 'Puter AI',
    shortLabel: 'Puter',
    icon: '⚡',
    category: 'free',
    freeBadge: 'Bez klucza · Chmura',
    description: 'Darmowa chmura GPT / Gemini / Claude / DeepSeek bez wpisywania kluczy API.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini BYOK',
    shortLabel: 'Gemini',
    icon: '✨',
    category: 'free',
    freeBadge: 'Free Tier · 1M ctx',
    description: 'Natywny protokół Google Gemini API (Flash, Pro, Vision & Tool Use).',
  },
  {
    id: 'groq',
    label: 'Groq BYOK',
    shortLabel: 'Groq',
    icon: '🔑',
    category: 'free',
    freeBadge: 'Free Tier · LPU Speed',
    description: 'Ultra-szybka inferencja LPU (GPT-OSS 120B, Qwen, Llama).',
  },
  {
    id: 'openrouter',
    label: COMPAT_PROVIDER_CONFIGS.openrouter.label,
    shortLabel: COMPAT_PROVIDER_CONFIGS.openrouter.shortLabel,
    icon: COMPAT_PROVIDER_CONFIGS.openrouter.icon,
    category: COMPAT_PROVIDER_CONFIGS.openrouter.category,
    freeBadge: COMPAT_PROVIDER_CONFIGS.openrouter.freeBadge,
    description: COMPAT_PROVIDER_CONFIGS.openrouter.description,
  },
  ...(['mistral', 'cerebras', 'sambanova', 'nvidia'] as const).map((id) => ({
    id,
    label: COMPAT_PROVIDER_CONFIGS[id].label,
    shortLabel: COMPAT_PROVIDER_CONFIGS[id].shortLabel,
    icon: COMPAT_PROVIDER_CONFIGS[id].icon,
    category: COMPAT_PROVIDER_CONFIGS[id].category,
    freeBadge: COMPAT_PROVIDER_CONFIGS[id].freeBadge,
    description: COMPAT_PROVIDER_CONFIGS[id].description,
  })),
  ...(['openai', 'anthropic', 'deepseek'] as const).map((id) => ({
    id,
    label: COMPAT_PROVIDER_CONFIGS[id].label,
    shortLabel: COMPAT_PROVIDER_CONFIGS[id].shortLabel,
    icon: COMPAT_PROVIDER_CONFIGS[id].icon,
    category: COMPAT_PROVIDER_CONFIGS[id].category,
    freeBadge: COMPAT_PROVIDER_CONFIGS[id].freeBadge,
    description: COMPAT_PROVIDER_CONFIGS[id].description,
  })),
  {
    id: 'ollama',
    label: 'Ollama Lokalna',
    shortLabel: 'Ollama',
    icon: '🦙',
    category: 'pro_local',
    freeBadge: '100% Lokalnie · Offline',
    description: 'Modele lokalne GGUF uruchamiane na Twoim komputerze (port 11434).',
  },
  {
    id: 'custom',
    label: COMPAT_PROVIDER_CONFIGS.custom.label,
    shortLabel: COMPAT_PROVIDER_CONFIGS.custom.shortLabel,
    icon: COMPAT_PROVIDER_CONFIGS.custom.icon,
    category: COMPAT_PROVIDER_CONFIGS.custom.category,
    freeBadge: COMPAT_PROVIDER_CONFIGS.custom.freeBadge,
    description: COMPAT_PROVIDER_CONFIGS.custom.description,
  },
];

export function getAiProviderMeta(id: AiProviderId): UnifiedAiProviderEntry {
  return AI_PROVIDER_DIRECTORY.find((entry) => entry.id === id) ?? AI_PROVIDER_DIRECTORY[0];
}

export function isSpecificProviderConfigured(id: AiProviderId): boolean {
  if (id === 'gemini') return isGeminiConfigured();
  if (id === 'groq') return isGroqConfigured();
  if (id === 'ollama') return true;
  if (id === 'puter') return isPuterAvailable();
  if (isCompatProviderId(id)) return isCompatConfigured(id);
  return false;
}

export interface PuterRawToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type PuterAiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface PuterAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | PuterAiContentPart[] | null;
  tool_calls?: PuterRawToolCall[];
  tool_call_id?: string;
  name?: string;
}

export interface ParsedNativeToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  raw: PuterRawToolCall;
}

export interface PuterChatOptions {
  model?: string;
  normalize?: boolean;
  stream?: boolean;
  tools?: PuterToolDefinition[];
  tool_choice?: 'auto' | 'none' | 'required';
  parallel_tool_calls?: boolean;
}

export interface PuterModelInfo {
  id?: string;
  puterId?: string;
  name?: string;
  provider?: string;
  aliases?: string[];
  modalities?: {
    input?: string[];
    output?: string[];
  };
}

export interface PuterNamespace {
  auth?: {
    isSignedIn?: () => boolean;
    signIn?: () => Promise<unknown>;
    getUser?: () => Promise<{ username?: string }>;
  };
  ai: {
    chat: (
      prompt: string | PuterAiMessage[],
      testModeOrOptions?: boolean | PuterChatOptions,
      options?: PuterChatOptions,
    ) => Promise<unknown>;
    listModels?: () => Promise<PuterModelInfo[]>;
  };
}

declare global {
  interface Window {
    puter?: PuterNamespace;
  }
}

export const PUTER_CDN_URL = 'https://js.puter.com/v2/';

export const DEFAULT_PUTER_MODEL_ID = 'gpt-4o-mini';

export const AUTO_PUTER_MODEL_CANDIDATES = [
  'gpt-4o-mini',
  'gpt-5.4-nano',
  'gemini-2.5-flash',
  'claude-sonnet-4-6',
  'deepseek-v4.1-flash',
  'gpt-4.1-mini',
  'gpt-4o',
];

export const CURATED_PUTER_MODELS = [
  { id: 'auto', label: 'Auto (GPT-4o mini / Gemini / Claude)' },
  { id: 'gpt-4o-mini', label: 'OpenAI GPT-4o mini' },
  { id: 'gpt-5.4-nano', label: 'OpenAI GPT-5.4 Nano' },
  { id: 'gpt-4.1-mini', label: 'OpenAI GPT-4.1 mini' },
  { id: 'gpt-4o', label: 'OpenAI GPT-4o' },
  { id: 'gemini-2.5-flash', label: 'Google Gemini 2.5 Flash' },
  { id: 'claude-sonnet-4-6', label: 'Anthropic Claude Sonnet 4.6' },
  { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
];

const cachedCatalogIds = new Set<string>();

export function clearPuterModelCatalogCache(): void {
  cachedCatalogIds.clear();
}

export function registerPuterModelCatalog(models: PuterModelInfo[] | null | undefined): void {
  if (!Array.isArray(models) || models.length === 0) return;
  cachedCatalogIds.clear();
  for (const m of models) {
    if (!m) continue;
    if (typeof m === 'string') {
      if ((m as string).trim()) cachedCatalogIds.add((m as string).trim());
      continue;
    }
    if (typeof m.id === 'string' && m.id.trim()) cachedCatalogIds.add(m.id.trim());
    if (typeof m.puterId === 'string' && m.puterId.trim()) cachedCatalogIds.add(m.puterId.trim());
    if (Array.isArray(m.aliases)) {
      for (const alias of m.aliases) {
        if (typeof alias === 'string' && alias.trim()) cachedCatalogIds.add(alias.trim());
      }
    }
  }
}

export function buildModelDropdownOptions(
  remote?: PuterModelInfo[] | null,
): { id: string; label: string }[] {
  if (!Array.isArray(remote) || remote.length === 0) {
    return CURATED_PUTER_MODELS;
  }

  registerPuterModelCatalog(remote);

  const hasFullCatalog = remote.length >= 20;
  const result: { id: string; label: string }[] = [CURATED_PUTER_MODELS[0]];
  const seenIds = new Set<string>(['auto']);

  for (const curated of CURATED_PUTER_MODELS.slice(1)) {
    if (!hasFullCatalog || cachedCatalogIds.has(curated.id)) {
      result.push(curated);
      seenIds.add(curated.id);
    }
  }

  const preferredProviders = new Set(['openai-completion', 'gemini', 'claude', 'alibaba']);
  for (const m of remote) {
    if (result.length >= 16) break;
    if (!m || typeof m !== 'object') continue;
    const id = (m.id || m.puterId || '').trim();
    if (!id || seenIds.has(id)) continue;
    if (id.includes(':')) continue;
    const outputs = m.modalities?.output;
    if (Array.isArray(outputs) && outputs.length > 0 && !outputs.includes('text')) continue;
    if (m.provider && !preferredProviders.has(m.provider)) continue;
    result.push({ id, label: (m.name || id).trim() });
    seenIds.add(id);
  }

  return result;
}

export function formatPuterError(err: unknown): string {
  const rawMessage = (() => {
    if (err instanceof Error) return err.message || '';
    if (typeof err === 'string' && err.trim()) return err;
    if (err && typeof err === 'object') {
      const rec = err as {
        error?: unknown;
        message?: unknown;
        code?: unknown;
        status?: unknown;
      };
      if (rec.error && typeof rec.error === 'object') {
        const inner = rec.error as { message?: unknown; code?: unknown };
        if (typeof inner.message === 'string' && inner.message.trim()) {
          return inner.message;
        }
        if (typeof inner.code === 'string') {
          return `Puter AI (${inner.code})`;
        }
      }
      if (typeof rec.error === 'string' && rec.error.trim()) return rec.error;
      if (typeof rec.message === 'string' && rec.message.trim()) return rec.message;
      try {
        const json = JSON.stringify(err);
        if (json && json !== '{}') return `Puter AI: ${json}`;
      } catch {
        // ignore
      }
    }
    return '';
  })();

  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('auth_canceled')
    || lower.includes('authentication canceled')
    || lower === 'unauthorized'
    || lower.includes('status":401')
  ) {
    return 'Wymagane połączenie z kontem Puter (okno logowania zamknięte lub wygasła sesja). Kliknij „Połącz Puter” u góry panelu i zezwól na popup.';
  }
  if (rawMessage.trim()) return rawMessage.trim();
  return 'Nie udało się połączyć z Puter AI (sprawdź logowanie Puter lub sieć).';
}

let puterLoadPromise: Promise<PuterNamespace> | null = null;

export function isPuterAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.puter?.ai?.chat);
}

export function isActiveAiProviderReady(): boolean {
  const pref = getAiProviderPreference();
  if (pref === 'gemini') {
    return isGeminiConfigured();
  }
  if (pref === 'groq') {
    return isGroqConfigured();
  }
  if (pref === 'ollama') {
    return true;
  }
  if (isCompatProviderId(pref)) {
    return isCompatConfigured(pref);
  }
  return isPuterAvailable();
}

export async function ensureActiveAiProviderReady(): Promise<void> {
  const pref = getAiProviderPreference();
  if (pref === 'gemini') {
    if (!isGeminiConfigured()) {
      throw new Error(
        'Brak klucza API Google Gemini (BYOK). Wpisz swój klucz AIza... w panelu AI lub wybierz innego dostawcę.',
      );
    }
    return;
  }
  if (pref === 'groq') {
    if (!isGroqConfigured()) {
      throw new Error(
        'Brak klucza API Groq (BYOK). Wpisz swój klucz gsk_... w panelu AI lub wybierz innego dostawcę.',
      );
    }
    return;
  }
  if (isCompatProviderId(pref)) {
    if (!isCompatConfigured(pref)) {
      const cfg = COMPAT_PROVIDER_CONFIGS[pref];
      throw new Error(
        `Brak klucza API dla ${cfg.label} (${cfg.keyPrefixHint}). Wpisz klucz w panelu AI.`,
      );
    }
    return;
  }
  if (pref === 'ollama') {
    const health = await probeLocalOllamaHealth(1800);
    if (!health.available) {
      throw new Error(
        `Lokalna Ollama nie odpowiada (${health.error ?? 'port 11434'}). Uruchom: ollama run ${OLLAMA_LIGHTEST_FALLBACK_NAME}`,
      );
    }
    return;
  }
  await ensurePuterSdkLoaded();
}

export function isPuterSignedIn(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.puter?.auth?.isSignedIn?.());
  } catch {
    return false;
  }
}

export function ensurePuterSdkLoaded(timeoutMs = 12000): Promise<PuterNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Puter.js działa wyłącznie w przeglądarce.'));
  }
  if (window.puter?.ai?.chat) {
    return Promise.resolve(window.puter);
  }
  if (puterLoadPromise) {
    return puterLoadPromise;
  }

  puterLoadPromise = new Promise<PuterNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PUTER_CDN_URL}"]`,
    );

    const timer = window.setTimeout(() => {
      puterLoadPromise = null;
      reject(new Error('Przekroczono limit czasu ładowania Puter.js CDN.'));
    }, timeoutMs);

    const finishCheck = () => {
      if (window.puter?.ai?.chat) {
        window.clearTimeout(timer);
        resolve(window.puter);
      } else {
        window.clearTimeout(timer);
        puterLoadPromise = null;
        reject(new Error('Załadowano skrypt Puter.js, ale brak puter.ai.chat.'));
      }
    };

    if (existing) {
      if (window.puter?.ai?.chat) {
        window.clearTimeout(timer);
        resolve(window.puter);
        return;
      }
      existing.addEventListener('load', finishCheck, { once: true });
      existing.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          puterLoadPromise = null;
          reject(new Error('Nie udało się załadować Puter.js z CDN.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = PUTER_CDN_URL;
    script.async = true;
    script.onload = finishCheck;
    script.onerror = () => {
      window.clearTimeout(timer);
      puterLoadPromise = null;
      reject(new Error('Nie udało się pobrać Puter.js (sprawdź połączenie lub blokadę reklam).'));
    };
    document.head.appendChild(script);
  });

  return puterLoadPromise;
}

function parseToolArgumentsJson(rawArgs: unknown): Record<string, unknown> {
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    return rawArgs as Record<string, unknown>;
  }
  if (typeof rawArgs === 'string' && rawArgs.trim()) {
    try {
      const parsed = JSON.parse(rawArgs);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      const m = rawArgs.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed as Record<string, unknown>;
          }
        } catch {
          // ignore
        }
      }
    }
  }
  return {};
}

export function extractNativeToolCalls(response: unknown): ParsedNativeToolCall[] {
  if (!response || typeof response !== 'object') return [];
  const rec = response as {
    result?: unknown;
    message?: { tool_calls?: unknown[]; content?: unknown };
    choices?: Array<{ message?: { tool_calls?: unknown[]; content?: unknown } }>;
  };

  if (rec.result && typeof rec.result === 'object') {
    const nested = extractNativeToolCalls(rec.result);
    if (nested.length > 0) return nested;
  }

  const out: ParsedNativeToolCall[] = [];
  const rawCalls = rec.message?.tool_calls ?? rec.choices?.[0]?.message?.tool_calls;
  if (Array.isArray(rawCalls)) {
    rawCalls.forEach((tc, idx) => {
      if (!tc || typeof tc !== 'object') return;
      const item = tc as {
        id?: unknown;
        name?: unknown;
        input?: unknown;
        function?: { name?: unknown; arguments?: unknown };
      };
      const fnName = String(item.function?.name ?? item.name ?? '').trim();
      if (!fnName) return;
      const rawArgs = item.function?.arguments ?? item.input ?? {};
      const args = parseToolArgumentsJson(rawArgs);
      const id = String(item.id || `tc_${Date.now()}_${idx}`);
      out.push({
        id,
        name: fnName,
        args,
        raw: {
          id,
          type: 'function',
          function: {
            name: fnName,
            arguments: typeof rawArgs === 'string' ? rawArgs : JSON.stringify(args),
          },
        },
      });
    });
  }

  // Handle Anthropic-style tool_use blocks inside message.content array if present
  const contentBlocks = rec.message?.content ?? rec.choices?.[0]?.message?.content;
  if (out.length === 0 && Array.isArray(contentBlocks)) {
    contentBlocks.forEach((block, idx) => {
      if (!block || typeof block !== 'object') return;
      const b = block as { type?: unknown; id?: unknown; name?: unknown; input?: unknown };
      if (b.type === 'tool_use' && typeof b.name === 'string' && b.name.trim()) {
        const args = parseToolArgumentsJson(b.input);
        const id = String(b.id || `tu_${Date.now()}_${idx}`);
        out.push({
          id,
          name: b.name.trim(),
          args,
          raw: {
            id,
            type: 'function',
            function: { name: b.name.trim(), arguments: JSON.stringify(args) },
          },
        });
      }
    });
  }

  return out;
}

export function extractChatText(response: unknown): string {
  if (typeof response === 'string') return response;
  if (!response || typeof response !== 'object') {
    return response == null ? '' : String(response);
  }

  const rec = response as {
    result?: unknown;
    message?: { content?: unknown };
    choices?: Array<{ message?: { content?: unknown }; text?: unknown }>;
    text?: unknown;
    content?: unknown;
  };

  if (rec.result !== undefined) {
    const nested = extractChatText(rec.result);
    if (nested.trim()) return nested;
  }

  const choiceContent = rec.choices?.[0]?.message?.content ?? rec.choices?.[0]?.text;
  const candidates = [rec.message?.content, choiceContent, rec.content, rec.text];
  for (const cand of candidates) {
    if (typeof cand === 'string' && cand.trim()) {
      return cand;
    }
    if (Array.isArray(cand)) {
      const joined = cand
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part && typeof part === 'object' && 'text' in part) {
            return String((part as { text?: unknown }).text ?? '');
          }
          return '';
        })
        .filter(Boolean)
        .join('\n');
      if (joined.trim()) return joined;
    }
  }

  if ('choices' in rec || 'message' in rec || 'result' in rec || 'tool_calls' in rec) {
    // Structured chat envelope with empty/null content (e.g. pure tool_calls turn)
    return '';
  }

  const fallbackStr = String(response);
  return fallbackStr === '[object Object]' ? JSON.stringify(response) : fallbackStr;
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = formatPuterError(err).toLowerCase();
  return (
    msg.includes('model not found')
    || msg.includes('unknown model')
    || msg.includes('invalid model')
    || msg.includes('not available')
    || msg.includes('model_not_found')
    || msg.includes('model_decommissioned')
    || msg.includes('decommissioned')
    || msg.includes('does not exist')
    || msg.includes('deprecated')
  );
}

function isAuthOrPopupError(err: unknown): boolean {
  const msg = formatPuterError(err).toLowerCase();
  return (
    msg.includes('auth_canceled')
    || msg.includes('authentication canceled')
    || msg.includes('unauthorized')
    || msg.includes('wymagane połączenie z kontem puter')
    || msg.includes('sign in')
  );
}

function isUnsupportedToolsError(err: unknown): boolean {
  const msg = formatPuterError(err).toLowerCase();
  return (
    msg.includes('tool_choice')
    || msg.includes('tool_use_failed')
    || msg.includes('failed to call a function')
    || msg.includes('does not support tools')
    || msg.includes('tools are not supported')
    || msg.includes('function calling')
    || (msg.includes('tools') && (msg.includes('unsupported') || msg.includes('invalid') || msg.includes('unknown parameter')))
  );
}

export function resolvePuterModelCandidates(requestedModelId?: string): string[] {
  const trimmed = (requestedModelId ?? '').trim();
  const ordered: string[] = [];
  const pushUnique = (id: string | undefined | null) => {
    if (!id) return;
    const clean = id.trim();
    if (!clean || clean === 'auto' || clean === 'undefined' || clean === 'null') return;
    if (!ordered.includes(clean)) ordered.push(clean);
  };

  if (trimmed && trimmed !== 'auto' && trimmed !== 'undefined' && trimmed !== 'null') {
    pushUnique(trimmed);
  }
  for (const id of AUTO_PUTER_MODEL_CANDIDATES) {
    pushUnique(id);
  }

  if (cachedCatalogIds.size > 0) {
    const verified = ordered.filter((id) => cachedCatalogIds.has(id));
    const unverified = ordered.filter((id) => !cachedCatalogIds.has(id));
    if (verified.length > 0) {
      return [...verified, ...unverified];
    }
  }

  return ordered.length > 0 ? ordered : [DEFAULT_PUTER_MODEL_ID];
}

export interface LlmCallUsageStats {
  llmCallCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  providerReportedUsage: boolean;
}

const activeTelemetryCollectors = new Set<(event: LlmCallUsageStats) => void>();

export function subscribeLlmUsageEvents(
  listener: (event: LlmCallUsageStats) => void,
): () => void {
  activeTelemetryCollectors.add(listener);
  return () => activeTelemetryCollectors.delete(listener);
}

function measureMessageContentChars(content: PuterAiMessage['content']): number {
  if (!content) return 0;
  if (typeof content === 'string') return content.length;
  let total = 0;
  for (const part of content) {
    if (part.type === 'text') total += part.text.length;
    else if (part.type === 'image_url') total += 1024;
  }
  return total;
}

function estimateTokenCountFromMessages(messages: PuterAiMessage[]): number {
  let chars = 0;
  for (const m of messages) {
    chars += measureMessageContentChars(m.content);
    if (m.tool_calls) chars += JSON.stringify(m.tool_calls).length;
  }
  return Math.max(1, Math.ceil(chars / 4));
}

function extractUsageFromResponse(
  response: unknown,
  messages: PuterAiMessage[],
  replyText: string,
): LlmCallUsageStats {
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let providerReportedUsage = false;

  if (response && typeof response === 'object') {
    const rec = response as {
      prompt_eval_count?: number;
      eval_count?: number;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        input_tokens?: number;
        output_tokens?: number;
        total_tokens?: number;
      };
    };
    const u = rec.usage;
    if (u && typeof u === 'object') {
      const pt = Number(u.prompt_tokens ?? u.input_tokens ?? 0);
      const ct = Number(u.completion_tokens ?? u.output_tokens ?? 0);
      const tt = Number(u.total_tokens ?? pt + ct);
      if (pt > 0 || ct > 0 || tt > 0) {
        promptTokens = pt;
        completionTokens = ct;
        totalTokens = tt || pt + ct;
        providerReportedUsage = true;
      }
    } else if (typeof rec.prompt_eval_count === 'number' || typeof rec.eval_count === 'number') {
      promptTokens = Number(rec.prompt_eval_count ?? 0);
      completionTokens = Number(rec.eval_count ?? 0);
      totalTokens = promptTokens + completionTokens;
      if (totalTokens > 0) providerReportedUsage = true;
    }
  }

  if (!providerReportedUsage) {
    promptTokens = estimateTokenCountFromMessages(messages);
    completionTokens = Math.max(1, Math.ceil(replyText.length / 4));
    totalTokens = promptTokens + completionTokens;
  }

  // Approximate blended cost ($0.60/1M input, $2.40/1M output baseline)
  const estimatedCostUsd = Number(
    ((promptTokens * 0.0000006) + (completionTokens * 0.0000024)).toFixed(6),
  );

  return {
    llmCallCount: 1,
    promptTokens,
    completionTokens,
    totalTokens,
    estimatedCostUsd,
    providerReportedUsage,
  };
}

async function executeSafeToolCall(
  onToolCall: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown>> | Record<string, unknown>,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  try {
    return (await onToolCall(name, args)) ?? { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function runOllamaAgentChatInternal(
  messages: PuterAiMessage[],
  explicitModel: string | undefined,
  maxToolRounds: number,
  agentOptions: {
    tools?: PuterToolDefinition[];
    onToolCall?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
    onToolRoundProgress?: (info: { round: number; toolName?: string; message?: string }) => void;
    signal?: AbortSignal;
  } | undefined,
  isRescueFallback: boolean,
): Promise<{
  text: string;
  modelUsed: string;
  nativeToolCallsExecuted: number;
  usage: LlmCallUsageStats;
}> {
  let targetModel = explicitModel ? explicitModel.replace(/^ollama:/, '').trim() : '';
  if (!targetModel || targetModel === 'auto') {
    const health = await probeLocalOllamaHealth(1800);
    if (!health.available) {
      throw new Error(
        `Lokalna Ollama nie odpowiada (${health.error ?? 'port 11434'}). Uruchom: ollama run ${OLLAMA_LIGHTEST_FALLBACK_NAME}`,
      );
    }
    const saved = getOllamaModelId();
    const installed = new Set(health.models.map((m) => m.name));
    targetModel =
      (saved && installed.has(saved) ? saved : health.lightestModel?.name) ??
      OLLAMA_LIGHTEST_FALLBACK_NAME;
  }

  const workingMessages: PuterAiMessage[] = messages.map((m) => ({ ...m }));
  const hasTools = Boolean(agentOptions?.tools?.length && agentOptions?.onToolCall);
  let nativeToolCallsExecuted = 0;
  let usedModelName = targetModel;
  const cumulativeUsage: LlmCallUsageStats = {
    llmCallCount: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    providerReportedUsage: true,
  };

  for (let round = 0; round <= maxToolRounds; round += 1) {
    const allowToolsThisRound = hasTools && round < maxToolRounds;
    agentOptions?.onToolRoundProgress?.({
      round: round + 1,
      message: isRescueFallback
        ? `Awaryjna Ollama (${targetModel}) myśli...`
        : `Ollama (${targetModel}) — runda ${round + 1}`,
    });

    const resp = await callOllamaChatCompletionRaw({
      messages: workingMessages,
      model: targetModel,
      tools: allowToolsThisRound ? agentOptions?.tools : undefined,
      signal: agentOptions?.signal,
    });
    usedModelName = resp.modelUsed;

    const toolCalls = allowToolsThisRound && resp.usedTools ? extractNativeToolCalls(resp.raw) : [];
    const rawText = stripReasoningThinkTags(extractChatText(resp.raw));
    const roundUsage = extractUsageFromResponse(resp.raw, workingMessages, rawText);
    cumulativeUsage.llmCallCount += roundUsage.llmCallCount;
    cumulativeUsage.promptTokens += roundUsage.promptTokens;
    cumulativeUsage.completionTokens += roundUsage.completionTokens;
    cumulativeUsage.totalTokens += roundUsage.totalTokens;
    cumulativeUsage.estimatedCostUsd = Number(
      (cumulativeUsage.estimatedCostUsd + roundUsage.estimatedCostUsd).toFixed(6),
    );
    cumulativeUsage.providerReportedUsage =
      cumulativeUsage.providerReportedUsage && roundUsage.providerReportedUsage;
    for (const fn of activeTelemetryCollectors) {
      fn(roundUsage);
    }

    if (toolCalls.length > 0 && agentOptions?.onToolCall) {
      workingMessages.push({
        role: 'assistant',
        content: rawText || null,
        tool_calls: toolCalls.map((tc) => tc.raw),
      });
      for (const tc of toolCalls) {
        agentOptions?.onToolRoundProgress?.({ round: round + 1, toolName: tc.name });
        const toolResult = await executeSafeToolCall(agentOptions.onToolCall, tc.name, tc.args);
        nativeToolCallsExecuted += 1;
        workingMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: JSON.stringify(toolResult),
        });
      }
      continue;
    }

    if (!rawText && nativeToolCallsExecuted === 0) {
      throw new Error(`Lokalna Ollama (${usedModelName}) zwróciła pustą odpowiedź.`);
    }

    return {
      text: rawText,
      modelUsed: isRescueFallback
        ? `ollama:${usedModelName} (awaryjnie)`
        : `ollama:${usedModelName}`,
      nativeToolCallsExecuted,
      usage: cumulativeUsage,
    };
  }

  return {
    text: '',
    modelUsed: isRescueFallback ? `ollama:${usedModelName} (awaryjnie)` : `ollama:${usedModelName}`,
    nativeToolCallsExecuted,
    usage: cumulativeUsage,
  };
}

function sanitizeMessagesForExternalAi(messages: PuterAiMessage[]): PuterAiMessage[] {
  return messages.map((m) => {
    if (typeof m.content === 'string') {
      return { ...m, content: redactSensitiveTextForAi(m.content).sanitized };
    }
    if (Array.isArray(m.content)) {
      return {
        ...m,
        content: m.content.map((part) =>
          part.type === 'text'
            ? { ...part, text: redactSensitiveTextForAi(part.text).sanitized }
            : part,
        ),
      };
    }
    return { ...m };
  });
}

export async function runPuterAiAgentChat(
  rawMessages: PuterAiMessage[],
  modelId = 'auto',
  agentOptions?: {
    tools?: PuterToolDefinition[];
    onToolCall?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
    onToolRoundProgress?: (info: { round: number; toolName?: string; message?: string }) => void;
    maxToolRounds?: number;
    provider?: AiProviderId;
    signal?: AbortSignal;
    disableOllamaRescue?: boolean;
    allowNodeOllamaRescue?: boolean;
  },
): Promise<{
  text: string;
  modelUsed: string;
  nativeToolCallsExecuted: number;
  usage: LlmCallUsageStats;
}> {
  const messages = sanitizeMessagesForExternalAi(rawMessages);
  const maxToolRounds = Math.max(1, agentOptions?.maxToolRounds ?? 6);
  const hasTools = Boolean(agentOptions?.tools?.length && agentOptions?.onToolCall);
  const colonIdx = modelId.indexOf(':');
  const prefixCandidate = colonIdx > 0 ? modelId.slice(0, colonIdx) : '';
  const activeProvider: AiProviderId =
    agentOptions?.provider ??
    (modelId.startsWith('gemini:')
      ? 'gemini'
      : modelId.startsWith('groq:')
        ? 'groq'
        : modelId.startsWith('ollama:')
          ? 'ollama'
          : isCompatProviderId(prefixCandidate)
            ? prefixCandidate
            : getAiProviderPreference());

  const canAttemptOllamaRescue =
    !agentOptions?.disableOllamaRescue &&
    ((typeof window !== 'undefined' && typeof document !== 'undefined') ||
      Boolean(agentOptions?.allowNodeOllamaRescue));

  let cloudMutated = false;

  const tryRescueWithLightestOllama = async (cloudErr: unknown) => {
    if (cloudErr instanceof DOMException && cloudErr.name === 'AbortError') {
      throw cloudErr;
    }
    if (!canAttemptOllamaRescue || cloudMutated) {
      throw cloudErr;
    }
    const health = await probeLocalOllamaHealth(1500);
    if (!health.available || !health.lightestModel) {
      throw cloudErr;
    }
    return runOllamaAgentChatInternal(
      messages,
      health.lightestModel.name,
      maxToolRounds,
      agentOptions,
      true,
    );
  };

  const trackedOptions = agentOptions?.onToolCall
    ? {
        ...agentOptions,
        onToolCall: async (name: string, args: Record<string, unknown>) => {
          cloudMutated = true;
          return executeSafeToolCall(agentOptions.onToolCall!, name, args);
        },
      }
    : agentOptions;

  if (activeProvider === 'ollama') {
    return runOllamaAgentChatInternal(messages, modelId, maxToolRounds, agentOptions, false);
  }

  if (activeProvider === 'gemini') {
    try {
      return await runGeminiAgentChatInternal(messages, modelId, maxToolRounds, trackedOptions);
    } catch (cloudErr) {
      return tryRescueWithLightestOllama(cloudErr);
    }
  }

  if (isCompatProviderId(activeProvider)) {
    try {
      return await runCompatAgentChatInternal(
        activeProvider,
        messages,
        modelId,
        maxToolRounds,
        trackedOptions,
      );
    } catch (cloudErr) {
      return tryRescueWithLightestOllama(cloudErr);
    }
  }

async function runGeminiAgentChatInternal(
  messages: PuterAiMessage[],
  requestedModelId: string,
  maxToolRounds = 8,
  agentOptions?: {
    tools?: PuterToolDefinition[];
    onToolCall?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
    onToolRoundProgress?: (info: { round: number; toolName?: string; message?: string }) => void;
    signal?: AbortSignal;
    modelTier?: 'default' | 'fast' | 'heavy';
  },
): Promise<{
  text: string;
  nativeToolCallsExecuted: number;
  usage: LlmCallUsageStats;
  modelUsed: string;
}> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error(
      'Brak klucza API Google Gemini (BYOK). Wpisz swój klucz AIza... w panelu AI lub ustawieniach.',
    );
  }

  const rawRequested = requestedModelId.replace(/^gemini:/i, '').trim();
  const primaryModel =
    !rawRequested || rawRequested === 'auto'
      ? normalizeGeminiModelId(getGeminiModelId() || GEMINI_DEFAULT_MODEL)
      : normalizeGeminiModelId(rawRequested);

  const candidates = [primaryModel, ...getGeminiFallbackCandidates(primaryModel)];
  const workingMessages: Array<Record<string, unknown>> = messages.map((m) => ({
    role: m.role,
    content: m.content,
    ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
    ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
    ...(m.name ? { name: m.name } : {}),
  }));

  let candidateIdx = 0;
  let activeModel = candidates[0];
  let toolsDisabled = false;
  let nativeToolCallsExecuted = 0;

  let llmCallCount = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalTokens = 0;
  let providerReportedUsage = false;

  const totalRounds = Math.max(1, maxToolRounds) + 1;
  for (let round = 0; round < totalRounds; round += 1) {
    if (agentOptions?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const useTools =
      !toolsDisabled &&
      Boolean(agentOptions?.tools && agentOptions.tools.length > 0) &&
      round < maxToolRounds;

    let res;
    try {
      res = await callGeminiChatCompletionRaw({
        model: activeModel,
        messages: workingMessages,
        tools: useTools ? agentOptions?.tools : undefined,
        apiKey,
        signal: agentOptions?.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof GeminiApiError) {
        if (err.isAuthError) {
          throw new Error(
            `Klucz Google Gemini API został odrzucony (${err.message}). Sprawdź klucz AIza... w ustawieniach AI.`,
          );
        }
        if ((err.isUnsupportedTools || (err.status === 400 && useTools)) && !toolsDisabled) {
          toolsDisabled = true;
          round -= 1;
          continue;
        }
        if ((err.isRateLimit || err.isModelNotFound) && candidateIdx + 1 < candidates.length) {
          candidateIdx += 1;
          activeModel = candidates[candidateIdx];
          toolsDisabled = false;
          round -= 1;
          continue;
        }
      }
      throw new Error(sanitizeGeminiApiErrorText(formatPuterError(err)));
    }

    llmCallCount += 1;
    const callPrompt =
      res.usage.promptTokens ||
      estimateTokenCountFromMessages(workingMessages as unknown as PuterAiMessage[]);
    const callComp =
      res.usage.completionTokens || Math.max(1, Math.ceil((res.text || '').length / 4));
    const callTotal = res.usage.totalTokens || callPrompt + callComp;
    if (res.usage.totalTokens > 0) providerReportedUsage = true;

    totalPromptTokens += callPrompt;
    totalCompletionTokens += callComp;
    totalTokens += callTotal;

    const callCostUsd = Number(
      ((callPrompt * 0.0000003) + (callComp * 0.0000015)).toFixed(6),
    );
    for (const listener of activeTelemetryCollectors) {
      try {
        listener({
          llmCallCount: 1,
          promptTokens: callPrompt,
          completionTokens: callComp,
          totalTokens: callTotal,
          estimatedCostUsd: callCostUsd,
          providerReportedUsage: res.usage.totalTokens > 0,
        });
      } catch {
        // ignore collector listener failures
      }
    }

    if (res.toolCalls.length > 0 && agentOptions?.onToolCall && round < maxToolRounds) {
      let callCursor = 0;
      const markedParts = res.rawModelParts.map((part) => {
        if (part.functionCall && typeof part.functionCall === 'object') {
          const matched = res.toolCalls[callCursor];
          callCursor += 1;
          return matched ? { ...part, _callId: matched.id } : { ...part };
        }
        return { ...part };
      });

      workingMessages.push({
        role: 'assistant',
        content: res.text,
        geminiParts: markedParts,
      });

      for (const tc of res.toolCalls) {
        agentOptions?.onToolRoundProgress?.({
          round: round + 1,
          toolName: tc.name,
          message: `Gemini: ${tc.name}...`,
        });
        let toolOutput: unknown;
        try {
          toolOutput = await agentOptions.onToolCall(tc.name, tc.args);
        } catch (toolErr) {
          toolOutput = {
            ok: false,
            error: toolErr instanceof Error ? toolErr.message : String(toolErr),
          };
        }
        nativeToolCallsExecuted += 1;
        workingMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: typeof toolOutput === 'string' ? toolOutput : JSON.stringify(toolOutput ?? { ok: true }),
        });
      }
      continue;
    }

    if (
      !res.text.trim() &&
      res.toolCalls.length === 0 &&
      nativeToolCallsExecuted === 0 &&
      candidateIdx + 1 < candidates.length
    ) {
      candidateIdx += 1;
      activeModel = candidates[candidateIdx];
      toolsDisabled = false;
      round -= 1;
      continue;
    }

    const totalCostUsd = Number(
      ((totalPromptTokens * 0.0000003) + (totalCompletionTokens * 0.0000015)).toFixed(6),
    );
    return {
      text:
        res.text ||
        (nativeToolCallsExecuted > 0
          ? `Zastosowano ${nativeToolCallsExecuted} operacji na obszarze roboczym (Gemini ${res.modelId}).`
          : ''),
      nativeToolCallsExecuted,
      usage: {
        llmCallCount,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        totalTokens,
        estimatedCostUsd: totalCostUsd,
        providerReportedUsage,
      },
      modelUsed: `gemini:${res.modelId}`,
    };
  }

  const totalCostUsd = Number(
    ((totalPromptTokens * 0.0000003) + (totalCompletionTokens * 0.0000015)).toFixed(6),
  );
  return {
    text:
      nativeToolCallsExecuted > 0
        ? `Wykonano ${nativeToolCallsExecuted} akcji narzędziowych (Gemini ${activeModel}).`
        : '',
    nativeToolCallsExecuted,
    usage: {
      llmCallCount,
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens,
      totalTokens,
      estimatedCostUsd: totalCostUsd,
      providerReportedUsage,
    },
    modelUsed: `gemini:${activeModel}`,
  };
}

async function runCompatAgentChatInternal(
  providerId: CompatProviderId,
  messages: PuterAiMessage[],
  requestedModelId: string,
  maxToolRounds = 8,
  agentOptions?: {
    tools?: PuterToolDefinition[];
    onToolCall?: (
      name: string,
      args: Record<string, unknown>,
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
    onToolRoundProgress?: (info: { round: number; toolName?: string; message?: string }) => void;
    signal?: AbortSignal;
  },
): Promise<{
  text: string;
  nativeToolCallsExecuted: number;
  usage: LlmCallUsageStats;
  modelUsed: string;
}> {
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  const apiKey = getCompatApiKey(providerId);
  if (!cfg.allowEmptyKey && !apiKey) {
    throw new Error(
      `Brak klucza API dla ${cfg.label} (${cfg.keyPrefixHint}). Wpisz klucz w panelu AI lub ustawieniach.`,
    );
  }

  const prefix = `${providerId}:`;
  const rawRequested = requestedModelId.startsWith(prefix)
    ? requestedModelId.slice(prefix.length).trim()
    : requestedModelId.trim();
  const primaryModel =
    !rawRequested || rawRequested === 'auto' ? getCompatModelId(providerId) : rawRequested;
  const candidates = [primaryModel, ...getCompatFallbackCandidates(providerId, primaryModel)];

  const workingMessages: Array<Record<string, unknown>> = messages.map((m) => ({
    role: m.role,
    content: m.content,
    ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
    ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
    ...(m.name ? { name: m.name } : {}),
  }));

  let candidateIdx = 0;
  let activeModel = candidates[0];
  let toolsDisabled = false;
  let nativeToolCallsExecuted = 0;

  let llmCallCount = 0;
  let totalPromptTokens = 0;
  let totalCompletionTokens = 0;
  let totalTokens = 0;
  let providerReportedUsage = false;

  const totalRounds = Math.max(1, maxToolRounds) + 1;
  for (let round = 0; round < totalRounds; round += 1) {
    if (agentOptions?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const useTools =
      !toolsDisabled &&
      Boolean(agentOptions?.tools && agentOptions.tools.length > 0) &&
      round < maxToolRounds;

    const isOpenRouterFree =
      providerId === 'openrouter' &&
      (activeModel === 'openrouter/free' || activeModel.toLowerCase().includes(':free'));
    const compatTimeoutMs =
      isOpenRouterFree && candidateIdx + 1 < candidates.length ? 22_000 : 35_000;

    let res;
    try {
      res = await callCompatChatCompletionRaw(providerId, {
        model: activeModel,
        messages: workingMessages,
        tools: useTools ? agentOptions?.tools : undefined,
        apiKey,
        signal: agentOptions?.signal,
        timeoutMs: compatTimeoutMs,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (err instanceof CompatAiApiError) {
        if (err.isAuthError) {
          throw new Error(
            `Klucz API dla ${cfg.label} został odrzucony (${err.message}). Sprawdź klucz w ustawieniach AI.`,
          );
        }
        if ((err.isUnsupportedTools || (err.status === 400 && useTools)) && !toolsDisabled) {
          toolsDisabled = true;
          round -= 1;
          continue;
        }
        if (
          err.status !== 0 &&
          nativeToolCallsExecuted === 0 &&
          (err.isRateLimit || err.isModelNotFound || err.isTransientError) &&
          candidateIdx + 1 < candidates.length
        ) {
          candidateIdx += 1;
          activeModel = candidates[candidateIdx];
          toolsDisabled = false;
          round -= 1;
          continue;
        }
      }
      throw new Error(sanitizeCompatApiErrorText(formatPuterError(err)));
    }

    llmCallCount += 1;
    const callPrompt =
      res.usage.promptTokens ||
      estimateTokenCountFromMessages(workingMessages as unknown as PuterAiMessage[]);
    const callComp =
      res.usage.completionTokens || Math.max(1, Math.ceil((res.text || '').length / 4));
    const callTotal = res.usage.totalTokens || callPrompt + callComp;
    if (res.usage.totalTokens > 0) providerReportedUsage = true;

    totalPromptTokens += callPrompt;
    totalCompletionTokens += callComp;
    totalTokens += callTotal;

    const callCostUsd = Number(
      ((callPrompt * 0.0000005) + (callComp * 0.0000018)).toFixed(6),
    );
    for (const listener of activeTelemetryCollectors) {
      try {
        listener({
          llmCallCount: 1,
          promptTokens: callPrompt,
          completionTokens: callComp,
          totalTokens: callTotal,
          estimatedCostUsd: callCostUsd,
          providerReportedUsage: res.usage.totalTokens > 0,
        });
      } catch {
        // ignore listener error
      }
    }

    if (res.toolCalls.length > 0 && agentOptions?.onToolCall && round < maxToolRounds) {
      workingMessages.push({
        role: 'assistant',
        content: res.text || null,
        tool_calls: res.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: tc.argumentsJson },
        })),
      });

      for (const tc of res.toolCalls) {
        agentOptions?.onToolRoundProgress?.({
          round: round + 1,
          toolName: tc.name,
          message: `${cfg.shortLabel}: ${tc.name}...`,
        });
        let toolOutput: unknown;
        try {
          toolOutput = await agentOptions.onToolCall(tc.name, tc.args);
        } catch (toolErr) {
          toolOutput = {
            ok: false,
            error: toolErr instanceof Error ? toolErr.message : String(toolErr),
          };
        }
        nativeToolCallsExecuted += 1;
        workingMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: typeof toolOutput === 'string' ? toolOutput : JSON.stringify(toolOutput ?? { ok: true }),
        });
      }
      continue;
    }

    if (
      !res.text.trim() &&
      res.toolCalls.length === 0 &&
      nativeToolCallsExecuted === 0 &&
      candidateIdx + 1 < candidates.length
    ) {
      candidateIdx += 1;
      activeModel = candidates[candidateIdx];
      toolsDisabled = false;
      round -= 1;
      continue;
    }

    const totalCostUsd = Number(
      ((totalPromptTokens * 0.0000005) + (totalCompletionTokens * 0.0000018)).toFixed(6),
    );
    return {
      text:
        res.text ||
        (nativeToolCallsExecuted > 0
          ? `Zastosowano ${nativeToolCallsExecuted} operacji w studiu (${cfg.shortLabel} ${res.modelId}).`
          : ''),
      nativeToolCallsExecuted,
      usage: {
        llmCallCount,
        promptTokens: totalPromptTokens,
        completionTokens: totalCompletionTokens,
        totalTokens,
        estimatedCostUsd: totalCostUsd,
        providerReportedUsage,
      },
      modelUsed: `${providerId}:${res.modelId}`,
    };
  }

  return {
    text:
      nativeToolCallsExecuted > 0
        ? `Wykonano ${nativeToolCallsExecuted} operacji (${cfg.shortLabel} ${activeModel}).`
        : '',
    nativeToolCallsExecuted,
    usage: {
      llmCallCount,
      promptTokens: totalPromptTokens,
      completionTokens: totalCompletionTokens,
      totalTokens,
      estimatedCostUsd: Number(
        ((totalPromptTokens * 0.0000005) + (totalCompletionTokens * 0.0000018)).toFixed(6),
      ),
      providerReportedUsage,
    },
    modelUsed: `${providerId}:${activeModel}`,
  };
}

function recoverGroqFailedGenerationCalls(
  failedGen: string | undefined,
): ParsedNativeToolCall[] {
  if (!failedGen) return [];
  const recovered: ParsedNativeToolCall[] = [];
  const tagRegex = /<function[=\s(]*([a-zA-Z0-9_]+)[)>=\s]*([\s\S]*?)<\/function>/gi;
  let idx = 0;
  for (const match of failedGen.matchAll(tagRegex)) {
    const name = match[1]?.trim();
    const body = match[2]?.trim() || '{}';
    if (!name) continue;
    try {
      const parsedArgs = JSON.parse(body) as Record<string, unknown>;
      const callId = `call_recovered_${idx++}`;
      recovered.push({
        id: callId,
        name,
        args: parsedArgs && typeof parsedArgs === 'object' ? parsedArgs : {},
        raw: {
          id: callId,
          type: 'function',
          function: { name, arguments: JSON.stringify(parsedArgs) },
        },
      });
    } catch {
      // ignore unparseable XML tool fragment
    }
  }
  return recovered;
}

function withTimeoutAndAbort<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
  timeoutMessage = 'Przekroczono czas oczekiwania na odpowiedź AI.',
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        cleanup();
        resolve(val);
      },
      (err) => {
        cleanup();
        reject(err);
      },
    );
  });
}

  try {
  // 1. Groq BYOK OpenAI-compatible multi-round execution with live model fallback & tool recovery
  if (activeProvider === 'groq') {
    let groqCandidates = getGroqFallbackCandidates(modelId);
    let refreshedGroqCatalog = false;
    let lastGroqErr: unknown = null;

    for (let mi = 0; mi < groqCandidates.length; mi += 1) {
      const cleanModel = groqCandidates[mi] || getGroqModelId();
      let useToolsForCandidate = hasTools;
      const workingMessages: PuterAiMessage[] = messages.map((m) => ({ ...m }));
      let nativeToolCallsExecuted = 0;
      const cumulativeUsage: LlmCallUsageStats = {
        llmCallCount: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        providerReportedUsage: true,
      };

      try {
        for (let round = 0; round <= maxToolRounds; round += 1) {
          const allowToolsThisRound = useToolsForCandidate && round < maxToolRounds;
          let response: unknown;
          let recoveredFromErrorCalls: ParsedNativeToolCall[] = [];
          try {
            response = await callGroqChatCompletionRaw({
              messages: workingMessages,
              modelId: cleanModel,
              tools: allowToolsThisRound ? agentOptions?.tools : undefined,
              toolChoice: allowToolsThisRound ? 'auto' : undefined,
              signal: agentOptions?.signal,
              timeoutMs: mi === 0 ? 28_000 : 18_000,
            });
          } catch (roundErr) {
            if (roundErr instanceof DOMException && roundErr.name === 'AbortError') {
              throw roundErr;
            }
            const isGroqObj = roundErr instanceof GroqApiError;
            if (isGroqObj && (roundErr.status === 401 || roundErr.status === 0)) {
              throw roundErr;
            }
            if (isGroqObj && roundErr.code === 'tool_use_failed' && roundErr.failedGeneration) {
              recoveredFromErrorCalls = recoverGroqFailedGenerationCalls(roundErr.failedGeneration);
            }
            if (recoveredFromErrorCalls.length > 0 && agentOptions?.onToolCall) {
              workingMessages.push({
                role: 'assistant',
                content: null,
                tool_calls: recoveredFromErrorCalls.map((tc) => tc.raw),
              });
              for (const tc of recoveredFromErrorCalls) {
                agentOptions?.onToolRoundProgress?.({ round: round + 1, toolName: tc.name });
                const toolResult = await executeSafeToolCall(agentOptions.onToolCall, tc.name, tc.args);
                nativeToolCallsExecuted += 1;
                cloudMutated = true;
                workingMessages.push({
                  role: 'tool',
                  tool_call_id: tc.id,
                  name: tc.name,
                  content: JSON.stringify(toolResult),
                });
              }
              continue;
            }
            const shouldRetryWithoutTools =
              allowToolsThisRound &&
              nativeToolCallsExecuted === 0 &&
              (isUnsupportedToolsError(roundErr) ||
                (isGroqObj && (roundErr.status === 413 || roundErr.code === 'tool_use_failed')));
            if (shouldRetryWithoutTools) {
              useToolsForCandidate = false;
              response = await callGroqChatCompletionRaw({
                messages: workingMessages,
                modelId: cleanModel,
                signal: agentOptions?.signal,
              });
            } else {
              throw roundErr;
            }
          }

          const toolCalls = allowToolsThisRound ? extractNativeToolCalls(response) : [];
          const rawText = stripReasoningThinkTags(extractChatText(response));
          const roundUsage = extractUsageFromResponse(response, workingMessages, rawText);
          cumulativeUsage.llmCallCount += roundUsage.llmCallCount;
          cumulativeUsage.promptTokens += roundUsage.promptTokens;
          cumulativeUsage.completionTokens += roundUsage.completionTokens;
          cumulativeUsage.totalTokens += roundUsage.totalTokens;
          cumulativeUsage.estimatedCostUsd = Number(
            (cumulativeUsage.estimatedCostUsd + roundUsage.estimatedCostUsd).toFixed(6),
          );
          cumulativeUsage.providerReportedUsage =
            cumulativeUsage.providerReportedUsage && roundUsage.providerReportedUsage;
          for (const fn of activeTelemetryCollectors) {
            fn(roundUsage);
          }

          if (toolCalls.length > 0 && agentOptions?.onToolCall) {
            workingMessages.push({
              role: 'assistant',
              content: rawText || null,
              tool_calls: toolCalls.map((tc) => tc.raw),
            });
            for (const tc of toolCalls) {
              agentOptions?.onToolRoundProgress?.({ round: round + 1, toolName: tc.name });
              const toolResult = await executeSafeToolCall(agentOptions.onToolCall, tc.name, tc.args);
              nativeToolCallsExecuted += 1;
              cloudMutated = true;
              workingMessages.push({
                role: 'tool',
                tool_call_id: tc.id,
                name: tc.name,
                content: JSON.stringify(toolResult),
              });
            }
            continue;
          }

          if (!rawText && nativeToolCallsExecuted === 0) {
            throw new Error(`Groq (${cleanModel}) zwrócił pustą odpowiedź.`);
          }

          return {
            text: rawText,
            modelUsed: `groq:${cleanModel}`,
            nativeToolCallsExecuted,
            usage: cumulativeUsage,
          };
        }

        return {
          text: '',
          modelUsed: `groq:${cleanModel}`,
          nativeToolCallsExecuted,
          usage: cumulativeUsage,
        };
      } catch (err) {
        lastGroqErr = err;
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        if (err instanceof GroqApiError && (err.status === 401 || err.status === 0)) {
          throw err;
        }
        if (nativeToolCallsExecuted > 0) {
          throw err;
        }
        const canDiscoverLive =
          !refreshedGroqCatalog &&
          (isModelNotFoundError(err) || (err instanceof GroqApiError && err.status === 404));
        if (canDiscoverLive) {
          refreshedGroqCatalog = true;
          try {
            const live = await fetchGroqAvailableModels();
            for (const m of live) {
              if (!groqCandidates.includes(m.id)) {
                groqCandidates.push(m.id);
              }
            }
          } catch {
            // keep existing fallback candidates
          }
        }
        const shouldFallbackModel =
          mi < groqCandidates.length - 1 &&
          (isModelNotFoundError(err) ||
            (err instanceof GroqApiError &&
              (err.status === 404 ||
                err.status === 408 ||
                err.status === 429 ||
                err.status === 500 ||
                err.status === 502 ||
                err.status === 503 ||
                err.status === 504)) ||
            (err instanceof Error && err.message.includes('zwrócił pustą odpowiedź')));
        if (shouldFallbackModel) {
          continue;
        }
        throw err;
      }
    }

    throw lastGroqErr instanceof Error
      ? lastGroqErr
      : new Error(formatPuterError(lastGroqErr));
  }

  // Keep the first puter.ai.chat() call in the direct click turn whenever window.puter is ready
  // so browser popup blockers allow Puter auth if the user is not yet signed in.
  const puter = window.puter?.ai?.chat
    ? window.puter
    : await ensurePuterSdkLoaded();

  let candidates = resolvePuterModelCandidates(modelId);
  const requestedExplicit = Boolean(modelId && modelId !== 'auto' && modelId !== 'undefined');
  let refreshedCatalog = false;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidateModel = candidates[i] || DEFAULT_PUTER_MODEL_ID;
    let useToolsForCandidate = hasTools;
    let nativeToolCallsExecuted = 0;
    const workingMessages: PuterAiMessage[] = messages.map((m) => ({ ...m }));
    const cumulativeUsage: LlmCallUsageStats = {
      llmCallCount: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      providerReportedUsage: true,
    };

    try {
      if (agentOptions?.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      for (let round = 0; round <= maxToolRounds; round += 1) {
        const allowToolsThisRound = useToolsForCandidate && round < maxToolRounds;
        const callOpts: PuterChatOptions = allowToolsThisRound
          ? {
              model: candidateModel,
              tools: agentOptions?.tools,
              tool_choice: 'auto',
            }
          : { model: candidateModel };

        let response: unknown;
        try {
          response = await withTimeoutAndAbort(
            puter.ai.chat(workingMessages, callOpts),
            35_000,
            agentOptions?.signal,
            `Puter AI (${candidateModel}) nie odpowiedział w ciągu 35s.`,
          );
        } catch (roundErr) {
          if (roundErr instanceof DOMException && roundErr.name === 'AbortError') {
            throw roundErr;
          }
          if (allowToolsThisRound && isUnsupportedToolsError(roundErr) && nativeToolCallsExecuted === 0) {
            useToolsForCandidate = false;
            response = await withTimeoutAndAbort(
              puter.ai.chat(workingMessages, { model: candidateModel }),
              35_000,
              agentOptions?.signal,
              `Puter AI (${candidateModel}) nie odpowiedział w ciągu 35s.`,
            );
          } else {
            throw roundErr;
          }
        }

        if (response && typeof response === 'object') {
          const rec = response as { success?: unknown; error?: unknown };
          if (rec.success === false || rec.error) {
            throw response;
          }
        }

        const toolCalls = allowToolsThisRound ? extractNativeToolCalls(response) : [];
        const rawText = extractChatText(response).trim();
        const roundUsage = extractUsageFromResponse(response, workingMessages, rawText);
        cumulativeUsage.llmCallCount += roundUsage.llmCallCount;
        cumulativeUsage.promptTokens += roundUsage.promptTokens;
        cumulativeUsage.completionTokens += roundUsage.completionTokens;
        cumulativeUsage.totalTokens += roundUsage.totalTokens;
        cumulativeUsage.estimatedCostUsd = Number(
          (cumulativeUsage.estimatedCostUsd + roundUsage.estimatedCostUsd).toFixed(6),
        );
        cumulativeUsage.providerReportedUsage =
          cumulativeUsage.providerReportedUsage && roundUsage.providerReportedUsage;
        for (const fn of activeTelemetryCollectors) {
          fn(roundUsage);
        }

        if (toolCalls.length > 0 && agentOptions?.onToolCall) {
          workingMessages.push({
            role: 'assistant',
            content: rawText || null,
            tool_calls: toolCalls.map((tc) => tc.raw),
          });
          for (const tc of toolCalls) {
            agentOptions?.onToolRoundProgress?.({ round: round + 1, toolName: tc.name });
            const toolResult = await executeSafeToolCall(agentOptions.onToolCall, tc.name, tc.args);
            nativeToolCallsExecuted += 1;
            cloudMutated = true;
            workingMessages.push({
              role: 'tool',
              tool_call_id: tc.id,
              name: tc.name,
              content: JSON.stringify(toolResult),
            });
          }
          continue;
        }

        if (!rawText && nativeToolCallsExecuted === 0) {
          throw new Error(`Puter AI (${candidateModel}) zwróciło pustą odpowiedź.`);
        }

        return {
          text: rawText,
          modelUsed: candidateModel,
          nativeToolCallsExecuted,
          usage: cumulativeUsage,
        };
      }

      return {
        text: '',
        modelUsed: candidateModel,
        nativeToolCallsExecuted,
        usage: cumulativeUsage,
      };
    } catch (err) {
      lastError = err;
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      if (isAuthOrPopupError(err)) {
        throw new Error(formatPuterError(err));
      }
      if (err instanceof Error && err.message.includes('35s')) {
        throw err;
      }
      if (nativeToolCallsExecuted > 0) {
        // Avoid re-running mutations on another model after tools already mutated state
        throw new Error(formatPuterError(err));
      }

      if (isModelNotFoundError(err) && !refreshedCatalog && puter.ai.listModels) {
        refreshedCatalog = true;
        try {
          const remote = await puter.ai.listModels();
          registerPuterModelCatalog(remote);
          const next = resolvePuterModelCandidates(modelId).filter(
            (m) => m !== candidateModel && !candidates.slice(0, i + 1).includes(m),
          );
          if (next.length > 0) {
            candidates = [...candidates.slice(0, i + 1), ...next];
          }
        } catch {
          // Ignore catalog refresh failure and continue static fallback list.
        }
      }

      const canFallback = i < candidates.length - 1 && (!requestedExplicit || isModelNotFoundError(err));
      if (canFallback) {
        continue;
      }
      throw new Error(formatPuterError(err));
    }
  }

  throw new Error(formatPuterError(lastError));
  } catch (cloudErr) {
    return tryRescueWithLightestOllama(cloudErr);
  }
}

export async function runPuterAiChatDetailed(
  messages: PuterAiMessage[],
  modelId = 'auto',
  signalOrOpts?: AbortSignal | { signal?: AbortSignal; disableOllamaRescue?: boolean },
): Promise<{ text: string; modelUsed: string; usage: LlmCallUsageStats }> {
  const opts =
    signalOrOpts && 'aborted' in signalOrOpts
      ? { signal: signalOrOpts as AbortSignal }
      : (signalOrOpts as { signal?: AbortSignal; disableOllamaRescue?: boolean } | undefined);
  const res = await runPuterAiAgentChat(messages, modelId, opts);
  return { text: res.text, modelUsed: res.modelUsed, usage: res.usage };
}

export async function runPuterAiChat(
  messages: PuterAiMessage[],
  modelId = 'auto',
): Promise<string> {
  const res = await runPuterAiChatDetailed(messages, modelId);
  return res.text;
}

export function extractCanvasTextSummary(
  elements: BaseElement[],
  selectedIds: string[],
  maxItems = 45,
): string {
  const active = elements.filter((e) => !e.isDeleted);
  const pool =
    selectedIds.length > 0
      ? active.filter((e) => selectedIds.includes(e.id))
      : active;

  const lines: string[] = [];
  for (const el of pool.slice(0, maxItems)) {
    const smart = getSmartBlockPayload(el);
    if (smart) {
      const title = String(smart.props.title ?? el.text ?? smart.shapeId);
      const sub = smart.props.subtitle ? ` (${String(smart.props.subtitle)})` : '';
      const cols = smart.props.columnsText
        ? ` | pola: ${String(smart.props.columnsText).replace(/\n+/g, ', ')}`
        : '';
      lines.push(`- [${smart.shapeId}] ${title}${sub}${cols}`);
    } else if (el.text && el.text.trim()) {
      lines.push(`- [${el.type}] ${el.text.trim().replace(/\n+/g, ' / ')}`);
    } else if (el.name && el.name.trim()) {
      lines.push(`- [${el.type}] ${el.name.trim()}`);
    }
  }

  return lines.join('\n');
}

export interface PuterModelCapabilityProfile {
  id: string;
  tier: 'fast' | 'balanced' | 'reasoning';
  supportsTools: boolean;
  maxContextTokens: number;
  recommendedForDiagrams: boolean;
}

export const PUTER_MODEL_PROFILES: PuterModelCapabilityProfile[] = [
  {
    id: 'gpt-4o-mini',
    tier: 'fast',
    supportsTools: true,
    maxContextTokens: 128000,
    recommendedForDiagrams: true,
  },
  {
    id: 'gpt-4o',
    tier: 'balanced',
    supportsTools: true,
    maxContextTokens: 128000,
    recommendedForDiagrams: true,
  },
  {
    id: 'claude-3-5-sonnet',
    tier: 'reasoning',
    supportsTools: true,
    maxContextTokens: 200000,
    recommendedForDiagrams: true,
  },
  {
    id: 'gemini-2.0-flash',
    tier: 'fast',
    supportsTools: true,
    maxContextTokens: 1000000,
    recommendedForDiagrams: true,
  },
];

export function getModelCapabilityProfile(modelId: string): PuterModelCapabilityProfile {
  const lower = modelId.toLowerCase();
  const matched = PUTER_MODEL_PROFILES.find((p) => lower.includes(p.id));
  if (matched) return matched;
  return {
    id: modelId || 'auto',
    tier: /sonnet|opus|pro|o1|o3|r1/i.test(lower) ? 'reasoning' : 'balanced',
    supportsTools: !/nano|tiny/i.test(lower),
    maxContextTokens: 64000,
    recommendedForDiagrams: true,
  };
}

export function estimateMessagesTokenCount(messages: PuterAiMessage[]): number {
  let chars = 0;
  for (const m of messages) {
    chars += measureMessageContentChars(m.content) + 24;
    if (m.tool_calls) {
      chars += JSON.stringify(m.tool_calls).length;
    }
  }
  return Math.ceil(chars / 3.6);
}

export function trimConversationToTokenBudget(
  messages: PuterAiMessage[],
  maxTokens = 14000,
): PuterAiMessage[] {
  if (estimateMessagesTokenCount(messages) <= maxTokens) return messages;
  const systems = messages.filter((m) => m.role === 'system');
  const tail = messages.filter((m) => m.role !== 'system');
  const trimmed: PuterAiMessage[] = [...systems];
  let budget = maxTokens - estimateMessagesTokenCount(systems);
  const keptTail: PuterAiMessage[] = [];
  for (let i = tail.length - 1; i >= 0; i--) {
    const cost = estimateMessagesTokenCount([tail[i]]);
    if (budget - cost < 0 && keptTail.length >= 2) break;
    keptTail.unshift(tail[i]);
    budget -= cost;
  }
  return [...trimmed, ...keptTail];
}

export class PromptResponseCache {
  private readonly entries = new Map<string, { value: string; expiresAt: number }>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 48, ttlMs = 120000) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  public makeKey(prompt: string, contextHash: string, modelId: string): string {
    return `${modelId}::${contextHash}::${prompt.trim().toLowerCase()}`;
  }

  public get(key: string): string | null {
    const hit = this.entries.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      this.entries.delete(key);
      return null;
    }
    return hit.value;
  }

  public set(key: string, value: string): void {
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  public clear(): void {
    this.entries.clear();
  }
}
