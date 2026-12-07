import type { PuterToolDefinition } from './canvasToolDefinitions';
import { repairAndParseJsonObject } from './jsonRepair';

export interface OllamaModelInfo {
  name: string;
  sizeBytes: number;
  parameterSize?: string;
  quantizationLevel?: string;
  family?: string;
  sizeLabel: string;
}

export interface OllamaChatMessageInput {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: unknown;
  tool_calls?: unknown[];
  tool_call_id?: string;
  name?: string;
}

export interface OllamaHealthStatus {
  available: boolean;
  baseUrl: string;
  models: OllamaModelInfo[];
  lightestModel: OllamaModelInfo | null;
  error?: string;
}

export const OLLAMA_MODEL_STORAGE_KEY = 'excalicanvas_ollama_model';
export const OLLAMA_BASE_URL_STORAGE_KEY = 'excalicanvas_ollama_base_url';
export const OLLAMA_LIGHTEST_FALLBACK_NAME = 'qwen2.5:0.5b';

const PREFERRED_LIGHT_MODELS = [
  'qwen2.5:0.5b',
  'qwen3:0.6b',
  'tinyllama',
  'gemma3:1b',
  'llama3.2:1b',
  'qwen2.5:1.5b',
  'qwen3:1.7b',
  'smollm2',
  'phi3:mini',
  'qwen2.5-coder:3b',
  'llama3.2:3b',
];

let memoryOllamaModel: string | null = null;
let memoryOllamaBaseUrl: string | null = null;
let cachedResolvedBaseUrl: string | null = null;

export function getOllamaBaseUrlPreference(): string {
  if (memoryOllamaBaseUrl) return memoryOllamaBaseUrl;
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(OLLAMA_BASE_URL_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore storage limits
  }
  return 'http://127.0.0.1:11434';
}

export function setOllamaBaseUrlPreference(url: string): void {
  const clean = url.trim().replace(/\/+$/, '');
  memoryOllamaBaseUrl = clean || null;
  cachedResolvedBaseUrl = clean || null;
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) localStorage.setItem(OLLAMA_BASE_URL_STORAGE_KEY, clean);
      else localStorage.removeItem(OLLAMA_BASE_URL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function getOllamaModelId(): string | null {
  if (memoryOllamaModel) return memoryOllamaModel;
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(OLLAMA_MODEL_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    }
  } catch {
    // ignore
  }
  return null;
}

export function setOllamaModelId(model: string): void {
  const clean = model.trim();
  memoryOllamaModel = clean || null;
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) localStorage.setItem(OLLAMA_MODEL_STORAGE_KEY, clean);
      else localStorage.removeItem(OLLAMA_MODEL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

function parseParamBillions(paramStr?: string, name?: string): number {
  const hay = `${paramStr ?? ''} ${name ?? ''}`.toLowerCase();
  const mMatch = hay.match(/(\d+(?:[.,]\d+)?)\s*m\b/);
  if (mMatch) {
    return (Number(mMatch[1].replace(',', '.')) || 500) / 1000;
  }
  const bMatch = hay.match(/(\d+(?:[.,]\d+)?)\s*b\b/);
  if (bMatch) {
    return Number(bMatch[1].replace(',', '.')) || 7;
  }
  return 99;
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '? MB';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

export function sortOllamaModelsLightestFirst(models: OllamaModelInfo[]): OllamaModelInfo[] {
  return [...models].sort((a, b) => {
    const pb = parseParamBillions(a.parameterSize, a.name) - parseParamBillions(b.parameterSize, b.name);
    if (Math.abs(pb) >= 0.05) return pb;
    if (a.sizeBytes > 0 && b.sizeBytes > 0 && a.sizeBytes !== b.sizeBytes) {
      return a.sizeBytes - b.sizeBytes;
    }
    const idxA = PREFERRED_LIGHT_MODELS.findIndex((p) => a.name.toLowerCase().includes(p));
    const idxB = PREFERRED_LIGHT_MODELS.findIndex((p) => b.name.toLowerCase().includes(p));
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    return rankA - rankB;
  });
}

export function pickLightestOllamaModel(models: OllamaModelInfo[]): OllamaModelInfo | null {
  if (models.length === 0) return null;
  const sorted = sortOllamaModelsLightestFirst(models);
  return sorted[0] ?? null;
}

function getCandidateBaseUrls(): string[] {
  const pref = getOllamaBaseUrlPreference();
  const list = [pref];
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    list.push('/ollama-local');
  }
  list.push('http://127.0.0.1:11434', 'http://localhost:11434');
  return Array.from(new Set(list));
}

async function fetchWithShortTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const extSignal = init.signal;
  const onExtAbort = () => ctrl.abort();
  if (extSignal) {
    if (extSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    extSignal.addEventListener('abort', onExtAbort, { once: true });
  }
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
    if (extSignal) extSignal.removeEventListener('abort', onExtAbort);
  }
}

export async function probeLocalOllamaHealth(timeoutMs = 1800): Promise<OllamaHealthStatus> {
  const candidates = getCandidateBaseUrls();
  let lastError = 'Serwer Ollama nie odpowiada na porcie 11434.';

  for (const baseUrl of candidates) {
    try {
      const resp = await fetchWithShortTimeout(
        `${baseUrl}/api/tags`,
        { method: 'GET' },
        timeoutMs,
      );
      if (!resp.ok) {
        lastError = `Ollama HTTP ${resp.status}`;
        continue;
      }
      const ct = String(resp.headers?.get?.('content-type') ?? '').toLowerCase();
      if (ct.includes('text/html')) {
        lastError = `Endpoint ${baseUrl} zwrócił HTML zamiast JSON Ollama`;
        continue;
      }
      const data = (await resp.json()) as {
        models?: Array<{
          name?: string;
          model?: string;
          size?: number;
          details?: {
            parameter_size?: string;
            quantization_level?: string;
            family?: string;
          };
        }>;
      };
      const rawModels = Array.isArray(data.models) ? data.models : [];
      const parsed: OllamaModelInfo[] = rawModels
        .filter((m) => Boolean(m?.name || m?.model))
        .map((m) => {
          const name = String(m.name || m.model || '').trim();
          const sizeBytes = Number(m.size ?? 0);
          return {
            name,
            sizeBytes,
            parameterSize: m.details?.parameter_size,
            quantizationLevel: m.details?.quantization_level,
            family: m.details?.family,
            sizeLabel: formatByteSize(sizeBytes),
          };
        });
      const sorted = sortOllamaModelsLightestFirst(parsed);
      cachedResolvedBaseUrl = baseUrl;
      return {
        available: true,
        baseUrl,
        models: sorted,
        lightestModel: sorted[0] ?? null,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastError = 'Limit czasu połączenia z lokalną Ollamą (11434).';
      } else {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    available: false,
    baseUrl: candidates[0],
    models: [],
    lightestModel: null,
    error: lastError,
  };
}

function normalizeOllamaContentAndImages(rawContent: unknown): {
  content: string;
  images?: string[];
} {
  if (typeof rawContent === 'string') {
    return { content: rawContent };
  }
  if (!Array.isArray(rawContent)) {
    return { content: rawContent ? String(rawContent) : '' };
  }
  const textParts: string[] = [];
  const images: string[] = [];
  for (const part of rawContent) {
    if (!part || typeof part !== 'object') continue;
    const p = part as Record<string, unknown>;
    if (p.type === 'text' && typeof p.text === 'string') {
      textParts.push(p.text);
    } else if (p.type === 'image_url' && p.image_url && typeof p.image_url === 'object') {
      const url = String((p.image_url as { url?: unknown }).url ?? '');
      const base64Match = url.match(/^data:image\/[^;]+;base64,(.+)$/i);
      if (base64Match?.[1]) {
        images.push(base64Match[1]);
      }
    }
  }
  return {
    content: textParts.join('\n').trim(),
    ...(images.length > 0 ? { images } : {}),
  };
}

export async function callOllamaChatCompletionRaw(options: {
  messages: OllamaChatMessageInput[];
  model?: string;
  tools?: PuterToolDefinition[];
  signal?: AbortSignal;
}): Promise<{ raw: unknown; modelUsed: string; usedTools: boolean }> {
  let baseUrl = cachedResolvedBaseUrl;
  let targetModel = (options.model || '').replace(/^ollama:/, '').trim();

  if (!baseUrl || !targetModel) {
    const health = await probeLocalOllamaHealth(2200);
    if (!health.available) {
      throw new Error(
        `Lokalna Ollama nie odpowiada (${health.error ?? 'port 11434'}). Uruchom w terminalu: ollama run ${OLLAMA_LIGHTEST_FALLBACK_NAME}`,
      );
    }
    baseUrl = health.baseUrl;
    if (!targetModel) {
      const preferred = getOllamaModelId();
      const installedNames = new Set(health.models.map((m) => m.name));
      targetModel =
        (preferred && installedNames.has(preferred) ? preferred : health.lightestModel?.name) ??
        OLLAMA_LIGHTEST_FALLBACK_NAME;
    }
  }

  const mappedMessages = options.messages.map((m) => {
    const { content, images } = normalizeOllamaContentAndImages(m.content);
    const out: Record<string, unknown> = {
      role: m.role,
      content,
    };
    if (images && images.length > 0) out.images = images;
    if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) {
      out.tool_calls = m.tool_calls.map((rawTc) => {
        if (!rawTc || typeof rawTc !== 'object') return rawTc;
        const tc = rawTc as Record<string, unknown>;
        const fn = tc.function && typeof tc.function === 'object' ? (tc.function as Record<string, unknown>) : null;
        if (!fn) return rawTc;
        const rawArgs = fn.arguments;
        const objArgs =
          rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
            ? rawArgs
            : typeof rawArgs === 'string'
              ? (repairAndParseJsonObject(rawArgs) ?? {})
              : {};
        return {
          ...tc,
          function: {
            ...fn,
            arguments: objArgs,
          },
        };
      });
    }
    if (m.name) out.name = m.name;
    return out;
  });

  // Skip native tool calling on ultra-tiny sub-1B models that frequently reject `tools` and perform better with JSON block instructions
  const isTinySub1B = parseParamBillions(undefined, targetModel) < 1.0;
  const allowNativeTools = Boolean(options.tools && options.tools.length > 0 && !isTinySub1B);

  const buildPayload = (withTools: boolean, withImages = true) => ({
    model: targetModel,
    stream: false,
    messages: withImages
      ? mappedMessages
      : mappedMessages.map(({ images: _omit, ...rest }) => rest),
    options: {
      temperature: 0.2,
      num_ctx: isTinySub1B ? 4096 : 8192,
      num_predict: isTinySub1B ? 1000 : 2048,
    },
    ...(withTools && options.tools ? { tools: options.tools } : {}),
  });

  const chatTimeoutMs = 35_000;
  let resp = await fetchWithShortTimeout(
    `${baseUrl}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload(allowNativeTools, true)),
      signal: options.signal,
    },
    chatTimeoutMs,
  );

  // If Ollama rejects `tools` or `images` (common for ultra-light sub-1B models), gracefully strip & retry
  let usedTools = allowNativeTools;
  const hasAnyImages = mappedMessages.some((m) => Array.isArray(m.images) && m.images.length > 0);
  if (!resp.ok && (resp.status === 400 || resp.status === 422 || resp.status === 500) && (allowNativeTools || hasAnyImages)) {
    usedTools = false;
    resp = await fetchWithShortTimeout(
      `${baseUrl}/api/chat`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(false, false)),
        signal: options.signal,
      },
      chatTimeoutMs,
    );
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => resp.statusText);
    throw new Error(`Ollama (${resp.status}, model ${targetModel}): ${errText || 'Błąd zapytania'}`);
  }

  const json = await resp.json();
  return { raw: json, modelUsed: targetModel, usedTools };
}
