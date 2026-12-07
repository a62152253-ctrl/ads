import {
  extractJsonBlock,
  ensureActiveAiProviderReady,
  formatAiProviderDisplayLabel,
  formatPuterError,
  getAiProviderPreference,
  getOllamaModelId,
  probeLocalOllamaHealth,
  repairAndParseJsonObject,
  resolveActiveProviderModelString,
  runPuterAiChatDetailed,
  type AiProviderId,
  type PuterAiMessage,
} from '../../canvas/ai/puterAiClient';

export interface RealModuleAiResult {
  ok: boolean;
  text: string;
  parsedJson: Record<string, unknown> | null;
  modelUsed: string;
  providerUsed: AiProviderId;
  error?: string;
}

export function getActiveAiDisplayLabel(): string {
  return formatAiProviderDisplayLabel();
}

/**
 * Shared real LLM caller for Home and all Workspace modules (Note, Database, IDE, Keep, Project).
 * Always initializes active provider SDK/key/Ollama health cleanly and never silently replaces
 * failed online calls with mock templates — returning the real error when unreachable.
 */
export async function runRealModuleAiCompletion(
  messages: PuterAiMessage[],
  options?: { allowOllamaRescue?: boolean; signal?: AbortSignal },
): Promise<RealModuleAiResult> {
  if (options?.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const allowOllamaRescue = options?.allowOllamaRescue !== false;
  let provider: AiProviderId = getAiProviderPreference();
  let modelId = 'auto';

  try {
    await ensureActiveAiProviderReady();
    if (provider === 'ollama') {
      const health = await probeLocalOllamaHealth(1800);
      if (!health.available) {
        return {
          ok: false,
          text: '',
          parsedJson: null,
          modelUsed: '',
          providerUsed: 'ollama',
          error: `Lokalna Ollama nie odpowiada (${health.error ?? 'port 11434'}).`,
        };
      }
      const chosen =
        getOllamaModelId() ||
        health.lightestModel?.name ||
        health.models[0]?.name ||
        '';
      if (!chosen) {
        return {
          ok: false,
          text: '',
          parsedJson: null,
          modelUsed: '',
          providerUsed: 'ollama',
          error: 'Ollama działa, ale nie wykryto zainstalowanych modeli.',
        };
      }
      modelId = `ollama:${chosen}`;
    } else {
      modelId = resolveActiveProviderModelString(provider);
    }
  } catch (initErr) {
    if (allowOllamaRescue && provider !== 'ollama') {
      const health = await probeLocalOllamaHealth(1200);
      const rescuedModel = health.available
        ? getOllamaModelId() || health.lightestModel?.name || health.models[0]?.name
        : undefined;
      if (rescuedModel) {
        provider = 'ollama';
        modelId = `ollama:${rescuedModel}`;
      } else {
        return {
          ok: false,
          text: '',
          parsedJson: null,
          modelUsed: '',
          providerUsed: provider,
          error: formatPuterError(initErr),
        };
      }
    } else {
      return {
        ok: false,
        text: '',
        parsedJson: null,
        modelUsed: '',
        providerUsed: provider,
        error: formatPuterError(initErr),
      };
    }
  }

  try {
    const res = await runPuterAiChatDetailed(messages, modelId, options?.signal);
    const parsedJson =
      repairAndParseJsonObject(res.text) ??
      ((extractJsonBlock(res.text) as Record<string, unknown> | null) ?? null);
    return {
      ok: true,
      text: res.text,
      parsedJson,
      modelUsed: res.modelUsed,
      providerUsed: provider,
    };
  } catch (chatErr) {
    if (
      options?.signal?.aborted ||
      (chatErr instanceof DOMException && chatErr.name === 'AbortError')
    ) {
      throw chatErr;
    }
    if (allowOllamaRescue && provider !== 'ollama') {
      const health = await probeLocalOllamaHealth(1200);
      const rescuedModel = health.available
        ? getOllamaModelId() || health.lightestModel?.name || health.models[0]?.name
        : undefined;
      if (rescuedModel) {
        try {
          const res = await runPuterAiChatDetailed(messages, `ollama:${rescuedModel}`, options?.signal);
          const parsedJson =
            repairAndParseJsonObject(res.text) ??
            ((extractJsonBlock(res.text) as Record<string, unknown> | null) ?? null);
          return {
            ok: true,
            text: res.text,
            parsedJson,
            modelUsed: res.modelUsed,
            providerUsed: 'ollama',
          };
        } catch (ollamaErr) {
          if (
            options?.signal?.aborted ||
            (ollamaErr instanceof DOMException && ollamaErr.name === 'AbortError')
          ) {
            throw ollamaErr;
          }
          return {
            ok: false,
            text: '',
            parsedJson: null,
            modelUsed: '',
            providerUsed: 'ollama',
            error: formatPuterError(ollamaErr),
          };
        }
      }
    }
    return {
      ok: false,
      text: '',
      parsedJson: null,
      modelUsed: '',
      providerUsed: provider,
      error: formatPuterError(chatErr),
    };
  }
}
