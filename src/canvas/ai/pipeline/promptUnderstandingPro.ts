import { getSmartShapeManifest } from '../../smart/coreRegistry';
import {
  inferSemanticRole,
  matchBestKnowledgeBlueprint,
  normalizeConnectorLabel,
  repairCommonLabelTypos,
} from './agentKnowledgeBase';
import type {
  CanvasContextAnalysis,
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
  IntentAnalysisResult,
} from './types';

export interface ExtractedNaturalRelationship {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
}

const TECHNICAL_ACRONYMS: Record<string, string> = {
  gw: 'API Gateway',
  db: 'Database',
  pg: 'PostgreSQL',
  k8s: 'Kubernetes Cluster',
  mq: 'Message Queue',
  dlq: 'Dead-Letter Queue',
  waf: 'WAF Firewall',
  idp: 'Identity Provider (OIDC)',
  iam: 'IAM Policy',
  cdn: 'Global CDN Edge',
  s3: 'Object Storage S3',
  redis: 'Redis Cache',
  kafka: 'Kafka Event Bus',
  mcp: 'MCP Tool Server',
  rag: 'RAG Retriever',
  vdb: 'Vector Database',
  llm: 'LLM Inference Router',
  otel: 'OpenTelemetry Collector',
  siem: 'SIEM Audit Engine',
  cdc: 'Debezium CDC Stream',
  dbt: 'dbt Transformation Layer',
};

export function expandEntityDisplayName(raw: string): string {
  const cleaned = repairCommonLabelTypos(raw.trim().replace(/^["'`]|["'`]$/g, ''));
  const lower = cleaned.toLowerCase();
  if (TECHNICAL_ACRONYMS[lower]) {
    return TECHNICAL_ACRONYMS[lower];
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Extracts explicit directed relationships from natural Polish/English prompts
 * (e.g., "Auth -> API -> Postgres", "Client sends request to Gateway").
 */
export function extractNaturalRelationships(prompt: string): ExtractedNaturalRelationship[] {
  const rels: ExtractedNaturalRelationship[] = [];
  const seen = new Set<string>();

  const pushUnique = (fromRaw: string, toRaw: string, label: string, dashed = false) => {
    const from = expandEntityDisplayName(fromRaw);
    const to = expandEntityDisplayName(toRaw);
    if (!from || !to || from === to || from.length > 42 || to.length > 42) return;
    const key = `${from.toLowerCase()}->${to.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    rels.push({
      from,
      to,
      label: normalizeConnectorLabel(label),
      dashed,
    });
  };

  const normalized = prompt.replace(/=>|──>|—>|⇒|→/g, '->').replace(/\.\.>|-.->|╌>/g, '-.->');
  const segments = normalized.split(/[;\n]+/);

  for (const seg of segments) {
    if (seg.includes('->')) {
      const parts = seg.split(/\s*(?:->|-\.->)\s*/);
      for (let i = 0; i < parts.length - 1; i++) {
        const rawLeft =
          i === 0
            ? parts[i].replace(/^(?:zaprojektuj|stw[oó]rz|utw[oó]rz|zbuduj|narysuj|create|design|build|draw)[^:]{0,52}:\s+/i, '')
            : parts[i];
        const left =
          rawLeft
            .replace(/^(?:from|od|przez|ze?)\s+/i, '')
            .split(',')
            .pop()
            ?.trim() ?? '';
        let right = parts[i + 1].trim();
        let edgeLbl = 'Flow';
        const bracketLbl = right.match(/^\|([^|]+)\|\s*(.+)$/);
        if (bracketLbl) {
          edgeLbl = bracketLbl[1];
          right = bracketLbl[2];
        }
        const colonSplit = right.split(',')[0].trim();
        if (left && colonSplit) {
          pushUnique(left, colonSplit, edgeLbl, seg.includes('-.->'));
        }
      }
    }

    const clauseRe =
      /\b([A-Z][\w\s-]{1,26}|[\w-]{2,18})\s+(?:wysyła|wysyla|przekazuje|zapisuje|łączy się z|laczy sie z|odpytuje|sends|routes|writes|publishes|streams|calls|queries|connects)\s+(?:do|to|with|into|w|na)?\s*([A-Z][\w\s-]{1,26}|[\w-]{2,18})/gi;
    let m: RegExpExecArray | null = null;
    while ((m = clauseRe.exec(seg)) !== null) {
      pushUnique(m[1], m[2], 'Flow', /async|event|publish|log/i.test(m[0]));
    }
  }

  return rels;
}

export interface SynthesizedPlanDraft {
  title: string;
  summary: string;
  sections: ExecutionPlanSection[];
  nodes: ExecutionPlanNode[];
  edges: ExecutionPlanEdge[];
}

function buildCompositionalLayeredGraph(
  entities: string[],
  intent: IntentAnalysisResult,
  reqIds: string[],
): SynthesizedPlanDraft {
  const uniqueNames: string[] = [];
  for (const raw of entities) {
    const exp = expandEntityDisplayName(raw);
    if (!uniqueNames.some((u) => u.toLowerCase() === exp.toLowerCase())) {
      uniqueNames.push(exp);
    }
  }

  // Augment with constraint-requested enterprise layers if omitted explicitly
  if (
    intent.architecturalConstraints?.includes('observability') &&
    !uniqueNames.some((n) => /otel|grafana|prometheus|monitoring|telemetr|audit/i.test(n))
  ) {
    uniqueNames.push('OpenTelemetry Collector');
  }
  if (
    intent.architecturalConstraints?.includes('zero_trust') &&
    !uniqueNames.some((n) => /auth|oidc|waf|firewall|vault|kms/i.test(n))
  ) {
    uniqueNames.push('Auth / OIDC');
  }

  const layerBuckets = new Map<number, ExecutionPlanNode[]>();
  const nodes: ExecutionPlanNode[] = [];

  uniqueNames.slice(0, 14).forEach((name, idx) => {
    const ref = `comp_${idx + 1}`;
    const semantic = inferSemanticRole(name);
    const preferredId =
      semantic.preferredShapeIds.find((id) => Boolean(getSmartShapeManifest(id))) ??
      'arch.microservice';
    const layerArr = layerBuckets.get(semantic.suggestedLayer) ?? [];

    const node: ExecutionPlanNode = {
      ref,
      label: name,
      subtitle: semantic.defaultProtocol
        ? `${semantic.defaultProtocol}${semantic.defaultPort ? ` :${semantic.defaultPort}` : ''}`
        : undefined,
      role: semantic.role,
      domainKind: preferredId.startsWith('erd.')
        ? 'erd_table'
        : preferredId.startsWith('sec.')
          ? 'security'
          : preferredId.split('.')[0] || 'arch',
      layerIndex: semantic.suggestedLayer,
      orderInLayer: layerArr.length,
      sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_main' : undefined,
      preferredShapeId: preferredId,
      fallbackElementType:
        intent.diagramType === 'sticky_notes'
          ? 'note'
          : preferredId.startsWith('flow.decision')
            ? 'diamond'
            : 'rectangle',
      propsHint: {
        title: name,
        ...(semantic.defaultProtocol ? { protocol: semantic.defaultProtocol } : {}),
      },
      requirementIds: reqIds,
      operation: 'create',
    };
    layerArr.push(node);
    layerBuckets.set(semantic.suggestedLayer, layerArr);
    nodes.push(node);
  });

  // Synthesize realistic edges between sorted adjacent layers
  const sortedLayerNums = Array.from(layerBuckets.keys()).sort((a, b) => a - b);
  const edges: ExecutionPlanEdge[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < sortedLayerNums.length - 1; i++) {
    const curNodes = layerBuckets.get(sortedLayerNums[i]) ?? [];
    const nxtNodes = layerBuckets.get(sortedLayerNums[i + 1]) ?? [];
    for (const src of curNodes) {
      // Connect each node cleanly to up to 2 primary targets in the next tier (prefer compute/hub connections)
      const targets = nxtNodes.length <= 2 ? nxtNodes : nxtNodes.slice(0, 2);
      for (const dst of targets) {
        const key = `${src.ref}->${dst.ref}`;
        if (seenPairs.has(key)) continue;
        seenPairs.add(key);
        const isAsync = /kafka|queue|event|worker|otel|grafana|audit|telemetry/i.test(dst.label);
        edges.push({
          ref: `e_${edges.length + 1}`,
          fromRef: src.ref,
          toRef: dst.ref,
          label: isAsync ? 'Async' : dst.domainKind === 'erd' || /sql|db|redis/i.test(dst.label) ? 'Query' : 'Flow',
          dashed: isAsync,
          elbowed: true,
          styleVariant: isAsync ? 'async' : 'primary',
          requirementIds: reqIds,
        });
      }
    }
  }

  // If nodes all landed in one layer, chain them sequentially
  if (edges.length === 0 && nodes.length >= 2) {
    for (let i = 0; i < nodes.length - 1; i++) {
      edges.push({
        ref: `e_${i + 1}`,
        fromRef: nodes[i].ref,
        toRef: nodes[i + 1].ref,
        label: 'Flow',
        dashed: false,
        elbowed: true,
        styleVariant: 'primary',
        requirementIds: reqIds,
      });
    }
  }

  const sections: ExecutionPlanSection[] =
    intent.styleHints.wrapInFrames !== false
      ? [
          {
            id: 'sec_main',
            title: intent.rawPrompt.slice(0, 48).trim() || 'Architektura Systemu',
            role: 'container',
            nodeRefs: nodes.map((n) => n.ref),
            order: 0,
          },
        ]
      : [];

  return {
    title: sections[0]?.title ?? 'Compositional Architecture',
    summary: `Synthesized ${nodes.length}-component layered architecture directly from user prompt entities.`,
    sections,
    nodes,
    edges,
  };
}

export function buildBoardSummaryNotesPlan(
  context: CanvasContextAnalysis,
  intent: IntentAnalysisResult,
  reqIds: string[],
): SynthesizedPlanDraft {
  const isPl = intent.language === 'pl';
  const nodeCount = context.existingNodesSummary.length;
  const connCount = context.existingConnections.length;
  const topLabels = context.existingLabels.slice(0, 6).join(', ') || (isPl ? 'brak etykiet' : 'no labels');
  const unframed = context.unframedNodeIds?.length ?? 0;

  const summaryItems = isPl
    ? [
        {
          title: 'Przegląd Elementów',
          subtitle: `Na tablicy: ${nodeCount} bloków, ${connCount} połączeń, ${context.existingFrames.length} ramek.\nGłówne: ${topLabels}`,
        },
        {
          title: 'Analiza Struktury',
          subtitle:
            connCount === 0 && nodeCount > 1
              ? 'Wykryto luźne komponenty bez łączących strzałek — warto spiąć przepływ.'
              : unframed > 2
                ? `${unframed} elementów poza ramkami sekcji — warto pogrupować.`
                : 'Dobra spójność połączeń między modułami.',
        },
        {
          title: 'Kolejne Kroki',
          subtitle:
            '1) Zweryfikuj kontrakty API i warstwę bezpieczeństwa\n2) Dodaj monitoring / alerty OTel\n3) Uporządkuj układ jednym kliknięciem.',
        },
      ]
    : [
        {
          title: 'Board Overview',
          subtitle: `${nodeCount} blocks, ${connCount} connectors, ${context.existingFrames.length} frames.\nKey: ${topLabels}`,
        },
        {
          title: 'Structural Gaps',
          subtitle:
            connCount === 0 && nodeCount > 1
              ? 'Unconnected components detected — link flows cleanly.'
              : `${unframed} unframed items — consider section framing.`,
        },
        {
          title: 'Recommended Actions',
          subtitle: '1) Verify Auth/Security boundaries\n2) Attach observability & error recovery\n3) Run global alignment pass.',
        },
      ];

  const nodes: ExecutionPlanNode[] = summaryItems.map((item, i) => ({
    ref: `sum_note_${i + 1}`,
    label: item.title,
    subtitle: item.subtitle,
    role: 'summary_note',
    domainKind: 'sticky_note',
    layerIndex: 0,
    orderInLayer: i,
    sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_summary' : undefined,
    fallbackElementType: 'note',
    requirementIds: reqIds,
    operation: 'create',
  }));

  const sections: ExecutionPlanSection[] =
    intent.styleHints.wrapInFrames !== false
      ? [
          {
            id: 'sec_summary',
            title: isPl ? 'Podsumowanie Tablicy AI' : 'AI Board Summary',
            role: 'container',
            nodeRefs: nodes.map((n) => n.ref),
            order: 0,
          },
        ]
      : [];

  return {
    title: sections[0]?.title ?? 'Board Summary',
    summary: isPl
      ? `Synteza analizy ${nodeCount} elementów tablicy w formie notatek.`
      : `Analytical summary of ${nodeCount} canvas elements.`,
    sections,
    nodes,
    edges: [],
  };
}

/**
 * Synthesizes a high-quality layered ExecutionPlan combining explicit arrow flows,
 * numbered/bulleted steps, multi-entity compositional synthesis, OR Knowledge Blueprints.
 */
export function synthesizeRichPlanFromIntent(
  intent: IntentAnalysisResult,
  reqIds: string[],
  context?: CanvasContextAnalysis,
): SynthesizedPlanDraft | null {
  if (intent.editScope === 'summarize_canvas' && context && context.existingNodesSummary.length > 0) {
    return buildBoardSummaryNotesPlan(context, intent, reqIds);
  }

  const customRels = extractNaturalRelationships(intent.rawPrompt);

  if (customRels.length >= 2) {
    const entityOrder: string[] = [];
    const ensureEntity = (name: string) => {
      if (!entityOrder.some((u) => u.toLowerCase() === name.toLowerCase())) {
        entityOrder.push(name);
      }
    };
    for (const r of customRels) {
      ensureEntity(r.from);
      ensureEntity(r.to);
    }
    for (const ent of intent.requestedEntities) {
      const disp = expandEntityDisplayName(ent);
      if (disp.length >= 2 && entityOrder.length < 14) ensureEntity(disp);
    }

    const refByName = new Map<string, string>();
    const layerBuckets = new Map<number, number>();
    const nodes: ExecutionPlanNode[] = [];

    entityOrder.forEach((name, idx) => {
      const ref = `n_${idx + 1}`;
      refByName.set(name.toLowerCase(), ref);
      const semantic = inferSemanticRole(name);
      const preferredId =
        semantic.preferredShapeIds.find((id) => Boolean(getSmartShapeManifest(id))) ??
        'arch.microservice';
      const countInLayer = layerBuckets.get(semantic.suggestedLayer) ?? 0;
      layerBuckets.set(semantic.suggestedLayer, countInLayer + 1);

      nodes.push({
        ref,
        label: name,
        subtitle: semantic.defaultProtocol
          ? `${semantic.defaultProtocol}${semantic.defaultPort ? ` :${semantic.defaultPort}` : ''}`
          : undefined,
        role: semantic.role,
        domainKind: preferredId.split('.')[0] || 'arch',
        layerIndex: semantic.suggestedLayer,
        orderInLayer: countInLayer,
        sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_all' : undefined,
        preferredShapeId: preferredId,
        fallbackElementType: preferredId.startsWith('flow.decision') ? 'diamond' : 'rectangle',
        propsHint: {
          title: name,
          ...(semantic.defaultProtocol ? { protocol: semantic.defaultProtocol } : {}),
        },
        requirementIds: reqIds,
        operation: 'create',
      });
    });

    const edges: ExecutionPlanEdge[] = customRels.map((r, idx) => ({
      ref: `e_${idx + 1}`,
      fromRef: refByName.get(r.from.toLowerCase())!,
      toRef: refByName.get(r.to.toLowerCase())!,
      label: r.label,
      dashed: r.dashed,
      elbowed: true,
      styleVariant: r.dashed ? 'async' : 'primary',
      requirementIds: reqIds,
    }));

    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [
            {
              id: 'sec_all',
              title: intent.rawPrompt.slice(0, 48).trim() || 'Architektura AI',
              role: 'container',
              nodeRefs: nodes.map((n) => n.ref),
              order: 0,
            },
          ]
        : [];

    return {
      title: sections[0]?.title ?? 'Bespoke System Diagram',
      summary: `Custom multi-layer architecture generated directly from ${nodes.length} extracted entities and ${edges.length} directed flows.`,
      sections,
      nodes,
      edges,
    };
  }

  // Synthesize numbered or bulleted workflow steps when explicit list provided
  if (intent.detectedListSteps && intent.detectedListSteps.length >= 2) {
    const steps = intent.detectedListSteps;
    const isNotes = intent.diagramType === 'sticky_notes' || intent.diagramType === 'kanban';
    const nodes: ExecutionPlanNode[] = steps.map((step, i) => {
      const sem = inferSemanticRole(step);
      const preferredId = isNotes
        ? undefined
        : sem.preferredShapeIds.find((id) => Boolean(getSmartShapeManifest(id))) ??
          (i === 0 ? 'flow.start' : i === steps.length - 1 ? 'flow.end' : 'flow.process');
      return {
        ref: `step_${i + 1}`,
        label: step.slice(0, 46),
        subtitle: step.length > 46 ? step.slice(46, 120) : undefined,
        role: isNotes ? 'note' : sem.role,
        domainKind: isNotes ? 'sticky_note' : preferredId?.split('.')[0] ?? 'flow',
        layerIndex: i,
        orderInLayer: 0,
        sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_steps' : undefined,
        preferredShapeId: preferredId,
        fallbackElementType: isNotes ? 'note' : 'rectangle',
        requirementIds: reqIds,
        operation: 'create',
      };
    });

    const edges: ExecutionPlanEdge[] = isNotes
      ? []
      : nodes.slice(0, -1).map((n, i) => ({
          ref: `e_step_${i + 1}`,
          fromRef: n.ref,
          toRef: nodes[i + 1].ref,
          label: `Step ${i + 1}`,
          elbowed: true,
          styleVariant: 'primary',
          requirementIds: reqIds,
        }));

    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [
            {
              id: 'sec_steps',
              title: intent.rawPrompt.split('\n')[0].slice(0, 44) || 'Workflow Plan',
              role: 'container',
              nodeRefs: nodes.map((n) => n.ref),
              order: 0,
            },
          ]
        : [];

    return {
      title: sections[0]?.title ?? 'Structured Step Sequence',
      summary: `Synthesized ${nodes.length} steps from prompt list.`,
      sections,
      nodes,
      edges,
    };
  }

  // Knowledge Blueprint match first when domain matches well AND prompt doesn't introduce 4+ unrelated custom entities
  const kb = matchBestKnowledgeBlueprint(intent.rawPrompt);
  if (kb && intent.requestedEntities.length < 4) {
    const layerCounters = new Map<number, number>();
    const nodes: ExecutionPlanNode[] = kb.nodes.map((kn) => {
      const manifest = getSmartShapeManifest(kn.shapeId);
      const validShapeId = manifest ? kn.shapeId : 'arch.microservice';
      const order = layerCounters.get(kn.layer) ?? 0;
      layerCounters.set(kn.layer, order + 1);

      return {
        ref: kn.ref,
        label: kn.title,
        subtitle: kn.subtitle,
        role: kn.role,
        domainKind: validShapeId.split('.')[0] || 'arch',
        layerIndex: kn.layer,
        orderInLayer: order,
        sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_kb' : undefined,
        preferredShapeId: validShapeId,
        fallbackElementType: validShapeId === 'flow.decision' ? 'diamond' : 'rectangle',
        propsHint: {
          title: kn.title,
          ...(kn.subtitle ? { subtitle: kn.subtitle } : {}),
          ...(kn.protocol ? { protocol: kn.protocol } : {}),
          ...(kn.port ? { port: kn.port } : {}),
          ...(kn.props ?? {}),
        },
        requirementIds: reqIds,
        operation: 'create',
      };
    });

    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [
            {
              id: 'sec_kb',
              title: kb.title,
              role: 'container',
              nodeRefs: nodes.map((n) => n.ref),
              order: 0,
            },
          ]
        : [];

    const edges: ExecutionPlanEdge[] = kb.edges.map((ke, idx) => ({
      ref: `e_${idx + 1}`,
      fromRef: ke.from,
      toRef: ke.to,
      label: normalizeConnectorLabel(ke.label),
      dashed: Boolean(ke.dashed),
      elbowed: true,
      styleVariant: ke.dashed ? 'async' : 'primary',
      requirementIds: reqIds,
    }));

    return {
      title: kb.title,
      summary: kb.summary,
      sections,
      nodes,
      edges,
    };
  }

  // Natural prose compositional synthesis whenever prompt names >= 3 real entities
  if (intent.requestedEntities.length >= 3) {
    return buildCompositionalLayeredGraph(intent.requestedEntities, intent, reqIds);
  }

  // Even with strong KB match for 4+ requested entities, blend missing requested entities into KB or build compositional
  if (kb) {
    const layerCounters = new Map<number, number>();
    const nodes: ExecutionPlanNode[] = kb.nodes.map((kn) => {
      const manifest = getSmartShapeManifest(kn.shapeId);
      const validShapeId = manifest ? kn.shapeId : 'arch.microservice';
      const order = layerCounters.get(kn.layer) ?? 0;
      layerCounters.set(kn.layer, order + 1);
      return {
        ref: kn.ref,
        label: kn.title,
        subtitle: kn.subtitle,
        role: kn.role,
        domainKind: validShapeId.split('.')[0] || 'arch',
        layerIndex: kn.layer,
        orderInLayer: order,
        sectionId: intent.styleHints.wrapInFrames !== false ? 'sec_kb' : undefined,
        preferredShapeId: validShapeId,
        fallbackElementType: validShapeId === 'flow.decision' ? 'diamond' : 'rectangle',
        propsHint: {
          title: kn.title,
          ...(kn.subtitle ? { subtitle: kn.subtitle } : {}),
          ...(kn.protocol ? { protocol: kn.protocol } : {}),
          ...(kn.port ? { port: kn.port } : {}),
          ...(kn.props ?? {}),
        },
        requirementIds: reqIds,
        operation: 'create',
      };
    });
    const edges: ExecutionPlanEdge[] = kb.edges.map((ke, idx) => ({
      ref: `e_${idx + 1}`,
      fromRef: ke.from,
      toRef: ke.to,
      label: normalizeConnectorLabel(ke.label),
      dashed: Boolean(ke.dashed),
      elbowed: true,
      styleVariant: ke.dashed ? 'async' : 'primary',
      requirementIds: reqIds,
    }));
    const sections: ExecutionPlanSection[] =
      intent.styleHints.wrapInFrames !== false
        ? [{ id: 'sec_kb', title: kb.title, role: 'container', nodeRefs: nodes.map((n) => n.ref), order: 0 }]
        : [];
    return { title: kb.title, summary: kb.summary, sections, nodes, edges };
  }

  return null;
}
