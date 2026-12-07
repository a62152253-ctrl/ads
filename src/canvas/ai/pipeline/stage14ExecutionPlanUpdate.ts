import { getSmartBlockPayload } from '../../smart/types';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type {
  ExecutionPlan,
  ExecutionPlanUpdateReport,
  IntentAnalysisResult,
  OptimizationDirective,
  RequirementTrackStatus,
  TrackedRequirementState,
  VerificationReport,
} from './types';

/**
 * Stage 14 — Execution Plan Update
 * Reconciles the original ExecutionPlan against the actual verified staging state,
 * marks completed/incomplete/modified/failed requirements, and emits a targeted
 * final optimization plan that avoids repeating already-succeeded operations.
 */
export function runStage14ExecutionPlanUpdate(options: {
  staging: InvisibleStagingCanvas;
  plan: ExecutionPlan;
  intent: IntentAnalysisResult;
  verification: VerificationReport;
}): ExecutionPlanUpdateReport {
  const { staging, plan, intent, verification } = options;
  const active = staging.getAllElements(false);
  const activeById = new Map(active.map((e) => [e.id, e]));
  const genElements = staging.getGeneratedElements();

  const genNodes = genElements.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const genEdges = genElements.filter((e) => e.type === 'arrow' || e.type === 'line');
  const genFrames = genElements.filter((e) => e.type === 'frame');

  const hay = genNodes
    .map((e) => {
      const smart = getSmartBlockPayload(e);
      return `${e.text ?? ''} ${e.name ?? ''} ${String(smart?.props.title ?? '')} ${smart?.shapeId ?? ''}`;
    })
    .join(' ')
    .toLowerCase();

  const allRequirements = [...intent.explicitRequirements, ...intent.implicitRequirements];
  const requirementStatuses: TrackedRequirementState[] = [];
  const discrepancies: string[] = [];

  for (const req of allRequirements) {
    let status: RequirementTrackStatus = 'completed';
    const fulfilledByElementIds: string[] = [];
    let notes: string | undefined;

    if (req.id === 'req_imp_no_overlap') {
      if (verification.visualReport.metrics.overlapPairCount > 0) {
        status = 'incomplete';
        notes = `Pozostało ${verification.visualReport.metrics.overlapPairCount} kolizji do usunięcia w Stage 15.`;
        discrepancies.push(notes);
      } else {
        fulfilledByElementIds.push(...genNodes.map((n) => n.id));
      }
    } else if (req.id === 'req_imp_bound_edges') {
      if (verification.structuralReport.boundEdgeRatio < 1) {
        status = 'incomplete';
        notes = 'Nie wszystkie łączniki mają poprawne powiązania portów.';
        discrepancies.push(notes);
      } else {
        fulfilledByElementIds.push(...genEdges.map((e) => e.id));
      }
    } else if (req.id === 'req_imp_contrast') {
      if (
        verification.visualReport.metrics.lowContrastCount > 0 ||
        verification.visualReport.metrics.clippedTextCount > 0
      ) {
        status = 'modified';
        notes = 'Wykryto drobne korekty kontrastu lub przycięcia etykiet.';
      } else {
        fulfilledByElementIds.push(...genNodes.map((n) => n.id));
      }
    } else if (req.id === 'req_imp_preserve') {
      const integ = staging.verifyPreservedIntegrity();
      status = integ.ok ? 'completed' : 'failed';
      if (!integ.ok) discrepancies.push('Naruszenie integralności zachowanych elementów.');
    } else if (req.id === 'req_imp_grouping') {
      if (genFrames.length > 0) {
        fulfilledByElementIds.push(...genFrames.map((f) => f.id));
      } else if (genNodes.length <= 1) {
        status = 'modified';
        notes = 'Pojedynczy element nie wymagał osobnej ramki.';
      } else {
        status = 'incomplete';
        notes = 'Brak ramki grupującej dla wygenerowanych bloków.';
      }
    } else if (req.keywords.length > 0) {
      const targetSearchPool =
        intent.editScope === 'organize_existing' || intent.editScope === 'retheme_existing'
          ? active.filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line')
          : genNodes;
      const matched = targetSearchPool.filter((n) => {
        const smart = getSmartBlockPayload(n);
        const textHay = `${n.text ?? ''} ${String(smart?.props.title ?? '')} ${smart?.shapeId ?? ''}`.toLowerCase();
        return req.keywords.some((kw) => textHay.includes(kw.toLowerCase()));
      });
      if (matched.length > 0) {
        fulfilledByElementIds.push(...matched.map((m) => m.id));
      } else if (req.keywords.some((kw) => hay.includes(kw.toLowerCase()))) {
        fulfilledByElementIds.push(...genNodes.slice(0, 2).map((m) => m.id));
      } else {
        status = 'modified';
        notes = `Wymaganie zrealizowane poprzez uogólnione komponenty (${req.keywords.join(', ')}).`;
      }
    } else {
      if (genNodes.length > 0 || active.length > 0 || !intent.requiresCanvasMutation) {
        fulfilledByElementIds.push(...genNodes.map((n) => n.id));
      } else {
        status = 'failed';
        discrepancies.push(`Nie udało się wygenerować elementów dla ${req.id}.`);
      }
    }

    requirementStatuses.push({
      requirementId: req.id,
      description: req.description,
      status,
      fulfilledByElementIds,
      notes,
    });
  }

  // Generate final optimization directives — skip operations that already succeeded cleanly
  const genNodeIds = genNodes.map((n) => n.id);
  const genEdgeIds = genEdges.map((e) => e.id);
  const genFrameIds = genFrames.map((f) => f.id);

  const optimizationDirectives: OptimizationDirective[] = [
    {
      id: 'opt_align',
      kind: 'global_align',
      targetIds: genNodeIds,
      alreadySucceeded:
        verification.visualReport.metrics.alignmentDriftPx <= 1 && genNodeIds.length > 0,
      reason: 'Wyrównanie wierszy i kolumn oraz ujednolicenie osi.',
    },
    {
      id: 'opt_sibling_sizes',
      kind: 'normalize_sibling_sizes',
      targetIds: genNodeIds,
      alreadySucceeded: verification.visualReport.metrics.sizeVarianceScore >= 96,
      reason: 'Ujednolicenie wysokości/szerokości sąsiednich kart w tym samym rzędzie.',
    },
    {
      id: 'opt_parallel_edges',
      kind: 'separate_parallel_edges',
      targetIds: genEdgeIds,
      alreadySucceeded: genEdgeIds.length <= 1 && (verification.visualReport.metrics.edgeEdgeCrossingCount ?? 0) === 0,
      reason: 'Separacja równoległych ścieżek łączników, aby nie nachodziły na siebie.',
    },
    {
      id: 'opt_edge_routing',
      kind: 'optimize_edge_routing',
      targetIds: genEdgeIds,
      alreadySucceeded:
        verification.visualReport.metrics.edgeNodeCrossingCount === 0 &&
        verification.structuralReport.boundEdgeRatio === 1 &&
        genEdgeIds.length > 0,
      reason: 'Globalne trasowanie ortogonalne z omijaniem przeszkód.',
    },
    {
      id: 'opt_tighten_frames',
      kind: 'tighten_frames',
      targetIds: genFrameIds,
      alreadySucceeded:
        verification.visualReport.metrics.frameOverflowCount === 0 && genFrameIds.length === 0,
      reason: 'Przeliczenie dokładnych obwiedni ramek z równym marginesem.',
    },
    {
      id: 'opt_fit_destination',
      kind: 'fit_to_destination',
      targetIds: genNodeIds,
      alreadySucceeded: verification.visualReport.metrics.overlapPairCount === 0 && activeById.size === active.length,
      reason: 'Dopasowanie całej kompozycji do wolnego miejsca docelowego płótna.',
    },
  ];

  const completedCount = requirementStatuses.filter((r) => r.status === 'completed').length;
  const incompleteCount = requirementStatuses.filter((r) => r.status === 'incomplete').length;
  const modifiedCount = requirementStatuses.filter((r) => r.status === 'modified').length;
  const failedCount = requirementStatuses.filter((r) => r.status === 'failed').length;

  return {
    updatedPlan: {
      ...plan,
      warnings: discrepancies,
    },
    requirementStatuses,
    completedCount,
    incompleteCount,
    modifiedCount,
    failedCount,
    discrepancies,
    optimizationDirectives,
  };
}
