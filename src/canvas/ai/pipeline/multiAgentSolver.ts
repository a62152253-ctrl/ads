import { autoLayoutElements, type AutoLayoutDirection } from '../../connectors/AutoLayoutEngine';
import { detectConnectorIntersections, routeMultiChannelConnectors } from '../../connectors/ElbowRouting';
import type { BaseElement } from '../../core/types';
import { evaluateDiagramQualityScorecard } from './diagramEvaluators';
import { autoHealCanvasScene } from '../../tools/AdvancedCanvasTools';

export interface CandidateEvaluation {
  direction: AutoLayoutDirection;
  crossingCount: number;
  score: number;
  aspectRatioPenalty: number;
  elements: BaseElement[];
}

/**
 * Evaluates multiple layout candidates completely offscreen in staging memory
 * and selects the composition with lowest edge crossings, zero overlaps, and best visual balance.
 */
export function selectOptimalStagingLayoutCandidate(
  elements: BaseElement[],
  generatedNodeIds: string[],
  candidateDirections: AutoLayoutDirection[] = ['LR', 'TD'],
  canvasBg = '#ffffff',
): CandidateEvaluation {
  const candidates: CandidateEvaluation[] = [];

  for (const dir of candidateDirections) {
    let arranged = autoLayoutElements(elements, generatedNodeIds, {
      direction: dir,
      gapX: 84,
      gapY: 68,
      resizeFrames: true,
    });
    arranged = routeMultiChannelConnectors(arranged, 14);
    const healed = autoHealCanvasScene(arranged, generatedNodeIds);
    const crossings = detectConnectorIntersections(healed.elements);
    const scorecard = evaluateDiagramQualityScorecard(healed.elements, canvasBg);

    // Measure framing aspect ratio optimality (slightly wide 16:9 / 16:10 ideal)
    const nodes = healed.elements.filter(
      (e) => !e.isDeleted && e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line',
    );
    let aspectRatioPenalty = 0;
    if (nodes.length >= 2) {
      const minX = Math.min(...nodes.map((n) => n.x));
      const maxX = Math.max(...nodes.map((n) => n.x + n.width));
      const minY = Math.min(...nodes.map((n) => n.y));
      const maxY = Math.max(...nodes.map((n) => n.y + n.height));
      const w = Math.max(1, maxX - minX);
      const h = Math.max(1, maxY - minY);
      const ratio = w / h;
      if (ratio > 4.2 || ratio < 0.35) {
        aspectRatioPenalty = 12;
      }
    }

    const combined = scorecard.overall - crossings.length * 7 - aspectRatioPenalty;
    candidates.push({
      direction: dir,
      crossingCount: crossings.length,
      score: combined,
      aspectRatioPenalty,
      elements: healed.elements,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}
