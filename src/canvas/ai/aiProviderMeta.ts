/**
 * Zero-dependency lightweight AI provider preference & label reader for HomePage.
 * Avoids pulling heavy HTTP/streaming/schema-sanitizer client modules into the initial entry chunk.
 */

const PROVIDER_STORAGE_KEY = 'excalicanvas_ai_provider';
const GEMINI_KEY_STORAGE_KEY = 'excalicanvas_gemini_byok_key';
const GEMINI_MODEL_STORAGE_KEY = 'excalicanvas_gemini_byok_model';
const GROQ_KEY_SESSION_KEY = 'excalicanvas_groq_api_key';
const GROQ_KEY_LOCAL_KEY = 'excalicanvas_groq_api_key_local';
const GROQ_MODEL_STORAGE_KEY = 'excalicanvas_groq_model';
const OLLAMA_MODEL_STORAGE_KEY = 'excalicanvas_ollama_model';
const BYOK_KEY_PREFIX = 'excalicanvas_byok_key_';
const BYOK_MODEL_PREFIX = 'excalicanvas_byok_model_';

const COMPAT_META: Record<
  string,
  { shortLabel: string; icon: string; defaultModel: string; allowEmptyKey?: boolean }
> = {
  openrouter: { shortLabel: 'OpenRouter', icon: '🌐', defaultModel: 'openrouter/free' },
  mistral: { shortLabel: 'Mistral', icon: '🌬️', defaultModel: 'mistral-small-latest' },
  cerebras: { shortLabel: 'Cerebras', icon: '⚡', defaultModel: 'qwen-3-32b' },
  sambanova: { shortLabel: 'SambaNova', icon: '🔥', defaultModel: 'Meta-Llama-3.3-70B-Instruct' },
  nvidia: { shortLabel: 'NVIDIA NIM', icon: '💚', defaultModel: 'nvidia/llama-3.1-nemotron-70b-instruct' },
  openai: { shortLabel: 'OpenAI', icon: '🧠', defaultModel: 'gpt-4.1-mini' },
  anthropic: { shortLabel: 'Claude', icon: '🟠', defaultModel: 'claude-sonnet-4-20250514' },
  deepseek: { shortLabel: 'DeepSeek', icon: '🐋', defaultModel: 'deepseek-chat' },
  custom: { shortLabel: 'Custom URL', icon: '🔌', defaultModel: 'local-model', allowEmptyKey: true },
};

const VALID_PROVIDERS = new Set([
  'puter',
  'groq',
  'gemini',
  'ollama',
  ...Object.keys(COMPAT_META),
]);

function readStorage(key: string): string {
  try {
    const s = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
    if (s && s.trim()) return s.trim();
    const l = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (l && l.trim()) return l.trim();
  } catch {
    // Ignore storage access errors
  }
  return '';
}

let memoryProvider: string | null = null;

export function getLightAiProviderPreference(): string {
  if (memoryProvider && VALID_PROVIDERS.has(memoryProvider)) return memoryProvider;
  const raw = readStorage(PROVIDER_STORAGE_KEY);
  return VALID_PROVIDERS.has(raw) ? raw : 'puter';
}

export function setLightAiProviderPreference(provider: string): void {
  if (!VALID_PROVIDERS.has(provider)) return;
  memoryProvider = provider;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PROVIDER_STORAGE_KEY, provider);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PROVIDER_STORAGE_KEY, provider);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function formatLightAiProviderDisplayLabel(providerOverride?: string): string {
  const pref = providerOverride ?? getLightAiProviderPreference();
  if (pref === 'gemini') {
    const hasKey = Boolean(readStorage(GEMINI_KEY_STORAGE_KEY));
    const model = readStorage(GEMINI_MODEL_STORAGE_KEY) || 'gemini-2.5-flash';
    return hasKey ? `✨ Gemini · ${model}` : '✨ Gemini (brak klucza)';
  }
  if (pref === 'groq') {
    let hasKey = false;
    try {
      hasKey = Boolean(
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(GROQ_KEY_SESSION_KEY)?.trim()) ||
          (typeof localStorage !== 'undefined' && localStorage.getItem(GROQ_KEY_LOCAL_KEY)?.trim()),
      );
    } catch {
      hasKey = false;
    }
    let model = 'openai/gpt-oss-120b';
    try {
      model = (typeof localStorage !== 'undefined' && localStorage.getItem(GROQ_MODEL_STORAGE_KEY)?.trim()) || model;
    } catch {
      // ignore
    }
    return hasKey ? `Groq · ${model.split('/').pop()}` : 'Groq (brak klucza)';
  }
  if (pref === 'ollama') {
    let model = '';
    try {
      model = typeof localStorage !== 'undefined' ? localStorage.getItem(OLLAMA_MODEL_STORAGE_KEY)?.trim() ?? '' : '';
    } catch {
      model = '';
    }
    return `🦙 Ollama · ${model || 'auto'}`;
  }
  const compat = COMPAT_META[pref];
  if (compat) {
    const hasKey = Boolean(readStorage(`${BYOK_KEY_PREFIX}${pref}`));
    if (!compat.allowEmptyKey && !hasKey) {
      return `${compat.icon} ${compat.shortLabel} (brak klucza)`;
    }
    const model = readStorage(`${BYOK_MODEL_PREFIX}${pref}`) || compat.defaultModel;
    return `${compat.icon} ${compat.shortLabel} · ${model.split('/').pop() || model}`;
  }
  return '⚡ Puter AI';
}
