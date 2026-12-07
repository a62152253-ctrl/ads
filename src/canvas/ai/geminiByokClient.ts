import type { PuterToolDefinition } from './canvasToolDefinitions';
import { repairAndParseJsonObject } from './jsonRepair';

export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_DEFAULT_MODEL = 'gemini-2.5-flash';

const GEMINI_KEY_STORAGE_KEY = 'excalicanvas_gemini_byok_key';
const GEMINI_MODEL_STORAGE_KEY = 'excalicanvas_gemini_byok_model';
const GEMINI_MODELS_CACHE_KEY = 'excalicanvas_gemini_live_models_v1';

let memoryGeminiKey = '';
let memoryGeminiModel = '';
let memoryGeminiModelsCache: GeminiModelOption[] = [];

export interface GeminiModelOption {
  id: string;
  label: string;
  tag: string;
  isLive?: boolean;
  contextWindow?: number;
}

export const CURATED_GEMINI_MODELS: readonly GeminiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    tag: 'Domyślny · Szybki, multimodalny & Tool Use',
    contextWindow: 1_048_576,
  },
  {
    id: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    tag: 'Najwyższa jakość · Kod, SVG & rozumowanie',
    contextWindow: 1_048_576,
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    tag: 'Ultra-lekki & błyskawiczny',
    contextWindow: 1_048_576,
  },
  {
    id: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    tag: 'Stabilny 2.0 · Szybki Tool Use',
    contextWindow: 1_048_576,
  },
];

export class GeminiApiError extends Error {
  status: number;
  code?: string;
  modelId: string;
  isRateLimit: boolean;
  isAuthError: boolean;
  isUnsupportedTools: boolean;
  isModelNotFound: boolean;

  constructor(
    message: string,
    opts: {
      status: number;
      code?: string;
      modelId: string;
      isUnsupportedTools?: boolean;
    },
  ) {
    super(sanitizeGeminiApiErrorText(message));
    this.name = 'GeminiApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.modelId = opts.modelId;
    const lower = message.toLowerCase();
    this.isRateLimit =
      opts.status === 429 ||
      opts.status === 503 ||
      lower.includes('resource_exhausted') ||
      lower.includes('rate limit') ||
      lower.includes('quota') ||
      lower.includes('overloaded');
    this.isAuthError =
      opts.status === 401 ||
      opts.status === 403 ||
      lower.includes('api_key_invalid') ||
      lower.includes('api key not valid') ||
      lower.includes('permission_denied') ||
      lower.includes('unauthenticated');
    this.isModelNotFound =
      opts.status === 404 ||
      lower.includes('not_found') ||
      lower.includes('is not found for api version') ||
      lower.includes('is not supported for generatecontent');
    this.isUnsupportedTools =
      Boolean(opts.isUnsupportedTools) ||
      lower.includes('function calling is not enabled') ||
      lower.includes('function_declarations') ||
      lower.includes('tools is not supported') ||
      lower.includes('tool_config');
  }
}

export function sanitizeGeminiApiErrorText(text: string): string {
  return String(text ?? '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, 'AIza***')
    .replace(/([?&]key=)[^&\s]+/gi, '$1***');
}

export function normalizeGeminiKeyInput(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/^x-goog-api-key:\s*/i, '')
    .trim();
}

export function normalizeGeminiModelId(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^gemini:/i, '')
    .replace(/^models\//i, '')
    .trim();
  return cleaned || GEMINI_DEFAULT_MODEL;
}

export function getGeminiApiKey(): string {
  if (memoryGeminiKey) return memoryGeminiKey;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(GEMINI_KEY_STORAGE_KEY);
      if (s && s.trim()) {
        memoryGeminiKey = normalizeGeminiKeyInput(s);
        return memoryGeminiKey;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(GEMINI_KEY_STORAGE_KEY);
      if (l && l.trim()) {
        memoryGeminiKey = normalizeGeminiKeyInput(l);
        return memoryGeminiKey;
      }
    }
  } catch {
    // ignore storage access errors
  }
  return '';
}

export function setGeminiApiKey(key: string, persistInLocalStorage = false): string {
  const normalized = normalizeGeminiKeyInput(key);
  memoryGeminiKey = normalized;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (normalized) {
        sessionStorage.setItem(GEMINI_KEY_STORAGE_KEY, normalized);
      } else {
        sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    }
    if (typeof localStorage !== 'undefined') {
      if (normalized && persistInLocalStorage) {
        localStorage.setItem(GEMINI_KEY_STORAGE_KEY, normalized);
      } else if (!normalized || !persistInLocalStorage) {
        localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage access errors
  }
  return normalized;
}

export function clearGeminiApiKey(): void {
  memoryGeminiKey = '';
  memoryGeminiModelsCache = [];
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      sessionStorage.removeItem(GEMINI_MODELS_CACHE_KEY);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
    }
  } catch {
    // ignore storage access errors
  }
}

export function isGeminiConfigured(): boolean {
  return getGeminiApiKey().length >= 10;
}

export function isGeminiPersistedLocally(): boolean {
  try {
    if (typeof localStorage !== 'undefined') {
      return Boolean(localStorage.getItem(GEMINI_KEY_STORAGE_KEY)?.trim());
    }
  } catch {
    // ignore storage access errors
  }
  return false;
}

export function maskGeminiKey(key?: string): string {
  const k = normalizeGeminiKeyInput(key ?? getGeminiApiKey());
  if (!k) return '';
  if (k.length <= 12) return `${k.slice(0, 4)}***`;
  return `${k.slice(0, 6)}...${k.slice(-4)}`;
}

export function getGeminiModelId(): string {
  if (memoryGeminiModel) return memoryGeminiModel;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const s = sessionStorage.getItem(GEMINI_MODEL_STORAGE_KEY);
      if (s && s.trim()) {
        memoryGeminiModel = normalizeGeminiModelId(s);
        return memoryGeminiModel;
      }
    }
    if (typeof localStorage !== 'undefined') {
      const l = localStorage.getItem(GEMINI_MODEL_STORAGE_KEY);
      if (l && l.trim()) {
        memoryGeminiModel = normalizeGeminiModelId(l);
        return memoryGeminiModel;
      }
    }
  } catch {
    // ignore storage access errors
  }
  return GEMINI_DEFAULT_MODEL;
}

export function setGeminiModelId(modelId: string): string {
  const normalized = normalizeGeminiModelId(modelId);
  memoryGeminiModel = normalized;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(GEMINI_MODEL_STORAGE_KEY, normalized);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, normalized);
    }
  } catch {
    // ignore storage access errors
  }
  return normalized;
}

export function getCachedLiveGeminiModels(): GeminiModelOption[] {
  if (memoryGeminiModelsCache.length > 0) return memoryGeminiModelsCache;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(GEMINI_MODELS_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryGeminiModelsCache = parsed.filter(
            (m): m is GeminiModelOption =>
              Boolean(m && typeof m.id === 'string' && typeof m.label === 'string'),
          );
          return memoryGeminiModelsCache;
        }
      }
    }
  } catch {
    // ignore storage access errors
  }
  return [];
}

function modelPriorityScore(id: string): number {
  const lower = id.toLowerCase();
  if (lower === 'gemini-2.5-flash') return 1;
  if (lower === 'gemini-2.5-pro') return 2;
  if (lower === 'gemini-2.5-flash-lite') return 3;
  if (lower === 'gemini-2.0-flash') return 4;
  if (lower.startsWith('gemini-3')) return 5;
  if (lower.startsWith('gemini-2.5-flash')) return 6;
  if (lower.startsWith('gemini-2.5-pro')) return 7;
  if (lower.startsWith('gemini-2.5')) return 8;
  if (lower.startsWith('gemini-2.0-flash')) return 9;
  if (lower.startsWith('gemini-2.0')) return 10;
  if (lower.startsWith('gemini-')) return 20;
  return 50;
}

function shouldIncludeDiscoveredGeminiModel(id: string): boolean {
  const lower = id.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;
  if (
    lower.includes('embedding') ||
    lower.includes('imagen') ||
    lower.includes('veo') ||
    lower.includes('-tts') ||
    lower.includes('native-audio') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('aqa') ||
    lower.includes('gemini-1.0') ||
    lower.includes('pro-vision')
  ) {
    return false;
  }
  return true;
}

function formatGeminiModelLabel(id: string, displayName?: string): string {
  const curated = CURATED_GEMINI_MODELS.find((m) => m.id === id);
  if (curated) return curated.label;
  if (displayName && displayName.trim()) return displayName.trim();
  return id;
}

export async function fetchGeminiAvailableModels(
  apiKeyOverride?: string,
): Promise<GeminiModelOption[]> {
  const apiKey = normalizeGeminiKeyInput(apiKeyOverride ?? getGeminiApiKey());
  if (!apiKey) {
    throw new Error('Brak klucza API Gemini (AIza...).');
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 12_000) : null;

  let res: Response;
  try {
    res = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
      },
      signal: controller?.signal,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Nie udało się połączyć z Google Gemini API: ${sanitizeGeminiApiErrorText(rawMsg)}`,
    );
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    let errCode: string | undefined;
    try {
      const body = await res.json();
      errMsg = body?.error?.message ?? errMsg;
      errCode = body?.error?.status ?? body?.error?.code;
    } catch {
      // ignore non-json error body
    }
    throw new GeminiApiError(errMsg, {
      status: res.status,
      code: errCode ? String(errCode) : undefined,
      modelId: 'models/list',
    });
  }

  const json = await res.json();
  const rawList: Array<{
    name?: string;
    displayName?: string;
    inputTokenLimit?: number;
    supportedGenerationMethods?: string[];
  }> = Array.isArray(json?.models) ? json.models : [];

  const dedup = new Map<string, GeminiModelOption>();
  for (const item of rawList) {
    const rawName = String(item?.name ?? '').trim();
    if (!rawName) continue;
    const methods = Array.isArray(item?.supportedGenerationMethods)
      ? item.supportedGenerationMethods
      : ['generateContent'];
    if (!methods.includes('generateContent')) continue;

    const id = normalizeGeminiModelId(rawName);
    if (!shouldIncludeDiscoveredGeminiModel(id) || dedup.has(id)) continue;

    const curated = CURATED_GEMINI_MODELS.find((m) => m.id === id);
    const contextWindow =
      typeof item?.inputTokenLimit === 'number' && item.inputTokenLimit > 0
        ? item.inputTokenLimit
        : curated?.contextWindow;

    dedup.set(id, {
      id,
      label: formatGeminiModelLabel(id, item?.displayName),
      tag:
        curated?.tag ??
        (contextWindow
          ? `Live · ${Math.round(contextWindow / 1000)}k ctx`
          : 'Live Google Gemini'),
      isLive: true,
      contextWindow,
    });
  }

  const options = Array.from(dedup.values()).sort((a, b) => {
    const diff = modelPriorityScore(a.id) - modelPriorityScore(b.id);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });

  if (options.length > 0) {
    memoryGeminiModelsCache = options;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(GEMINI_MODELS_CACHE_KEY, JSON.stringify(options));
      }
    } catch {
      // ignore storage errors
    }
  }

  return options.length > 0 ? options : [...CURATED_GEMINI_MODELS];
}

export async function testGeminiConnection(apiKeyOverride?: string): Promise<{
  ok: boolean;
  modelCount: number;
  models: GeminiModelOption[];
  sampleModel?: string;
  error?: string;
  latencyMs: number;
}> {
  const start = Date.now();
  const key = normalizeGeminiKeyInput(apiKeyOverride ?? getGeminiApiKey());
  if (!key) {
    return {
      ok: false,
      modelCount: 0,
      models: [],
      error: 'Wpisz klucz Google Gemini API (AIza...).',
      latencyMs: Date.now() - start,
    };
  }

  try {
    const models = await fetchGeminiAvailableModels(key);
    const preferred =
      models.find((m) => m.id === GEMINI_DEFAULT_MODEL) ??
      models[0] ??
      CURATED_GEMINI_MODELS[0];
    return {
      ok: true,
      modelCount: models.length,
      models,
      sampleModel: preferred?.id,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      modelCount: 0,
      models: [],
      error: sanitizeGeminiApiErrorText(msg),
      latencyMs: Date.now() - start,
    };
  }
}

export function getGeminiFallbackCandidates(primaryModelId: string): string[] {
  const normalizedPrimary = normalizeGeminiModelId(primaryModelId);
  const liveIds = getCachedLiveGeminiModels().map((m) => m.id);
  const pool = [
    GEMINI_DEFAULT_MODEL,
    'gemini-2.5-pro',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
    ...liveIds,
  ];
  const unique: string[] = [];
  for (const id of pool) {
    const norm = normalizeGeminiModelId(id);
    if (norm && norm !== normalizedPrimary && !unique.includes(norm)) {
      unique.push(norm);
    }
  }
  return unique.slice(0, 3);
}

const GEMINI_TYPE_MAP: Record<string, string> = {
  string: 'STRING',
  number: 'NUMBER',
  integer: 'INTEGER',
  boolean: 'BOOLEAN',
  array: 'ARRAY',
  object: 'OBJECT',
};

function mapGeminiSchemaType(rawType: unknown): {
  type?: string;
  nullable?: boolean;
} {
  if (typeof rawType === 'string') {
    const mapped = GEMINI_TYPE_MAP[rawType.toLowerCase()];
    if (mapped) return { type: mapped };
    if (rawType.toLowerCase() === 'null') return { type: 'STRING', nullable: true };
    return {};
  }
  if (Array.isArray(rawType)) {
    let nullable = false;
    let chosen: string | undefined;
    for (const entry of rawType) {
      if (typeof entry !== 'string') continue;
      if (entry.toLowerCase() === 'null') {
        nullable = true;
      } else if (!chosen && GEMINI_TYPE_MAP[entry.toLowerCase()]) {
        chosen = GEMINI_TYPE_MAP[entry.toLowerCase()];
      }
    }
    return {
      type: chosen ?? 'STRING',
      ...(nullable ? { nullable: true } : {}),
    };
  }
  return {};
}

export function sanitizeJsonSchemaForGemini(
  schema: unknown,
  depth = 0,
): Record<string, unknown> | undefined {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return undefined;
  }
  if (depth > 10) {
    return { type: 'STRING' };
  }

  const src = schema as Record<string, unknown>;

  if (Array.isArray(src.anyOf) || Array.isArray(src.oneOf)) {
    const branches = (Array.isArray(src.anyOf) ? src.anyOf : src.oneOf) as unknown[];
    let hasNull = false;
    let firstValid: Record<string, unknown> | undefined;
    for (const branch of branches) {
      if (
        branch &&
        typeof branch === 'object' &&
        !Array.isArray(branch) &&
        (branch as Record<string, unknown>).type === 'null'
      ) {
        hasNull = true;
        continue;
      }
      if (!firstValid) {
        firstValid = sanitizeJsonSchemaForGemini(branch, depth + 1);
      }
    }
    if (firstValid) {
      if (hasNull) firstValid.nullable = true;
      if (typeof src.description === 'string' && !firstValid.description) {
        firstValid.description = src.description;
      }
      return firstValid;
    }
  }

  const out: Record<string, unknown> = {};
  if (typeof src.description === 'string' && src.description.trim()) {
    out.description = src.description.trim();
  }

  const typeInfo = mapGeminiSchemaType(src.type);
  let geminiType = typeInfo.type;
  if (!geminiType) {
    if (src.properties && typeof src.properties === 'object') {
      geminiType = 'OBJECT';
    } else if (src.items) {
      geminiType = 'ARRAY';
    } else {
      geminiType = 'STRING';
    }
  }
  out.type = geminiType;
  if (typeInfo.nullable) {
    out.nullable = true;
  }

  if (Array.isArray(src.enum) && src.enum.length > 0) {
    const cleanEnum = src.enum
      .filter((v) => v !== null && v !== undefined)
      .map((v) => String(v));
    if (cleanEnum.length > 0 && (geminiType === 'STRING' || geminiType === 'INTEGER')) {
      out.enum = cleanEnum;
    }
  } else if (src.const !== undefined && src.const !== null && geminiType === 'STRING') {
    out.enum = [String(src.const)];
  }

  if (geminiType === 'OBJECT') {
    const rawProps =
      src.properties && typeof src.properties === 'object' && !Array.isArray(src.properties)
        ? (src.properties as Record<string, unknown>)
        : null;
    const cleanProps: Record<string, unknown> = {};
    if (rawProps) {
      for (const [propName, propSchema] of Object.entries(rawProps)) {
        const sanitizedProp = sanitizeJsonSchemaForGemini(propSchema, depth + 1);
        if (sanitizedProp) {
          cleanProps[propName] = sanitizedProp;
        }
      }
    }

    if (Object.keys(cleanProps).length === 0) {
      // Gemini rejects OBJECT schemas with empty `properties`.
      if (depth === 0) {
        return undefined;
      }
      return {
        type: 'STRING',
        description: out.description
          ? `${String(out.description)} (JSON object)`
          : 'JSON object payload',
      };
    }

    out.properties = cleanProps;
    if (Array.isArray(src.required)) {
      const req = src.required.filter(
        (k): k is string => typeof k === 'string' && k in cleanProps,
      );
      if (req.length > 0) {
        out.required = req;
      }
    }
  }

  if (geminiType === 'ARRAY') {
    out.items = sanitizeJsonSchemaForGemini(src.items, depth + 1) ?? { type: 'STRING' };
  }

  return out;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

export function sanitizeToolsForGemini(
  tools?: PuterToolDefinition[],
): GeminiFunctionDeclaration[] {
  if (!Array.isArray(tools) || tools.length === 0) return [];
  const declarations: GeminiFunctionDeclaration[] = [];

  for (const tool of tools) {
    if (!tool || tool.type !== 'function' || !tool.function?.name) continue;
    const decl: GeminiFunctionDeclaration = {
      name: String(tool.function.name).trim(),
      description: String(tool.function.description ?? tool.function.name).trim(),
    };
    const sanitizedParams = sanitizeJsonSchemaForGemini(tool.function.parameters, 0);
    if (sanitizedParams && sanitizedParams.properties) {
      decl.parameters = sanitizedParams;
    }
    declarations.push(decl);
  }

  return declarations;
}

export interface GeminiToolCallItem {
  id: string;
  name: string;
  args: Record<string, unknown>;
  thoughtSignature?: string;
}

export interface GeminiRawCompletionResult {
  text: string;
  thoughtText: string;
  toolCalls: GeminiToolCallItem[];
  rawModelParts: Array<Record<string, unknown>>;
  finishReason?: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cachedTokens: number;
    thoughtsTokens: number;
  };
  modelId: string;
  rawResponse: unknown;
}

function parseDataUrlToInlineData(
  url: string,
): { inlineData: { mimeType: string; data: string } } | null {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(String(url ?? '').trim());
  if (!match) return null;
  return {
    inlineData: {
      mimeType: match[1] || 'image/png',
      data: match[2],
    },
  };
}

function coerceFunctionResponseObject(rawContent: unknown): Record<string, unknown> {
  if (typeof rawContent === 'string') {
    const trimmed = rawContent.trim();
    if (trimmed) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
        return { result: parsed };
      } catch {
        return { result: trimmed };
      }
    }
    return { result: '' };
  }
  if (rawContent && typeof rawContent === 'object' && !Array.isArray(rawContent)) {
    return rawContent as Record<string, unknown>;
  }
  return { result: rawContent ?? null };
}

function safeParseArgsJson(rawArgs: unknown): Record<string, unknown> {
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

function buildGeminiContentsPayload(
  messages: Array<Record<string, unknown>>,
): {
  systemInstruction?: { parts: Array<{ text: string }> };
  contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }>;
} {
  const systemParts: Array<{ text: string }> = [];
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];
  const toolCallIdToName = new Map<string, string>();

  const pushParts = (role: 'user' | 'model', parts: Array<Record<string, unknown>>) => {
    if (parts.length === 0) return;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts.push(...parts);
    } else {
      contents.push({ role, parts: [...parts] });
    }
  };

  for (const msg of messages) {
    const role = String(msg?.role ?? 'user').toLowerCase();

    if (role === 'system') {
      const content = msg.content;
      if (typeof content === 'string' && content.trim()) {
        systemParts.push({ text: content.trim() });
      } else if (Array.isArray(content)) {
        for (const chunk of content) {
          if (chunk && typeof chunk === 'object' && typeof (chunk as Record<string, unknown>).text === 'string') {
            const t = String((chunk as Record<string, unknown>).text).trim();
            if (t) systemParts.push({ text: t });
          }
        }
      }
      continue;
    }

    if (role === 'tool') {
      const callId = typeof msg.tool_call_id === 'string' ? msg.tool_call_id : '';
      const fnName =
        (typeof msg.name === 'string' && msg.name.trim()) ||
        (callId ? toolCallIdToName.get(callId) : undefined) ||
        'tool_result';
      pushParts('user', [
        {
          functionResponse: {
            name: fnName,
            response: coerceFunctionResponseObject(msg.content),
          },
        },
      ]);
      continue;
    }

    if (role === 'assistant' || role === 'model') {
      // Preserve exact model parts (including Gemini 2.5 `thoughtSignature`) when present.
      if (Array.isArray(msg.geminiParts) && msg.geminiParts.length > 0) {
        const preservedParts: Array<Record<string, unknown>> = [];
        for (const rawPart of msg.geminiParts) {
          if (!rawPart || typeof rawPart !== 'object') continue;
          const partObj = rawPart as Record<string, unknown>;
          preservedParts.push(partObj);
          const fc = partObj.functionCall as Record<string, unknown> | undefined;
          if (fc && typeof fc.name === 'string') {
            if (typeof partObj._callId === 'string') {
              toolCallIdToName.set(partObj._callId, fc.name);
            }
          }
        }
        // Strip internal helper keys before sending over the wire.
        const cleanPreserved = preservedParts.map((p) => {
          const clone = { ...p };
          delete clone._callId;
          return clone;
        });
        pushParts('model', cleanPreserved);
        continue;
      }

      const modelParts: Array<Record<string, unknown>> = [];
      if (typeof msg.content === 'string' && msg.content.trim()) {
        modelParts.push({ text: msg.content });
      } else if (Array.isArray(msg.content)) {
        for (const chunk of msg.content) {
          if (chunk && typeof chunk === 'object' && typeof (chunk as Record<string, unknown>).text === 'string') {
            modelParts.push({ text: String((chunk as Record<string, unknown>).text) });
          }
        }
      }

      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          if (!tc || typeof tc !== 'object') continue;
          const tcObj = tc as Record<string, unknown>;
          const fn = (tcObj.function ?? {}) as Record<string, unknown>;
          const name = String(fn.name ?? tcObj.name ?? '').trim();
          if (!name) continue;
          const id = typeof tcObj.id === 'string' ? tcObj.id : '';
          if (id) toolCallIdToName.set(id, name);
          const part: Record<string, unknown> = {
            functionCall: {
              name,
              args: safeParseArgsJson(fn.arguments ?? tcObj.args),
            },
          };
          const sig =
            (typeof tcObj.thoughtSignature === 'string' && tcObj.thoughtSignature) ||
            (typeof tcObj._geminiThoughtSignature === 'string' && tcObj._geminiThoughtSignature) ||
            undefined;
          if (sig) {
            part.thoughtSignature = sig;
          }
          modelParts.push(part);
        }
      }

      pushParts('model', modelParts);
      continue;
    }

    // Default: user message (text + multimodal inlineData / data URI images)
    const userParts: Array<Record<string, unknown>> = [];
    if (typeof msg.content === 'string') {
      if (msg.content.length > 0) {
        userParts.push({ text: msg.content });
      }
    } else if (Array.isArray(msg.content)) {
      for (const chunk of msg.content) {
        if (typeof chunk === 'string') {
          if (chunk) userParts.push({ text: chunk });
          continue;
        }
        if (!chunk || typeof chunk !== 'object') continue;
        const c = chunk as Record<string, unknown>;
        if (c.type === 'text' && typeof c.text === 'string') {
          if (c.text) userParts.push({ text: c.text });
        } else if (c.type === 'image_url') {
          const url =
            typeof c.image_url === 'string'
              ? c.image_url
              : typeof (c.image_url as Record<string, unknown> | undefined)?.url === 'string'
                ? String((c.image_url as Record<string, unknown>).url)
                : '';
          const inline = parseDataUrlToInlineData(url);
          if (inline) userParts.push(inline);
        } else if (c.inlineData && typeof c.inlineData === 'object') {
          userParts.push({ inlineData: c.inlineData });
        } else if (typeof c.text === 'string' && c.text) {
          userParts.push({ text: c.text });
        }
      }
    }

    pushParts('user', userParts);
  }

  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Kontynuuj.' }] });
  }

  return {
    ...(systemParts.length > 0
      ? { systemInstruction: { parts: [{ text: systemParts.map((p) => p.text).join('\n\n') }] } }
      : {}),
    contents,
  };
}

export async function callGeminiChatCompletionRaw(payload: {
  model: string;
  messages: Array<Record<string, unknown>>;
  tools?: PuterToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  apiKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<GeminiRawCompletionResult> {
  const apiKey = normalizeGeminiKeyInput(payload.apiKey ?? getGeminiApiKey());
  if (!apiKey) {
    throw new GeminiApiError(
      'Brak klucza API Google Gemini (BYOK). Wpisz swój klucz AIza... w ustawieniach AI.',
      { status: 401, code: 'NO_API_KEY', modelId: payload.model },
    );
  }

  const normalizedModel = normalizeGeminiModelId(payload.model);
  const { systemInstruction, contents } = buildGeminiContentsPayload(payload.messages);
  const functionDeclarations = sanitizeToolsForGemini(payload.tools);

  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.25,
      maxOutputTokens:
        typeof payload.maxTokens === 'number' && payload.maxTokens > 0
          ? payload.maxTokens
          : 8192,
    },
  };

  if (systemInstruction) {
    body.systemInstruction = systemInstruction;
  }

  if (functionDeclarations.length > 0) {
    body.tools = [{ functionDeclarations }];
    body.toolConfig = {
      functionCallingConfig: {
        mode: 'AUTO',
      },
    };
  }

  const timeoutMs =
    typeof payload.timeoutMs === 'number' && payload.timeoutMs > 0 ? payload.timeoutMs : 55_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;

  const onExternalAbort = () => {
    controller?.abort();
  };
  if (payload.signal) {
    if (payload.signal.aborted) {
      controller?.abort();
    } else {
      payload.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs)
    : null;

  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(normalizedModel)}:generateContent`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
  } catch (err) {
    if (payload.signal?.aborted && !timedOut) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (timedOut) {
      throw new GeminiApiError(
        `Gemini API timeout (${Math.round(timeoutMs / 1000)}s) dla modelu ${normalizedModel}.`,
        { status: 504, code: 'TIMEOUT', modelId: normalizedModel },
      );
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new GeminiApiError(
      `Błąd sieci Gemini API (${normalizedModel}): ${sanitizeGeminiApiErrorText(rawMsg)}`,
      { status: 0, code: 'NETWORK_ERROR', modelId: normalizedModel },
    );
  } finally {
    if (timer) clearTimeout(timer);
    if (payload.signal) {
      payload.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!res.ok) {
    let errMsg = `Gemini HTTP ${res.status}`;
    let errCode: string | undefined;
    try {
      const errBody = await res.json();
      errMsg = errBody?.error?.message ?? errMsg;
      errCode = errBody?.error?.status ?? errBody?.error?.code;
    } catch {
      try {
        const txt = await res.text();
        if (txt.trim()) errMsg = txt.trim().slice(0, 300);
      } catch {
        // ignore body read error
      }
    }
    throw new GeminiApiError(errMsg, {
      status: res.status,
      code: errCode ? String(errCode) : undefined,
      modelId: normalizedModel,
    });
  }

  const json = await res.json();
  const blockReason = json?.promptFeedback?.blockReason;
  const candidate = Array.isArray(json?.candidates) ? json.candidates[0] : undefined;
  if (!candidate && blockReason) {
    throw new GeminiApiError(
      `Gemini zablokował zapytanie (${String(blockReason)}).`,
      { status: 400, code: String(blockReason), modelId: normalizedModel },
    );
  }

  const rawParts: Array<Record<string, unknown>> = Array.isArray(candidate?.content?.parts)
    ? candidate.content.parts.filter(
        (p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'),
      )
    : [];

  const textChunks: string[] = [];
  const thoughtChunks: string[] = [];
  const toolCalls: GeminiToolCallItem[] = [];

  for (let i = 0; i < rawParts.length; i += 1) {
    const part = rawParts[i];
    if (typeof part.text === 'string' && part.text.length > 0) {
      if (part.thought === true) {
        thoughtChunks.push(part.text);
      } else {
        textChunks.push(part.text);
      }
    }

    const fc = part.functionCall as Record<string, unknown> | undefined;
    if (fc && typeof fc.name === 'string' && fc.name.trim()) {
      const sig =
        typeof part.thoughtSignature === 'string' && part.thoughtSignature
          ? part.thoughtSignature
          : undefined;
      toolCalls.push({
        id: `gemini_call_${Date.now()}_${i}`,
        name: fc.name.trim(),
        args: safeParseArgsJson(fc.args),
        ...(sig ? { thoughtSignature: sig } : {}),
      });
    }
  }

  const usageMeta = (json?.usageMetadata ?? {}) as Record<string, unknown>;
  const promptTokens = Number(usageMeta.promptTokenCount ?? 0) || 0;
  const candidatesTokens = Number(usageMeta.candidatesTokenCount ?? 0) || 0;
  const thoughtsTokens = Number(usageMeta.thoughtsTokenCount ?? 0) || 0;
  const cachedTokens = Number(usageMeta.cachedContentTokenCount ?? 0) || 0;
  const totalTokens =
    Number(usageMeta.totalTokenCount ?? promptTokens + candidatesTokens + thoughtsTokens) ||
    promptTokens + candidatesTokens + thoughtsTokens;

  return {
    text: textChunks.join('').trim(),
    thoughtText: thoughtChunks.join('\n').trim(),
    toolCalls,
    rawModelParts: rawParts,
    finishReason: typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined,
    usage: {
      promptTokens,
      completionTokens: candidatesTokens + thoughtsTokens,
      totalTokens,
      cachedTokens,
      thoughtsTokens,
    },
    modelId: normalizedModel,
    rawResponse: json,
  };
}
