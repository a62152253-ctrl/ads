import type { ChartKind } from '../../connectors/ChartImporter';
import { getAllSmartManifests } from '../../smart/coreRegistry';
import type { ShapeManifest } from '../../smart/types';
import {
  ensureActiveAiProviderReady,
  formatPuterError,
  isActiveAiProviderReady,
  runPuterAiChatDetailed,
} from '../puterAiClient';
import { extractToolCallsFromTextFallback } from '../canvasTools';
import { repairAndParseJsonObject } from '../jsonRepair';
import { buildDeterministicBlueprint } from './domainBlueprints';
import { synthesizeRichPlanFromIntent } from './promptUnderstandingPro';
import { synthesizeSpecializedDomainStructure } from './stageDomainSynthesizers';
import { runLlmPlanGenerationWithSelfCritique } from './stageLlmEnricher';
import { parseInlineStructuredSpecToPlanDraft } from './stageStructuredSpecParser';
import type {
  CanvasContextAnalysis,
  ExecutionPlan,
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
  IntentAnalysisResult,
} from './types';

function rankRelevantSmartShapesForPrompt(
  prompt: string,
  diagramType: string,
  limit = 55,
): ShapeManifest[] {
  const all = getAllSmartManifests();
  const tokens = prompt
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);

  const scored = all.map((m) => {
    let score = 0;
    const hay = `${m.id} ${m.title} ${m.description} ${m.tags.join(' ')}`.toLowerCase();
    for (const t of tokens) {
      if (m.id.toLowerCase().includes(t)) score += 4;
      if (m.tags.some((tg) => tg.toLowerCase().includes(t))) score += 3;
      if (m.title.toLowerCase().includes(t)) score += 2.5;
      if (hay.includes(t)) score += 1;
    }
    if (diagramType === 'erd' && m.category === 'erd') score += 4;
    if (diagramType === 'security_threat' && m.category === 'security_devops') score += 4;
    if ((diagramType === 'dashboard' || diagramType === 'ui_wireframe') && m.category === 'ui_saas') score += 4;
    if (diagramType === 'flowchart' && m.category === 'flow') score += 4;
    if (diagramType === 'architecture' && (m.category === 'architecture' || m.category === 'uml_c4')) {
      score += 2;
    }
    return { m, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.m);
}

function buildRefactorOnlyPlan(
  intent: IntentAnalysisResult,
  context: CanvasContextAnalysis,
  reqIds: string[],
): ExecutionPlan {
  const activeNodes = context.existingNodesSummary.filter((n) => n.type !== 'frame');
  const preserveNodes: ExecutionPlanNode[] = activeNodes.map((n, idx) => ({
    ref: `preserved_${idx + 1}`,
    label: n.label || n.type,
    role: 'anchor',
    domainKind: 'existing',
    layerIndex: Math.floor(idx / 3),
    orderInLayer: idx % 3,
    sectionId: 'sec_refactor_wrap',
    preferredShapeId: n.shapeId,
    fallbackElementType: n.type,
    requirementIds: reqIds,
    existingElementId: n.id,
    operation: 'preserve',
  }));

  const wantsWrapFrame =
    intent.editScope === 'organize_existing' &&
    Boolean(intent.styleHints.wrapInFrames) &&
    context.existingFrames.length === 0 &&
    preserveNodes.length >= 2;

  const sections: ExecutionPlanSection[] = wantsWrapFrame
    ? [
        {
          id: 'sec_refactor_wrap',
          title: intent.language === 'pl' ? 'Uporządkowana Sekcja' : 'Organized Section',
          role: 'container',
          nodeRefs: preserveNodes.map((n) => n.ref),
          order: 0,
        },
      ]
    : [];

  const title =
    intent.editScope === 'retheme_existing'
      ? intent.language === 'pl'
        ? 'Odświeżenie Motywu Tablicy'
        : 'Canvas Theme Refresh'
      : intent.language === 'pl'
        ? 'Uporządkowanie i Wyrównanie Układu'
        : 'Layout Alignment & Organization';

  const requirementCoverage: Record<string, string[]> = {};
  for (const r of [...intent.explicitRequirements, ...intent.implicitRequirements]) {
    requirementCoverage[r.id] = preserveNodes.map((n) => n.ref);
  }

  return {
    planId: `plan_refactor_${Date.now().toString(36)}`,
    title,
    summary:
      intent.language === 'pl'
        ? `Zastosowano refaktoring bezpośrednio na ${preserveNodes.length} istniejących elementach bez dodawania zbędnych duplikatów.`
        : `Refactored ${preserveNodes.length} existing elements directly without generating extra clutter.`,
    diagramType: intent.diagramType,
    layoutDirection: intent.layoutPreference,
    sections,
    nodes: preserveNodes,
    edges: [],
    generationOrder: [
      ...sections.map((s) => `frame:${s.id}`),
      ...preserveNodes.map((n) => `node:${n.ref}`),
    ],
    requirementCoverage,
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };
}

function buildIncrementalDirectivePlan(
  intent: IntentAnalysisResult,
  context: CanvasContextAnalysis,
  reqIds: string[],
): ExecutionPlan | null {
  const dir = intent.incrementalDirective;

  const findMatch = (hint: string) => {
    const low = hint.toLowerCase();
    return context.existingNodesSummary.find(
      (n) => n.type !== 'frame' && (n.label.toLowerCase().includes(low) || low.includes(n.label.toLowerCase())),
    );
  };

  if (dir && dir.kind === 'delete' && dir.targets[0]) {
    const victim = findMatch(dir.targets[0]) ??
      (context.selectedIds[0] ? context.existingNodesSummary.find((n) => n.id === context.selectedIds[0]) : undefined);
    if (!victim) return null;
    const survivors = context.existingNodesSummary.filter((n) => n.type !== 'frame' && n.id !== victim.id);
    const nodes: ExecutionPlanNode[] = [
      {
        ref: 'del_target',
        label: victim.label,
        role: 'delete_target',
        domainKind: 'existing',
        layerIndex: 0,
        orderInLayer: 0,
        fallbackElementType: victim.type,
        requirementIds: reqIds,
        existingElementId: victim.id,
        operation: 'delete',
      },
      ...survivors.slice(0, 10).map((s, i) => ({
        ref: `keep_${i + 1}`,
        label: s.label,
        role: 'anchor',
        domainKind: 'existing',
        layerIndex: 0,
        orderInLayer: i + 1,
        fallbackElementType: s.type,
        requirementIds: reqIds,
        existingElementId: s.id,
        operation: 'preserve' as const,
      })),
    ];
    return {
      planId: `plan_del_${Date.now().toString(36)}`,
      title: intent.language === 'pl' ? `Usunięcie: ${victim.label}` : `Delete: ${victim.label}`,
      summary: `Removed matching node "${victim.label}" cleanly inside isolated staging.`,
      diagramType: intent.diagramType,
      layoutDirection: intent.layoutPreference,
      sections: [],
      nodes,
      edges: [],
      generationOrder: ['node:del_target'],
      requirementCoverage: { [reqIds[0] ?? 'req_exp_primary']: ['del_target'] },
      expectedOutcomeDescription: intent.expectedOutcome,
      warnings: [],
    };
  }

  if (dir && dir.kind === 'rename' && dir.targets[0] && dir.newName) {
    const target = findMatch(dir.targets[0]) ??
      (context.selectedIds[0] ? context.existingNodesSummary.find((n) => n.id === context.selectedIds[0]) : undefined);
    if (!target) return null;
    const updNode: ExecutionPlanNode = {
      ref: 'rename_target',
      label: dir.newName,
      role: 'update_target',
      domainKind: 'existing',
      layerIndex: 0,
      orderInLayer: 0,
      preferredShapeId: target.shapeId,
      fallbackElementType: target.type,
      requirementIds: reqIds,
      existingElementId: target.id,
      operation: 'update',
      updatePatch: { text: dir.newName },
    };
    return {
      planId: `plan_ren_${Date.now().toString(36)}`,
      title: `${target.label} -> ${dir.newName}`,
      summary: `Renamed element cleanly in staging while preserving connections and geometry.`,
      diagramType: intent.diagramType,
      layoutDirection: intent.layoutPreference,
      sections: [],
      nodes: [updNode],
      edges: [],
      generationOrder: ['node:rename_target'],
      requirementCoverage: { [reqIds[0] ?? 'req_exp_primary']: ['rename_target'] },
      expectedOutcomeDescription: intent.expectedOutcome,
      warnings: [],
    };
  }

  if (dir && dir.kind === 'connect' && dir.targets.length >= 2) {
    const src = findMatch(dir.targets[0]);
    const dst = findMatch(dir.targets[1]);
    if (src && dst && src.id !== dst.id) {
      const nodes: ExecutionPlanNode[] = [
        {
          ref: 'src_existing',
          label: src.label,
          role: 'anchor',
          domainKind: 'existing',
          layerIndex: 0,
          orderInLayer: 0,
          preferredShapeId: src.shapeId,
          fallbackElementType: src.type,
          requirementIds: reqIds,
          existingElementId: src.id,
          operation: 'preserve',
        },
        {
          ref: 'dst_existing',
          label: dst.label,
          role: 'anchor',
          domainKind: 'existing',
          layerIndex: 1,
          orderInLayer: 0,
          preferredShapeId: dst.shapeId,
          fallbackElementType: dst.type,
          requirementIds: reqIds,
          existingElementId: dst.id,
          operation: 'preserve',
        },
      ];
      const edges: ExecutionPlanEdge[] = [
        {
          ref: 'e_connect_existing',
          fromRef: 'src_existing',
          toRef: 'dst_existing',
          label: intent.language === 'pl' ? 'Połączenie' : 'Connects',
          elbowed: true,
          styleVariant: 'primary',
          requirementIds: reqIds,
        },
      ];
      return {
        planId: `plan_conn_${Date.now().toString(36)}`,
        title: `${src.label} -> ${dst.label}`,
        summary: `Connected "${src.label}" to "${dst.label}" with orthogonal port binding.`,
        diagramType: intent.diagramType,
        layoutDirection: intent.layoutPreference,
        sections: [],
        nodes,
        edges,
        generationOrder: ['edge:e_connect_existing'],
        requirementCoverage: { [reqIds[0] ?? 'req_exp_primary']: ['src_existing', 'dst_existing'] },
        expectedOutcomeDescription: intent.expectedOutcome,
        warnings: [],
      };
    }
  }

    const colorMap: Array<[RegExp, { bg: string; stroke: string }]> = [
      [/\b(niebiesk|błękit|blue)\w*/i, { bg: '#dbeafe', stroke: '#1d4ed8' }],
      [/\b(zielon|miętow|green|emerald)\w*/i, { bg: '#dcfce7', stroke: '#15803d' }],
      [/\b(czerwon|różow|karmin|red|rose)\w*/i, { bg: '#fee2e2', stroke: '#dc2626' }],
      [/\b(fiolet|purpur|indigo|violet|purple)\w*/i, { bg: '#ede9fe', stroke: '#6d28d9' }],
      [/\b(żółt|zlot|złot|pomarańcz|amber|yellow|orange)\w*/i, { bg: '#fef3c7', stroke: '#d97706' }],
      [/\b(ciemn|dark|czarn|black)\w*/i, { bg: '#1e293b', stroke: '#60a5fa' }],
      [/\b(biał|jasn|white|light)\w*/i, { bg: '#ffffff', stroke: '#334155' }],
    ];
    const hexMatch = intent.rawPrompt.match(/#[0-9a-f]{3,6}\b/i);
    const matchedPalette = colorMap.find(([re]) => re.test(intent.rawPrompt))?.[1];
    const targetIdsForStyle =
      context.selectedIds.length > 0
        ? context.selectedIds
        : context.matchedExistingNodeIds && context.matchedExistingNodeIds.length > 0
          ? context.matchedExistingNodeIds
          : [];
    const scaleUp = /(powiększ|większ|szersz|wyższ|bigger|larger|wider|taller)/i.test(intent.rawPrompt);
    const scaleDown = /(zmniejsz|mniejsz|węższ|niższ|smaller|compact)/i.test(intent.rawPrompt);
    const wantsCustomCode = /\b(html|css|code edit|custom|widget|interaktywn)\b/i.test(intent.rawPrompt);

    if (
      (intent.editScope === 'modify_selected' || targetIdsForStyle.length > 0) &&
      targetIdsForStyle.length > 0 &&
      (hexMatch || matchedPalette || scaleUp || scaleDown || wantsCustomCode)
    ) {
      const styleNodes: ExecutionPlanNode[] = [];
      for (let i = 0; i < targetIdsForStyle.length; i += 1) {
        const tid = targetIdsForStyle[i];
        const existing = context.existingNodesSummary.find((n) => n.id === tid);
        if (!existing || existing.type === 'frame') continue;
        const patch: Record<string, unknown> = {};
        if (hexMatch) {
          patch.backgroundColor = hexMatch[0];
        } else if (matchedPalette) {
          patch.backgroundColor = matchedPalette.bg;
          patch.strokeColor = matchedPalette.stroke;
        }
        if (scaleUp) {
          patch.width = Math.round((existing.box.width || 180) * 1.25);
          patch.height = Math.round((existing.box.height || 96) * 1.25);
        } else if (scaleDown) {
          patch.width = Math.max(80, Math.round((existing.box.width || 180) * 0.8));
          patch.height = Math.max(54, Math.round((existing.box.height || 96) * 0.8));
        }
        if (Object.keys(patch).length > 0 || wantsCustomCode) {
          styleNodes.push({
            ref: `mod_${i + 1}`,
            label: existing.label,
            role: 'update_target',
            domainKind: wantsCustomCode ? 'ui_component' : 'existing',
            layerIndex: 0,
            orderInLayer: i,
            preferredShapeId: existing.shapeId,
            fallbackElementType: existing.type,
            requiresCustomHtml: wantsCustomCode,
            requirementIds: reqIds,
            existingElementId: existing.id,
            operation: 'update',
            updatePatch: patch,
          });
        }
      }
      if (styleNodes.length > 0) {
        return {
          planId: `plan_mod_${Date.now().toString(36)}`,
          title: intent.language === 'pl' ? `Edycja elementów (${styleNodes.length})` : `Modify Elements (${styleNodes.length})`,
          summary: `Updated ${styleNodes.length} existing element(s) cleanly in isolated staging.`,
          diagramType: intent.diagramType,
          layoutDirection: intent.layoutPreference,
          sections: [],
          nodes: styleNodes,
          edges: [],
          generationOrder: styleNodes.map((n) => `node:${n.ref}`),
          requirementCoverage: { [reqIds[0] ?? 'req_exp_primary']: styleNodes.map((n) => n.ref) },
          expectedOutcomeDescription: intent.expectedOutcome,
          warnings: [],
        };
      }
    }

  return null;
}

function tryRefinePlanFromLlmJson(
  parsed: unknown,
  fallback: ExecutionPlan,
  intent: IntentAnalysisResult,
  context: CanvasContextAnalysis,
): ExecutionPlan {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
  const rec = parsed as {
    title?: unknown;
    summary?: unknown;
    sections?: Array<{ id?: unknown; title?: unknown; nodeRefs?: unknown[] }>;
    nodes?: Array<{
      ref?: unknown;
      id?: unknown;
      label?: unknown;
      title?: unknown;
      subtitle?: unknown;
      shapeId?: unknown;
      sectionId?: unknown;
      layerIndex?: unknown;
      requiresCustomHtml?: unknown;
      customHtml?: unknown;
      customCss?: unknown;
      domainKind?: unknown;
      width?: unknown;
      height?: unknown;
      existingElementId?: unknown;
      operation?: unknown;
      updatePatch?: unknown;
      smartProps?: unknown;
    }>;
    edges?: Array<{ from?: unknown; fromRef?: unknown; to?: unknown; toRef?: unknown; label?: unknown; dashed?: unknown }>;
  };

  if (!Array.isArray(rec.nodes) || rec.nodes.length < 1) return fallback;

  const validShapes = new Set(getAllSmartManifests().map((m) => m.id));
  const validExistingIds = new Set(context.existingNodesSummary.map((n) => n.id));
  const reqIds = intent.explicitRequirements.map((r) => r.id);
  const nodes: ExecutionPlanNode[] = [];
  const validRefs = new Set<string>();

  const allowExistingMutation =
    intent.editScope === 'extend_existing' ||
    intent.editScope === 'modify_selected' ||
    context.existingNodesSummary.some((n) => n.type !== 'frame');
  const hallucinatedPreserveCount = rec.nodes.filter(
    (rn) =>
      rn &&
      typeof rn === 'object' &&
      (rn.operation === 'preserve' ||
        rn.operation === 'delete' ||
        (typeof rn.existingElementId === 'string' &&
          rn.existingElementId.trim().length > 0 &&
          !validExistingIds.has(rn.existingElementId.trim()))),
  ).length;
  if (!allowExistingMutation && hallucinatedPreserveCount > 0) {
    return fallback;
  }

  const isChartNode = (lbl: string, shp?: string) =>
    shp === 'ui.line_chart' || /wykres|chart|histogram|bar|trend|series/i.test(lbl);

  rec.nodes.slice(0, 20).forEach((rawNode, idx) => {
    if (!rawNode || typeof rawNode !== 'object') return;
    const ref = String(rawNode.ref ?? rawNode.id ?? `n${idx + 1}`).trim();
    if (!ref || validRefs.has(ref)) return;
    validRefs.add(ref);
    const label = String(rawNode.label ?? rawNode.title ?? `Component ${idx + 1}`).trim();
    const shapeRaw = typeof rawNode.shapeId === 'string' ? rawNode.shapeId.trim() : '';
    const shapeId = validShapes.has(shapeRaw) ? shapeRaw : undefined;
    const existingIdRaw =
      allowExistingMutation &&
      typeof rawNode.existingElementId === 'string' &&
      validExistingIds.has(rawNode.existingElementId)
        ? rawNode.existingElementId
        : undefined;
    const op: ExecutionPlanNode['operation'] =
      existingIdRaw && (rawNode.operation === 'preserve' || rawNode.operation === 'update' || rawNode.operation === 'delete')
        ? rawNode.operation
        : 'create';

    nodes.push({
      ref,
      label,
      subtitle: typeof rawNode.subtitle === 'string' ? rawNode.subtitle.trim() : undefined,
      role: op === 'preserve' ? 'anchor' : isChartNode(label, shapeId) ? 'chart' : 'component',
      domainKind:
        typeof rawNode.domainKind === 'string' && rawNode.domainKind.trim()
          ? rawNode.domainKind.trim()
          : isChartNode(label, shapeId)
            ? 'chart'
            : shapeId?.startsWith('erd.')
              ? 'erd_table'
              : shapeId?.startsWith('ui.') || /\b(screen|ekran|register|signup|rejestracj|form|formularz|modal|widget|dashboard|checkout|settings|profile)\b/i.test(label)
                ? 'ui_component'
                : shapeId?.startsWith('sec.')
                  ? 'security'
                  : 'service',
      layerIndex:
        typeof rawNode.layerIndex === 'number' ? Math.max(-1, Math.round(rawNode.layerIndex)) : Math.floor(idx / 2),
      orderInLayer: idx % 2,
      sectionId: typeof rawNode.sectionId === 'string' ? rawNode.sectionId : 'sec_main',
      preferredShapeId: shapeId,
      fallbackElementType: intent.diagramType === 'sticky_notes' ? 'note' : 'rectangle',
      requiresCustomHtml:
        Boolean(rawNode.requiresCustomHtml) ||
        Boolean(typeof rawNode.customHtml === 'string' && rawNode.customHtml.trim()) ||
        Boolean(intent.styleHints.preferHtmlWidgets) ||
        isChartNode(label, shapeId),
      ...(typeof rawNode.customHtml === 'string' && rawNode.customHtml.trim()
        ? {
            customHtml: rawNode.customHtml,
            customCss: typeof rawNode.customCss === 'string' ? rawNode.customCss : '',
          }
        : {}),
      ...(typeof rawNode.width === 'number' && rawNode.width >= 120
        ? { recommendedWidth: Math.min(720, Math.round(rawNode.width)) }
        : {}),
      ...(typeof rawNode.height === 'number' && rawNode.height >= 80
        ? { recommendedHeight: Math.min(640, Math.round(rawNode.height)) }
        : {}),
      requirementIds: reqIds,
      existingElementId: existingIdRaw,
      operation: op,
      ...(op === 'update'
        ? {
            updatePatch: {
              ...(rawNode.updatePatch && typeof rawNode.updatePatch === 'object' && !Array.isArray(rawNode.updatePatch)
                ? (rawNode.updatePatch as Record<string, unknown>)
                : {}),
              ...(label ? { text: label } : {}),
              ...(typeof rawNode.width === 'number' && rawNode.width >= 40 ? { width: Math.round(rawNode.width) } : {}),
              ...(typeof rawNode.height === 'number' && rawNode.height >= 30 ? { height: Math.round(rawNode.height) } : {}),
            },
            ...(rawNode.smartProps && typeof rawNode.smartProps === 'object' && !Array.isArray(rawNode.smartProps)
              ? { smartPropsPatch: rawNode.smartProps as Record<string, unknown> }
              : {}),
          }
        : {}),
    });
  });

  const creatableCount = nodes.filter((n) => n.operation === 'create').length;
  const hasMutations = nodes.some((n) => n.operation === 'update' || n.operation === 'delete');
  if (nodes.length < 1 || (!hasMutations && intent.editScope === 'create_new' && creatableCount < 1)) return fallback;

  const edges: ExecutionPlanEdge[] = [];
  if (Array.isArray(rec.edges)) {
    rec.edges.forEach((rawEdge, idx) => {
      if (!rawEdge || typeof rawEdge !== 'object') return;
      const fromRef = String(rawEdge.fromRef ?? rawEdge.from ?? '').trim();
      const toRef = String(rawEdge.toRef ?? rawEdge.to ?? '').trim();
      if (!fromRef || !toRef || fromRef === toRef || !validRefs.has(fromRef) || !validRefs.has(toRef)) return;
      edges.push({
        ref: `e${idx + 1}`,
        fromRef,
        toRef,
        label: typeof rawEdge.label === 'string' ? rawEdge.label.trim() : undefined,
        dashed: Boolean(rawEdge.dashed),
        elbowed: true,
        styleVariant: rawEdge.dashed ? 'async' : 'primary',
        requirementIds: reqIds,
      });
    });
  }

  const rawSections: ExecutionPlanSection[] =
    intent.styleHints.wrapInFrames === false
      ? []
      : Array.isArray(rec.sections) && rec.sections.length > 0
        ? rec.sections.map((s, idx) => ({
            id: String(s.id ?? `sec_${idx + 1}`).trim() || `sec_${idx + 1}`,
            title: String(s.title ?? '').trim() || `Warstwa ${idx + 1}`,
            role: 'tier',
            nodeRefs: Array.isArray(s.nodeRefs)
              ? s.nodeRefs.map(String).filter((r) => validRefs.has(r))
              : nodes.filter((n) => n.sectionId === String(s.id)).map((n) => n.ref),
            order: idx,
          }))
        : [
            {
              id: 'sec_main',
              title: String(rec.title ?? fallback.title).trim().slice(0, 44) || 'Diagram',
              role: 'container',
              nodeRefs: nodes.map((n) => n.ref),
              order: 0,
            },
          ];

  // Guarantee every node belongs to at most ONE non-empty section (prevents duplicate overlapping frames)
  const assignedRefs = new Set<string>();
  const sections: ExecutionPlanSection[] = [];
  for (const sec of rawSections) {
    const uniqueRefs: string[] = [];
    for (const r of sec.nodeRefs) {
      if (!assignedRefs.has(r) && validRefs.has(r)) {
        assignedRefs.add(r);
        uniqueRefs.push(r);
      }
    }
    if (uniqueRefs.length > 0) {
      sections.push({ ...sec, nodeRefs: uniqueRefs });
      for (const n of nodes) {
        if (uniqueRefs.includes(n.ref)) n.sectionId = sec.id;
      }
    }
  }
  const orphanCreateRefs = nodes
    .filter((n) => n.operation === 'create' && !assignedRefs.has(n.ref))
    .map((n) => n.ref);
  if (orphanCreateRefs.length > 0 && sections.length > 0) {
    const targetSec = sections[sections.length - 1];
    targetSec.nodeRefs.push(...orphanCreateRefs);
    for (const n of nodes) {
      if (orphanCreateRefs.includes(n.ref)) n.sectionId = targetSec.id;
    }
  }

  const generationOrder = [
    ...sections.map((s) => `frame:${s.id}`),
    ...[...nodes]
      .sort((a, b) => a.layerIndex - b.layerIndex || a.orderInLayer - b.orderInLayer)
      .map((n) => `node:${n.ref}`),
    ...edges.map((e) => `edge:${e.ref}`),
  ];

  const requirementCoverage: Record<string, string[]> = {};
  for (const r of [...intent.explicitRequirements, ...intent.implicitRequirements]) {
    requirementCoverage[r.id] = nodes.map((n) => n.ref);
  }

  const replyTextRaw = (rec as { replyText?: unknown }).replyText;
  const replyText = typeof replyTextRaw === 'string' && replyTextRaw.trim() ? replyTextRaw.trim() : undefined;

  return {
    planId: fallback.planId,
    title: typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : fallback.title,
    summary: typeof rec.summary === 'string' && rec.summary.trim() ? rec.summary.trim() : fallback.summary,
    diagramType: intent.diagramType,
    layoutDirection: intent.layoutPreference,
    ...(replyText ? { customReplyText: replyText } : {}),
    sections,
    nodes,
    edges,
    generationOrder,
    requirementCoverage,
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };
}

const VALID_CHART_KINDS = new Set<ChartKind>([
  'bar',
  'line',
  'pie',
  'area',
  'donut',
  'radar',
  'funnel',
  'stacked_bar',
]);

function inferChartKindFromPromptOrJson(rawKind: unknown, prompt: string): ChartKind {
  if (typeof rawKind === 'string' && VALID_CHART_KINDS.has(rawKind.trim().toLowerCase() as ChartKind)) {
    return rawKind.trim().toLowerCase() as ChartKind;
  }
  const low = prompt.toLowerCase();
  if (/ko[lł]ow|pie/.test(low)) return 'pie';
  if (/donut|pier[sś]cie[nń]/.test(low)) return 'donut';
  if (/liniow|line|trend/.test(low)) return 'line';
  if (/area|warstwow/.test(low)) return 'area';
  if (/radar/.test(low)) return 'radar';
  if (/funnel|lejek/.test(low)) return 'funnel';
  if (/stacked|skumulowan/.test(low)) return 'stacked_bar';
  return 'bar';
}

function tryBuildChartPlanFromLlmJson(
  parsed: unknown,
  intent: IntentAnalysisResult,
): ExecutionPlan | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const rec = parsed as {
    action?: unknown;
    chartKind?: unknown;
    kind?: unknown;
    title?: unknown;
    csvData?: unknown;
    csv?: unknown;
    data?: unknown;
    rows?: unknown;
    labels?: unknown;
    values?: unknown;
    replyText?: unknown;
    summary?: unknown;
  };

  const looksLikeChart =
    rec.action === 'chart' ||
    typeof rec.chartKind === 'string' ||
    typeof rec.csvData === 'string' ||
    typeof rec.csv === 'string' ||
    Array.isArray(rec.data);
  if (!looksLikeChart) return null;

  let csvData =
    typeof rec.csvData === 'string'
      ? rec.csvData.trim()
      : typeof rec.csv === 'string'
        ? rec.csv.trim()
        : '';

  if (!csvData && Array.isArray(rec.data) && rec.data.length > 0) {
    const lines: string[] = [];
    const headerTitle = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : 'Wykres';
    lines.push(`Kategoria,${headerTitle.replace(/,/g, ' ')}`);
    for (const row of rec.data) {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        const obj = row as Record<string, unknown>;
        const lbl = String(obj.label ?? obj.name ?? obj.category ?? obj.x ?? '').trim();
        const val = Number(obj.value ?? obj.y ?? obj.count ?? obj.amount ?? 0);
        if (lbl && Number.isFinite(val)) {
          lines.push(`${lbl.replace(/,/g, ' ')},${val}`);
        }
      } else if (Array.isArray(row) && row.length >= 2) {
        const lbl = String(row[0] ?? '').trim();
        const val = Number(row[1]);
        if (lbl && Number.isFinite(val)) {
          lines.push(`${lbl.replace(/,/g, ' ')},${val}`);
        }
      }
    }
    if (lines.length >= 3) csvData = lines.join('\n');
  }

  if (!csvData && Array.isArray(rec.rows) && rec.rows.length >= 2) {
    const lines: string[] = [];
    for (const row of rec.rows) {
      if (Array.isArray(row) && row.length >= 2) {
        lines.push(row.map((c) => String(c).replace(/,/g, ' ')).join(','));
      }
    }
    if (lines.length >= 2) csvData = lines.join('\n');
  }

  if (!csvData && Array.isArray(rec.labels) && Array.isArray(rec.values) && rec.labels.length >= 2) {
    const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : 'Wartość';
    const lines = [`Kategoria,${title.replace(/,/g, ' ')}`];
    for (let i = 0; i < Math.min(rec.labels.length, rec.values.length); i += 1) {
      const val = Number(rec.values[i]);
      if (Number.isFinite(val)) {
        lines.push(`${String(rec.labels[i]).replace(/,/g, ' ')},${val}`);
      }
    }
    if (lines.length >= 3) csvData = lines.join('\n');
  }

  if (!csvData) return null;

  const chartKind = inferChartKindFromPromptOrJson(rec.chartKind ?? rec.kind, intent.rawPrompt);
  const title =
    typeof rec.title === 'string' && rec.title.trim()
      ? rec.title.trim()
      : intent.language === 'pl'
        ? 'Wykres'
        : 'Chart';
  const replyText =
    typeof rec.replyText === 'string' && rec.replyText.trim()
      ? rec.replyText.trim()
      : typeof rec.summary === 'string' && rec.summary.trim()
        ? rec.summary.trim()
        : undefined;

  return {
    planId: `plan_chart_${Date.now().toString(36)}`,
    title,
    summary: replyText ?? title,
    diagramType: 'dashboard',
    layoutDirection: 'grid',
    executionMode: 'chart',
    chartSpec: {
      kind: chartKind,
      title,
      csvData,
      wrapInFrame: intent.styleHints.wrapInFrames,
    },
    ...(replyText ? { customReplyText: replyText } : {}),
    sections: [],
    nodes: [],
    edges: [],
    generationOrder: [],
    requirementCoverage: {},
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };
}

export function tryBuildToolPlanFromLlmJson(
  llmJson: Record<string, unknown> | null,
  intent: IntentAnalysisResult,
): ExecutionPlan | null {
  if (!llmJson) return null;

  const actionStr = typeof llmJson.action === 'string' ? llmJson.action.trim().toLowerCase() : '';
  const parseArgsValue = (rawArgs: unknown, fallbackObj?: Record<string, unknown>): Record<string, unknown> => {
    if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
      return rawArgs as Record<string, unknown>;
    }
    if (typeof rawArgs === 'string' && rawArgs.trim()) {
      const parsed = repairAndParseJsonObject(rawArgs);
      if (parsed && !Array.isArray(parsed)) return parsed;
    }
    return fallbackObj ?? {};
  };

  const title =
    typeof llmJson.title === 'string' && llmJson.title.trim()
      ? llmJson.title.trim()
      : intent.rawPrompt.slice(0, 48).trim() || 'Akcja narzędzi AI';
  const replyText =
    typeof llmJson.replyText === 'string' && llmJson.replyText.trim()
      ? llmJson.replyText.trim()
      : typeof llmJson.summary === 'string' && llmJson.summary.trim()
        ? llmJson.summary.trim()
        : undefined;

  const toolActions: Array<{ tool: string; args: Record<string, unknown> }> = [];

  // Variant A: { action: "notes", notes: [...] } or { notes: [...] }
  if (Array.isArray(llmJson.notes) && llmJson.notes.length > 0 && (actionStr === 'notes' || !actionStr || actionStr === 'tool_plan')) {
    toolActions.push({
      tool: 'create_sticky_notes',
      args: { notes: llmJson.notes, title },
    });
  }

  // Variant B: { action: "svg"|"draw", svg: "<svg...>" } or { svg: "<svg...>" }
  if (
    toolActions.length === 0 &&
    typeof llmJson.svg === 'string' &&
    /<svg[\s\S]*<\/svg>/i.test(llmJson.svg)
  ) {
    toolActions.push({
      tool: 'draw_svg_illustration',
      args: {
        svg: llmJson.svg,
        width: typeof llmJson.width === 'number' ? llmJson.width : 300,
        height: typeof llmJson.height === 'number' ? llmJson.height : 300,
        roughness: 0,
      },
    });
  }

  // Variant C: array of tool calls in toolActions / tool_calls / calls / actions
  const rawList = Array.isArray(llmJson.toolActions)
    ? llmJson.toolActions
    : Array.isArray(llmJson.tool_calls)
      ? llmJson.tool_calls
      : Array.isArray(llmJson.calls)
        ? llmJson.calls
        : Array.isArray(llmJson.actions)
          ? llmJson.actions
          : [];

  const canParseAsToolList =
    actionStr === 'tool_plan' ||
    actionStr === 'tools' ||
    actionStr === 'tool_calls' ||
    actionStr === 'actions' ||
    ((!actionStr || actionStr === 'draw') && rawList.length > 0);

  if (canParseAsToolList) {
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const fnObj =
        obj.function && typeof obj.function === 'object' && !Array.isArray(obj.function)
          ? (obj.function as Record<string, unknown>)
          : null;
      const toolName =
        typeof obj.tool === 'string' && obj.tool.trim()
          ? obj.tool.trim()
          : typeof obj.name === 'string' && obj.name.trim()
            ? obj.name.trim()
            : typeof obj.toolName === 'string' && obj.toolName.trim()
              ? obj.toolName.trim()
              : typeof fnObj?.name === 'string' && fnObj.name.trim()
                ? fnObj.name.trim()
                : '';
      if (!toolName) continue;

      const rawArgs =
        obj.args ??
        obj.arguments ??
        obj.parameters ??
        obj.params ??
        obj.input ??
        fnObj?.arguments ??
        fnObj?.parameters;
      const inlineArgs: Record<string, unknown> = {};
      if (rawArgs === undefined) {
        for (const [k, v] of Object.entries(obj)) {
          if (k !== 'tool' && k !== 'name' && k !== 'toolName' && k !== 'function' && k !== 'id' && k !== 'type') {
            inlineArgs[k] = v;
          }
        }
      }
      const argsObj = parseArgsValue(rawArgs, inlineArgs);
      toolActions.push({ tool: toolName, args: argsObj });
    }
  }

  // Variant D: single direct tool object { tool: "...", args|parameters|arguments: {...} }
  if (toolActions.length === 0 && (actionStr === 'tool_plan' || !actionStr)) {
    const directFn =
      llmJson.function && typeof llmJson.function === 'object' && !Array.isArray(llmJson.function)
        ? (llmJson.function as Record<string, unknown>)
        : null;
    const directTool =
      typeof llmJson.tool === 'string' && llmJson.tool.trim()
        ? llmJson.tool.trim()
        : typeof llmJson.name === 'string' && llmJson.name.trim()
          ? llmJson.name.trim()
          : typeof directFn?.name === 'string' && directFn.name.trim()
            ? directFn.name.trim()
            : '';
    if (directTool) {
      const rawArgs =
        llmJson.args ??
        llmJson.arguments ??
        llmJson.parameters ??
        llmJson.params ??
        llmJson.input ??
        directFn?.arguments ??
        directFn?.parameters;
      toolActions.push({ tool: directTool, args: parseArgsValue(rawArgs) });
    }
  }

  if (toolActions.length === 0) return null;

  return {
    planId: `plan_tools_${Date.now().toString(36)}`,
    title,
    summary: replyText ?? `${title} (${toolActions.length} operacji narzędziowych)`,
    diagramType: intent.diagramType,
    layoutDirection: intent.layoutPreference,
    executionMode: 'tool_plan',
    toolActions,
    ...(replyText ? { customReplyText: replyText } : {}),
    sections: [],
    nodes: [],
    edges: [],
    generationOrder: [],
    requirementCoverage: {},
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };
}

function buildExecutionPlanFromDraft(
  draft: Pick<ExecutionPlan, 'title' | 'summary' | 'sections' | 'nodes' | 'edges'>,
  intent: IntentAnalysisResult,
  reqIds: string[],
  planPrefix = 'plan_synth',
): ExecutionPlan {
  const requirementCoverage: Record<string, string[]> = {};
  const nodeRefs = draft.nodes.map((n) => n.ref);
  for (const rid of reqIds) {
    requirementCoverage[rid] = nodeRefs;
  }
  for (const r of [...intent.explicitRequirements, ...intent.implicitRequirements]) {
    requirementCoverage[r.id] = nodeRefs;
  }
  return {
    planId: `${planPrefix}_${Date.now().toString(36)}`,
    title: draft.title,
    summary: draft.summary,
    diagramType: intent.diagramType,
    layoutDirection: intent.layoutPreference,
    sections: draft.sections,
    nodes: draft.nodes,
    edges: draft.edges,
    generationOrder: [
      ...draft.sections.map((s) => `frame:${s.id}`),
      ...draft.nodes.map((n) => `node:${n.ref}`),
      ...draft.edges.map((e) => `edge:${e.ref}`),
    ],
    requirementCoverage,
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };
}

function tryRecoverCanvasPlanFromLlmText(
  rawText: string,
  replyText: string | undefined,
  intent: IntentAnalysisResult,
  reqIds: string[],
): ExecutionPlan | null {
  const candidates = [rawText, replyText ?? ''].filter((s) => s.trim().length > 0);
  for (const text of candidates) {
    const svgMatch = text.match(/<svg[\s\S]*?<\/svg>/i);
    if (svgMatch) {
      return {
        planId: `plan_svg_${Date.now().toString(36)}`,
        title: intent.rawPrompt.slice(0, 48).trim() || 'Ilustracja SVG AI',
        summary: 'Wygenerowano ilustrację SVG na płótnie.',
        diagramType: intent.diagramType,
        layoutDirection: intent.layoutPreference,
        executionMode: 'tool_plan',
        toolActions: [
          {
            tool: 'draw_svg_illustration',
            args: { svg: svgMatch[0], width: 320, height: 320, roughness: 0 },
          },
        ],
        sections: [],
        nodes: [],
        edges: [],
        generationOrder: [],
        requirementCoverage: {},
        expectedOutcomeDescription: intent.expectedOutcome,
        warnings: [],
      };
    }

    const mermaidMatch = text.match(/```(?:mermaid|sql|prisma|graphql)?\s*([\s\S]*?)```/i);
    const specText = mermaidMatch ? mermaidMatch[1].trim() : text;
    if (specText.length >= 12) {
      const specDraft = parseInlineStructuredSpecToPlanDraft(
        { ...intent, rawPrompt: specText, normalizedPrompt: specText.toLowerCase() },
        reqIds,
      );
      if (specDraft && specDraft.nodes.length >= 2) {
        return buildExecutionPlanFromDraft(specDraft, intent, reqIds, 'plan_llm_spec');
      }
    }

    const fallbackCalls = extractToolCallsFromTextFallback(text);
    if (fallbackCalls.length > 0) {
      return {
        planId: `plan_recovered_tools_${Date.now().toString(36)}`,
        title: intent.rawPrompt.slice(0, 48).trim() || 'Odzyskana akcja AI',
        summary: `Odzyskano ${fallbackCalls.length} operacji narzędziowych AI.`,
        diagramType: intent.diagramType,
        layoutDirection: intent.layoutPreference,
        executionMode: 'tool_plan',
        toolActions: fallbackCalls.map((c) => ({ tool: c.name, args: c.args })),
        sections: [],
        nodes: [],
        edges: [],
        generationOrder: [],
        requirementCoverage: {},
        expectedOutcomeDescription: intent.expectedOutcome,
        warnings: [],
      };
    }

    // Recover structured bulleted/numbered lists ONLY when LLM didn't ask a clarifying question and actually enumerated items
    if (didLlmHallucinateCanvasEdit(text)) {
      const listLines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .map((l) => {
          const m = /^(?:\d+[.)]|[-*•])\s+(?:\*\*([^*\n]+?)\*\*|([^\n]{3,64}))/.exec(l);
          return (m?.[1] ?? m?.[2] ?? '').replace(/[:\-–]+$/, '').trim();
        })
        .filter((item) => item.length >= 3 && item.length <= 52);
      if (listLines.length >= 2) {
        const recoveredNodes: ExecutionPlanNode[] = listLines.slice(0, 8).map((label, idx) => ({
          ref: `rec_n${idx + 1}`,
          label,
          role: idx === 0 ? 'entry' : idx === listLines.length - 1 ? 'storage' : 'service',
          domainKind: 'service',
          layerIndex: idx,
          orderInLayer: 0,
          fallbackElementType: 'rectangle',
          requirementIds: reqIds,
          operation: 'create',
        }));
        const recoveredEdges: ExecutionPlanEdge[] = recoveredNodes.slice(1).map((n, idx) => ({
          ref: `rec_e${idx + 1}`,
          fromRef: recoveredNodes[idx].ref,
          toRef: n.ref,
          requirementIds: reqIds,
        }));
        return buildExecutionPlanFromDraft(
          {
            title: intent.rawPrompt.slice(0, 48).trim() || 'Schemat AI',
            summary: `Odzyskano strukturę (${recoveredNodes.length} elementów) z odpowiedzi modelu.`,
            sections: [],
            nodes: recoveredNodes,
            edges: recoveredEdges,
          },
          intent,
          reqIds,
          'plan_llm_list',
        );
      }
    }
  }
  return null;
}

function didLlmHallucinateCanvasEdit(text: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  const asksClarification =
    /\?|\b(podaj|doprecyzuj|nie jestem pewien|napisz proszę|jakich danych|more details|clarify|which|what would you like)\b/i.test(
      clean,
    );
  if (asksClarification) return false;
  return /\b(narysowa[łl]e?m|utworzy[łl]e?m|stworzy[łl]e?m|doda[łl]e?m|wygenerowa[łl]e?m|zmieni[łl]e?m|zaktualizowa[łl]e?m|umie[śs]ci[łl]e?m|przygotowa[łl]e?m|wstawi[łl]e?m|zbudowa[łl]e?m|znajdziesz\s+(?:na|go|je)|masz\s+(?:ju[żz]\s+)?na|gotowe(?:\s+na|!|\.)|oto\s+(?:tw[oó]j|schemat|diagram|ilustracj|karta)|poni[żz]ej\s+(?:znajdziesz|element)|created|added|drew|generated|updated|here\s+is\s+(?:your|the)|i['’]?ve\s+(?:created|added|drawn)|placed\s+on|on\s+(?:your|the)\s+canvas|na\s+(?:twojej\s+|p[łl]otnie|tablicy|canvasie))\b/i.test(
    clean,
  );
}

async function ensurePuterConfirmationModel(options: {
  intent: IntentAnalysisResult;
  planTitle: string;
  actionSummary: string;
  modelId?: string;
  signal?: AbortSignal;
  disableOllamaRescue?: boolean;
}): Promise<string> {
  if (options.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const requestedOllama = Boolean(options.modelId && options.modelId.startsWith('ollama:'));
  if (!requestedOllama && !isActiveAiProviderReady()) {
    await ensureActiveAiProviderReady();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const res = await Promise.race([
      runPuterAiChatDetailed(
        [
          {
            role: 'system',
            content: `Confirm an automated canvas operation in ${options.intent.language === 'pl' ? 'Polish' : 'English'} in one crisp sentence.`,
          },
          {
            role: 'user',
            content: `Request: ${options.intent.rawPrompt}\nPlanned operation: ${options.planTitle} (${options.actionSummary})`,
          },
        ],
        options.modelId ?? 'auto',
        { signal: options.signal, disableOllamaRescue: options.disableOllamaRescue },
      ),
      new Promise<{ modelUsed: string }>((resolve) => {
        timer = setTimeout(() => resolve({ modelUsed: options.modelId ?? 'AI' }), 6_000);
      }),
    ]);
    return res.modelUsed;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return options.modelId ?? 'AI';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Stage 03 — Structural Planning
 * Combines inline structured specs (SQL/Prisma/Mermaid/OpenAPI/GraphQL/Docker),
 * incremental edit verbs (delete/rename/connect), compositional NLP blueprints,
 * and multi-round LLM synthesis + self-critique via Puter AI.
 */
export async function runStage03StructuralPlanning(options: {
  intent: IntentAnalysisResult;
  context: CanvasContextAnalysis;
  useOffline: boolean;
  requirePuterAi?: boolean;
  modelId?: string;
  historyTurns?: Array<{ role: 'user' | 'assistant'; text: string }>;
  signal?: AbortSignal;
  disableOllamaRescue?: boolean;
  onStatus?: (detail: string) => void;
}): Promise<{ plan: ExecutionPlan; modelUsed: string; conversationOnlyReply?: string }> {
  const { intent, context } = options;
  const reqIds = intent.explicitRequirements.map((r) => r.id);

  if (options.requirePuterAi && options.useOffline) {
    throw new Error('Tryb offline jest wyłączony — włączono tryb wyłącznie Puter AI.');
  }

  // 1. Clean refactor path for organize_existing / retheme_existing
  if (
    (intent.editScope === 'organize_existing' || intent.editScope === 'retheme_existing') &&
    context.existingNodesSummary.some((n) => n.type !== 'frame')
  ) {
    const refactorPlan = buildRefactorOnlyPlan(intent, context, reqIds);
    const modelUsed = options.requirePuterAi
      ? await ensurePuterConfirmationModel({
          intent,
          planTitle: refactorPlan.title,
          actionSummary: refactorPlan.summary,
          modelId: options.modelId,
          signal: options.signal,
          disableOllamaRescue: options.disableOllamaRescue,
        })
      : 'Deterministic Layout & Theme Refactor';
    return { plan: refactorPlan, modelUsed };
  }

  // 2. Direct incremental graph verbs (delete / rename / connect existing nodes)
  const incPlan = buildIncrementalDirectivePlan(intent, context, reqIds);
  if (incPlan) {
    const modelUsed = options.requirePuterAi
      ? await ensurePuterConfirmationModel({
          intent,
          planTitle: incPlan.title,
          actionSummary: incPlan.summary,
          modelId: options.modelId,
          signal: options.signal,
          disableOllamaRescue: options.disableOllamaRescue,
        })
      : 'Deterministic Incremental Canvas Editor';
    return { plan: incPlan, modelUsed };
  }

  // 3. Inline structured specification parser (SQL DDL / Prisma / Mermaid / GraphQL / OpenAPI / Docker)
  const inlineSpecDraft = parseInlineStructuredSpecToPlanDraft(intent, reqIds);
  if (inlineSpecDraft) {
    const specPlan = buildExecutionPlanFromDraft(inlineSpecDraft, intent, reqIds, 'plan_spec');
    const modelUsed = options.requirePuterAi
      ? await ensurePuterConfirmationModel({
          intent,
          planTitle: specPlan.title,
          actionSummary: specPlan.summary,
          modelId: options.modelId,
          signal: options.signal,
          disableOllamaRescue: options.disableOllamaRescue,
        })
      : 'Structured Spec Compiler (SQL/Mermaid/Prisma/OpenAPI)';
    return { plan: specPlan, modelUsed };
  }

  // 4. Online ZERO-MOCK Thinking Path when requirePuterAi is true (never fall back silently to canned mock blueprints!)
  if (options.requirePuterAi) {
    const requestedOllama = Boolean(options.modelId && options.modelId.startsWith('ollama:'));
    const hasProviderNow = requestedOllama || isActiveAiProviderReady();
    try {
      if (!hasProviderNow) {
        options.onStatus?.('Łączenie z dostawcą AI...');
        await ensureActiveAiProviderReady();
      }
      const isCompactPromptModel =
        requestedOllama ||
        Boolean(options.modelId && (options.modelId === 'openrouter/free' || options.modelId.toLowerCase().includes(':free')));
      const topLimit = isCompactPromptModel ? 18 : 55;
      const topShapes = rankRelevantSmartShapesForPrompt(intent.rawPrompt, intent.diagramType, topLimit)
        .map((m) => `${m.id} (${m.title})`)
        .join(', ');

      const llmRes = await runLlmPlanGenerationWithSelfCritique({
        intent,
        context,
        topShapeDescriptions: topShapes,
        historyTurns: options.historyTurns,
        modelId: options.modelId,
        signal: options.signal,
        disableOllamaRescue: options.disableOllamaRescue,
        onStatus: options.onStatus,
      });

      const emptySeedPlan: ExecutionPlan = {
        planId: `plan_ai_${Date.now().toString(36)}`,
        title: intent.rawPrompt.slice(0, 48).trim() || 'Puter AI Plan',
        summary: '',
        diagramType: intent.diagramType,
        layoutDirection: intent.layoutPreference,
        sections: [],
        nodes: [],
        edges: [],
        generationOrder: [],
        requirementCoverage: {},
        expectedOutcomeDescription: intent.expectedOutcome,
        warnings: [],
      };

      if (!llmRes.parsedJson || options.signal?.aborted) {
        if (!options.signal?.aborted && intent.requiresCanvasMutation) {
          const recoveredFromText = tryRecoverCanvasPlanFromLlmText(llmRes.rawText, undefined, intent, reqIds);
          if (recoveredFromText) {
            return { plan: recoveredFromText, modelUsed: `${llmRes.modelUsed} (Recovered)` };
          }
          if (didLlmHallucinateCanvasEdit(llmRes.rawText)) {
            const synthesized =
              synthesizeRichPlanFromIntent(intent, reqIds, context) ??
              synthesizeSpecializedDomainStructure(intent, reqIds);
            if (synthesized && synthesized.nodes.length > 0) {
              return {
                plan: buildExecutionPlanFromDraft(synthesized, intent, reqIds),
                modelUsed: `${llmRes.modelUsed} + Semantic Plan Recovery`,
              };
            }
          }
        }
        const rawChat =
          llmRes.rawText.trim() ||
          (intent.language === 'pl' ? 'Cześć! Napisz dokładnie, co chcesz narysować.' : 'Hi! Tell me what you would like to create on the canvas.');
        const safeReply =
          intent.requiresCanvasMutation && didLlmHallucinateCanvasEdit(rawChat)
            ? `⚠️ Model AI (${llmRes.modelUsed}) odpowiedział jedynie tekstem zamiast wykonać operacje na płótnie — nic nie zostało dodane na canvas.\n\n${rawChat}`
            : rawChat;
        return {
          plan: emptySeedPlan,
          modelUsed: llmRes.modelUsed,
          conversationOnlyReply: safeReply,
        };
      }

      const rawObj = llmRes.parsedJson as Record<string, unknown>;
      const replyField =
        typeof rawObj.replyText === 'string' && rawObj.replyText.trim()
          ? rawObj.replyText.trim()
          : typeof rawObj.text === 'string' && rawObj.text.trim()
            ? rawObj.text.trim()
            : typeof rawObj.summary === 'string' && rawObj.summary.trim()
              ? rawObj.summary.trim()
              : llmRes.rawText.trim();

      if (rawObj.action === 'chat') {
        if (intent.requiresCanvasMutation) {
          const recoveredFromChat = tryRecoverCanvasPlanFromLlmText(llmRes.rawText, replyField, intent, reqIds);
          if (recoveredFromChat) {
            return { plan: recoveredFromChat, modelUsed: `${llmRes.modelUsed} (Recovered)` };
          }
          if (didLlmHallucinateCanvasEdit(replyField)) {
            const synthesized =
              synthesizeRichPlanFromIntent(intent, reqIds, context) ??
              synthesizeSpecializedDomainStructure(intent, reqIds);
            if (synthesized && synthesized.nodes.length > 0) {
              return {
                plan: buildExecutionPlanFromDraft(synthesized, intent, reqIds),
                modelUsed: `${llmRes.modelUsed} + Semantic Plan Recovery`,
              };
            }
          }
        }
        const safeChatReply =
          intent.requiresCanvasMutation && didLlmHallucinateCanvasEdit(replyField)
            ? `⚠️ Model AI (${llmRes.modelUsed}) opisał zmianę w trybie czatu zamiast wysłać strukturę do wykonania — płótno pozostało puste.\n\n${replyField}`
            : replyField;
        return {
          plan: emptySeedPlan,
          modelUsed: llmRes.modelUsed,
          conversationOnlyReply: safeChatReply,
        };
      }

      const chartPlan = tryBuildChartPlanFromLlmJson(rawObj, intent);
      if (chartPlan) {
        return {
          plan: chartPlan,
          modelUsed: llmRes.modelUsed,
        };
      }

      const toolPlan = tryBuildToolPlanFromLlmJson(rawObj, intent);
      if (toolPlan) {
        return {
          plan: toolPlan,
          modelUsed: llmRes.modelUsed,
        };
      }

      const diagramPlan = tryRefinePlanFromLlmJson(rawObj, emptySeedPlan, intent, context);
      if (diagramPlan !== emptySeedPlan && diagramPlan.nodes.length > 0) {
        const usedLabel = llmRes.critiqueApplied
          ? `${llmRes.modelUsed} + Self-Critique`
          : llmRes.modelUsed;
        return { plan: diagramPlan, modelUsed: usedLabel };
      }

      if (intent.requiresCanvasMutation) {
        const recovered = tryRecoverCanvasPlanFromLlmText(llmRes.rawText, replyField, intent, reqIds);
        if (recovered) {
          return { plan: recovered, modelUsed: `${llmRes.modelUsed} (Recovered)` };
        }
      }

      // LLM didn't request a chart, tool_plan, or valid diagram -> warn honestly if reply claims canvas creation
      const safeFallbackReply =
        intent.requiresCanvasMutation && didLlmHallucinateCanvasEdit(replyField)
          ? `⚠️ Model AI (${llmRes.modelUsed}) nie zwrócił poprawnych narzędzi płótna — nic nie pojawiło się na canvasie.\n\n${replyField}`
          : replyField;
      return {
        plan: emptySeedPlan,
        modelUsed: llmRes.modelUsed,
        conversationOnlyReply: safeFallbackReply,
      };
    } catch (err) {
      throw new Error(formatPuterError(err));
    }
  }

  // 5. Offline / unit-test deterministic compositional synthesis path (when requirePuterAi is false)
  const richPlan =
    synthesizeRichPlanFromIntent(intent, reqIds, context) ??
    synthesizeSpecializedDomainStructure(intent, reqIds);

  const blueprint =
    richPlan ??
    buildDeterministicBlueprint(
      intent.rawPrompt,
      intent.diagramType,
      intent.language,
      reqIds,
    );

  if (intent.styleHints.preferHtmlWidgets && !blueprint.nodes.some((n) => n.requiresCustomHtml)) {
    const uiCandidate =
      blueprint.nodes.find(
        (n) => n.domainKind === 'ui' || n.role === 'ui' || /kpi|chart|widget|dashboard|card|api/i.test(n.label),
      ) ?? blueprint.nodes[0];
    if (uiCandidate) {
      uiCandidate.requiresCustomHtml = true;
      uiCandidate.customWidgetType = 'kpi_card';
    }
  }

  const anchorExistingId =
    context.selectedIds[0] ??
    (intent.editScope === 'extend_existing'
      ? context.matchedExistingNodeIds?.[0] ??
        context.existingNodesSummary.filter((n) => n.type !== 'frame').slice(-1)[0]?.id
      : undefined);

  if (
    (intent.editScope === 'modify_selected' || intent.editScope === 'extend_existing') &&
    anchorExistingId &&
    blueprint.nodes.length > 0
  ) {
    const existingSummary = context.existingNodesSummary.find((n) => n.id === anchorExistingId);
    if (existingSummary && !blueprint.nodes.some((n) => n.existingElementId === anchorExistingId)) {
      blueprint.nodes.unshift({
        ref: 'anchor_existing',
        label: existingSummary.label,
        role: 'anchor',
        domainKind: 'existing',
        layerIndex: -1,
        orderInLayer: 0,
        preferredShapeId: existingSummary.shapeId,
        fallbackElementType: existingSummary.type,
        requirementIds: reqIds,
        existingElementId: anchorExistingId,
        operation: 'preserve',
      });
      const firstNew = blueprint.nodes.find((n) => n.operation === 'create');
      if (firstNew) {
        blueprint.edges.unshift({
          ref: 'e_anchor',
          fromRef: 'anchor_existing',
          toRef: firstNew.ref,
          label: intent.language === 'pl' ? 'Połączono' : 'Extends',
          elbowed: true,
          styleVariant: 'primary',
          requirementIds: reqIds,
        });
      }
    }
  }

  const generationOrder = [
    ...blueprint.sections.map((s) => `frame:${s.id}`),
    ...[...blueprint.nodes]
      .sort((a, b) => a.layerIndex - b.layerIndex || a.orderInLayer - b.orderInLayer)
      .map((n) => `node:${n.ref}`),
    ...blueprint.edges.map((e) => `edge:${e.ref}`),
  ];

  const requirementCoverage: Record<string, string[]> = {};
  for (const req of [...intent.explicitRequirements, ...intent.implicitRequirements]) {
    requirementCoverage[req.id] = blueprint.nodes.map((n) => n.ref);
  }

  let plan: ExecutionPlan = {
    planId: `plan_${Date.now().toString(36)}`,
    title: blueprint.title,
    summary: blueprint.summary,
    diagramType: intent.diagramType,
    layoutDirection: intent.layoutPreference,
    sections: blueprint.sections,
    nodes: blueprint.nodes,
    edges: blueprint.edges,
    generationOrder,
    requirementCoverage,
    expectedOutcomeDescription: intent.expectedOutcome,
    warnings: [],
  };

  let modelUsed = options.requirePuterAi
    ? options.modelId && options.modelId !== 'auto'
      ? options.modelId
      : 'Puter AI'
    : 'Deterministic Autonomous Planner';

  // 5. Online LLM synthesis + optional enterprise self-critique pass via Puter or Groq BYOK
  const hasProviderNow = isActiveAiProviderReady();
  const canTryLlm =
    !options.useOffline &&
    intent.requiresCanvasMutation &&
    intent.editScope !== 'summarize_canvas' &&
    !options.signal?.aborted &&
    (Boolean(options.requirePuterAi) || hasProviderNow);

  if (canTryLlm) {
    try {
      if (options.requirePuterAi && !hasProviderNow) {
        await ensureActiveAiProviderReady();
      }
      const topLimit = options.modelId?.startsWith('ollama:') ? 12 : 55;
      const topShapes = rankRelevantSmartShapesForPrompt(intent.rawPrompt, intent.diagramType, topLimit)
        .map((m) => `${m.id} (${m.title})`)
        .join(', ');

      const llmRes = await runLlmPlanGenerationWithSelfCritique({
        intent,
        context,
        topShapeDescriptions: topShapes,
        historyTurns: options.historyTurns,
        modelId: options.modelId,
        signal: options.signal,
      });

      if (llmRes.parsedJson && !options.signal?.aborted) {
        const refined = tryRefinePlanFromLlmJson(llmRes.parsedJson, plan, intent, context);
        if (refined !== plan) {
          plan = refined;
        }
        modelUsed = llmRes.critiqueApplied
          ? `${llmRes.modelUsed} + Self-Critique`
          : llmRes.modelUsed;
      } else if (options.requirePuterAi && llmRes.modelUsed) {
        modelUsed = llmRes.modelUsed;
      }
    } catch (err) {
      if (options.requirePuterAi) {
        throw new Error(formatPuterError(err));
      }
      // Seamless deterministic fallback only when Puter is optional (e.g. offline unit tests)
    }
  }

  return { plan, modelUsed };
}
