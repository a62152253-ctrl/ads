import type { PuterToolDefinition } from './canvasToolDefinitions';
import { repairAndParseJsonObject } from './jsonRepair';

export type CompatProviderId =
  | 'openrouter'
  | 'mistral'
  | 'cerebras'
  | 'sambanova'
  | 'nvidia'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'custom';

export type AiCategoryId = 'free' | 'free_tier' | 'pro_local';

export interface CompatModelOption {
  id: string;
  label: string;
  tag: string;
  isLive?: boolean;
}

export interface CompatProviderConfig {
  id: CompatProviderId;
  label: string;
  shortLabel: string;
  icon: string;
  category: AiCategoryId;
  baseUrl: string;
  defaultModel: string;
  protocol: 'openai' | 'anthropic';
  freeBadge: string;
  description: string;
  keyPrefixHint: string;
  signupUrl?: string;
  signupLabel?: string;
  allowEmptyKey?: boolean;
  extraHeaders?: Record<string, string>;
  curatedModels: readonly CompatModelOption[];
}

export const COMPAT_PROVIDER_CONFIGS: Record<CompatProviderId, CompatProviderConfig> = {
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter BYOK',
    shortLabel: 'OpenRouter',
    icon: '🌐',
    category: 'free',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openrouter/free',
    protocol: 'openai',
    freeBadge: 'Free (:free) · 300+ modeli',
    description:
      'Jeden klucz do dziesiątek darmowych modeli (:free, ok. 50/dzień lub 1000/dzień przy min. $10) oraz modeli płatnych Claude, GPT i DeepSeek.',
    keyPrefixHint: 'sk-or-v1-...',
    signupUrl: 'https://openrouter.ai/keys',
    signupLabel: 'openrouter.ai/keys',
    extraHeaders: {
      'HTTP-Referer': 'https://excali-studio.local',
      'X-Title': 'Excali Studio 3.0',
    },
    curatedModels: [
      { id: 'openrouter/free', label: 'OpenRouter Free Auto', tag: 'Darmowy auto-router' },
      { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B (:free)', tag: 'Darmowy · Vision' },
      { id: 'deepseek/deepseek-r1:free', label: 'DeepSeek R1 (:free)', tag: 'Darmowy · Reasoning' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B (:free)', tag: 'Darmowy · Tool Use' },
      { id: 'anthropic/claude-sonnet-4', label: 'Claude Sonnet 4', tag: 'Płatny · Premium Kod/SVG' },
    ],
  },
  mistral: {
    id: 'mistral',
    label: 'Mistral AI',
    shortLabel: 'Mistral',
    icon: '🌬️',
    category: 'free_tier',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    protocol: 'openai',
    freeBadge: 'Darmowy Experiment Tier',
    description:
      'Natywne modele europejskie Mistral & Codestral z darmowym tierem Experiment (wymagana weryfikacja telefonu w konsoli).',
    keyPrefixHint: 'Klucz Mistral API',
    signupUrl: 'https://console.mistral.ai/api-keys',
    signupLabel: 'console.mistral.ai',
    curatedModels: [
      { id: 'mistral-small-latest', label: 'Mistral Small Latest', tag: 'Szybki · Tool Use & JSON' },
      { id: 'codestral-latest', label: 'Codestral Latest', tag: 'Kod, SVG, React & SQL' },
      { id: 'mistral-large-latest', label: 'Mistral Large Latest', tag: 'Najwyższa jakość' },
      { id: 'ministral-8b-latest', label: 'Ministral 8B', tag: 'Ultra-lekki' },
    ],
  },
  cerebras: {
    id: 'cerebras',
    label: 'Cerebras Inference',
    shortLabel: 'Cerebras',
    icon: '⚡',
    category: 'free_tier',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'qwen-3-32b',
    protocol: 'openai',
    freeBadge: 'Trial / Ultra-szybki WSE',
    description:
      'Jedna z najszybszych platform inferencji na świecie (WSE) z próbnym kredytem startowym dla deweloperów.',
    keyPrefixHint: 'csk-...',
    signupUrl: 'https://cloud.cerebras.ai',
    signupLabel: 'cloud.cerebras.ai',
    curatedModels: [
      { id: 'qwen-3-32b', label: 'Qwen 3 32B', tag: 'Ultra-szybki · Tool Use' },
      { id: 'llama-3.3-70b', label: 'Llama 3.3 70B', tag: 'Zrównoważony · Szybki' },
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B', tag: 'Wysoka jakość · 120B' },
      { id: 'llama3.1-8b', label: 'Llama 3.1 8B', tag: 'Natychmiastowa odpowiedź' },
    ],
  },
  sambanova: {
    id: 'sambanova',
    label: 'SambaNova Cloud',
    shortLabel: 'SambaNova',
    icon: '🔥',
    category: 'free_tier',
    baseUrl: 'https://api.sambanova.ai/v1',
    defaultModel: 'Meta-Llama-3.3-70B-Instruct',
    protocol: 'openai',
    freeBadge: 'Free Dev Credits ($5)',
    description:
      'Szybka chmura RDU z darmowymi kredytami startowymi i wysokowydajnymi modelami Llama oraz DeepSeek.',
    keyPrefixHint: 'Klucz SambaNova API',
    signupUrl: 'https://cloud.sambanova.ai',
    signupLabel: 'cloud.sambanova.ai',
    curatedModels: [
      { id: 'Meta-Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B Instruct', tag: 'Domyślny · Tool Use' },
      { id: 'DeepSeek-R1-Distill-Llama-70B', label: 'DeepSeek R1 Llama 70B', tag: 'Reasoning' },
      { id: 'Qwen2.5-72B-Instruct', label: 'Qwen 2.5 72B Instruct', tag: 'Wielojęzyczny & Kod' },
      { id: 'Meta-Llama-3.1-8B-Instruct', label: 'Llama 3.1 8B Instruct', tag: 'Lekki & szybki' },
    ],
  },
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    shortLabel: 'NVIDIA NIM',
    icon: '💚',
    category: 'free_tier',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'nvidia/llama-3.1-nemotron-70b-instruct',
    protocol: 'openai',
    freeBadge: 'Darmowy Sandbox API',
    description:
      'Hosted playground NVIDIA z darmowymi kredytami prototypowymi dla Nemotron, DeepSeek, Llama i Qwen.',
    keyPrefixHint: 'nvapi-...',
    signupUrl: 'https://build.nvidia.com',
    signupLabel: 'build.nvidia.com',
    curatedModels: [
      { id: 'nvidia/llama-3.1-nemotron-70b-instruct', label: 'Nemotron 70B Instruct', tag: 'Domyślny NVIDIA' },
      { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B', tag: 'Tool Use & Planowanie' },
      { id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1', tag: 'Głębokie rozumowanie' },
      { id: 'qwen/qwen2.5-coder-32b-instruct', label: 'Qwen 2.5 Coder 32B', tag: 'Kod & SVG' },
    ],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI BYOK',
    shortLabel: 'OpenAI',
    icon: '🧠',
    category: 'pro_local',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    protocol: 'openai',
    freeBadge: 'GPT-4.1 / GPT-4o / o4-mini',
    description:
      'Oficjalne API OpenAI (prepaid / kredyty z planów Pro/Business) z pełnym wsparciem Tool Use i Vision.',
    keyPrefixHint: 'sk-proj-... lub sk-...',
    signupUrl: 'https://platform.openai.com/api-keys',
    signupLabel: 'platform.openai.com',
    curatedModels: [
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', tag: 'Domyślny · Szybki & precyzyjny' },
      { id: 'gpt-4o', label: 'GPT-4o', tag: 'Multimodalny Vision' },
      { id: 'gpt-4.1', label: 'GPT-4.1', tag: 'Flagowy kod & instrukcje' },
      { id: 'o4-mini', label: 'o4-mini', tag: 'Reasoning' },
    ],
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    icon: '🟠',
    category: 'pro_local',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-20250514',
    protocol: 'anthropic',
    freeBadge: 'Trial Credits · Native API',
    description:
      'Natywne Messages API Anthropic (kredyty startowe ~5 USD w konsoli) — topowy wybór do kodu React, SVG i złożonych diagramów.',
    keyPrefixHint: 'sk-ant-...',
    signupUrl: 'https://console.anthropic.com/settings/keys',
    signupLabel: 'console.anthropic.com',
    curatedModels: [
      { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', tag: 'Domyślny · Najlepszy UI/SVG' },
      { id: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet', tag: 'Silny kod & architektura' },
      { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', tag: 'Szybki & ekonomiczny' },
    ],
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek BYOK',
    shortLabel: 'DeepSeek',
    icon: '🐋',
    category: 'pro_local',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    protocol: 'openai',
    freeBadge: 'Ultra-tani V3 & R1',
    description:
      'Bezpośrednie API DeepSeek V3 oraz Reasoner R1 (ułamki centa za milion tokenów).',
    keyPrefixHint: 'sk-...',
    signupUrl: 'https://platform.deepseek.com/api_keys',
    signupLabel: 'platform.deepseek.com',
    curatedModels: [
      { id: 'deepseek-chat', label: 'DeepSeek V3 (chat)', tag: 'Domyślny · Tool Use' },
      { id: 'deepseek-reasoner', label: 'DeepSeek R1 (reasoner)', tag: 'Głębokie rozumowanie' },
    ],
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI URL',
    shortLabel: 'Custom URL',
    icon: '🔌',
    category: 'pro_local',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    protocol: 'openai',
    freeBadge: 'LM Studio / vLLM / Fireworks / Together',
    description:
      'Dowolny endpoint zgodny z `/v1/chat/completions` — LM Studio, vLLM, Fireworks, Together AI lub firmowy proxy.',
    keyPrefixHint: 'Klucz API (opcjonalny dla localhost)',
    allowEmptyKey: true,
    curatedModels: [
      { id: 'local-model', label: 'LM Studio / vLLM Default', tag: 'Lokalny / /v1' },
      { id: 'accounts/fireworks/models/deepseek-v3', label: 'Fireworks DeepSeek V3', tag: 'Fireworks URL' },
      { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', label: 'Together Llama 3.3 70B', tag: 'Together URL' },
    ],
  },
};

export const COMPAT_PROVIDER_IDS: readonly CompatProviderId[] = Object.keys(
  COMPAT_PROVIDER_CONFIGS,
) as CompatProviderId[];

export function isCompatProviderId(id: string): id is CompatProviderId {
  return id in COMPAT_PROVIDER_CONFIGS;
}

const KEY_STORAGE_PREFIX = 'excalicanvas_byok_key_';
const MODEL_STORAGE_PREFIX = 'excalicanvas_byok_model_';
const MODELS_CACHE_PREFIX = 'excalicanvas_byok_models_cache_';
const CUSTOM_BASE_URL_STORAGE_KEY = 'excalicanvas_custom_openai_base_url';

const memoryKeys = new Map<CompatProviderId, string>();
const memoryModels = new Map<CompatProviderId, string>();
const memoryLiveModels = new Map<CompatProviderId, CompatModelOption[]>();
let memoryCustomBaseUrl = '';

export class CompatAiApiError extends Error {
  status: number;
  providerId: CompatProviderId;
  modelId: string;
  isRateLimit: boolean;
  isAuthError: boolean;
  isUnsupportedTools: boolean;
  isModelNotFound: boolean;
  isTransientError: boolean;

  constructor(
    message: string,
    opts: {
      status: number;
      providerId: CompatProviderId;
      modelId: string;
      isUnsupportedTools?: boolean;
    },
  ) {
    super(sanitizeCompatApiErrorText(message));
    this.name = 'CompatAiApiError';
    this.status = opts.status;
    this.providerId = opts.providerId;
    this.modelId = opts.modelId;
    const lower = message.toLowerCase();
    this.isRateLimit =
      opts.status === 429 ||
      opts.status === 503 ||
      lower.includes('rate limit') ||
      lower.includes('quota') ||
      lower.includes('overloaded');
    this.isAuthError =
      opts.status === 401 ||
      opts.status === 403 ||
      lower.includes('invalid api key') ||
      lower.includes('incorrect api key') ||
      lower.includes('authentication') ||
      lower.includes('unauthorized');
    this.isModelNotFound =
      opts.status === 404 ||
      lower.includes('model not found') ||
      lower.includes('does not exist') ||
      lower.includes('no endpoints found') ||
      lower.includes('decommissioned');
    this.isTransientError =
      opts.status === 408 ||
      opts.status === 500 ||
      opts.status === 502 ||
      opts.status === 503 ||
      opts.status === 504 ||
      lower.includes('timeout') ||
      lower.includes('temporarily unavailable') ||
      lower.includes('provider returned error') ||
      lower.includes('overloaded');
    this.isUnsupportedTools =
      Boolean(opts.isUnsupportedTools) ||
      lower.includes('does not support tools') ||
      lower.includes('tools is not supported') ||
      lower.includes('tool_use_failed') ||
      lower.includes('tool_choice');
  }
}

export function sanitizeCompatApiErrorText(text: string): string {
  return String(text ?? '')
    .replace(/\b(?:sk-ant-[A-Za-z0-9_-]{8,}|sk-or-v1-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{10,}|nvapi-[A-Za-z0-9_-]{8,}|csk-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9_-]{8,})\b/g, '[REDACTED_KEY]')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{10,}\b/gi, 'Bearer [REDACTED]');
}

export function normalizeCompatKeyInput(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/^x-api-key:\s*/i, '')
    .trim();
}

export function getCompatCustomBaseUrl(): string {
  if (memoryCustomBaseUrl) return memoryCustomBaseUrl;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(CUSTOM_BASE_URL_STORAGE_KEY)?.trim();
      if (s) {
        memoryCustomBaseUrl = s.replace(/\/+$/, '');
        return memoryCustomBaseUrl;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(CUSTOM_BASE_URL_STORAGE_KEY)?.trim();
      if (l) {
        memoryCustomBaseUrl = l.replace(/\/+$/, '');
        return memoryCustomBaseUrl;
      }
    }
  } catch {
    // ignore storage restriction
  }
  return COMPAT_PROVIDER_CONFIGS.custom.baseUrl;
}

export function setCompatCustomBaseUrl(url: string): string {
  const cleaned = String(url ?? '')
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/+$/, '');
  const resolved = cleaned || COMPAT_PROVIDER_CONFIGS.custom.baseUrl;
  memoryCustomBaseUrl = resolved;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(CUSTOM_BASE_URL_STORAGE_KEY, resolved);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(CUSTOM_BASE_URL_STORAGE_KEY, resolved);
    }
  } catch {
    // ignore storage restriction
  }
  return resolved;
}

export function getEffectiveCompatBaseUrl(
  providerId: CompatProviderId,
  baseUrlOverride?: string,
): string {
  if (baseUrlOverride && baseUrlOverride.trim()) {
    return baseUrlOverride.trim().replace(/\/chat\/completions\/?$/i, '').replace(/\/+$/, '');
  }
  if (providerId === 'custom') {
    return getCompatCustomBaseUrl();
  }
  return COMPAT_PROVIDER_CONFIGS[providerId].baseUrl;
}

export function getCompatApiKey(providerId: CompatProviderId): string {
  const cached = memoryKeys.get(providerId);
  if (cached) return cached;
  const storageKey = `${KEY_STORAGE_PREFIX}${providerId}`;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(storageKey);
      if (s && s.trim()) {
        const clean = normalizeCompatKeyInput(s);
        memoryKeys.set(providerId, clean);
        return clean;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(storageKey);
      if (l && l.trim()) {
        const clean = normalizeCompatKeyInput(l);
        memoryKeys.set(providerId, clean);
        return clean;
      }
    }
  } catch {
    // ignore storage errors
  }
  return '';
}

export function setCompatApiKey(
  providerId: CompatProviderId,
  rawKey: string,
  persistInLocalStorage = false,
): string {
  const clean = normalizeCompatKeyInput(rawKey);
  memoryKeys.set(providerId, clean);
  const storageKey = `${KEY_STORAGE_PREFIX}${providerId}`;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem(storageKey, clean);
      else sessionStorage.removeItem(storageKey);
    }
    if (typeof localStorage !== 'undefined') {
      if (clean && persistInLocalStorage) localStorage.setItem(storageKey, clean);
      else localStorage.removeItem(storageKey);
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

export function clearCompatApiKey(providerId: CompatProviderId): void {
  memoryKeys.delete(providerId);
  memoryLiveModels.delete(providerId);
  const storageKey = `${KEY_STORAGE_PREFIX}${providerId}`;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(storageKey);
      sessionStorage.removeItem(`${MODELS_CACHE_PREFIX}${providerId}`);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(storageKey);
    }
  } catch {
    // ignore storage errors
  }
}

export function isCompatPersistedLocally(providerId: CompatProviderId): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return Boolean(localStorage.getItem(`${KEY_STORAGE_PREFIX}${providerId}`)?.trim());
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

export function isCompatConfigured(providerId: CompatProviderId): boolean {
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  if (cfg.allowEmptyKey) {
    return Boolean(getEffectiveCompatBaseUrl(providerId));
  }
  return getCompatApiKey(providerId).length >= 8;
}

export function maskCompatApiKey(providerId: CompatProviderId, keyOverride?: string): string {
  const raw = normalizeCompatKeyInput(keyOverride ?? getCompatApiKey(providerId));
  if (!raw) return '';
  if (raw.length <= 10) return `${raw.slice(0, 3)}***`;
  return `${raw.slice(0, 6)}...${raw.slice(-4)}`;
}

export function getCompatModelId(providerId: CompatProviderId): string {
  const mem = memoryModels.get(providerId);
  if (mem) return mem;
  const storageKey = `${MODEL_STORAGE_PREFIX}${providerId}`;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(storageKey)?.trim();
      if (s) {
        const clean = stripProviderPrefix(providerId, s);
        memoryModels.set(providerId, clean);
        return clean;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(storageKey)?.trim();
      if (l) {
        const clean = stripProviderPrefix(providerId, l);
        memoryModels.set(providerId, clean);
        return clean;
      }
    }
  } catch {
    // ignore storage errors
  }
  return COMPAT_PROVIDER_CONFIGS[providerId].defaultModel;
}

export function setCompatModelId(providerId: CompatProviderId, modelId: string): string {
  const clean =
    stripProviderPrefix(providerId, String(modelId ?? '').trim()) ||
    COMPAT_PROVIDER_CONFIGS[providerId].defaultModel;
  memoryModels.set(providerId, clean);
  const storageKey = `${MODEL_STORAGE_PREFIX}${providerId}`;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(storageKey, clean);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(storageKey, clean);
    }
  } catch {
    // ignore storage errors
  }
  return clean;
}

function stripProviderPrefix(providerId: CompatProviderId, modelId: string): string {
  const prefix = `${providerId}:`;
  return modelId.startsWith(prefix) ? modelId.slice(prefix.length).trim() : modelId.trim();
}

export function getCachedLiveCompatModels(providerId: CompatProviderId): CompatModelOption[] {
  const mem = memoryLiveModels.get(providerId);
  if (mem && mem.length > 0) return mem;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(`${MODELS_CACHE_PREFIX}${providerId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter(
            (m): m is CompatModelOption =>
              Boolean(m && typeof m.id === 'string' && typeof m.label === 'string'),
          );
          if (valid.length > 0) {
            memoryLiveModels.set(providerId, valid);
            return valid;
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...COMPAT_PROVIDER_CONFIGS[providerId].curatedModels];
}

export function getCompatFallbackCandidates(
  providerId: CompatProviderId,
  primaryModelId: string,
): string[] {
  const cleanPrimary = stripProviderPrefix(providerId, primaryModelId);
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  const live = getCachedLiveCompatModels(providerId).map((m) => m.id);
  const curated = cfg.curatedModels.map((m) => m.id);
  const isFreePrimary =
    providerId === 'openrouter' &&
    (cleanPrimary === 'openrouter/free' || cleanPrimary.toLowerCase().includes(':free'));
  const pool = isFreePrimary
    ? [cfg.defaultModel, ...curated, ...live].filter(
        (id) => id === 'openrouter/free' || id.toLowerCase().includes(':free'),
      )
    : [cfg.defaultModel, ...curated, ...live];
  const out: string[] = [];
  for (const id of pool) {
    const clean = id.trim();
    if (clean && clean !== cleanPrimary && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out.slice(0, 3);
}

function isUsefulChatModelId(providerId: CompatProviderId, id: string): boolean {
  const lower = id.toLowerCase();
  if (
    lower.includes('embed') ||
    lower.includes('whisper') ||
    lower.includes('tts') ||
    lower.includes('dall-e') ||
    lower.includes('moderation') ||
    lower.includes('audio') ||
    lower.includes('realtime') ||
    lower.includes('sora')
  ) {
    return false;
  }
  if (providerId === 'openai') {
    return (
      lower.startsWith('gpt-') ||
      lower.startsWith('o1') ||
      lower.startsWith('o3') ||
      lower.startsWith('o4') ||
      lower.startsWith('chatgpt-')
    );
  }
  return true;
}

export async function fetchCompatAvailableModels(
  providerId: CompatProviderId,
  apiKeyOverride?: string,
  baseUrlOverride?: string,
): Promise<CompatModelOption[]> {
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  const apiKey = normalizeCompatKeyInput(apiKeyOverride ?? getCompatApiKey(providerId));
  if (!cfg.allowEmptyKey && !apiKey) {
    throw new Error(`Brak klucza API dla ${cfg.label}.`);
  }
  const baseUrl = getEffectiveCompatBaseUrl(providerId, baseUrlOverride);
  const headers: Record<string, string> = { ...(cfg.extraHeaders ?? {}) };
  if (cfg.protocol === 'anthropic') {
    headers['x-api-key'] = apiKey;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
  } else if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12_000) : null;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: controller?.signal,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(`Błąd połączenia z ${cfg.label}: ${sanitizeCompatApiErrorText(raw)}`);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      detail = errBody?.error?.message ?? errBody?.message ?? detail;
    } catch {
      // ignore non-json
    }
    throw new CompatAiApiError(detail, {
      status: res.status,
      providerId,
      modelId: 'models/list',
    });
  }

  const json = await res.json();
  const rawList: Array<{ id?: string; name?: string; display_name?: string }> = Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.models)
      ? json.models
      : [];

  const dedup = new Map<string, CompatModelOption>();
  for (const curated of cfg.curatedModels) {
    dedup.set(curated.id, curated);
  }

  for (const item of rawList) {
    const id = String(item?.id ?? '').trim();
    if (!id || !isUsefulChatModelId(providerId, id)) continue;
    if (dedup.has(id)) {
      const existing = dedup.get(id)!;
      dedup.set(id, { ...existing, isLive: true });
      continue;
    }
    if (dedup.size >= 40 && !id.includes(':free')) continue;
    dedup.set(id, {
      id,
      label: String(item?.display_name ?? item?.name ?? id).trim(),
      tag: id.includes(':free') ? 'Free tier (:free)' : `Live · ${cfg.shortLabel}`,
      isLive: true,
    });
  }

  const sorted = Array.from(dedup.values()).sort((a, b) => {
    const aCur = cfg.curatedModels.findIndex((c) => c.id === a.id);
    const bCur = cfg.curatedModels.findIndex((c) => c.id === b.id);
    if (aCur !== -1 && bCur !== -1) return aCur - bCur;
    if (aCur !== -1) return -1;
    if (bCur !== -1) return 1;
    const aFree = a.id.includes(':free') ? 0 : 1;
    const bFree = b.id.includes(':free') ? 0 : 1;
    if (aFree !== bFree) return aFree - bFree;
    return a.id.localeCompare(b.id);
  });

  if (sorted.length > 0) {
    memoryLiveModels.set(providerId, sorted);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(`${MODELS_CACHE_PREFIX}${providerId}`, JSON.stringify(sorted));
      }
    } catch {
      // ignore storage errors
    }
  }
  return sorted;
}

export async function testCompatProviderConnection(
  providerId: CompatProviderId,
  apiKeyOverride?: string,
  baseUrlOverride?: string,
): Promise<{
  ok: boolean;
  modelCount: number;
  models: CompatModelOption[];
  sampleModel?: string;
  error?: string;
  latencyMs: number;
}> {
  const start = Date.now();
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  const key = normalizeCompatKeyInput(apiKeyOverride ?? getCompatApiKey(providerId));
  if (!cfg.allowEmptyKey && !key) {
    return {
      ok: false,
      modelCount: 0,
      models: [],
      error: `Wpisz klucz API dla ${cfg.label} (${cfg.keyPrefixHint}).`,
      latencyMs: Date.now() - start,
    };
  }

  try {
    const models = await fetchCompatAvailableModels(providerId, key, baseUrlOverride);
    const preferred =
      models.find((m) => m.id === cfg.defaultModel) ??
      models[0] ??
      cfg.curatedModels[0];
    return {
      ok: true,
      modelCount: models.length,
      models,
      sampleModel: preferred?.id,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      modelCount: 0,
      models: [],
      error: sanitizeCompatApiErrorText(err instanceof Error ? err.message : String(err)),
      latencyMs: Date.now() - start,
    };
  }
}

const OPENROUTER_PKCE_STATE_KEY = 'excalicanvas_openrouter_pkce_state_v1';
const OPENROUTER_PKCE_TTL_MS = 15 * 60 * 1000;

interface PendingOpenRouterPkce {
  verifier: string;
  persistLocal: boolean;
  createdAt: number;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? b64EncodeBrowser(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64EncodeBrowser(binary: string): string {
  return btoa(binary);
}

export function generatePkceVerifier(byteLength = 32): string {
  const bytes = new Uint8Array(Math.max(32, byteLength));
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return encodeBase64Url(bytes);
}

export async function computePkceS256Challenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const subtle = typeof crypto !== 'undefined' ? crypto.subtle : undefined;
  if (!subtle?.digest) {
    throw new Error('Przeglądarka nie obsługuje WebCrypto SHA-256 (PKCE).');
  }
  const digest = await subtle.digest('SHA-256', data);
  return encodeBase64Url(new Uint8Array(digest));
}

export function buildOpenRouterPkceAuthUrl(params: {
  callbackUrl: string;
  codeChallenge: string;
}): string {
  const u = new URL('https://openrouter.ai/auth');
  u.searchParams.set('callback_url', params.callbackUrl);
  u.searchParams.set('code_challenge', params.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  return u.toString();
}

function savePendingOpenRouterPkce(pending: PendingOpenRouterPkce): void {
  const serialized = JSON.stringify(pending);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(OPENROUTER_PKCE_STATE_KEY, serialized);
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(OPENROUTER_PKCE_STATE_KEY, serialized);
  } catch {
    // ignore storage errors
  }
}

function loadPendingOpenRouterPkce(): PendingOpenRouterPkce | null {
  for (const store of [
    typeof localStorage !== 'undefined' ? localStorage : null,
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
  ]) {
    if (!store) continue;
    try {
      const raw = store.getItem(OPENROUTER_PKCE_STATE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<PendingOpenRouterPkce>;
      if (
        typeof parsed.verifier === 'string' &&
        parsed.verifier.length >= 32 &&
        typeof parsed.createdAt === 'number' &&
        Date.now() - parsed.createdAt <= OPENROUTER_PKCE_TTL_MS
      ) {
        return {
          verifier: parsed.verifier,
          persistLocal: Boolean(parsed.persistLocal),
          createdAt: parsed.createdAt,
        };
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return null;
}

function clearPendingOpenRouterPkce(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(OPENROUTER_PKCE_STATE_KEY);
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(OPENROUTER_PKCE_STATE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function exchangeOpenRouterPkceCode(params: {
  code: string;
  codeVerifier: string;
}): Promise<string> {
  const code = params.code.trim();
  const codeVerifier = params.codeVerifier.trim();
  if (!code || !codeVerifier) {
    throw new CompatAiApiError('Brak kodu autoryzacji OAuth lub weryfikatora PKCE.', {
      status: 400,
      providerId: 'openrouter',
      modelId: 'oauth-pkce',
    });
  }

  let res: Response;
  try {
    res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code,
        code_verifier: codeVerifier,
        code_challenge_method: 'S256',
      }),
    });
  } catch (err) {
    throw new CompatAiApiError(
      `Nie udało się połączyć z OpenRouter OAuth (${err instanceof Error ? err.message : String(err)}).`,
      { status: 0, providerId: 'openrouter', modelId: 'oauth-pkce' },
    );
  }

  if (!res.ok) {
    let errMsg = `OpenRouter OAuth HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      errMsg = errBody?.error?.message ?? errBody?.message ?? errMsg;
    } catch {
      // ignore
    }
    throw new CompatAiApiError(errMsg, {
      status: res.status,
      providerId: 'openrouter',
      modelId: 'oauth-pkce',
    });
  }

  const json = (await res.json()) as { key?: unknown };
  const key = normalizeCompatKeyInput(String(json?.key ?? ''));
  if (!key || key.length < 10) {
    throw new CompatAiApiError('OpenRouter OAuth nie zwrócił poprawnego klucza API.', {
      status: 502,
      providerId: 'openrouter',
      modelId: 'oauth-pkce',
    });
  }
  return key;
}

export async function completeOpenRouterPkceCallbackFromUrl(): Promise<{
  handled: boolean;
  ok?: boolean;
  isPopup?: boolean;
  error?: string;
}> {
  if (typeof window === 'undefined') return { handled: false };
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code')?.trim();
  const isPkceCallback = url.searchParams.get('openrouter_pkce') === '1';
  const pending = loadPendingOpenRouterPkce();

  if (!code || (!isPkceCallback && !pending)) {
    return { handled: false };
  }

  url.searchParams.delete('code');
  url.searchParams.delete('openrouter_pkce');
  try {
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // ignore history error
  }

  if (!pending) {
    const err = 'Sesja logowania OpenRouter wygasła lub nie pasuje (brak PKCE code_verifier).';
    if (isPkceCallback && window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: 'excalicanvas:openrouter_pkce_done', ok: false, error: err },
        window.location.origin,
      );
      window.close();
    }
    return { handled: true, ok: false, isPopup: isPkceCallback, error: err };
  }

  clearPendingOpenRouterPkce();

  try {
    const key = await exchangeOpenRouterPkceCode({
      code,
      codeVerifier: pending.verifier,
    });
    setCompatApiKey('openrouter', key, pending.persistLocal);
    if (!getCompatModelId('openrouter')) {
      setCompatModelId('openrouter', COMPAT_PROVIDER_CONFIGS.openrouter.defaultModel);
    }
    try {
      sessionStorage.setItem('excalicanvas_ai_provider', 'openrouter');
      localStorage.setItem('excalicanvas_ai_provider', 'openrouter');
    } catch {
      // ignore storage errors
    }

    if (isPkceCallback && window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: 'excalicanvas:openrouter_pkce_done', ok: true, key },
        window.location.origin,
      );
      window.close();
      return { handled: true, ok: true, isPopup: true };
    }

    window.dispatchEvent(
      new CustomEvent('excalicanvas:ai-provider-updated', { detail: { provider: 'openrouter' } }),
    );
    return { handled: true, ok: true, isPopup: false };
  } catch (err) {
    const msg = sanitizeCompatApiErrorText(err instanceof Error ? err.message : String(err));
    if (isPkceCallback && window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: 'excalicanvas:openrouter_pkce_done', ok: false, error: msg },
        window.location.origin,
      );
      window.close();
    }
    return { handled: true, ok: false, isPopup: isPkceCallback, error: msg };
  }
}

export async function startOpenRouterPkceLogin(options?: {
  persistLocal?: boolean;
  onSuccess?: (key: string) => void;
  onError?: (errMsg: string) => void;
  onCancel?: () => void;
}): Promise<'popup' | 'redirect'> {
  if (typeof window === 'undefined') {
    throw new Error('OpenRouter OAuth wymaga przeglądarki.');
  }

  const verifier = generatePkceVerifier(32);
  savePendingOpenRouterPkce({
    verifier,
    persistLocal: options?.persistLocal !== false,
    createdAt: Date.now(),
  });

  // Open blank popup synchronously inside the click gesture before awaiting WebCrypto SHA-256
  const w = 520;
  const h = 680;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
  let popup: Window | null = null;
  try {
    popup = window.open(
      'about:blank',
      'excalicanvas_openrouter_oauth',
      `popup=yes,width=${w},height=${h},left=${left},top=${top}`,
    );
  } catch {
    popup = null;
  }

  let authUrl: string;
  try {
    const codeChallenge = await computePkceS256Challenge(verifier);
    const cb = new URL(window.location.href);
    cb.searchParams.delete('code');
    cb.searchParams.set('openrouter_pkce', '1');
    authUrl = buildOpenRouterPkceAuthUrl({
      callbackUrl: cb.toString(),
      codeChallenge,
    });
  } catch (err) {
    if (popup && !popup.closed) popup.close();
    clearPendingOpenRouterPkce();
    throw err;
  }

  if (popup && !popup.closed) {
    let settled = false;
    let pollTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onMsg);
      if (pollTimer !== null) window.clearInterval(pollTimer);
    };

    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data as {
        type?: string;
        ok?: boolean;
        key?: string;
        error?: string;
      } | null;
      if (!data || data.type !== 'excalicanvas:openrouter_pkce_done') return;
      settled = true;
      cleanup();
      if (data.ok && data.key) {
        setCompatApiKey('openrouter', data.key, options?.persistLocal !== false);
        if (!getCompatModelId('openrouter')) {
          setCompatModelId('openrouter', COMPAT_PROVIDER_CONFIGS.openrouter.defaultModel);
        }
        window.dispatchEvent(
          new CustomEvent('excalicanvas:ai-provider-updated', { detail: { provider: 'openrouter' } }),
        );
        options?.onSuccess?.(data.key);
      } else {
        options?.onError?.(data.error || 'Nie udało się połączyć z OpenRouter.');
      }
    };

    window.addEventListener('message', onMsg);
    pollTimer = window.setInterval(() => {
      if (popup && popup.closed && !settled) {
        cleanup();
        options?.onCancel?.();
      }
    }, 500);

    popup.location.href = authUrl;
    return 'popup';
  }

  // Fallback to same-tab redirect when popups are blocked
  const redirectCb = new URL(window.location.href);
  redirectCb.searchParams.delete('code');
  redirectCb.searchParams.delete('openrouter_pkce');
  const codeChallenge = await computePkceS256Challenge(verifier);
  window.location.assign(
    buildOpenRouterPkceAuthUrl({
      callbackUrl: redirectCb.toString(),
      codeChallenge,
    }),
  );
  return 'redirect';
}

export interface CompatToolCallItem {
  id: string;
  name: string;
  argumentsJson: string;
  args: Record<string, unknown>;
}

export interface CompatRawCompletionResult {
  text: string;
  toolCalls: CompatToolCallItem[];
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  modelId: string;
  rawResponse: unknown;
}

function sanitizeJsonSchemaForOpenAiCompat(node: unknown): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((n) => sanitizeJsonSchemaForOpenAiCompat(n));
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === '$schema' || k === '$id' || k === 'default' || k === 'examples') continue;
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const cleanProps: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        cleanProps[pk] = sanitizeJsonSchemaForOpenAiCompat(pv);
      }
      out.properties = cleanProps;
      continue;
    }
    out[k] = typeof v === 'object' && v !== null ? sanitizeJsonSchemaForOpenAiCompat(v) : v;
  }
  return out;
}

export function sanitizeToolsForOpenAiCompat(tools?: PuterToolDefinition[]): Array<{
  type: 'function';
  function: { name: string; description: string; parameters: unknown };
}> {
  if (!Array.isArray(tools) || tools.length === 0) return [];
  return tools
    .filter((t) => Boolean(t && t.type === 'function' && t.function?.name))
    .map((t) => ({
      type: 'function' as const,
      function: {
        name: String(t.function.name).trim(),
        description: String(t.function.description ?? t.function.name).trim(),
        parameters: sanitizeJsonSchemaForOpenAiCompat(
          t.function.parameters ?? { type: 'object', properties: {} },
        ),
      },
    }));
}

function safeParseCompatArgs(rawArgs: unknown): Record<string, unknown> {
  if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    return rawArgs as Record<string, unknown>;
  }
  if (typeof rawArgs === 'string') {
    const trimmed = rawArgs.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return { value: parsed };
    } catch {
      const repaired = repairAndParseJsonObject(trimmed);
      if (repaired) return repaired;
      return { raw: trimmed };
    }
  }
  return {};
}

function normalizeOpenAiMessageContent(rawContent: unknown): unknown {
  if (typeof rawContent === 'string' || rawContent === null) return rawContent;
  if (Array.isArray(rawContent)) {
    return rawContent.map((part) => {
      if (part && typeof part === 'object') {
        const rec = part as Record<string, unknown>;
        if (rec.type === 'image_url') {
          return rec;
        }
        if (rec.type === 'text') {
          return { type: 'text', text: String(rec.text ?? '') };
        }
      }
      return { type: 'text', text: String(part ?? '') };
    });
  }
  return String(rawContent ?? '');
}

async function callAnthropicMessagesRaw(
  cfg: CompatProviderConfig,
  modelId: string,
  apiKey: string,
  payload: {
    messages: Array<Record<string, unknown>>;
    tools?: PuterToolDefinition[];
    temperature?: number;
    maxTokens?: number;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<CompatRawCompletionResult> {
  const systemTexts: string[] = [];
  const anthropicMessages: Array<{ role: 'user' | 'assistant'; content: Array<Record<string, unknown>> }> = [];

  const pushMsg = (role: 'user' | 'assistant', blocks: Array<Record<string, unknown>>) => {
    if (blocks.length === 0) return;
    const prev = anthropicMessages[anthropicMessages.length - 1];
    if (prev && prev.role === role) {
      prev.content.push(...blocks);
    } else {
      anthropicMessages.push({ role, content: [...blocks] });
    }
  };

  for (const m of payload.messages) {
    const role = String(m.role ?? 'user').toLowerCase();
    if (role === 'system') {
      if (typeof m.content === 'string' && m.content.trim()) {
        systemTexts.push(m.content.trim());
      }
      continue;
    }

    if (role === 'tool') {
      pushMsg('user', [
        {
          type: 'tool_result',
          tool_use_id: String(m.tool_call_id ?? `call_${anthropicMessages.length}`),
          content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? ''),
        },
      ]);
      continue;
    }

    if (role === 'assistant') {
      const blocks: Array<Record<string, unknown>> = [];
      if (typeof m.content === 'string' && m.content.trim()) {
        blocks.push({ type: 'text', text: m.content });
      }
      if (Array.isArray(m.tool_calls)) {
        for (let i = 0; i < m.tool_calls.length; i += 1) {
          const tc = m.tool_calls[i] as Record<string, unknown>;
          const fn = (tc?.function ?? {}) as Record<string, unknown>;
          const name = String(fn.name ?? '').trim();
          if (!name) continue;
          blocks.push({
            type: 'tool_use',
            id: String(tc.id ?? `toolu_${i}`),
            name,
            input: safeParseCompatArgs(fn.arguments),
          });
        }
      }
      pushMsg('assistant', blocks);
      continue;
    }

    // user
    const userBlocks: Array<Record<string, unknown>> = [];
    if (typeof m.content === 'string') {
      if (m.content) userBlocks.push({ type: 'text', text: m.content });
    } else if (Array.isArray(m.content)) {
      for (const part of m.content) {
        if (!part || typeof part !== 'object') continue;
        const p = part as Record<string, unknown>;
        if (p.type === 'text' && typeof p.text === 'string' && p.text) {
          userBlocks.push({ type: 'text', text: p.text });
        } else if (p.type === 'image_url') {
          const url =
            typeof p.image_url === 'string'
              ? p.image_url
              : String((p.image_url as Record<string, unknown> | undefined)?.url ?? '');
          const match = /^data:([^;]+);base64,(.+)$/i.exec(url.trim());
          if (match) {
            userBlocks.push({
              type: 'image',
              source: {
                type: 'base64',
                media_type: match[1] || 'image/png',
                data: match[2],
              },
            });
          }
        }
      }
    }
    pushMsg('user', userBlocks);
  }

  if (anthropicMessages.length === 0) {
    anthropicMessages.push({ role: 'user', content: [{ type: 'text', text: 'Kontynuuj.' }] });
  }

  const body: Record<string, unknown> = {
    model: modelId,
    max_tokens: payload.maxTokens && payload.maxTokens > 0 ? payload.maxTokens : 4096,
    temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.25,
    messages: anthropicMessages,
  };
  if (systemTexts.length > 0) {
    body.system = systemTexts.join('\n\n');
  }
  if (Array.isArray(payload.tools) && payload.tools.length > 0) {
    body.tools = payload.tools
      .filter((t) => Boolean(t && t.type === 'function' && t.function?.name))
      .map((t) => ({
        name: String(t.function.name).trim(),
        description: String(t.function.description ?? t.function.name).trim(),
        input_schema: sanitizeJsonSchemaForOpenAiCompat(
          t.function.parameters ?? { type: 'object', properties: {} },
        ),
      }));
  }

  const timeoutMs = payload.timeoutMs && payload.timeoutMs > 0 ? payload.timeoutMs : 55_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const onAbort = () => controller?.abort();
  if (payload.signal) {
    if (payload.signal.aborted) controller?.abort();
    else payload.signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;

  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (err) {
    if (payload.signal?.aborted && !timedOut) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut) {
      throw new CompatAiApiError(`Anthropic timeout (${Math.round(timeoutMs / 1000)}s).`, {
        status: 504,
        providerId: 'anthropic',
        modelId,
      });
    }
    throw new CompatAiApiError(
      `Błąd sieci Anthropic (${modelId}): ${err instanceof Error ? err.message : String(err)}`,
      { status: 0, providerId: 'anthropic', modelId },
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (payload.signal) payload.signal.removeEventListener('abort', onAbort);
  }

  if (!res.ok) {
    let msg = `Anthropic HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      msg = errBody?.error?.message ?? msg;
    } catch {
      // ignore
    }
    throw new CompatAiApiError(msg, {
      status: res.status,
      providerId: 'anthropic',
      modelId,
    });
  }

  const json = await res.json();
  const contentArr: Array<Record<string, unknown>> = Array.isArray(json?.content) ? json.content : [];
  const textParts: string[] = [];
  const toolCalls: CompatToolCallItem[] = [];

  for (let i = 0; i < contentArr.length; i += 1) {
    const block = contentArr[i];
    if (block?.type === 'text' && typeof block.text === 'string') {
      textParts.push(block.text);
    } else if (block?.type === 'tool_use' && typeof block.name === 'string') {
      const argsObj = safeParseCompatArgs(block.input);
      toolCalls.push({
        id: String(block.id ?? `toolu_${Date.now()}_${i}`),
        name: block.name.trim(),
        args: argsObj,
        argumentsJson: JSON.stringify(argsObj),
      });
    }
  }

  const promptTokens = Number(json?.usage?.input_tokens ?? 0) || 0;
  const completionTokens = Number(json?.usage?.output_tokens ?? 0) || 0;

  return {
    text: textParts.join('\n').trim(),
    toolCalls,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
    },
    modelId,
    rawResponse: json,
  };
}

export async function callCompatChatCompletionRaw(
  providerId: CompatProviderId,
  payload: {
    model: string;
    messages: Array<Record<string, unknown>>;
    tools?: PuterToolDefinition[];
    temperature?: number;
    maxTokens?: number;
    apiKey?: string;
    baseUrl?: string;
    signal?: AbortSignal;
    timeoutMs?: number;
  },
): Promise<CompatRawCompletionResult> {
  const cfg = COMPAT_PROVIDER_CONFIGS[providerId];
  const apiKey = normalizeCompatKeyInput(payload.apiKey ?? getCompatApiKey(providerId));
  if (!cfg.allowEmptyKey && !apiKey) {
    throw new CompatAiApiError(`Brak klucza API dla ${cfg.label}.`, {
      status: 401,
      providerId,
      modelId: payload.model,
    });
  }

  const cleanModel = stripProviderPrefix(providerId, payload.model || getCompatModelId(providerId));
  if (cfg.protocol === 'anthropic') {
    return callAnthropicMessagesRaw(cfg, cleanModel, apiKey, payload);
  }

  const baseUrl = getEffectiveCompatBaseUrl(providerId, payload.baseUrl);
  const formattedMessages = payload.messages.map((m) => {
    const role = String(m.role ?? 'user');
    const hasToolCalls = Array.isArray(m.tool_calls) && m.tool_calls.length > 0;
    const out: Record<string, unknown> = {
      role,
      content: hasToolCalls && !m.content ? null : normalizeOpenAiMessageContent(m.content),
    };
    if (hasToolCalls) {
      out.tool_calls = (m.tool_calls as Array<Record<string, unknown>>).map((tc, idx) => ({
        id: String(tc.id ?? `call_compat_${idx}`),
        type: 'function',
        function: {
          name: String((tc.function as Record<string, unknown> | undefined)?.name ?? ''),
          arguments:
            typeof (tc.function as Record<string, unknown> | undefined)?.arguments === 'string'
              ? (tc.function as Record<string, unknown>).arguments
              : JSON.stringify(
                  (tc.function as Record<string, unknown> | undefined)?.arguments ?? {},
                ),
        },
      }));
    }
    if (typeof m.tool_call_id === 'string' && m.tool_call_id) {
      out.tool_call_id = m.tool_call_id;
    }
    if (typeof m.name === 'string' && m.name) {
      out.name = m.name;
    }
    return out;
  });

  const isOpenAiReasoningModel =
    providerId === 'openai' && /^(?:o[134](?:-|$)|gpt-5)/i.test(cleanModel);
  const maxTok = payload.maxTokens && payload.maxTokens > 0 ? payload.maxTokens : 4096;
  const body: Record<string, unknown> = {
    model: cleanModel,
    messages: formattedMessages,
    ...(isOpenAiReasoningModel
      ? { max_completion_tokens: maxTok }
      : {
          temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.25,
          max_tokens: maxTok,
        }),
  };

  if (Array.isArray(payload.tools) && payload.tools.length > 0) {
    body.tools = sanitizeToolsForOpenAiCompat(payload.tools);
    body.tool_choice = 'auto';
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(cfg.extraHeaders ?? {}),
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const timeoutMs = payload.timeoutMs && payload.timeoutMs > 0 ? payload.timeoutMs : 55_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const onAbort = () => controller?.abort();
  if (payload.signal) {
    if (payload.signal.aborted) controller?.abort();
    else payload.signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (err) {
    if (payload.signal?.aborted && !timedOut) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut) {
      throw new CompatAiApiError(
        `${cfg.label} timeout (${Math.round(timeoutMs / 1000)}s) dla modelu ${cleanModel}.`,
        { status: 504, providerId, modelId: cleanModel },
      );
    }
    throw new CompatAiApiError(
      `Błąd sieci ${cfg.label} (${cleanModel}): ${err instanceof Error ? err.message : String(err)}`,
      { status: 0, providerId, modelId: cleanModel },
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (payload.signal) payload.signal.removeEventListener('abort', onAbort);
  }

  if (!res.ok) {
    let errMsg = `${cfg.label} HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      errMsg = errBody?.error?.message ?? errBody?.message ?? errMsg;
    } catch {
      try {
        const txt = await res.text();
        if (txt.trim()) errMsg = txt.trim().slice(0, 280);
      } catch {
        // ignore body read failure
      }
    }
    throw new CompatAiApiError(errMsg, {
      status: res.status,
      providerId,
      modelId: cleanModel,
    });
  }

  const json = await res.json();
  const choice = Array.isArray(json?.choices) ? json.choices[0] : undefined;
  const msg = choice?.message ?? {};

  const rawText =
    typeof msg?.content === 'string'
      ? msg.content
      : Array.isArray(msg?.content)
        ? msg.content
            .map((part: unknown) =>
              part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
                ? String((part as { text: string }).text)
                : '',
            )
            .filter(Boolean)
            .join('\n')
        : '';
  let cleanedText = rawText
    .replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '')
    .replace(/<(?:think|thought)>[\s\S]*$/gi, '')
    .trim();
  if (!cleanedText && rawText.includes('{')) {
    cleanedText = rawText.slice(rawText.indexOf('{')).trim();
  }
  if (!cleanedText && (!Array.isArray(msg?.tool_calls) || msg.tool_calls.length === 0)) {
    const reasoningFallback =
      typeof msg?.reasoning_content === 'string'
        ? msg.reasoning_content
        : typeof msg?.reasoning === 'string'
          ? msg.reasoning
          : '';
    if (reasoningFallback.trim()) {
      cleanedText = reasoningFallback
        .replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '')
        .replace(/<(?:think|thought)>[\s\S]*$/gi, '')
        .trim();
    }
  }

  const rawToolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
  const toolCalls: CompatToolCallItem[] = [];
  for (let i = 0; i < rawToolCalls.length; i += 1) {
    const tc = rawToolCalls[i];
    const fnName = String(tc?.function?.name ?? '').trim();
    if (!fnName) continue;
    const argsObj = safeParseCompatArgs(tc?.function?.arguments);
    toolCalls.push({
      id: String(tc?.id ?? `call_${providerId}_${Date.now()}_${i}`),
      name: fnName,
      args: argsObj,
      argumentsJson:
        typeof tc?.function?.arguments === 'string'
          ? tc.function.arguments
          : JSON.stringify(argsObj),
    });
  }

  const usageObj = (json?.usage ?? {}) as Record<string, unknown>;
  const promptTokens = Number(usageObj.prompt_tokens ?? usageObj.input_tokens ?? 0) || 0;
  const completionTokens = Number(usageObj.completion_tokens ?? usageObj.output_tokens ?? 0) || 0;
  const totalTokens = Number(usageObj.total_tokens ?? promptTokens + completionTokens) || promptTokens + completionTokens;

  return {
    text: cleanedText,
    toolCalls,
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
    },
    modelId: typeof json?.model === 'string' && json.model.trim() ? json.model.trim() : cleanModel,
    rawResponse: json,
  };
}
