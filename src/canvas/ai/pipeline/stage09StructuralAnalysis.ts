import { getSmartBlockPayload } from '../../smart/types';
import { analyzeGraphTopology } from './diagramEvaluators';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type {
  ExecutionPlan,
  GenerationBatchResult,
  IntentAnalysisResult,
  StructuralIssue,
  StructuralValidationReport,
} from './types';

/**
 * Stage 09 — Structural Analysis
 * Inspects generated staging topology: planned nodes & edges, binding health, reverse cycles,
 * bidirectional boundElements consistency, empty labels, unframed items, and preserved integrity.
 */
export function runStage09StructuralAnalysis(options: {
  staging: InvisibleStagingCanvas;
  plan: ExecutionPlan;
  generationResult: GenerationBatchResult;
  intent?: IntentAnalysisResult;
}): StructuralValidationReport {
  const { staging, plan, generationResult, intent } = options;
  const active = staging.getAllElements(false);
  const activeById = new Map(active.map((e) => [e.id, e]));
  const genIds = new Set(staging.getGeneratedIds());
  const issues: StructuralIssue[] = [];

  // 1. Verify unrelated preserved user elements were NOT mutated
  const integrity = staging.verifyPreservedIntegrity();
  if (!integrity.ok) {
    for (const id of integrity.violatedIds) {
      issues.push({
        id: `str_preserved_${id}`,
        severity: 'critical',
        kind: 'preserved_element_mutated',
        elementId: id,
        message: `Nienaruszalny element użytkownika (${id}) został zmodyfikowany lub usunięty w stagingu.`,
      });
    }
  }

  // 2. Verify every planned creatable node exists in staging
  for (const node of plan.nodes) {
    if (node.operation !== 'create') continue;
    const elId = generationResult.refToElementId[node.ref] ?? staging.getElementIdForRef(node.ref);
    if (!elId || !activeById.has(elId)) {
      issues.push({
        id: `str_missing_node_${node.ref}`,
        severity: 'critical',
        kind: 'missing_planned_node',
        ref: node.ref,
        message: `Brak zaplanowanego komponentu "${node.label}" (${node.ref}) w stagingu.`,
      });
    }
  }

  // 3. Verify every planned edge exists
  for (const edge of plan.edges) {
    const edgeId = generationResult.edgeRefToElementId[edge.ref] ?? staging.getElementIdForRef(edge.ref);
    if (!edgeId || !activeById.has(edgeId)) {
      issues.push({
        id: `str_missing_edge_${edge.ref}`,
        severity: 'major',
        kind: 'missing_planned_edge',
        ref: edge.ref,
        message: `Brak zaplanowanego połączenia ${edge.fromRef} -> ${edge.toRef}.`,
      });
    }
  }

  let boundEdgesCount = 0;
  let totalGeneratedEdges = 0;
  const edgeSignatureSet = new Set<string>();
  const nodeLabelSet = new Map<string, string>();
  const hasAnyFrame = active.some((e) => !e.isDeleted && e.type === 'frame');
  const isToolPlan = plan.executionMode === 'tool_plan';
  const isNonTextToolPrimitive = (type: string) =>
    type === 'freedraw' ||
    type === 'pencil' ||
    type === 'pen' ||
    type === 'brush' ||
    type === 'marker' ||
    type === 'calligraphy' ||
    type === 'spray' ||
    type === 'bezier' ||
    type === 'polygon' ||
    type === 'star' ||
    type === 'arc' ||
    type === 'custom' ||
    type === 'step' ||
    type === 'tape' ||
    type === 'redact' ||
    type === 'embeddable' ||
    type === 'image';

  for (const el of active) {
    if (!genIds.has(el.id)) continue;

    if (el.frameId && !activeById.has(el.frameId)) {
      issues.push({
        id: `str_bad_frame_${el.id}`,
        severity: 'major',
        kind: 'invalid_frame_ref',
        elementId: el.id,
        message: `Element ${el.id} wskazuje na nieistniejącą ramkę ${el.frameId}.`,
      });
    }

    const isChartPrim = Boolean(
      el.customData &&
        typeof el.customData === 'object' &&
        ((el.customData as { chartPrimitive?: unknown }).chartPrimitive ||
          (el.customData as { illustrationPart?: unknown }).illustrationPart),
    );
    if (isChartPrim) {
      continue;
    }

    if (el.type === 'arrow' || el.type === 'line') {
      const startId = el.startBinding?.elementId;
      const endId = el.endBinding?.elementId;
      const startOk = Boolean(startId && activeById.has(startId));
      const endOk = Boolean(endId && activeById.has(endId));
      const isRulerOrFreeLine = isToolPlan || el.startArrowhead === 'bar' || el.endArrowhead === 'bar';

      if (isRulerOrFreeLine && !startOk && !endOk) {
        continue;
      }

      totalGeneratedEdges += 1;
      if (!startOk && !endOk) {
        issues.push({
          id: `str_orphan_edge_${el.id}`,
          severity: 'critical',
          kind: 'orphan_connector',
          elementId: el.id,
          message: `Łącznik ${el.id} nie jest powiązany z żadnym węzłem.`,
        });
      } else if (!startOk || !endOk) {
        issues.push({
          id: `str_broken_bind_${el.id}`,
          severity: 'major',
          kind: 'broken_binding',
          elementId: el.id,
          message: `Łącznik ${el.id} ma niepełne powiązanie (start=${startId ?? 'brak'}, end=${endId ?? 'brak'}).`,
        });
      } else {
        boundEdgesCount += 1;
        const src = activeById.get(startId!)!;
        const dst = activeById.get(endId!)!;
        if (
          !src.boundElements.some((b) => b.id === el.id) ||
          !dst.boundElements.some((b) => b.id === el.id)
        ) {
          issues.push({
            id: `str_bidir_${el.id}`,
            severity: 'minor',
            kind: 'bidirectional_binding_mismatch',
            elementId: el.id,
            message: `Brak dwukierunkowego wpisu boundElements dla łącznika ${el.id}.`,
          });
        }

        const edgeSig = `${startId}->${endId}:${(el.text ?? '').trim().toLowerCase()}`;
        if (edgeSignatureSet.has(edgeSig)) {
          issues.push({
            id: `str_dup_edge_${el.id}`,
            severity: 'minor',
            kind: 'duplicate_edge',
            elementId: el.id,
            message: `Wykryto zduplikowaną strzałkę między ${startId} a ${endId}.`,
          });
        }
        edgeSignatureSet.add(edgeSig);
      }
      continue;
    }

    if (el.type !== 'frame') {
      const smart = getSmartBlockPayload(el);
      const label = smart
        ? String(smart.props.title ?? el.text ?? '').trim()
        : (el.text ?? el.name ?? '').trim();

      if (!label) {
        if (!isToolPlan && !isNonTextToolPrimitive(el.type)) {
          issues.push({
            id: `str_empty_lbl_${el.id}`,
            severity: 'major',
            kind: 'empty_label',
            elementId: el.id,
            message: `Wygenerowany element ${el.type} (${el.id}) nie ma etykiety tekstowej.`,
          });
        }
      } else {
        const low = `${el.type}:${label.toLowerCase()}`;
        const prev = nodeLabelSet.get(low);
        if (prev && !isToolPlan) {
          issues.push({
            id: `str_dup_node_${el.id}`,
            severity: 'minor',
            kind: 'duplicate_node',
            elementId: el.id,
            message: `Potencjalny duplikat elementu "${label}" (${el.id} i ${prev}).`,
          });
        } else {
          nodeLabelSet.set(low, el.id);
        }
      }

      if (!isToolPlan && hasAnyFrame && !el.frameId && plan.sections.length > 0) {
        issues.push({
          id: `str_unframed_${el.id}`,
          severity: 'minor',
          kind: 'unframed_node',
          elementId: el.id,
          message: `Wygenerowany element "${label || el.id}" nie został przypisany do ramki sekcji.`,
        });
      }
    }
  }

  const generatedActive = active.filter((e) => genIds.has(e.id));
  const nodeCount = generatedActive.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  ).length;
  const frameCount = generatedActive.filter((e) => e.type === 'frame').length;

  const hasMutationOnlyPlan =
    plan.nodes.some((n) => n.operation === 'update' || n.operation === 'delete') &&
    !plan.nodes.some((n) => n.operation === 'create');

  const expectsNewNodes = hasMutationOnlyPlan
    ? false
    : intent
      ? intent.editScope === 'create_new' ||
        (intent.editScope === 'extend_existing' && !intent.incrementalDirective && plan.nodes.some((n) => n.operation === 'create'))
      : plan.nodes.some((n) => n.operation === 'create');

  if (!isToolPlan && expectsNewNodes && nodeCount === 0) {
    issues.push({
      id: 'str_zero_generated_nodes',
      severity: 'critical',
      kind: 'zero_generated_nodes',
      message: 'Wygenerowano 0 nowych węzłów mimo wymagania utworzenia nowej kompozycji.',
    });
  }

  if (
    isToolPlan &&
    generationResult.createdElementIds.length === 0 &&
    generationResult.updatedElementIds.length === 0 &&
    generationResult.deletedElementIds.length === 0
  ) {
    const hasNonViewportAction = (plan.toolActions ?? []).some(
      (a) => a && typeof a.tool === 'string' && a.tool !== 'control_viewport',
    );
    if (hasNonViewportAction) {
      issues.push({
        id: 'str_tool_plan_zero_effect',
        severity: 'critical',
        kind: 'tool_plan_zero_effect',
        message: 'Plan narzędzi AI nie utworzył ani nie zmodyfikował żadnych elementów na płótnie.',
      });
    }
  }

  // Topology audit on generated nodes & connectors
  if (nodeCount >= 3 && totalGeneratedEdges >= 2) {
    const topology = analyzeGraphTopology(generatedActive);
    if (
      topology.hasCycles &&
      plan.diagramType !== 'incident_flow' &&
      plan.diagramType !== 'flowchart'
    ) {
      issues.push({
        id: 'str_rev_cycle',
        severity: 'minor',
        kind: 'reverse_flow_cycle',
        elementId: topology.cycleSample[0],
        message: `Wykryto cykl w grafie przepływu (${topology.cycleSample.join(' -> ')}).`,
      });
    }
  }

  const boundEdgeRatio =
    totalGeneratedEdges > 0 ? Number((boundEdgesCount / totalGeneratedEdges).toFixed(2)) : 1;

  const critical = issues.filter((i) => i.severity === 'critical').length;
  const major = issues.filter((i) => i.severity === 'major').length;
  const minor = issues.filter((i) => i.severity === 'minor').length;
  const score = Math.max(0, Math.min(100, 100 - critical * 25 - major * 10 - minor * 3));

  return {
    passed: critical === 0 && score >= 75,
    score,
    nodeCount,
    edgeCount: totalGeneratedEdges,
    frameCount,
    boundEdgeRatio,
    issues,
  };
}
