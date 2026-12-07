import type { ThemeMode } from '../../core/types';
import { ensureActiveAiProviderReady, getAiProviderPreference, isActiveAiProviderReady } from '../puterAiClient';
import { adaptComponentSpec } from '../staging/ComponentAdapter';
import { synthesizeCustomHtmlWidgetViaLlm } from './stageLlmEnricher';
import type {
  ComponentAdaptationReport,
  ComponentAdaptationSpec,
  ComponentSelectionReport,
  ExecutionPlan,
  IntentAnalysisResult,
} from './types';

/**
 * Stage 05 — Component Adaptation (Deterministic Sync Core)
 * Skips cleanly when native Smart Blocks satisfy all requirements; otherwise builds validated HTML+CSS widgets.
 */
export function runStage05ComponentAdaptation(
  plan: ExecutionPlan,
  selectionReport: ComponentSelectionReport,
  intent: IntentAnalysisResult,
  theme: ThemeMode,
): ComponentAdaptationReport {
  if (plan.executionMode === 'chart' || plan.executionMode === 'tool_plan') {
    return {
      skipped: true,
      skipReason:
        plan.executionMode === 'tool_plan'
          ? intent.language === 'pl'
            ? 'Plan narzędzi płótna — pominięto adaptację HTML.'
            : 'Canvas tool plan — skipped HTML adaptation.'
          : intent.language === 'pl'
            ? 'Natywny wykres wektorowy — pominięto generowanie kodu własnego.'
            : 'Native vector chart — skipped custom HTML generation.',
      adaptations: {},
      customGeneratedCount: 0,
      allValidated: true,
    };
  }
  const shouldAdaptAny =
    selectionReport.needsAdaptationRefs.length > 0 ||
    Boolean(intent.styleHints.preferHtmlWidgets);

  if (!shouldAdaptAny) {
    return {
      skipped: true,
      skipReason:
        intent.language === 'pl'
          ? 'Wszystkie wymagania są w pełni pokryte przez natywne bloki Smart i kształty — pominięto generowanie kodu własnego.'
          : 'All requirements are fully satisfied by native Smart Blocks and shapes — skipped custom component generation.',
      adaptations: {},
      customGeneratedCount: 0,
      allValidated: true,
    };
  }

  const adaptations: Record<string, ComponentAdaptationSpec> = {};
  let customGeneratedCount = 0;
  let allValidated = true;

  for (const node of plan.nodes) {
    if (node.operation === 'preserve' || node.operation === 'delete') continue;
    if (node.operation === 'update' && !node.requiresCustomHtml && !node.customHtml) continue;
    const sel = selectionReport.selections[node.ref];
    if (!sel) continue;

    if (
      selectionReport.needsAdaptationRefs.includes(node.ref) ||
      intent.styleHints.preferHtmlWidgets
    ) {
      const spec = adaptComponentSpec(node, sel, theme);
      adaptations[node.ref] = spec;
      if (spec.adaptationMode === 'html_css_widget') {
        customGeneratedCount += 1;
      }
      if (!spec.validated) {
        allValidated = false;
      }
    }
  }

  return {
    skipped: false,
    adaptations,
    customGeneratedCount,
    allValidated,
  };
}

/**
 * Stage 05 Async Orchestrator — upgrades custom HTML+CSS widget nodes via Puter LLM when online,
 * while strictly sanitizing and validating every generated DOM snippet pre-insertion.
 */
export async function runStage05ComponentAdaptationAsync(options: {
  plan: ExecutionPlan;
  selectionReport: ComponentSelectionReport;
  intent: IntentAnalysisResult;
  theme: ThemeMode;
  useOffline: boolean;
  requirePuterAi?: boolean;
  modelId?: string;
  signal?: AbortSignal;
  disableOllamaRescue?: boolean;
}): Promise<ComponentAdaptationReport> {
  const baseReport = runStage05ComponentAdaptation(
    options.plan,
    options.selectionReport,
    options.intent,
    options.theme,
  );

  if (baseReport.skipped || options.useOffline || options.signal?.aborted) {
    return baseReport;
  }

  const lowerModel = (options.modelId ?? '').toLowerCase();
  const isFreeOrCompactProvider =
    lowerModel.includes(':free') ||
    lowerModel === 'openrouter/free' ||
    lowerModel.startsWith('ollama:') ||
    (getAiProviderPreference() === 'openrouter' && (!lowerModel || lowerModel === 'auto'));
  if (isFreeOrCompactProvider && !options.intent.styleHints.preferHtmlWidgets) {
    return baseReport;
  }

  if (options.requirePuterAi && !isActiveAiProviderReady()) {
    await ensureActiveAiProviderReady();
  }

  if (!isActiveAiProviderReady()) {
    return baseReport;
  }

  // Upgrade up to 3 adapted HTML+CSS widgets via LLM Code Edit synthesis (bounded to avoid 429 storms / stalls)
  const candidateNodes = options.plan.nodes
    .filter(
      (n) =>
        baseReport.adaptations[n.ref]?.adaptationMode === 'html_css_widget' &&
        !(typeof n.customHtml === 'string' && n.customHtml.trim().length > 0),
    )
    .slice(0, isFreeOrCompactProvider ? 1 : 3);

  if (candidateNodes.length === 0) return baseReport;

  const updatedAdaptations = { ...baseReport.adaptations };
  await Promise.all(
    candidateNodes.map(async (node) => {
      const sel = options.selectionReport.selections[node.ref];
      if (!sel) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const llmWidget = await Promise.race([
          synthesizeCustomHtmlWidgetViaLlm({
            node,
            selection: sel,
            theme: options.theme,
            language: options.intent.language,
            modelId: options.modelId,
            signal: options.signal,
            disableOllamaRescue: options.disableOllamaRescue,
          }),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), 16_000);
          }),
        ]);
        if (llmWidget && llmWidget.validated) {
          updatedAdaptations[node.ref] = llmWidget;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }),
  );

  const allValidated = Object.values(updatedAdaptations).every((a) => a.validated);
  return {
    ...baseReport,
    adaptations: updatedAdaptations,
    allValidated,
  };
}
