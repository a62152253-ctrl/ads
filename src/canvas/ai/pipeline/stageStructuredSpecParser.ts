import type { BaseElement } from '../../core/types';
import { importMermaidToElements } from '../../connectors/MermaidImporter';
import {
  importDockerComposeToElements,
  importSqlDdlToErdElements,
} from '../../persistence/ImportExportProEngine';
import {
  importGraphQlSchemaToElements,
  importOpenApiSpecToElements,
  importPrismaSchemaToErd,
} from '../../persistence/OpenApiAndGraphQlImporter';
import { getSmartBlockPayload } from '../../smart/types';
import type { SynthesizedPlanDraft } from './promptUnderstandingPro';
import type {
  ExecutionPlanEdge,
  ExecutionPlanNode,
  ExecutionPlanSection,
  IntentAnalysisResult,
} from './types';

function convertSceneElementsToPlanDraft(
  elements: BaseElement[],
  title: string,
  summary: string,
  intent: IntentAnalysisResult,
  reqIds: string[],
): SynthesizedPlanDraft | null {
  const active = elements.filter((e) => !e.isDeleted);
  const shapeNodes = active.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  if (shapeNodes.length === 0) return null;

  const edgesRaw = active.filter((e) => e.type === 'arrow' || e.type === 'line');
  const framesRaw = active.filter((e) => e.type === 'frame');

  // Sort nodes deterministically by primary axis then secondary axis
  const sortedShapes = [...shapeNodes].sort((a, b) =>
    intent.layoutPreference === 'TD' ? a.y - b.y || a.x - b.x : a.x - b.x || a.y - b.y,
  );

  const idToRef = new Map<string, string>();
  const layerByRef = new Map<string, number>();

  // Assign rough initial columns from coordinate clusters before Stage 06 DAG pass refines them
  const primaryCoords = sortedShapes.map((n) => (intent.layoutPreference === 'TD' ? n.y : n.x));
  const layerBuckets = new Map<number, number>();

  const nodes: ExecutionPlanNode[] = sortedShapes.slice(0, 20).map((el, idx) => {
    const ref = `spec_${idx + 1}`;
    idToRef.set(el.id, ref);
    const smart = getSmartBlockPayload(el);
    const label = smart
      ? String(smart.props.title ?? el.text ?? smart.shapeId)
      : (el.text || el.name || `Element ${idx + 1}`).split('\n')[0].trim();
    const subtitle = smart?.props?.subtitle
      ? String(smart.props.subtitle)
      : !smart && el.text?.includes('\n')
        ? el.text.split('\n').slice(1).join(' | ').slice(0, 120)
        : undefined;

    const pCoord = primaryCoords[idx];
    const approxLayer = Math.max(0, Math.round((pCoord - primaryCoords[0]) / 240));
    layerByRef.set(ref, approxLayer);
    const order = layerBuckets.get(approxLayer) ?? 0;
    layerBuckets.set(approxLayer, order + 1);

    return {
      ref,
      label: label || `Node ${idx + 1}`,
      subtitle,
      role: el.type === 'diamond' ? 'decision' : 'component',
      domainKind: smart?.shapeId.startsWith('erd.')
        ? 'erd_table'
        : smart?.shapeId.split('.')[0] ?? el.type,
      layerIndex: approxLayer,
      orderInLayer: order,
      sectionId: el.frameId ? `sec_${el.frameId}` : intent.styleHints.wrapInFrames !== false ? 'sec_spec' : undefined,
      preferredShapeId: smart?.shapeId,
      fallbackElementType: el.type === 'diamond' || el.type === 'ellipse' || el.type === 'note' ? el.type : 'rectangle',
      propsHint: smart ? { ...smart.props } : undefined,
      requirementIds: reqIds,
      operation: 'create',
    };
  });

  const edges: ExecutionPlanEdge[] = [];
  for (const ar of edgesRaw) {
    const fromId = ar.startBinding?.elementId;
    const toId = ar.endBinding?.elementId;
    if (!fromId || !toId) continue;
    const fromRef = idToRef.get(fromId);
    const toRef = idToRef.get(toId);
    if (!fromRef || !toRef || fromRef === toRef) continue;
    edges.push({
      ref: `e_spec_${edges.length + 1}`,
      fromRef,
      toRef,
      label: ar.text?.trim() || undefined,
      dashed: ar.strokeStyle === 'dashed',
      elbowed: ar.elbowed ?? true,
      styleVariant: ar.strokeStyle === 'dashed' ? 'async' : 'primary',
      requirementIds: reqIds,
    });
  }

  let sections: ExecutionPlanSection[] = [];
  if (intent.styleHints.wrapInFrames !== false) {
    if (framesRaw.length > 0) {
      sections = framesRaw.map((f, idx) => ({
        id: `sec_${f.id}`,
        title: f.name || f.text || title,
        role: 'container' as const,
        nodeRefs: nodes.filter((n) => n.sectionId === `sec_${f.id}`).map((n) => n.ref),
        order: idx,
      })).filter((s) => s.nodeRefs.length > 0);
    }
    if (sections.length === 0) {
      sections = [
        {
          id: 'sec_spec',
          title,
          role: 'container',
          nodeRefs: nodes.map((n) => n.ref),
          order: 0,
        },
      ];
      nodes.forEach((n) => {
        n.sectionId = 'sec_spec';
      });
    }
  }

  return { title, summary, sections, nodes, edges };
}

/**
 * Extracts and parses embedded structured specs from raw user prompts
 * (SQL DDL, Prisma schema, Mermaid diagram, GraphQL SDL, OpenAPI JSON, Docker Compose YAML)
 * directly into a full 16-Stage ExecutionPlan draft so Stage 04-16 inspect, style, route, and commit cleanly.
 */
export function parseInlineStructuredSpecToPlanDraft(
  intent: IntentAnalysisResult,
  reqIds: string[],
): SynthesizedPlanDraft | null {
  const raw = intent.rawPrompt.trim();
  const fenced = raw.match(/```(?:[a-z0-9_-]+)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : raw).trim();

  // 1. SQL DDL (`CREATE TABLE ...`)
  if (/\bCREATE\s+TABLE\b/i.test(body)) {
    const res = importSqlDdlToErdElements(body, 100, 100);
    if (!res.error && res.tableCount >= 1) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'Schemat Bazy Danych (SQL DDL)',
        `Parsed ${res.tableCount} SQL tables and ${res.relationCount} FK relationships through 16-stage validation.`,
        intent,
        reqIds,
      );
    }
  }

  // 2. Prisma (`model User { ... }`)
  if (/\bmodel\s+[A-Za-z0-9_]+\s*\{/i.test(body)) {
    const res = importPrismaSchemaToErd(body, 100, 100);
    if (!res.error && res.modelCount >= 1) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'Prisma Schema ERD',
        `Parsed ${res.modelCount} Prisma models into structured Smart ERD cards.`,
        intent,
        reqIds,
      );
    }
  }

  // 3. Mermaid (`flowchart`, `sequenceDiagram`, `erDiagram`, `gantt`, `pie`, `journey`)
  if (/^\s*(?:flowchart|graph|sequenceDiagram|erDiagram|stateDiagram|classDiagram|gantt|pie|journey)\b/im.test(body)) {
    const res = importMermaidToElements(body, 100, 100);
    if (!res.error && res.elements.length >= 2) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'Mermaid Architecture Diagram',
        `Parsed Mermaid definition (${res.elements.length} primitives) cleanly into native editable canvas elements.`,
        intent,
        reqIds,
      );
    }
  }

  // 4. GraphQL SDL
  if (/\btype\s+(?:Query|Mutation|[A-Z]\w*)\s*\{/i.test(body) && /\b(ID|String|Int|Boolean)\b/.test(body)) {
    const res = importGraphQlSchemaToElements(body, 100, 100);
    if (!res.error && res.typeCount >= 1) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'GraphQL Schema Graph',
        `Parsed ${res.typeCount} GraphQL object types and resolvers.`,
        intent,
        reqIds,
      );
    }
  }

  // 5. OpenAPI 3 JSON
  if (/"openapi"\s*:/i.test(body) && /"paths"\s*:/i.test(body)) {
    const res = importOpenApiSpecToElements(body, 100, 100);
    if (!res.error && res.endpointCount >= 1) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'OpenAPI v3 Endpoints',
        `Parsed ${res.endpointCount} REST endpoints connected to API Gateway.`,
        intent,
        reqIds,
      );
    }
  }

  // 6. Docker Compose YAML
  if (/^\s*services\s*:/im.test(body) && /\bimage\s*:/i.test(body)) {
    const res = importDockerComposeToElements(body, 100, 100);
    if (!res.error && res.serviceCount >= 1) {
      return convertSceneElementsToPlanDraft(
        res.elements,
        'Docker Compose Topology',
        `Parsed ${res.serviceCount} container services and dependencies.`,
        intent,
        reqIds,
      );
    }
  }

  return null;
}
