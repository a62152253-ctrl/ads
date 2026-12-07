import { buildDeterministicBlueprint } from './domainBlueprints';
import { evaluateDomainCompleteness } from './stageCritiqueEngine';
import type {
  ComponentSelectionReport,
  ExecutionPlan,
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
  IntentAnalysisResult,
  PlanAuditIssue,
  PlanReEvaluationReport,
} from './types';

function recomputeTopologicalLayers(
  nodes: ExecutionPlanNode[],
  edges: ExecutionPlanEdge[],
): void {
  const creatable = nodes.filter((n) => n.operation === 'create');
  if (creatable.length <= 1 || edges.length === 0) return;

  const creatableSet = new Set(creatable.map((n) => n.ref));
  const inDeg = new Map<string, number>();
  const out = new Map<string, string[]>();

  for (const n of creatable) {
    inDeg.set(n.ref, 0);
    out.set(n.ref, []);
  }
  for (const e of edges) {
    if (!creatableSet.has(e.fromRef) || !creatableSet.has(e.toRef)) continue;
    out.get(e.fromRef)!.push(e.toRef);
    inDeg.set(e.toRef, (inDeg.get(e.toRef) ?? 0) + 1);
  }

  const queue: string[] = [];
  const depth = new Map<string, number>();
  for (const n of creatable) {
    if ((inDeg.get(n.ref) ?? 0) === 0) {
      queue.push(n.ref);
      depth.set(n.ref, 0);
    }
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visitedCount += 1;
    const d = depth.get(cur) ?? 0;
    for (const nxt of out.get(cur) ?? []) {
      const prev = depth.get(nxt) ?? 0;
      if (d + 1 > prev) depth.set(nxt, d + 1);
      const nextIn = (inDeg.get(nxt) ?? 1) - 1;
      inDeg.set(nxt, nextIn);
      if (nextIn === 0) queue.push(nxt);
    }
  }

  // Only rewrite layerIndex when edges form a valid DAG covering most creatable nodes
  if (visitedCount >= Math.max(2, Math.floor(creatable.length * 0.7))) {
    const layerBuckets = new Map<number, number>();
    for (const n of creatable) {
      const newLayer = depth.get(n.ref) ?? n.layerIndex;
      n.layerIndex = newLayer;
      const ord = layerBuckets.get(newLayer) ?? 0;
      n.orderInLayer = ord;
      layerBuckets.set(newLayer, ord + 1);
    }
  }
}

function autoPartitionEnterpriseSections(
  nodes: ExecutionPlanNode[],
  sections: ExecutionPlanSection[],
  intent: IntentAnalysisResult,
): ExecutionPlanSection[] {
  const isDiagrammatic =
    intent.diagramType === 'architecture' ||
    intent.diagramType === 'data_pipeline' ||
    intent.diagramType === 'security_threat';
  const creatable = nodes.filter((n) => n.operation === 'create');
  if (
    !isDiagrammatic ||
    intent.styleHints.wrapInFrames === false ||
    sections.length > 1 ||
    creatable.length < 7
  ) {
    return sections;
  }

  const maxLayer = Math.max(...creatable.map((n) => n.layerIndex));
  if (maxLayer < 2) return sections;

  const midLayer = Math.ceil(maxLayer / 2);
  const isPl = intent.language === 'pl';
  const secIngress: ExecutionPlanSection = {
    id: 'sec_zone_ingress',
    title: isPl ? 'Strefa Dostępu i Usługi' : 'Access & Compute Tier',
    role: 'tier',
    nodeRefs: [],
    order: 0,
  };
  const secData: ExecutionPlanSection = {
    id: 'sec_zone_data',
    title: isPl ? 'Dane, Zdarzenia i Telemetria' : 'Data, Events & Telemetry',
    role: 'tier',
    nodeRefs: [],
    order: 1,
    accentColor: '#059669',
  };

  for (const n of creatable) {
    if (n.layerIndex < midLayer) {
      n.sectionId = secIngress.id;
      secIngress.nodeRefs.push(n.ref);
    } else {
      n.sectionId = secData.id;
      secData.nodeRefs.push(n.ref);
    }
  }

  if (secIngress.nodeRefs.length > 0 && secData.nodeRefs.length > 0) {
    return [secIngress, secData];
  }
  return sections;
}

/**
 * Stage 06 — Plan Re-evaluation
 * Audits the execution plan for missing requirements, dangling edges, duplicates,
 * enforces DAG topological layer progression, checks domain completeness, and optimizes sections.
 */
export function runStage06PlanReEvaluation(
  plan: ExecutionPlan,
  intent: IntentAnalysisResult,
  selectionReport: ComponentSelectionReport,
): PlanReEvaluationReport {
  const issuesFound: PlanAuditIssue[] = [];
  const addedNodes: string[] = [];
  const removedNodes: string[] = [];
  const repairedEdges: string[] = [];

  if (
    (plan.executionMode === 'chart' && plan.chartSpec) ||
    (plan.executionMode === 'tool_plan' && (plan.toolActions?.length ?? 0) > 0)
  ) {
    return {
      optimizedPlan: plan,
      issuesFound,
      addedNodes,
      removedNodes,
      repairedEdges,
      requirementsCoveredRatio: 1,
      readyForDesign: true,
    };
  }

  // Guard against degenerate zero-creatable-node plans during create_new
  let workingNodes = plan.nodes;
  if (intent.editScope === 'create_new' && !workingNodes.some((n) => n.operation === 'create')) {
    if (workingNodes.length > 0) {
      workingNodes = workingNodes.map((n) => ({
        ...n,
        operation: 'create' as const,
        existingElementId: undefined,
      }));
    } else {
      const recovered = buildDeterministicBlueprint(
        intent.rawPrompt,
        intent.diagramType,
        intent.language,
        intent.explicitRequirements.map((r) => r.id),
      );
      workingNodes = recovered.nodes;
    }
    issuesFound.push({
      id: 'audit_force_create_new',
      severity: 'warning',
      kind: 'missing_requirement',
      message: 'Naprawiono plan create_new tak, aby wygenerować rzeczywiste nowe elementy zamiast zerowej liczby węzłów.',
      affectedRefs: workingNodes.map((n) => n.ref),
      autoFixed: true,
    });
  }

  const isRefactorOnlyPlan =
    workingNodes.length > 0 && workingNodes.every((n) => n.operation === 'preserve' || n.operation === 'update');

  // 1. Deduplicate nodes with identical normalized labels
  const seenLabels = new Map<string, ExecutionPlanNode>();
  const dedupedNodes: ExecutionPlanNode[] = [];
  const droppedRefToKeptRef = new Map<string, string>();

  for (const node of workingNodes) {
    const norm = node.label.trim().toLowerCase();
    const existing = seenLabels.get(norm);
    if (existing && node.operation === 'create' && existing.operation === 'create') {
      issuesFound.push({
        id: `audit_dup_node_${node.ref}`,
        severity: 'warning',
        kind: 'duplicate_node',
        message: `Usunięto zduplikowany węzeł "${node.label}" (${node.ref} -> ${existing.ref}).`,
        affectedRefs: [node.ref, existing.ref],
        autoFixed: true,
      });
      droppedRefToKeptRef.set(node.ref, existing.ref);
      removedNodes.push(node.ref);
      continue;
    }
    seenLabels.set(norm, node);
    dedupedNodes.push({ ...node });
  }

  const activeRefSet = new Set(dedupedNodes.map((n) => n.ref));

  // 2. Inject omitted requestedEntities from Stage 01 (skip for pure refactor/summary plans)
  if (!isRefactorOnlyPlan && intent.editScope !== 'summarize_canvas') {
    for (const reqEntity of intent.requestedEntities) {
      const low = reqEntity.toLowerCase();
      const alreadyPresent = dedupedNodes.some(
        (n) =>
          n.label.toLowerCase().includes(low) ||
          (n.subtitle ?? '').toLowerCase().includes(low) ||
          (n.preferredShapeId ?? '').toLowerCase().includes(low),
      );
      if (!alreadyPresent && dedupedNodes.length < 18) {
        const ref = `req_${dedupedNodes.length + 1}`;
        const bp = buildDeterministicBlueprint(reqEntity, intent.diagramType, intent.language, [
          'req_exp_primary',
        ]);
        const sample = bp.nodes[0];
        const maxLayer = dedupedNodes.reduce((m, n) => Math.max(m, n.layerIndex), 0);
        const createdNode: ExecutionPlanNode = {
          ref,
          label: reqEntity,
          subtitle: sample?.subtitle,
          role: sample?.role ?? 'component',
          domainKind: sample?.domainKind ?? 'service',
          layerIndex: maxLayer,
          orderInLayer: dedupedNodes.filter((n) => n.layerIndex === maxLayer).length,
          sectionId: plan.sections[plan.sections.length - 1]?.id,
          preferredShapeId: sample?.preferredShapeId,
          fallbackElementType: intent.diagramType === 'sticky_notes' ? 'note' : 'rectangle',
          requirementIds: intent.explicitRequirements.map((r) => r.id),
          operation: 'create',
        };
        dedupedNodes.push(createdNode);
        activeRefSet.add(ref);
        addedNodes.push(ref);
        issuesFound.push({
          id: `audit_missing_ent_${ref}`,
          severity: 'warning',
          kind: 'missing_requirement',
          message: `Dodano brakujący komponent "${reqEntity}" wymagany w zapytaniu.`,
          affectedRefs: [ref],
          autoFixed: true,
        });
      }
    }
  }

  // 3. Validate and deduplicate edges
  const seenEdges = new Set<string>();
  const validEdges: ExecutionPlanEdge[] = [];

  for (const edge of plan.edges) {
    const fromRef = droppedRefToKeptRef.get(edge.fromRef) ?? edge.fromRef;
    const toRef = droppedRefToKeptRef.get(edge.toRef) ?? edge.toRef;

    if (!activeRefSet.has(fromRef) || !activeRefSet.has(toRef) || fromRef === toRef) {
      issuesFound.push({
        id: `audit_dangling_${edge.ref}`,
        severity: 'warning',
        kind: 'dangling_edge',
        message: `Usunięto błędną lub niepełną relację ${edge.fromRef} -> ${edge.toRef}.`,
        affectedRefs: [edge.fromRef, edge.toRef],
        autoFixed: true,
      });
      repairedEdges.push(edge.ref);
      continue;
    }

    const edgeKey = `${fromRef}->${toRef}`;
    if (seenEdges.has(edgeKey)) {
      issuesFound.push({
        id: `audit_dup_edge_${edge.ref}`,
        severity: 'info',
        kind: 'duplicate_edge',
        message: `Scalono zduplikowane połączenie ${fromRef} -> ${toRef}.`,
        affectedRefs: [fromRef, toRef],
        autoFixed: true,
      });
      repairedEdges.push(edge.ref);
      continue;
    }

    seenEdges.add(edgeKey);
    validEdges.push({
      ...edge,
      fromRef,
      toRef,
      label: edge.label?.trim() || (intent.diagramType === 'architecture' ? 'Data' : undefined),
    });
  }

  // 4. Connect any isolated non-note creatable nodes added during audit if diagram uses edges
  if (
    !isRefactorOnlyPlan &&
    intent.diagramType !== 'sticky_notes' &&
    intent.diagramType !== 'dashboard' &&
    intent.diagramType !== 'kanban' &&
    dedupedNodes.length >= 2
  ) {
    const connectedRefs = new Set<string>();
    for (const e of validEdges) {
      connectedRefs.add(e.fromRef);
      connectedRefs.add(e.toRef);
    }
    for (let i = 0; i < dedupedNodes.length; i += 1) {
      const n = dedupedNodes[i];
      if (n.operation !== 'create' || n.domainKind === 'sticky_note' || connectedRefs.has(n.ref)) {
        continue;
      }
      const prev = dedupedNodes[i > 0 ? i - 1 : 1];
      if (prev && prev.ref !== n.ref) {
        const ref = `e_auto_${validEdges.length + 1}`;
        validEdges.push({
          ref,
          fromRef: prev.ref,
          toRef: n.ref,
          label: intent.language === 'pl' ? 'Przepływ' : 'Flow',
          elbowed: true,
          styleVariant: 'secondary',
          requirementIds: n.requirementIds,
        });
        connectedRefs.add(n.ref);
        connectedRefs.add(prev.ref);
        repairedEdges.push(ref);
      }
    }
  }

  // 5. Enforce monotone topological DAG layers before visual layout
  if (!isRefactorOnlyPlan) {
    recomputeTopologicalLayers(dedupedNodes, validEdges);
  }

  // 6. Clean & optionally partition enterprise sections cleanly
  let sections = plan.sections.map((sec) => ({
    ...sec,
    nodeRefs: sec.nodeRefs
      .map((r) => droppedRefToKeptRef.get(r) ?? r)
      .filter((r) => activeRefSet.has(r)),
  }));

  if (sections.length > 0) {
    const assigned = new Set(sections.flatMap((s) => s.nodeRefs));
    for (const n of dedupedNodes) {
      if (!assigned.has(n.ref)) {
        sections[sections.length - 1].nodeRefs.push(n.ref);
        n.sectionId = sections[sections.length - 1].id;
      }
    }
    sections = autoPartitionEnterpriseSections(dedupedNodes, sections, intent);
  }

  // 7. Run domain completeness advisor findings (non-blocking audit metadata)
  const tempPlan: ExecutionPlan = {
    ...plan,
    sections,
    nodes: dedupedNodes,
    edges: validEdges,
  };
  const domainAdvice = evaluateDomainCompleteness(intent, tempPlan);
  for (const adv of domainAdvice) {
    issuesFound.push({
      id: adv.id,
      severity: adv.severity === 'critical' ? 'critical' : adv.severity === 'warning' ? 'warning' : 'info',
      kind: 'missing_requirement',
      message: `${adv.title} — ${adv.suggestion}`,
      affectedRefs: [],
      autoFixed: false,
    });
  }

  const generationOrder = [
    ...sections.map((s) => `frame:${s.id}`),
    ...[...dedupedNodes]
      .sort((a, b) => a.layerIndex - b.layerIndex || a.orderInLayer - b.orderInLayer)
      .map((n) => `node:${n.ref}`),
    ...validEdges.map((e) => `edge:${e.ref}`),
  ];

  // Ensure selections exist for any newly added nodes too
  for (const ref of addedNodes) {
    const n = dedupedNodes.find((x) => x.ref === ref);
    if (n && !selectionReport.selections[ref]) {
      selectionReport.selections[ref] = {
        nodeRef: ref,
        matchStrategy: n.preferredShapeId ? 'smart_block' : 'native_shape',
        shapeId: n.preferredShapeId,
        elementType: n.fallbackElementType,
        compatibilityScore: 0.85,
        reason: 'Dodany w etapie re-ewaluacji planu.',
        missingCapabilities: [],
        defaultWidth: 216,
        defaultHeight: 102,
        selectedProps: { title: n.label, ...(n.subtitle ? { subtitle: n.subtitle } : {}) },
      };
    }
  }

  const optimizedPlan: ExecutionPlan = {
    ...plan,
    sections,
    nodes: dedupedNodes,
    edges: validEdges,
    generationOrder,
  };

  const allReqs = [...intent.explicitRequirements, ...intent.implicitRequirements];
  const coveredCount = allReqs.filter((r) => (plan.requirementCoverage[r.id]?.length ?? 0) > 0).length;
  const requirementsCoveredRatio = allReqs.length > 0 ? Number((coveredCount / allReqs.length).toFixed(2)) : 1;

  return {
    optimizedPlan,
    issuesFound,
    addedNodes,
    removedNodes,
    repairedEdges,
    requirementsCoveredRatio,
    readyForDesign: dedupedNodes.length > 0 || sections.length > 0,
  };
}
