import type { BaseElement, BoundingBox, ElementType } from '../core/types';
import { getGroupBounds } from '../geometry/Bounds';
import { getSmartBlockPayload } from '../smart/types';
import { hasCustomFrontendCode } from '../smart/codeBridge';
import {
  analyzeGraphTopology,
  evaluateDiagramQualityScorecard,
  type AestheticsScoreBreakdown,
  type TopologyAnalysis,
} from '../ai/pipeline/diagramEvaluators';
import { detectConnectorIntersections } from '../connectors/ElbowRouting';

export interface SceneTelemetrySnapshot {
  totalActive: number;
  selectedCount: number;
  deletedCount: number;
  lockedCount: number;
  hiddenCount: number;
  smartBlockCount: number;
  htmlWidgetCount: number;
  frameCount: number;
  connectorCount: number;
  crossingCount: number;
  byType: Partial<Record<ElementType, number>>;
  sceneBounds: BoundingBox | null;
  complexityTier: 'empty' | 'light' | 'medium' | 'dense' | 'large';
  topology: TopologyAnalysis;
  scorecard: AestheticsScoreBreakdown;
}

export function computeSceneTelemetry(
  elements: BaseElement[],
  selectedIds: string[] = [],
  canvasBg = '#ffffff',
): SceneTelemetrySnapshot {
  const active = elements.filter((e) => !e.isDeleted);
  const byType: Partial<Record<ElementType, number>> = {};
  let lockedCount = 0;
  let hiddenCount = 0;
  let smartBlockCount = 0;
  let htmlWidgetCount = 0;
  let frameCount = 0;
  let connectorCount = 0;

  for (const el of active) {
    byType[el.type] = (byType[el.type] ?? 0) + 1;
    if (el.locked) lockedCount++;
    if (el.layerHidden) hiddenCount++;
    if (getSmartBlockPayload(el)) smartBlockCount++;
    if (hasCustomFrontendCode(el)) htmlWidgetCount++;
    if (el.type === 'frame') frameCount++;
    if (el.type === 'arrow' || el.type === 'line' || el.type === 'bezier') connectorCount++;
  }

  const topology = analyzeGraphTopology(active);
  const scorecard = evaluateDiagramQualityScorecard(active, canvasBg);
  const crossings = detectConnectorIntersections(active);

  const count = active.length;
  const complexityTier: SceneTelemetrySnapshot['complexityTier'] =
    count === 0
      ? 'empty'
      : count <= 10
        ? 'light'
        : count <= 30
          ? 'medium'
          : count <= 80
            ? 'dense'
            : 'large';

  return {
    totalActive: count,
    selectedCount: selectedIds.length,
    deletedCount: elements.length - active.length,
    lockedCount,
    hiddenCount,
    smartBlockCount,
    htmlWidgetCount,
    frameCount,
    connectorCount,
    crossingCount: crossings.length,
    byType,
    sceneBounds: getGroupBounds(active),
    complexityTier,
    topology,
    scorecard,
  };
}

/**
 * Exports active canvas scene structure into clean, structured Markdown specification + Mermaid summary.
 */
export function exportSceneToMarkdownOutline(
  elements: BaseElement[],
  boardTitle = 'ExcaliCanvas Architecture Spec',
): string {
  const active = elements.filter((e) => !e.isDeleted);
  const frames = active.filter((e) => e.type === 'frame');
  const nodes = active.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const edges = active.filter((e) => e.type === 'arrow' || e.type === 'line');
  const byId = new Map(active.map((e) => [e.id, e]));

  const labelOf = (el: BaseElement): string => {
    const smart = getSmartBlockPayload(el);
    return String(smart?.props?.title ?? el.text ?? el.name ?? el.id).replace(/\n+/g, ' / ').trim();
  };

  const lines: string[] = [
    `# ${boardTitle}`,
    '',
    `- **Aktywnych elementów**: ${active.length} (${nodes.length} bloków, ${edges.length} połączeń, ${frames.length} ramek)`,
    '',
  ];

  if (frames.length > 0) {
    lines.push('## Sekcje (Frames)', '');
    for (const f of frames) {
      const children = nodes.filter((n) => n.frameId === f.id);
      lines.push(`### ${f.name || f.text || 'Sekcja'}`);
      if (children.length === 0) {
        lines.push('- *(pusta sekcja)*');
      } else {
        for (const c of children) {
          const smart = getSmartBlockPayload(c);
          const sub = smart?.props?.subtitle ? ` — ${String(smart.props.subtitle)}` : '';
          lines.push(`- **${labelOf(c)}**${sub} \`[${smart?.shapeId ?? c.type}]\``);
        }
      }
      lines.push('');
    }
  }

  const unframed = nodes.filter((n) => !n.frameId);
  if (unframed.length > 0) {
    lines.push('## Komponenty główne', '');
    for (const n of unframed) {
      const smart = getSmartBlockPayload(n);
      const sub = smart?.props?.subtitle ? ` — ${String(smart.props.subtitle)}` : '';
      lines.push(`- **${labelOf(n)}**${sub} \`[${smart?.shapeId ?? n.type}]\``);
    }
    lines.push('');
  }

  if (edges.length > 0) {
    lines.push('## Przepływy i zależności', '');
    for (const edge of edges) {
      const from = edge.startBinding?.elementId ? byId.get(edge.startBinding.elementId) : undefined;
      const to = edge.endBinding?.elementId ? byId.get(edge.endBinding.elementId) : undefined;
      if (!from || !to) continue;
      const arrowSym = edge.strokeStyle === 'dashed' ? '-.->' : '-->';
      const lbl = edge.text ? ` (${edge.text})` : '';
      lines.push(`- ${labelOf(from)} ${arrowSym} ${labelOf(to)}${lbl}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
