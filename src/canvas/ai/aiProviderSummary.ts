import { getGeminiModelId, isGeminiConfigured } from './geminiByokClient';
import {
  getAiProviderPreference,
  getGroqModelId,
  isGroqConfigured,
  type AiProviderId,
} from './groqByokClient';
import { OLLAMA_LIGHTEST_FALLBACK_NAME, getOllamaModelId } from './ollamaClient';
import {
  COMPAT_PROVIDER_CONFIGS,
  getCompatModelId,
  isCompatConfigured,
  isCompatProviderId,
} from './openAiCompatByokClient';

export function getConfiguredModelForProvider(id: AiProviderId): string {
  if (id === 'gemini') return getGeminiModelId();
  if (id === 'groq') return getGroqModelId();
  if (id === 'ollama') return getOllamaModelId() || OLLAMA_LIGHTEST_FALLBACK_NAME;
  if (isCompatProviderId(id)) return getCompatModelId(id);
  return 'auto';
}

export function resolveActiveProviderModelString(providerOverride?: AiProviderId): string {
  const pref = providerOverride ?? getAiProviderPreference();
  if (pref === 'gemini') return `gemini:${getGeminiModelId()}`;
  if (pref === 'groq') return `groq:${getGroqModelId()}`;
  if (pref === 'ollama') return `ollama:${getOllamaModelId() || OLLAMA_LIGHTEST_FALLBACK_NAME}`;
  if (isCompatProviderId(pref)) return `${pref}:${getCompatModelId(pref)}`;
  return 'auto';
}

export function formatAiProviderDisplayLabel(
  providerOverride?: AiProviderId,
  explicitModelUsed?: string,
): string {
  const pref = providerOverride ?? getAiProviderPreference();
  if (explicitModelUsed) {
    const colon = explicitModelUsed.indexOf(':');
    if (colon > 0) {
      const prefix = explicitModelUsed.slice(0, colon);
      const rest = explicitModelUsed.slice(colon + 1);
      if (prefix === 'ollama') return `🦙 Ollama · ${rest}`;
      if (prefix === 'gemini') return `✨ Gemini · ${rest}`;
      if (prefix === 'groq') return `Groq · ${rest.split('/').pop() || rest}`;
      if (isCompatProviderId(prefix)) {
        const meta = COMPAT_PROVIDER_CONFIGS[prefix];
        return `${meta.icon} ${meta.shortLabel} · ${rest.split('/').pop() || rest}`;
      }
    }
  }
  if (pref === 'gemini') {
    return isGeminiConfigured() ? `✨ Gemini · ${getGeminiModelId()}` : '✨ Gemini (brak klucza)';
  }
  if (pref === 'groq') {
    return isGroqConfigured() ? `Groq · ${getGroqModelId().split('/').pop()}` : 'Groq (brak klucza)';
  }
  if (pref === 'ollama') {
    return `🦙 Ollama · ${getOllamaModelId() || 'auto'}`;
  }
  if (isCompatProviderId(pref)) {
    const meta = COMPAT_PROVIDER_CONFIGS[pref];
    if (!meta.allowEmptyKey && !isCompatConfigured(pref)) {
      return `${meta.icon} ${meta.shortLabel} (brak klucza)`;
    }
    const model = getCompatModelId(pref);
    return `${meta.icon} ${meta.shortLabel} · ${model.split('/').pop() || model}`;
  }
  return '⚡ Puter AI';
}
