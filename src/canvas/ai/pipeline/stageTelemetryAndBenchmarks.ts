import type { FinalDeliveryResult, PipelineStageInfo } from './types';

export interface StageLatencyBreakdown {
  totalDurationMs: number;
  slowestStage: PipelineStageInfo | null;
  completedCount: number;
  skippedCount: number;
  failedCount: number;
  deterministicStagesCount: number;
  llmAssistedStagesCount: number;
  llmCallCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  executedMode: 'fast' | 'smart' | 'deep';
  efficiencyRatio: number;
}

export function analyzePipelineExecutionMetrics(
  result: FinalDeliveryResult,
): StageLatencyBreakdown {
  const stages = result.stages ?? [];
  let slowestStage: PipelineStageInfo | null = null;
  let completedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;

  for (const s of stages) {
    if (s.status === 'completed') completedCount++;
    else if (s.status === 'skipped') skippedCount++;
    else if (s.status === 'failed') failedCount++;

    if (!slowestStage || (s.durationMs ?? 0) > (slowestStage.durationMs ?? 0)) {
      slowestStage = s;
    }
  }

  const telemetry = result.telemetry;
  const llmAssistedStagesCount = telemetry
    ? telemetry.llmAssistedStageNumbers.length
    : 0;
  const deterministicStagesCount = Math.max(
    0,
    completedCount - llmAssistedStagesCount,
  );
  const efficiencyRatio =
    stages.length > 0
      ? Math.round(((completedCount + skippedCount) / stages.length) * 100)
      : 0;

  return {
    totalDurationMs: result.durationMs,
    slowestStage,
    completedCount,
    skippedCount,
    failedCount,
    deterministicStagesCount,
    llmAssistedStagesCount,
    llmCallCount: telemetry?.llmCallCount ?? 0,
    promptTokens: telemetry?.promptTokens ?? 0,
    completionTokens: telemetry?.completionTokens ?? 0,
    totalTokens: telemetry?.totalTokens ?? 0,
    estimatedCostUsd: telemetry?.estimatedCostUsd ?? 0,
    executedMode: result.executedMode ?? 'deep',
    efficiencyRatio,
  };
}

export function formatPipelineRunReportMarkdown(result: FinalDeliveryResult): string {
  const breakdown = analyzePipelineExecutionMetrics(result);
  const lines: string[] = [
    `# Raport Przebiegu Agenta AI (${result.runId})`,
    '',
    `- **Status**: ${result.success ? 'SUCCESS (Atomic Commit)' : result.cancelled ? 'CANCELLED (Visible Canvas Unchanged)' : 'FAILED (Rolled Back)'}`,
    `- **Tryb adaptacyjny**: ${breakdown.executedMode.toUpperCase()}`,
    `- **Model**: ${result.modelUsed}`,
    `- **Całkowity czas**: ${breakdown.totalDurationMs} ms`,
    `- **Wywołania LLM (rzeczywiste)**: ${breakdown.llmCallCount} wywołań, ${breakdown.totalTokens} tokenów (ok. $${breakdown.estimatedCostUsd.toFixed(5)})`,
    `- **Etapy wspomagane LLM / deterministyczne**: ${breakdown.llmAssistedStagesCount} / ${breakdown.deterministicStagesCount}`,
    `- **Wynik weryfikacji**: ${result.verification?.overallScore ?? '—'}/100 (Wizualny: ${result.verification?.visualReport.visualScore ?? '—'}/100)`,
    ...(result.visionCritique
      ? [
          `- **Multimodal Vision Critic**: ${result.visionCritique.overallCriticScore}/100 (${result.visionCritique.usedMultimodalLlm ? 'Vision LLM + piksele' : 'Silnik estetyki wizualnej'}): ${result.visionCritique.critiqueText}`,
        ]
      : []),
    `- **Pokrycie wymagań**: ${result.planUpdate?.completedCount ?? 0} / ${result.planUpdate?.requirementStatuses.length ?? 0}`,
    `- **Pojedynczy krok Undo/Redo**: ${result.registeredSingleUndoStep ? 'Tak' : 'Nie'}`,
    `- **Zwolnienie Staging Canvas**: ${result.disposedStaging ? 'Tak' : 'Nie'}`,
    '',
    '## Przebieg etapów',
    '',
  ];

  for (const s of result.stages) {
    lines.push(
      `- **#${String(s.stage).padStart(2, '0')} ${s.title}** [${s.status.toUpperCase()}] (${s.durationMs ?? 0}ms): ${s.summary ?? s.skippedReason ?? ''}`,
    );
  }

  return lines.join('\n');
}
