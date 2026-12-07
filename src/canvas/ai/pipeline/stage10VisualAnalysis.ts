import { detectConnectorIntersections } from '../../connectors/ElbowRouting';
import { getGroupBounds } from '../../geometry/Bounds';
import { OffscreenVisualInspector } from '../staging/OffscreenInspector';
import type { InvisibleStagingCanvas } from '../staging/StagingCanvas';
import type { VisualInspectionReport } from './types';

/**
 * Stage 10 — Visual Analysis
 * Renders the isolated staging canvas offscreen and inspects actual rendered geometry,
 * text clipping, WCAG contrast, overlaps, connector crossings (both edge-node and edge-edge),
 * canvas aspect balance, alignment drift, and whitespace balance.
 */
export function runStage10VisualAnalysis(
  staging: InvisibleStagingCanvas,
  inspector: OffscreenVisualInspector,
  executionMode?: 'diagram' | 'chart' | 'tool_plan',
): VisualInspectionReport {
  const active = staging.getAllElements(false);
  const baseReport = inspector.inspect({
    elements: active,
    files: staging.getFiles(),
    theme: staging.getTheme(),
    targetGeneratedIds: staging.getGeneratedIds(),
    executionMode,
  });

  // Compute connector-to-connector crossings & overall scene aspect balance
  const crossings = detectConnectorIntersections(active);
  const genNodes = staging
    .getGeneratedElements()
    .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier');

  let canvasBalanceScore = 96;
  const bounds = getGroupBounds(genNodes);
  if (bounds && genNodes.length >= 3 && bounds.height > 0 && bounds.width > 0) {
    const ratio = bounds.width / bounds.height;
    if (ratio > 4.6 || ratio < 0.3) {
      canvasBalanceScore = 76;
    } else if (ratio > 3.6 || ratio < 0.45) {
      canvasBalanceScore = 88;
    }
  }

  const extraPenalty = crossings.length >= 2 ? Math.min(14, crossings.length * 4) : 0;
  const nextScore = Math.max(0, Math.min(100, baseReport.visualScore - extraPenalty));

  return {
    ...baseReport,
    visualScore: nextScore,
    passed: baseReport.passed && nextScore >= 72,
    metrics: {
      ...baseReport.metrics,
      edgeEdgeCrossingCount: crossings.length,
      canvasBalanceScore,
    },
  };
}
