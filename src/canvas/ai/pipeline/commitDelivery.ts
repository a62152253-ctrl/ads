import type { CanvasEngine } from '../../core/CanvasEngine';
import type { FinalDeliveryResult } from './types';

/**
 * Commits a verified FinalDeliveryResult atomically into a live CanvasEngine
 * as a single Undo/Redo transaction.
 */
export function commitDeliveryResultToEngine(
  engine: CanvasEngine,
  delivery: FinalDeliveryResult,
): boolean {
  if (!delivery.success || !delivery.committedToVisibleCanvas || !delivery.finalElements) {
    return false;
  }
  const res = engine.commitAtomicScene({
    elements: delivery.finalElements,
    selectedIds: delivery.finalSelectedIds,
    camera: delivery.finalCamera,
    theme: delivery.finalTheme,
    activeTool: delivery.finalTool ?? 'select',
    label: `AI (${delivery.executedMode ?? 'deep'}): ${delivery.plan?.title ?? 'Generation'}`,
    source: 'ai',
    actorId: delivery.modelUsed,
  });
  return res.committed;
}
