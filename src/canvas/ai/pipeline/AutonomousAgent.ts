import { commitDeliveryResultToEngine } from './commitDelivery';
import { autoLayoutElements } from '../../connectors/AutoLayoutEngine';
import { applyDesignThemeToElements } from '../../smart/coreRegistry';
import { ensureSmartAssetsReady } from '../../smart/lazyCatalog';
import { OffscreenVisualInspector } from '../staging/OffscreenInspector';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import {
  ensureActiveAiProviderReady,
  formatPuterError,
  getAiProviderPreference,
  isActiveAiProviderReady,
  resolveActiveProviderModelString,
  runPuterAiChatDetailed,
  subscribeLlmUsageEvents,
} from '../puterAiClient';
import { SemanticCanvasMemory } from '../../../intelligence/memory/SemanticCanvasMemory';
import { runMultimodalVisionCritic } from '../../../intelligence/vision/MultimodalVisionCritic';
import { redactSensitiveTextForAi } from '../../../core/permissions/AiPrivacyGuard';
import { runStage01IntentAnalysis } from './stage01IntentAnalysis';
import { runStage02ContextAnalysis } from './stage02ContextAnalysis';
import { runStage03StructuralPlanning } from './stage03StructuralPlanning';
import { runStage04ComponentSelection } from './stage04ComponentSelection';
import { runStage05ComponentAdaptationAsync } from './stage05ComponentAdaptation';
import { runStage06PlanReEvaluation } from './stage06PlanReEvaluation';
import { runStage07VisualDesignPlanning } from './stage07VisualDesignPlanning';
import { runStage08HighSpeedGeneration } from './stage08HighSpeedGeneration';
import { runStage09StructuralAnalysis } from './stage09StructuralAnalysis';
import { runStage10VisualAnalysis } from './stage10VisualAnalysis';
import { runStage11CorrectionPlanning } from './stage11CorrectionPlanning';
import { runStage12AutonomousCorrection } from './stage12AutonomousCorrection';
import { runStage13ResultVerification } from './stage13ResultVerification';
import { runStage14ExecutionPlanUpdate } from './stage14ExecutionPlanUpdate';
import { runStage15AdvancedLayoutOptimization } from './stage15AdvancedLayoutOptimization';
import { runStage16FinalDelivery } from './stage16FinalDelivery';
import { buildDetailedFinalReplyText } from './stageLlmEnricher';
import { selectOptimalStagingLayoutCandidate } from './multiAgentSolver';
import type {
  AiWorkTier,
  FinalDeliveryResult,
  PipelineAdaptiveMode,
  PipelineLlmTelemetry,
  PipelineProgressEvent,
  PipelineRunOptions,
  PipelineStageInfo,
  PipelineStageNumber,
  PipelineStageStatus,
  VisibleCanvasStateInput,
  VisionCritiqueSummary,
} from './types';

export function resolveWorkTier(
  prompt: string,
  visibleState: VisibleCanvasStateInput,
  requested: PipelineAdaptiveMode = 'auto',
): AiWorkTier {
  if (requested === 'instant' || requested === 'fast') return 'instant';
  if (requested === 'smart') return 'smart';
  if (requested === 'advanced') return 'advanced';
  if (requested === 'autonomous' || requested === 'deep') return 'autonomous';

  const lower = prompt.toLowerCase();
  const hasSelection = visibleState.selectedIds.length > 0;
  const wordCount = prompt.trim().split(/\s+/).filter(Boolean).length;

  const isSimpleEdit =
    wordCount <= 16 &&
    /\b(zmie[nń]\s+kolor|kolor|t[lł]o|obramowanie|przesu[nń]|powi[eę]ksz|zmniejsz|przemianuj|ukryj|zablokuj|odblokuj|usu[nń]\s+zaznaczon|color|resize|move|rename|rotate)\b/i.test(
      lower,
    ) &&
    !/\b(dashboard|architektur|diagram|erd|mikroserwis|flowchart|pełny|system|ekosystem)\b/i.test(
      lower,
    );
  if (isSimpleEdit || (hasSelection && wordCount <= 10 && /\b(kolor|przesu|usu[nń]|motyw|theme)\b/i.test(lower))) {
    return 'instant';
  }

  const isAutonomous =
    wordCount >= 22 ||
    /\b(dashboard|architektur|mikroserwis|microservice|kubernetes|erd|pełny|kompletn|ekosystem|platform|saas|multi-?region|svg|narysuj|ilustracj|create\s+table)\b/i.test(
      lower,
    );
  if (isAutonomous) {
    return 'autonomous';
  }

  if (wordCount >= 14 || /\b(diagram|flow|proces|schemat|tabela|kanban|swot)\b/i.test(lower)) {
    return 'advanced';
  }

  return 'smart';
}

export function classifyAdaptiveMode(
  prompt: string,
  visibleState: VisibleCanvasStateInput,
  requested: PipelineAdaptiveMode = 'auto',
): 'fast' | 'smart' | 'deep' {
  const tier = resolveWorkTier(prompt, visibleState, requested);
  if (tier === 'instant') return 'fast';
  if (tier === 'smart') return 'smart';
  return 'deep';
}

const STAGE_METADATA: Array<{ stage: PipelineStageNumber; key: string; title: string }> = [
  { stage: 1, key: 'intent_analysis', title: 'Stage 01 — User Intent Analysis' },
  { stage: 2, key: 'context_analysis', title: 'Stage 02 — Canvas Context Analysis' },
  { stage: 3, key: 'structural_planning', title: 'Stage 03 — Structural Planning' },
  { stage: 4, key: 'component_selection', title: 'Stage 04 — Component Selection' },
  { stage: 5, key: 'component_adaptation', title: 'Stage 05 — Component Adaptation' },
  { stage: 6, key: 'plan_reevaluation', title: 'Stage 06 — Plan Re-evaluation' },
  { stage: 7, key: 'visual_design', title: 'Stage 07 — Visual Design Planning' },
  { stage: 8, key: 'high_speed_generation', title: 'Stage 08 — High-Speed Generation' },
  { stage: 9, key: 'structural_analysis', title: 'Stage 09 — Structural Analysis' },
  { stage: 10, key: 'visual_analysis', title: 'Stage 10 — Visual Analysis' },
  { stage: 11, key: 'correction_planning', title: 'Stage 11 — Correction Planning' },
  { stage: 12, key: 'autonomous_correction', title: 'Stage 12 — Autonomous Correction' },
  { stage: 13, key: 'result_verification', title: 'Stage 13 — Result Verification' },
  { stage: 14, key: 'plan_update', title: 'Stage 14 — Execution Plan Update' },
  { stage: 15, key: 'layout_optimization', title: 'Stage 15 — Advanced Layout Optimization' },
  { stage: 16, key: 'final_delivery', title: 'Stage 16 — Final Editing & Atomic Delivery' },
];

class PipelineCancelledError extends Error {
  constructor() {
    super('Generacja została anulowana przez użytkownika.');
  }
}

/**
 * Master orchestrator for the 16-Stage Autonomous AI Canvas Agent.
 * Executes all analysis, generation, offscreen inspection, correction, and optimization stages
 * exclusively on an isolated InvisibleStagingCanvas, and commits atomically to the visible canvas.
 */
export class AutonomousCanvasAgent {
  public async runPipeline(options: PipelineRunOptions): Promise<FinalDeliveryResult> {
    const runId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const startedAt = Date.now();
    const stages: PipelineStageInfo[] = STAGE_METADATA.map((m) => ({
      stage: m.stage,
      key: m.key,
      title: m.title,
      status: 'pending',
    }));

    const emitProgress = (
      stageNum: PipelineStageNumber,
      status: PipelineStageStatus,
      detail?: string,
    ) => {
      const doneCount = stages.filter(
        (s) => s.status === 'completed' || s.status === 'skipped',
      ).length;
      const percent = Math.min(100, Math.round((doneCount / 16) * 100));
      const meta = STAGE_METADATA[stageNum - 1];
      options.onProgress?.({
        runId,
        currentStage: stageNum,
        totalStages: 16,
        stageKey: meta.key,
        stageTitle: meta.title,
        status,
        ...(detail ? { detail } : {}),
        percent,
        elapsedMs: Date.now() - startedAt,
        stages: stages.map((s) => ({ ...s })),
      });
    };

    const checkCancelled = () => {
      if (options.signal?.aborted) {
        throw new PipelineCancelledError();
      }
    };

    const runStage = async <T>(
      stageNum: PipelineStageNumber,
      fn: (info: PipelineStageInfo) => Promise<T> | T,
    ): Promise<T> => {
      checkCancelled();
      const info = stages[stageNum - 1];
      info.status = 'running';
      info.startedAt = Date.now();
      currentRunningStage = stageNum;
      emitProgress(stageNum, 'running');

      const result = await fn(info);
      currentRunningStage = null;
      checkCancelled();

      if (info.status === 'running') {
        info.status = 'completed';
      }
      info.endedAt = Date.now();
      info.durationMs = Math.max(1, info.endedAt - info.startedAt);
      emitProgress(stageNum, info.status);
      return result;
    };

    const markSkippedRemaining = (fromStage: number, reason: string) => {
      for (let i = fromStage - 1; i < stages.length; i += 1) {
        if (stages[i].status === 'pending') {
          stages[i].status = 'skipped';
          stages[i].skippedReason = reason;
        }
      }
    };

    let staging: InvisibleStagingCanvas | null = null;
    const inspector = new OffscreenVisualInspector();
    const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
    const executedTier = resolveWorkTier(
      safePrompt,
      options.visibleState,
      options.pipelineMode ?? 'auto',
    );
    const executedMode = classifyAdaptiveMode(
      safePrompt,
      options.visibleState,
      options.pipelineMode ?? 'auto',
    );
    const semanticMemory = new SemanticCanvasMemory();
    semanticMemory.syncFromScene(options.visibleState.elements, safePrompt);

    let currentRunningStage: PipelineStageNumber | null = null;
    const llmAssistedStages = new Set<number>();
    const telemetry: PipelineLlmTelemetry = {
      llmCallCount: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      providerReportedUsage: true,
      llmAssistedStageNumbers: [],
    };
    const unsubUsage = subscribeLlmUsageEvents((ev) => {
      telemetry.llmCallCount += ev.llmCallCount;
      telemetry.promptTokens += ev.promptTokens;
      telemetry.completionTokens += ev.completionTokens;
      telemetry.totalTokens += ev.totalTokens;
      telemetry.estimatedCostUsd = Number(
        (telemetry.estimatedCostUsd + ev.estimatedCostUsd).toFixed(6),
      );
      telemetry.providerReportedUsage =
        telemetry.providerReportedUsage && ev.providerReportedUsage;
      if (currentRunningStage !== null) {
        llmAssistedStages.add(currentRunningStage);
        telemetry.llmAssistedStageNumbers = Array.from(llmAssistedStages).sort(
          (a, b) => a - b,
        );
      }
    });

    let visionCritique: VisionCritiqueSummary | undefined;
    let modelUsed = options.requirePuterAi
      ? getAiProviderPreference() !== 'puter'
        ? resolveActiveProviderModelString()
        : options.modelId && options.modelId !== 'auto'
          ? options.modelId
          : 'Puter AI'
      : `Adaptive (${executedMode}) Deterministic Engine`;

    try {
      await ensureSmartAssetsReady();
      if (options.requirePuterAi && options.useOffline) {
        throw new Error('Tryb lokalny/offline został wyłączony — dostępny jest wyłącznie Puter AI.');
      }
      // STAGE 01 — User Intent Analysis (with conversational memory continuity)
      const intent = await runStage(1, (info) => {
        const res = runStage01IntentAnalysis({
          prompt: safePrompt,
          hasExistingElements: options.visibleState.elements.some((e) => !e.isDeleted),
          hasSelection: options.visibleState.selectedIds.length > 0,
          wrapInFrameDefault: options.wrapInFrame,
          historyTurns: options.historyTurns,
        });
        info.summary = `${res.diagramType} (${res.editScope}, ${res.complexity})`;
        return res;
      });

      // STAGE 02 — Canvas Context Analysis & Isolated Snapshot
      const stage2 = await runStage(2, (info) => {
        const res = runStage02ContextAnalysis(options.visibleState, intent);
        staging = res.staging;
        info.summary = `${res.context.activeCount} istniejących el., ${res.context.existingFrames.length} ramek`;
        return res;
      });
      const context = stage2.context;
      const activeStaging = stage2.staging;

      // Early clean exit for pure Q&A / review requests with zero canvas mutation
      if (!intent.requiresCanvasMutation) {
        markSkippedRemaining(3, 'Zapytanie konwersacyjne — brak modyfikacji płótna.');
        const isPl = intent.language === 'pl';
        const hasProviderNow = isActiveAiProviderReady();
        let replyText: string;

        if (options.requirePuterAi || (!options.useOffline && hasProviderNow)) {
          if (options.requirePuterAi && !hasProviderNow) {
            await ensureActiveAiProviderReady();
          }
          const qaSceneDetail =
            context.semanticSceneSummary && context.semanticSceneSummary.trim()
              ? context.semanticSceneSummary.slice(0, 6000)
              : context.existingLabels.length > 0
                ? context.existingLabels.slice(0, 24).join(', ')
                : isPl
                  ? 'Tablica jest obecnie pusta.'
                  : 'The canvas is currently empty.';
          const historyLines = (options.historyTurns ?? [])
            .slice(-6)
            .map((t) => `${t.role === 'user' ? 'User' : 'AI'}: ${t.text}`)
            .join('\n');
          try {
            const qaRes = await runPuterAiChatDetailed(
              [
                {
                  role: 'system',
                  content:
                    `You are an AI Canvas Assistant inside a visual whiteboard workspace with full understanding of all elements, frames, topology flows, colors, collisions, and active tools. Respond accurately and concisely in ${isPl ? 'Polish' : 'English'} without mutating the canvas.`,
                },
                {
                  role: 'user',
                  content:
                    `Canvas deep inspection (${context.activeCount} active elements, ${context.existingConnections.length} connections, ${context.existingFrames.length} frames, activeTool=${options.visibleState.activeTool ?? 'select'}):\n${qaSceneDetail}\n` +
                    (historyLines ? `Recent chat:\n${historyLines}\n` : '') +
                    `Question: ${options.prompt}`,
                },
              ],
              options.modelId ?? 'auto',
              { signal: options.signal, disableOllamaRescue: options.disableOllamaRescue },
            );
            replyText = qaRes.text;
            modelUsed = qaRes.modelUsed;
          } catch (err) {
            throw new Error(formatPuterError(err));
          }
        } else {
          replyText = isPl
            ? `Przeanalizowałem tablicę (${context.activeCount} aktywnych elementów, ${context.existingConnections.length} połączeń, ${context.existingFrames.length} ramek). ` +
              (context.existingLabels.length > 0
                ? `Główne obiekty: ${context.existingLabels.slice(0, 8).join(', ')}. `
                : 'Tablica jest obecnie pusta. ') +
              `Jeśli chcesz, żebym rozbudował, uporządkował lub zoptymalizował diagram, napisz polecenie modyfikacji.`
            : `Analyzed canvas (${context.activeCount} active elements, ${context.existingConnections.length} connections, ${context.existingFrames.length} frames). ` +
              (context.existingLabels.length > 0
                ? `Key entities: ${context.existingLabels.slice(0, 8).join(', ')}.`
                : 'The canvas is currently empty.');
        }

        activeStaging.dispose();
        inspector.dispose();
        unsubUsage();

        return {
          success: true,
          cancelled: false,
          runId,
          replyText,
          summary: 'Analiza tablicy bez zmian płótna',
          committedToVisibleCanvas: false,
          registeredSingleUndoStep: false,
          disposedStaging: true,
          executedMode,
          executedTier,
          telemetry,
          concurrentCheck: activeStaging.detectConcurrentChanges(
            options.getLiveVisibleState?.() ?? options.visibleState,
          ),
          intent,
          context,
          stages,
          durationMs: Math.max(1, Date.now() - startedAt),
          modelUsed,
        };
      }

      // Special direct-refactor path for organize_existing / retheme_existing
      if (intent.editScope === 'organize_existing' || intent.editScope === 'retheme_existing') {
        if (intent.editScope === 'organize_existing') {
          const organized = autoLayoutElements(
            activeStaging.getAllElements(true),
            options.visibleState.selectedIds.length >= 2
              ? options.visibleState.selectedIds
              : undefined,
            { direction: intent.layoutPreference },
          );
          activeStaging.replaceStagingElements(organized);
          activeStaging.allowEditablePreservedIds(
            activeStaging.getAllElements(false).filter((e) => !e.locked).map((e) => e.id),
          );
        } else {
          const themeTarget =
            intent.styleHints.requestedThemeId ??
            context.recommendedDesignThemeId ??
            (intent.styleHints.preferDark ? 'cyber_dark' : 'indigo_pro');
          const rethemed = applyDesignThemeToElements(
            activeStaging.getAllElements(true),
            themeTarget,
            options.visibleState.selectedIds.length > 0
              ? options.visibleState.selectedIds
              : undefined,
          );
          activeStaging.replaceStagingElements(rethemed);
          if (intent.styleHints.preferDark) {
            activeStaging.setTargetTheme('dark');
          } else if (intent.styleHints.preferLight) {
            activeStaging.setTargetTheme('light');
          }
        }
      }

      // STAGE 03 — Structural Planning
      const stage3 = await runStage(3, async (info) => {
        const res = await runStage03StructuralPlanning({
          intent,
          context,
          useOffline: Boolean(options.useOffline),
          requirePuterAi: Boolean(options.requirePuterAi),
          modelId: options.modelId,
          historyTurns: options.historyTurns,
          signal: options.signal,
          disableOllamaRescue: options.disableOllamaRescue,
          onStatus: (detail) => emitProgress(3, 'running', detail),
        });
        modelUsed = res.modelUsed;
        info.summary = res.conversationOnlyReply
          ? `Odpowiedź konwersacyjna (${res.modelUsed})`
          : res.plan.executionMode === 'chart'
            ? `Wykres "${res.plan.chartSpec?.title ?? res.plan.title}"`
            : res.plan.executionMode === 'tool_plan'
              ? `${res.plan.toolActions?.length ?? 0} narzędzi AI "${res.plan.title}"`
              : `${res.plan.nodes.length} węzłów, ${res.plan.edges.length} połączeń, ${res.plan.sections.length} sekcji`;
        return res;
      });

      if (stage3.conversationOnlyReply !== undefined) {
        markSkippedRemaining(4, 'Zapytanie konwersacyjne Puter AI — brak modyfikacji płótna.');
        const liveVisibleSnapshot = options.getLiveVisibleState?.() ?? options.visibleState;
        const concurrentCheck = activeStaging.detectConcurrentChanges(liveVisibleSnapshot);
        activeStaging.dispose();
        inspector.dispose();
        unsubUsage();
        return {
          success: true,
          cancelled: false,
          runId,
          replyText: stage3.conversationOnlyReply,
          summary: 'Odpowiedź czatu Puter AI (bez zmian płótna)',
          committedToVisibleCanvas: false,
          registeredSingleUndoStep: false,
          disposedStaging: true,
          executedMode,
          executedTier,
          telemetry,
          concurrentCheck,
          intent,
          context,
          stages,
          durationMs: Math.max(1, Date.now() - startedAt),
          modelUsed,
        };
      }

      const rawPlan = stage3.plan;

      // Authorize staging mutations for any existing elements explicitly targeted by update/delete/selection
      const authorizedExistingIds = new Set<string>();
      for (const n of rawPlan.nodes) {
        if ((n.operation === 'update' || n.operation === 'delete') && n.existingElementId) {
          authorizedExistingIds.add(n.existingElementId);
        }
      }
      if (intent.editScope === 'modify_selected') {
        for (const sid of options.visibleState.selectedIds) {
          authorizedExistingIds.add(sid);
        }
      }
      if (rawPlan.executionMode === 'tool_plan') {
        for (const sid of options.visibleState.selectedIds) {
          authorizedExistingIds.add(sid);
        }
        for (const mid of context.matchedExistingNodeIds ?? []) {
          authorizedExistingIds.add(mid);
        }
        const addAllActivePreserved = () => {
          for (const el of activeStaging.getAllElements(false)) {
            if (!el.locked) authorizedExistingIds.add(el.id);
          }
        };
        for (const act of rawPlan.toolActions ?? []) {
          const toolName = typeof act?.tool === 'string' ? act.tool : '';
          if (
            toolName === 'apply_design_theme' ||
            toolName === 'auto_layout_elements' ||
            toolName === 'arrange_elements' ||
            toolName === 'align_elements_smart'
          ) {
            addAllActivePreserved();
          }
          const argObj = act?.args as Record<string, unknown> | undefined;
          if (!argObj) continue;
          const resolveToken = (tok: string) => {
            const trimmed = tok.trim();
            if (!trimmed) return;
            if (trimmed.toLowerCase() === 'all') {
              addAllActivePreserved();
              return;
            }
            if (trimmed.toLowerCase() === 'selected') {
              for (const sid of options.visibleState.selectedIds) authorizedExistingIds.add(sid);
              return;
            }
            authorizedExistingIds.add(trimmed);
            const matchByLabel = context.existingNodesSummary.find(
              (n) => n.label.toLowerCase() === trimmed.toLowerCase() || n.id === trimmed,
            );
            if (matchByLabel) authorizedExistingIds.add(matchByLabel.id);
          };
          if (typeof argObj.id === 'string') resolveToken(argObj.id);
          if (typeof argObj.elementId === 'string') resolveToken(argObj.elementId);
          if (typeof argObj.targetId === 'string') resolveToken(argObj.targetId);
          if (typeof argObj.frameId === 'string') resolveToken(argObj.frameId);
          if (typeof argObj.targetFrameId === 'string') resolveToken(argObj.targetFrameId);
          if (typeof argObj.fromId === 'string') resolveToken(argObj.fromId);
          if (typeof argObj.toId === 'string') resolveToken(argObj.toId);
          if (Array.isArray(argObj.ids)) {
            for (const x of argObj.ids) if (typeof x === 'string') resolveToken(x);
          }
          if (Array.isArray(argObj.targetIds)) {
            for (const x of argObj.targetIds) if (typeof x === 'string') resolveToken(x);
          }
          if (toolName === 'eraser_tool' && (argObj.area || argObj.typeFilter)) {
            addAllActivePreserved();
          }
          if (Array.isArray(argObj.updates)) {
            for (const u of argObj.updates) {
              if (u && typeof u === 'object' && typeof (u as { id?: unknown }).id === 'string') {
                resolveToken((u as { id: string }).id);
              }
            }
          }
        }
      }
      if (authorizedExistingIds.size > 0) {
        activeStaging.allowEditablePreservedIds(Array.from(authorizedExistingIds));
      }

      // STAGE 04 — Component Selection
      const selectionReport = await runStage(4, (info) => {
        const res = runStage04ComponentSelection(rawPlan, intent);
        info.summary = `${res.nativeSatisfiedCount} natywnych z ${res.catalogSearchedCount} bloków Smart`;
        return res;
      });

      // STAGE 05 — Component Adaptation (skipped cleanly when native components suffice; online LLM HTML synthesis when needed)
      const adaptationReport = await runStage(5, async (info) => {
        const res = await runStage05ComponentAdaptationAsync({
          plan: rawPlan,
          selectionReport,
          intent,
          theme: context.styleProfile.theme,
          useOffline: Boolean(options.useOffline),
          requirePuterAi: Boolean(options.requirePuterAi),
          modelId: options.modelId,
          signal: options.signal,
          disableOllamaRescue: options.disableOllamaRescue,
        });
        if (res.skipped) {
          info.status = 'skipped';
          info.skippedReason = res.skipReason;
          info.summary = 'Pominięto — natywne bloki spełniają wymagania';
        } else {
          info.summary = `Zaadaptowano ${res.customGeneratedCount} komponentów HTML/CSS (walidacja=${res.allValidated})`;
        }
        return res;
      });

      // STAGE 06 — Plan Re-evaluation (skipped in fast mode)
      const reEvaluation = await runStage(6, (info) => {
        const res = runStage06PlanReEvaluation(rawPlan, intent, selectionReport);
        if (executedMode === 'fast') {
          info.status = 'skipped';
          info.skippedReason = 'Tryb adaptacyjny Fast — szybka ścieżka bez re-ewaluacji.';
          info.summary = 'Pominięto (tryb Fast)';
          return res;
        }
        info.summary = `Zweryfikowano plan (${res.issuesFound.length} poprawek, pokrycie=${Math.round(res.requirementsCoveredRatio * 100)}%)`;
        return res;
      });
      const plan = reEvaluation.optimizedPlan;

      // STAGE 07 — Visual Design Planning
      const designSpec = await runStage(7, (info) => {
        const res = runStage07VisualDesignPlanning({
          plan,
          intent,
          context,
          selectionReport,
          adaptationReport,
        });
        info.summary = `Paleta ${res.tokens.paletteName}, min kontrast=${res.minContrastRatio}:1`;
        return res;
      });

      // STAGE 08 — High-Speed Canvas Generation (Staging ONLY)
      activeStaging.createCheckpoint('before_generation');
      const generationResult = await runStage(8, (info) => {
        const res = runStage08HighSpeedGeneration({
          staging: activeStaging,
          plan,
          selectionReport,
          adaptationReport,
          designSpec,
        });
        info.summary = `Utworzono ${res.createdElementIds.length} el. w stagingu (${res.batchedOperationCount} operacje batch)`;
        return res;
      });

      // Bounded autonomous analysis & correction loop (Stages 09 -> 10 -> 11 -> 12 -> 13)
      const defaultMaxLoops =
        executedTier === 'instant' ? 1 : executedTier === 'autonomous' ? 2 : 1;
      const maxLoops = Math.max(1, Math.min(3, options.maxCorrectionLoops ?? defaultMaxLoops));
      let pass = 1;
      let verification = await (async () => {
        // STAGE 09 — Structural Analysis
        let structReport = await runStage(9, (info) => {
          const res = runStage09StructuralAnalysis({
            staging: activeStaging,
            plan,
            generationResult,
            intent,
          });
          info.summary = `Struktura ${res.score}/100 (${res.issues.length} uwag)`;
          return res;
        });

        // STAGE 10 — Visual Analysis (Offscreen Render + Multimodal Vision Critic)
        let pendingVisionRepairs: Array<{ action: string; reason?: string }> = [];
        let visReport = await runStage(10, async (info) => {
          const res = runStage10VisualAnalysis(activeStaging, inspector, plan.executionMode);
          const activeProv = getAiProviderPreference();
          const lowModel = (options.modelId ?? '').toLowerCase();
          const isTextOnlyModel =
            activeProv === 'groq' ||
            activeProv === 'cerebras' ||
            activeProv === 'nvidia' ||
            lowModel === 'openrouter/free' ||
            (lowModel.includes(':free') && !/(vision|gemma-3|vl|gemini|4o|claude|qwen.*vl)/i.test(lowModel)) ||
            (lowModel.startsWith('ollama:') && !/(llava|vision|minicpm-v|qwen.*vl|gemma3)/i.test(lowModel)) ||
            /(deepseek-r1|llama-3\.3|openai\/gpt-oss|qwen3)/i.test(lowModel);
          const enableVisionLlm =
            options.enableVisionCritic ??
            (executedTier === 'autonomous' && !options.useOffline && !isTextOnlyModel);
          if (enableVisionLlm) {
            emitProgress(10, 'running', 'Ocena wizualna sceny (Vision Critic)...');
          }
          const critic = await runMultimodalVisionCritic({
            inspector,
            elements: activeStaging.getAllElements(true),
            visualReport: res,
            prompt: safePrompt,
            enableLlmVision: enableVisionLlm,
            modelId: options.modelId,
            signal: options.signal,
          });
          pendingVisionRepairs = critic.suggestedRepairs ?? [];
          visionCritique = {
            usedMultimodalLlm: critic.usedMultimodalLlm,
            hasCapturedScreenshot: critic.hasCapturedScreenshot,
            aestheticScore: critic.aestheticScore,
            visualHierarchyScore: critic.visualHierarchyScore,
            promptAlignmentScore: critic.promptAlignmentScore,
            whitespaceBalanceScore: critic.whitespaceBalanceScore,
            overallCriticScore: critic.overallCriticScore,
            strengths: critic.strengths,
            issues: critic.issues,
            critiqueText: critic.critiqueText,
          };
          info.summary = `Wizualny ${res.visualScore}/100 · Critic ${critic.overallCriticScore}/100 (kolizje=${res.metrics.overlapPairCount})`;
          return res;
        });

        // STAGE 11 — Correction Planning (augmented by real Multimodal Vision Critic repairs)
        let corPlan = await runStage(11, (info) => {
          const res = runStage11CorrectionPlanning({
            passNumber: pass,
            staging: activeStaging,
            structuralReport: structReport,
            visualReport: visReport,
          });
          for (const vr of pendingVisionRepairs) {
            if (vr.action === 'resolve_overlaps' || vr.action === 'increase_spacing') {
              res.actions.push({
                id: `vis_${res.actions.length + 1}`,
                kind: 'resolve_overlap',
                priority: 1,
                severity: 'major',
                params: { reason: vr.reason ?? 'Vision Critic' },
                reason: vr.reason ?? 'Sugestia Vision Critic: korekta odstępów',
              });
              res.majorCount += 1;
            } else if (vr.action === 'reroute_edges') {
              res.actions.push({
                id: `vis_${res.actions.length + 1}`,
                kind: 'reroute_connector',
                priority: 2,
                severity: 'major',
                params: {},
                reason: vr.reason ?? 'Vision Critic: przeprojektowanie strzałek',
              });
              res.actions.push({
                id: `vis_${res.actions.length + 2}`,
                kind: 'separate_parallel_edges',
                priority: 3,
                severity: 'minor',
                params: {},
                reason: 'Vision Critic: separacja wiązek równoległych',
              });
              res.majorCount += 1;
              res.minorCount += 1;
            } else if (vr.action === 'separate_frames') {
              res.actions.push({
                id: `vis_${res.actions.length + 1}`,
                kind: 'expand_frame',
                priority: 2,
                severity: 'major',
                params: {},
                reason: vr.reason ?? 'Vision Critic: dopasowanie i rozsuniecie ramek',
              });
              res.majorCount += 1;
            }
          }
          info.summary = `${res.actions.length} akcji (krytycznych=${res.criticalCount})`;
          return res;
        });

        // STAGE 12 — Autonomous Correction
        await runStage(12, (info) => {
          if (corPlan.actions.length === 0) {
            info.status = 'skipped';
            info.skippedReason = 'Brak problemów wymagających korekty.';
            info.summary = 'Pominięto — stan czysty';
            return null;
          }
          const exec = runStage12AutonomousCorrection({
            staging: activeStaging,
            correctionPlan: corPlan,
            executionPlan: plan,
          });
          info.summary = `Wykonano ${exec.executedActions} poprawek (${exec.modifiedElementIds.length} zmodyfikowanych el.)`;
          return exec;
        });

        // STAGE 13 — Result Verification (Offscreen re-render)
        let ver = await runStage(13, (info) => {
          const res = runStage13ResultVerification({
            staging: activeStaging,
            inspector,
            intent,
            plan,
            generationResult,
            correctionPassesCompleted: pass,
          });
          info.summary = `Wynik końcowy=${res.overallScore}/100 (krytycznych=${res.remainingCriticalCount})`;
          return res;
        });

        // Bounded second pass with monotonic checkpoint rollback guard if critical issues remain
        while (!ver.passed && pass < maxLoops) {
          checkCancelled();
          pass += 1;
          structReport = ver.structuralReport;
          visReport = ver.visualReport;
          corPlan = runStage11CorrectionPlanning({
            passNumber: pass,
            staging: activeStaging,
            structuralReport: structReport,
            visualReport: visReport,
          });
          if (corPlan.actions.length === 0) break;
          const passCheckpoint = activeStaging.createCheckpoint(`before_cor_pass_${pass}`);
          runStage12AutonomousCorrection({
            staging: activeStaging,
            correctionPlan: corPlan,
            executionPlan: plan,
          });
          const nextVer = runStage13ResultVerification({
            staging: activeStaging,
            inspector,
            intent,
            plan,
            generationResult,
            correctionPassesCompleted: pass,
          });
          const improved =
            nextVer.remainingCriticalCount < ver.remainingCriticalCount ||
            nextVer.overallScore >= ver.overallScore;
          if (!improved) {
            activeStaging.restoreCheckpoint(passCheckpoint);
            break;
          }
          ver = nextVer;
          stages[12].summary = `Po pętli #${pass}: wynik=${ver.overallScore}/100`;
        }

        return ver;
      })();

      // STAGE 14 — Execution Plan Update
      const planUpdate = await runStage(14, (info) => {
        const res = runStage14ExecutionPlanUpdate({
          staging: activeStaging,
          plan,
          intent,
          verification,
        });
        info.summary = `Ukończone=${res.completedCount}, Zmodyfikowane=${res.modifiedCount}, Błędy=${res.failedCount}`;
        return res;
      });

      // STAGE 15 — Advanced Layout Optimization (guarded by monotonic verification checkpoint + A/B candidate solver)
      const preOptCheckpoint = activeStaging.createCheckpoint('before_stage15');
      const layoutOptimization = await runStage(15, (info) => {
        if (executedMode === 'fast') {
          info.status = 'skipped';
          info.skippedReason = 'Tryb Fast — pominięto ciężką optymalizację układu.';
          info.summary = 'Pominięto (tryb Fast)';
          return {
            appliedDirectives: [],
            alignedCount: 0,
            resizedToMatchCount: 0,
            reroutedEdgesCount: 0,
            crossingCountBefore: 0,
            crossingCountAfter: 0,
            overlapsRemaining: 0,
            finalGeneratedBounds: null,
            fitsDestinationNaturally: true,
          };
        }
        const res = runStage15AdvancedLayoutOptimization({
          staging: activeStaging,
          context,
          planUpdate,
          executionMode: plan.executionMode,
        });
        if (plan.executionMode === 'tool_plan') {
          info.status = 'skipped';
          info.skippedReason = 'Plan narzędziowy AI zachowuje dokładne współrzędne i pociągnięcia narzędzi.';
          info.summary = 'Pominięto — dokładne współrzędne narzędzi AI';
          return res;
        }
        // On greenfield complex topologies with remaining crossings, evaluate alternate LR/TD candidate cleanly offscreen
        if (
          context.preservedElementIds.length === 0 &&
          res.crossingCountAfter >= 2 &&
          (intent.layoutPreference === 'LR' || intent.layoutPreference === 'TD')
        ) {
          const genNodeIds = activeStaging
            .getGeneratedElements()
            .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line')
            .map((e) => e.id);
          if (genNodeIds.length >= 4) {
            const candidate = selectOptimalStagingLayoutCandidate(
              activeStaging.getAllElements(true),
              genNodeIds,
              ['LR', 'TD'],
              designSpec.tokens.backgroundCanvas,
            );
            if (candidate.crossingCount < res.crossingCountAfter) {
              activeStaging.replaceStagingElements(candidate.elements);
              res.appliedDirectives.push(`ab_solver_${candidate.direction}`);
              res.crossingCountAfter = candidate.crossingCount;
            }
          }
        }
        info.summary = `Optymalizacje: ${res.appliedDirectives.join(', ') || 'brak'} (kolizje=${res.overlapsRemaining}, przecięcia=${res.crossingCountAfter})`;
        return res;
      });

      // Re-refresh verification metrics after Stage 15 final optimization — restore if degraded
      const postOptVerification = runStage13ResultVerification({
        staging: activeStaging,
        inspector,
        intent,
        plan,
        generationResult,
        correctionPassesCompleted: pass,
      });
      if (
        (verification.passed && !postOptVerification.passed) ||
        postOptVerification.remainingCriticalCount > verification.remainingCriticalCount ||
        postOptVerification.overallScore < verification.overallScore - 4
      ) {
        activeStaging.restoreCheckpoint(preOptCheckpoint);
        stages[14].summary = `${stages[14].summary ?? ''} (przywrócono stabilny checkpoint Stage 13)`;
      } else {
        verification = postOptVerification;
      }

      // STAGE 16 — Final Editing, Validation Gate, Concurrency Check, and Atomic Delivery
      const liveVisible = options.getLiveVisibleState?.() ?? options.visibleState;
      const stage16 = await runStage(16, (info) => {
        const delivery = runStage16FinalDelivery({
          staging: activeStaging,
          inspector,
          intent,
          plan,
          generationResult,
          liveVisibleState: liveVisible,
          autoFocusViewport: options.autoFocusViewport !== false,
        });
        if (!delivery.success) {
          info.status = 'failed';
          info.summary = delivery.error ?? 'Walidacja końcowa nie powiodła się.';
        } else {
          info.summary = `Dostarczono atomowo ${delivery.finalSelectedIds?.length ?? 0} el. (wynik=${verification.overallScore}/100)`;
        }
        return delivery;
      });

      activeStaging.dispose();
      inspector.dispose();

      if (!stage16.success) {
        return {
          success: false,
          cancelled: false,
          error: stage16.error ?? 'Final validation gate failed.',
          runId,
          replyText: stage16.error ?? 'Nie udało się zakończyć generacji — widoczna tablica pozostała nietknięta.',
          summary: 'Wycofano zmiany (rollback) po błędzie walidacji',
          committedToVisibleCanvas: false,
          registeredSingleUndoStep: false,
          disposedStaging: true,
          concurrentCheck: stage16.concurrentCheck,
          intent,
          context,
          plan,
          selectionReport,
          adaptationReport,
          reEvaluation,
          designSpec,
          generationResult,
          verification,
          planUpdate,
          layoutOptimization,
          stages,
          durationMs: Math.max(1, Date.now() - startedAt),
          modelUsed,
        };
      }

      const nodeCount = verification.structuralReport.nodeCount;
      const edgeCount = verification.structuralReport.edgeCount;
      const replyText = buildDetailedFinalReplyText({
        intent,
        plan,
        nodeCount,
        edgeCount,
        visualScore: verification.visualReport.visualScore,
        overallScore: verification.overallScore,
        passesCompleted: verification.correctionPassesCompleted,
        correctionNotesCount: layoutOptimization.appliedDirectives.length,
        appliedOptimizations: layoutOptimization.appliedDirectives,
        themeName: designSpec.tokens.paletteName,
      });

      unsubUsage();
      return {
        success: true,
        cancelled: false,
        runId,
        replyText,
        summary: `${plan.title} · ${nodeCount} el. · ${edgeCount} poł. · ${verification.overallScore}/100`,
        committedToVisibleCanvas: true,
        registeredSingleUndoStep: true,
        disposedStaging: true,
        concurrentCheck: stage16.concurrentCheck,
        executedMode,
        executedTier,
        telemetry,
        visionCritique,
        finalElements: stage16.finalElements,
        finalSelectedIds: stage16.finalSelectedIds,
        finalCamera: stage16.finalCamera,
        finalTheme: stage16.finalTheme,
        finalTool: stage16.finalTool,
        intent,
        context,
        plan,
        selectionReport,
        adaptationReport,
        reEvaluation,
        designSpec,
        generationResult,
        verification,
        planUpdate,
        layoutOptimization,
        stages,
        durationMs: Math.max(1, Date.now() - startedAt),
        modelUsed,
      };
    } catch (err) {
      unsubUsage();
      const isCancelled = err instanceof PipelineCancelledError || Boolean(options.signal?.aborted);
      if (staging) {
        (staging as InvisibleStagingCanvas).dispose();
      }
      inspector.dispose();

      for (const s of stages) {
        if (s.status === 'running') {
          s.status = isCancelled ? 'cancelled' : 'failed';
          s.endedAt = Date.now();
        }
      }

      return {
        success: false,
        cancelled: isCancelled,
        error: isCancelled
          ? 'Anulowano generację — widoczna tablica pozostała nienaruszona.'
          : err instanceof Error
            ? err.message
            : String(err),
        runId,
        replyText: isCancelled
          ? 'Anulowano generację AI. Widoczna tablica nie została zmieniona.'
          : `Błąd potoku AI: ${err instanceof Error ? err.message : String(err)}. Widoczna tablica pozostała nietknięta.`,
        summary: isCancelled ? 'Anulowano (staging oczyszczony)' : 'Błąd (rollback)',
        committedToVisibleCanvas: false,
        registeredSingleUndoStep: false,
        disposedStaging: true,
        concurrentCheck: {
          hasChanges: false,
          hasConflict: false,
          addedByUserIds: [],
          modifiedByUserIds: [],
          deletedByUserIds: [],
          conflictingIds: [],
          summary: 'Przerwano przed dostarczeniem.',
        },
        stages,
        durationMs: Math.max(1, Date.now() - startedAt),
        modelUsed,
      };
    }
  }
}

export { commitDeliveryResultToEngine };

export type { PipelineProgressEvent, FinalDeliveryResult };
