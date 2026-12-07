import { analyzeGraphTopology, evaluateDiagramQualityScorecard } from './diagramEvaluators';
import type { OffscreenVisualInspector } from '../staging/OffscreenInspector';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import { runStage09StructuralAnalysis } from './stage09StructuralAnalysis';
import { runStage10VisualAnalysis } from './stage10VisualAnalysis';
import type {
  ExecutionPlan,
  GenerationBatchResult,
  IntentAnalysisResult,
  VerificationReport,
} from './types';

/**
 * Stage 13 — Result Verification
 * Re-renders the corrected staging canvas offscreen, verifies structural + reachability semantics,
 * checks original prompt entity coverage, and computes a multi-dimensional quality score
 * BEFORE exposing anything to the visible canvas.
 */
export function runStage13ResultVerification(options: {
  staging: InvisibleStagingCanvas;
  inspector: OffscreenVisualInspector;
  intent: IntentAnalysisResult;
  plan: ExecutionPlan;
  generationResult: GenerationBatchResult;
  correctionPassesCompleted: number;
}): VerificationReport {
  const { staging, inspector, intent, plan, generationResult, correctionPassesCompleted } = options;

  const structuralReport = runStage09StructuralAnalysis({
    staging,
    plan,
    generationResult,
    intent,
  });
  const visualReport = runStage10VisualAnalysis(staging, inspector, plan.executionMode);
  const generated = staging.getGeneratedElements();
  const activeAll = staging.getAllElements(false);

  // Check entity fidelity against ALL active elements (for refactor plans) OR generated elements
  const targetPool = generated.length > 0 ? generated : activeAll;
  const hay = targetPool
    .map((e) => `${e.text ?? ''} ${e.name ?? ''} ${JSON.stringify(e.customData ?? {})}`)
    .join(' ')
    .toLowerCase();

  let matchedEntities = 0;
  for (const ent of intent.requestedEntities) {
    if (hay.includes(ent.toLowerCase())) {
      matchedEntities += 1;
    }
  }
  const entityScore =
    intent.requestedEntities.length > 0
      ? Math.round((matchedEntities / intent.requestedEntities.length) * 100)
      : targetPool.length > 0
        ? 96
        : 0;

  // Topology connectivity check across generated components
  let topologyScore = 96;
  if (generated.length >= 3 && plan.edges.length >= 1) {
    const topo = analyzeGraphTopology(activeAll);
    const ratioPenalty =
      topo.connectedComponents.length > 1 ? Math.min(20, (topo.connectedComponents.length - 1) * 8) : 0;
    topologyScore = Math.max(55, 100 - ratioPenalty - topo.brokenEdgeIds.length * 15);
  }

  const scorecard = evaluateDiagramQualityScorecard(
    activeAll,
    staging.getTheme() === 'dark' ? '#121212' : '#ffffff',
  );

  const intentAlignmentScore = Math.round(
    entityScore * 0.55 + structuralReport.score * 0.25 + topologyScore * 0.2,
  );
  const overallScore = Math.round(
    structuralReport.score * 0.3 +
      visualReport.visualScore * 0.35 +
      intentAlignmentScore * 0.25 +
      scorecard.overall * 0.1,
  );

  const allIssues = [...structuralReport.issues, ...visualReport.issues];
  const remainingCriticalCount = allIssues.filter((i) => i.severity === 'critical').length;
  const remainingMajorCount = allIssues.filter((i) => i.severity === 'major').length;

  const passed =
    structuralReport.passed &&
    visualReport.passed &&
    remainingCriticalCount === 0 &&
    overallScore >= 72;

  return {
    passed,
    structuralReport,
    visualReport,
    intentAlignmentScore,
    overallScore,
    remainingCriticalCount,
    remainingMajorCount,
    correctionPassesCompleted,
    summary: passed
      ? `Weryfikacja pomyślna (wynik=${overallScore}/100, struktura=${structuralReport.score}, wizualny=${visualReport.visualScore}, semantyka=${intentAlignmentScore}).`
      : `Weryfikacja wykryła pozostałe problemy (krytyczne=${remainingCriticalCount}, poważne=${remainingMajorCount}).`,
  };
}
