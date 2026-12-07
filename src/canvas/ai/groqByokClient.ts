import type { PuterToolDefinition } from './canvasToolDefinitions';
import { getLightAiProviderPreference, setLightAiProviderPreference } from './aiProviderMeta';
import { COMPAT_PROVIDER_IDS, isCompatProviderId, type CompatProviderId } from './openAiCompatByokClient';

export type AiProviderId = 'puter' | 'groq' | 'gemini' | 'ollama' | CompatProviderId;

const VALID_PROVIDER_SET = new Set<string>([
  'puter',
  'groq',
  'gemini',
  'ollama',
  ...COMPAT_PROVIDER_IDS,
]);

function isValidProviderId(val: string | null): val is AiProviderId {
  return Boolean(val && (VALID_PROVIDER_SET.has(val) || isCompatProviderId(val)));
}

export interface GroqModelOption {
  id: string;
  label: string;
  speedHint: string;
}

export const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
export const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';

export const DECOMMISSIONED_GROQ_MODEL_REPLACEMENTS: Record<string, string> = {
  'llama-3.3-70b-versatile': 'openai/gpt-oss-120b',
  'llama-3.1-8b-instant': 'openai/gpt-oss-20b',
  'qwen/qwen3-32b': 'openai/gpt-oss-120b',
  'meta-llama/llama-4-scout-17b-16e-instruct': 'openai/gpt-oss-120b',
  'qwen/qwen3.6-27b': 'qwen/qwen3.8-27b',
};

export const CURATED_GROQ_MODELS: GroqModelOption[] = [
  { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Production)', speedHint: 'Tool use & rozumowanie (~500 tok/s)' },
  { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Production)', speedHint: 'Ultraszybki (~1000 tok/s)' },
  { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B', speedHint: 'Wielojęzyczny & JSON' },
];

const GROQ_KEY_SESSION_KEY = 'excalicanvas_groq_api_key';
const GROQ_KEY_LOCAL_KEY = 'excalicanvas_groq_api_key_local';
const GROQ_MODEL_STORAGE_KEY = 'excalicanvas_groq_model';

let memoryGroqKey: string | null = null;
let memoryGroqModel: string | null = null;
let cachedLiveGroqModels: GroqModelOption[] = [];

export class GroqApiError extends Error {
  status: number;
  code?: string;
  failedGeneration?: string;

  constructor(
    message: string,
    status: number,
    code?: string,
    failedGeneration?: string,
  ) {
    super(message);
    this.name = 'GroqApiError';
    this.status = status;
    this.code = code;
    this.failedGeneration = failedGeneration;
  }
}

export function normalizeGroqKeyInput(rawKey: string): string {
  return rawKey.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function getAiProviderPreference(): AiProviderId {
  const pref = getLightAiProviderPreference();
  return isValidProviderId(pref) ? pref : 'puter';
}

export function setAiProviderPreference(provider: AiProviderId): void {
  setLightAiProviderPreference(provider);
}

export function getGroqApiKey(): string | null {
  if (memoryGroqKey && memoryGroqKey.trim()) return normalizeGroqKeyInput(memoryGroqKey);
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(GROQ_KEY_SESSION_KEY);
      if (s && s.trim()) {
        memoryGroqKey = normalizeGroqKeyInput(s);
        return memoryGroqKey;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(GROQ_KEY_LOCAL_KEY);
      if (l && l.trim()) {
        memoryGroqKey = normalizeGroqKeyInput(l);
        return memoryGroqKey;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

export function isGroqPersistedLocally(): boolean {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(GROQ_KEY_LOCAL_KEY));
  } catch {
    return false;
  }
}

export function setGroqApiKey(apiKey: string, persistLocalStorage = false): void {
  const clean = normalizeGroqKeyInput(apiKey);
  if (!clean) {
    clearGroqApiKey();
    return;
  }
  if (memoryGroqKey !== clean) {
    cachedLiveGroqModels = [];
  }
  memoryGroqKey = clean;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(GROQ_KEY_SESSION_KEY, clean);
    }
    if (typeof localStorage !== 'undefined') {
      if (persistLocalStorage) {
        localStorage.setItem(GROQ_KEY_LOCAL_KEY, clean);
      } else {
        localStorage.removeItem(GROQ_KEY_LOCAL_KEY);
      }
    }
  } catch {
    // ignore
  }
}

export function clearGroqApiKey(): void {
  memoryGroqKey = null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(GROQ_KEY_SESSION_KEY);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GROQ_KEY_LOCAL_KEY);
    }
  } catch {
    // ignore
  }
}

export function isGroqConfigured(): boolean {
  const k = getGroqApiKey();
  return Boolean(k && k.length >= 8);
}

export function maskGroqKey(apiKey: string): string {
  const clean = apiKey.trim();
  if (clean.length <= 8) return 'gsk_••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export function getGroqModelId(): string {
  if (memoryGroqModel && memoryGroqModel.trim()) return memoryGroqModel;
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(GROQ_MODEL_STORAGE_KEY)?.trim();
      if (saved) {
        return DECOMMISSIONED_GROQ_MODEL_REPLACEMENTS[saved] ?? saved;
      }
    }
  } catch {
    // ignore
  }
  return GROQ_DEFAULT_MODEL;
}

export function getCachedLiveGroqModels(): GroqModelOption[] {
  return cachedLiveGroqModels.length > 0 ? [...cachedLiveGroqModels] : [...CURATED_GROQ_MODELS];
}

function isGroqChatCandidateModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (!lower) return false;
  return !/(whisper|tts|orpheus|guard|safeguard|embed|rerank|playai)/i.test(lower);
}

export function getGroqFallbackCandidates(requestedModelId?: string): string[] {
  const cleanReq =
    requestedModelId && requestedModelId !== 'auto' && requestedModelId !== 'undefined'
      ? requestedModelId.replace(/^groq:/, '').trim()
      : '';
  const ordered: string[] = [];
  const pushUnique = (id: string | undefined) => {
    if (!id) return;
    const clean = id.trim();
    if (!clean || !isGroqChatCandidateModel(clean)) return;
    if (!ordered.includes(clean)) ordered.push(clean);
  };

  if (cleanReq) {
    pushUnique(cleanReq);
    if (DECOMMISSIONED_GROQ_MODEL_REPLACEMENTS[cleanReq]) {
      pushUnique(DECOMMISSIONED_GROQ_MODEL_REPLACEMENTS[cleanReq]);
    }
  }
  pushUnique(getGroqModelId());
  for (const m of cachedLiveGroqModels) pushUnique(m.id);
  for (const m of CURATED_GROQ_MODELS) pushUnique(m.id);
  return ordered.length > 0 ? ordered : [GROQ_DEFAULT_MODEL];
}

export async function fetchGroqAvailableModels(
  apiKeyOverride?: string,
): Promise<GroqModelOption[]> {
  const apiKey = apiKeyOverride ? normalizeGroqKeyInput(apiKeyOverride) : getGroqApiKey();
  if (!apiKey) {
    throw new GroqApiError('Brak klucza API Groq (BYOK).', 401, 'missing_api_key');
  }

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const timer = ctrl
    ? setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, 10_000)
    : null;

  let res: Response;
  try {
    res = await fetch(GROQ_MODELS_URL, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: ctrl?.signal,
    });
  } catch (networkErr) {
    if (timedOut) {
      throw new GroqApiError('Groq API timeout (10s) podczas pobierania listy modeli.', 504, 'timeout');
    }
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    throw new GroqApiError(
      `Nie udało się połączyć z Groq API (${msg}). Sprawdź internet, DNS/adblocka lub firewall.`,
      0,
      'network_error',
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res.ok) {
    let detail = res.statusText || '';
    let code: string | undefined;
    try {
      const json = (await res.json()) as { error?: { message?: string; code?: string } };
      detail = json?.error?.message ?? detail;
      code = json?.error?.code;
    } catch {
      // ignore non-json error
    }
    const cleanDetail = detail.replace(/gsk_[a-zA-Z0-9_-]+/g, 'gsk_***');
    if (res.status === 401) {
      throw new GroqApiError(
        `Groq API (401): Nieprawidłowy lub wygasły klucz API.${cleanDetail ? ` (${cleanDetail})` : ''}`,
        401,
        code ?? 'invalid_api_key',
      );
    }
    throw new GroqApiError(
      `Groq API (${res.status}): ${cleanDetail || 'Nie udało się pobrać listy modeli Groq.'}`,
      res.status,
      code,
    );
  }

  const data = (await res.json()) as {
    data?: Array<{ id?: string; owned_by?: string; active?: boolean; context_window?: number }>;
  };
  const rawModels = Array.isArray(data?.data) ? data.data : [];
  const curatedMap = new Map(CURATED_GROQ_MODELS.map((m) => [m.id, m]));
  const liveList: GroqModelOption[] = [];

  for (const item of rawModels) {
    const id = String(item?.id ?? '').trim();
    if (!id || item?.active === false || !isGroqChatCandidateModel(id)) continue;
    const known = curatedMap.get(id);
    if (known) {
      liveList.push(known);
    } else {
      const ctxHint = item.context_window
        ? `${Math.round(item.context_window / 1024)}k ctx`
        : item.owned_by || 'Groq live';
      liveList.push({
        id,
        label: id,
        speedHint: ctxHint,
      });
    }
  }

  if (liveList.length > 0) {
    const priorityIds = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
    liveList.sort((a, b) => {
      const ia = priorityIds.indexOf(a.id);
      const ib = priorityIds.indexOf(b.id);
      if (ia !== -1 || ib !== -1) {
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      }
      return a.id.localeCompare(b.id);
    });
    cachedLiveGroqModels = liveList;
    return liveList;
  }

  return [...CURATED_GROQ_MODELS];
}

export async function testGroqConnection(apiKeyOverride?: string): Promise<{
  ok: boolean;
  models: GroqModelOption[];
  activeModel: string;
  message: string;
}> {
  const models = await fetchGroqAvailableModels(apiKeyOverride);
  const current = getGroqModelId();
  const matchedCurrent = models.some((m) => m.id === current);
  const activeModel = matchedCurrent ? current : models[0]?.id ?? GROQ_DEFAULT_MODEL;
  if (!matchedCurrent && activeModel) {
    setGroqModelId(activeModel);
  }
  return {
    ok: true,
    models,
    activeModel,
    message: `Połączono z Groq API (${models.length} aktywnych modeli, wybrano: ${activeModel}).`,
  };
}

export function setGroqModelId(modelId: string): void {
  const clean = modelId.trim() || GROQ_DEFAULT_MODEL;
  memoryGroqModel = clean;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GROQ_MODEL_STORAGE_KEY, clean);
    }
  } catch {
    // ignore
  }
}

export interface GroqCompletionPayload {
  messages: Array<{
    role: string;
    content: unknown;
    tool_calls?: unknown[];
    tool_call_id?: string;
    name?: string;
  }>;
  modelId?: string;
  tools?: PuterToolDefinition[];
  toolChoice?: 'auto' | 'none';
  signal?: AbortSignal;
  timeoutMs?: number;
}

function sanitizeJsonSchemaForGroq(node: unknown, compactDescriptions = false): unknown {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    return node.map((item) => sanitizeJsonSchemaForGroq(item, compactDescriptions));
  }
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === 'description' && typeof v === 'string' && compactDescriptions && v.length > 160) {
      out[k] = `${v.slice(0, 157)}...`;
    } else if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const propsOut: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        propsOut[pk] = sanitizeJsonSchemaForGroq(pv, compactDescriptions);
      }
      out[k] = propsOut;
    } else if (k === 'items') {
      out[k] = sanitizeJsonSchemaForGroq(v, compactDescriptions);
    } else if ((k === 'anyOf' || k === 'oneOf' || k === 'allOf') && Array.isArray(v)) {
      out[k] = v.map((sub) => sanitizeJsonSchemaForGroq(sub, compactDescriptions));
    } else {
      out[k] = v;
    }
  }
  if (out.type === 'object' && !out.properties && out.additionalProperties === undefined) {
    out.additionalProperties = true;
  }
  if (out.type === 'array' && (!out.items || typeof out.items !== 'object')) {
    out.items = { type: 'string' };
  }
  if (Array.isArray(out.required) && out.properties && typeof out.properties === 'object') {
    const propsObj = out.properties as Record<string, unknown>;
    out.required = out.required.filter((reqKey) => typeof reqKey === 'string' && reqKey in propsObj);
  }
  return out;
}

export function sanitizeToolsForGroq(
  tools: PuterToolDefinition[],
  compactDescriptions = true,
): PuterToolDefinition[] {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.function.name,
      description:
        compactDescriptions && tool.function.description.length > 220
          ? `${tool.function.description.slice(0, 217)}...`
          : tool.function.description,
      parameters: sanitizeJsonSchemaForGroq(
        tool.function.parameters,
        compactDescriptions,
      ) as PuterToolDefinition['function']['parameters'],
    },
  }));
}

function sanitizeToolCallsForGroqHistory(toolCalls: unknown[]): unknown[] {
  return toolCalls
    .map((raw, idx) => {
      if (!raw || typeof raw !== 'object') return null;
      const tc = raw as Record<string, unknown>;
      const fn = (tc.function && typeof tc.function === 'object'
        ? tc.function
        : {}) as Record<string, unknown>;
      const name = String(fn.name ?? tc.name ?? '').trim();
      if (!name) return null;
      const rawArgs = fn.arguments ?? tc.arguments ?? '{}';
      const argsStr = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs);
      return {
        id: String(tc.id ?? `call_groq_${idx}`),
        type: 'function',
        function: {
          name,
          arguments: argsStr,
        },
      };
    })
    .filter(Boolean);
}

export async function callGroqChatCompletionRaw(
  payload: GroqCompletionPayload,
): Promise<unknown> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw new GroqApiError(
      'Brak klucza API Groq (BYOK). Wpisz swój klucz gsk_... w panelu AI lub przełącz dostawcę na Puter AI.',
      401,
      'missing_api_key',
    );
  }

  const chosenModel =
    payload.modelId && payload.modelId !== 'auto'
      ? payload.modelId.replace(/^groq:/, '')
      : getGroqModelId();

  const modelSupportsVision = /(vision|scout|maverick|4o|gemini|claude|llava|vl)/i.test(chosenModel);

  const normalizeGroqContent = (rawContent: unknown, keepImages: boolean) => {
    if (!Array.isArray(rawContent)) return rawContent ?? '';
    if (keepImages) return rawContent;
    return rawContent
      .map((part) =>
        part && typeof part === 'object' && (part as { type?: unknown }).type === 'text'
          ? String((part as { text?: unknown }).text ?? '')
          : '',
      )
      .filter(Boolean)
      .join('\n');
  };

  const buildRequestBody = (keepImages: boolean) => {
    const reqBody: Record<string, unknown> = {
      model: chosenModel,
      messages: payload.messages.map((m) => {
        const hasToolCalls = Array.isArray(m.tool_calls) && m.tool_calls.length > 0;
        const msg: Record<string, unknown> = {
          role: m.role,
          content: hasToolCalls && !m.content ? null : normalizeGroqContent(m.content, keepImages),
        };
        if (hasToolCalls && m.tool_calls) {
          const cleaned = sanitizeToolCallsForGroqHistory(m.tool_calls);
          if (cleaned.length > 0) {
            msg.tool_calls = cleaned;
          }
        }
        if (m.tool_call_id) {
          msg.tool_call_id = m.tool_call_id;
        }
        if (m.name) {
          msg.name = m.name;
        }
        return msg;
      }),
      temperature: 0.25,
    };

    if (payload.tools && payload.tools.length > 0) {
      reqBody.tools = sanitizeToolsForGroq(payload.tools, true);
      reqBody.tool_choice = payload.toolChoice ?? 'auto';
    }
    return reqBody;
  };

  const timeoutMs =
    typeof payload.timeoutMs === 'number' && payload.timeoutMs > 0 ? payload.timeoutMs : 28_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  const onExternalAbort = () => controller?.abort();
  if (payload.signal) {
    if (payload.signal.aborted) controller?.abort();
    else payload.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;

  const postGroq = async (keepImages: boolean) =>
    fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildRequestBody(keepImages)),
      signal: controller?.signal,
    });

  let response: Response;
  try {
    response = await postGroq(modelSupportsVision);
    if (!response.ok && modelSupportsVision && (response.status === 400 || response.status === 422)) {
      const hasMulti = payload.messages.some((m) => Array.isArray(m.content));
      if (hasMulti) {
        response = await postGroq(false);
      }
    }
  } catch (networkErr) {
    if (payload.signal?.aborted && !timedOut) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut) {
      throw new GroqApiError(
        `Groq API timeout (${Math.round(timeoutMs / 1000)}s) dla modelu ${chosenModel}.`,
        504,
        'timeout',
      );
    }
    if (networkErr instanceof DOMException && networkErr.name === 'AbortError') {
      throw networkErr;
    }
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    throw new GroqApiError(
      `Błąd sieci przy łączeniu z Groq API (${msg}). Sprawdź połączenie lub blokadę CORS/CSP.`,
      0,
      'network_error',
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (payload.signal) payload.signal.removeEventListener('abort', onExternalAbort);
  }

  if (!response.ok) {
    let errDetail = '';
    let errCode: string | undefined;
    let failedGeneration: string | undefined;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string; code?: string; failed_generation?: string };
      };
      errDetail = errJson?.error?.message ?? '';
      errCode = errJson?.error?.code;
      failedGeneration = errJson?.error?.failed_generation;
    } catch {
      errDetail = response.statusText || '';
    }
    // Never include API key in thrown error message
    const sanitizedDetail = errDetail.replace(/gsk_[a-zA-Z0-9_-]+/g, 'gsk_***');
    if (response.status === 401) {
      throw new GroqApiError(
        `Groq API (401): Nieprawidłowy lub wygasły klucz API.${sanitizedDetail ? ` (${sanitizedDetail})` : ''}`,
        401,
        errCode ?? 'invalid_api_key',
      );
    }
    if (response.status === 429) {
      throw new GroqApiError(
        `Groq API (429): Przekroczono limit zapytań lub tokenów.${sanitizedDetail ? ` (${sanitizedDetail})` : ''}`,
        429,
        errCode ?? 'rate_limit_exceeded',
      );
    }
    throw new GroqApiError(
      `Groq API (${response.status}): ${sanitizedDetail || 'Błąd komunikacji z Groq API.'}`,
      response.status,
      errCode,
      failedGeneration,
    );
  }

  return response.json();
}
