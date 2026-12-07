import type { BaseElement, BoundingBox } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';

export interface RecordedMacroStep {
  action: 'style_connectors_elbow' | 'style_connectors_curved' | 'radial_duplicate' | 'staircase_duplicate' | 'normalize_roundness';
  timestamp: number;
  params?: Record<string, unknown>;
}

/**
 * Generates radial satellite duplicates of a template selection around a shared circle.
 */
export function createRadialDuplicatePattern(
  elements: BaseElement[],
  targetIds: string[],
  copies = 6,
  radius = 240,
): { elements: BaseElement[]; createdIds: string[] } {
  const idSet = new Set(targetIds);
  const targets = elements.filter((e) => !e.isDeleted && idSet.has(e.id) && e.type !== 'frame');
  if (targets.length === 0 || copies < 2) {
    return { elements, createdIds: [] };
  }

  const bounds: BoundingBox | null = getGroupBounds(targets);
  if (!bounds) return { elements, createdIds: [] };

  const created: BaseElement[] = [];
  for (let i = 1; i < copies; i++) {
    const angle = (2 * Math.PI * i) / copies;
    const dx = Math.round(Math.cos(angle) * radius - radius);
    const dy = Math.round(Math.sin(angle) * radius);
    created.push(...cloneElementsWithNewIds(targets, dx, dy).clones);
  }

  return {
    elements: [...elements, ...created],
    createdIds: created.map((c) => c.id),
  };
}

/**
 * Generates staircase/stepped duplicates shifting diagonally per step.
 */
export function createStaircaseDuplicatePattern(
  elements: BaseElement[],
  targetIds: string[],
  steps = 4,
  stepX = 64,
  stepY = 56,
): { elements: BaseElement[]; createdIds: string[] } {
  const idSet = new Set(targetIds);
  const targets = elements.filter((e) => !e.isDeleted && idSet.has(e.id));
  if (targets.length === 0 || steps < 2) return { elements, createdIds: [] };

  const created: BaseElement[] = [];
  for (let i = 1; i < steps; i++) {
    created.push(...cloneElementsWithNewIds(targets, stepX * i, stepY * i).clones);
  }

  return {
    elements: [...elements, ...created],
    createdIds: created.map((c) => c.id),
  };
}

/**
 * Converts all targeted connectors cleanly to orthogonal elbowed mode OR curved/straight mode.
 */
export function styleConnectorsRoutingMode(
  elements: BaseElement[],
  targetIds: string[],
  mode: 'elbowed' | 'straight',
): BaseElement[] {
  const set = targetIds.length > 0 ? new Set(targetIds) : null;
  return elements.map((el) => {
    if (el.isDeleted || el.locked) return el;
    if (set && !set.has(el.id)) return el;
    if (el.type !== 'arrow' && el.type !== 'line') return el;
    return bumpElementVersion({
      ...el,
      elbowed: mode === 'elbowed',
    });
  });
}

export function normalizeCornersRoundness(
  elements: BaseElement[],
  targetIds: string[],
  rounded: boolean,
): BaseElement[] {
  const set = targetIds.length > 0 ? new Set(targetIds) : null;
  return elements.map((el) => {
    if (el.isDeleted || el.locked || el.type === 'frame' || el.type === 'arrow' || el.type === 'line') {
      return el;
    }
    if (set && !set.has(el.id)) return el;
    return bumpElementVersion({ ...el, roundness: rounded });
  });
}

export class MacroActionRecorder {
  private steps: RecordedMacroStep[] = [];
  private recording = false;

  public start(): void {
    this.steps = [];
    this.recording = true;
  }

  public stop(): RecordedMacroStep[] {
    this.recording = false;
    return [...this.steps];
  }

  public isRecording(): boolean {
    return this.recording;
  }

  public recordStep(step: RecordedMacroStep): void {
    if (!this.recording) return;
    this.steps.push(step);
  }

  public getSteps(): RecordedMacroStep[] {
    return [...this.steps];
  }
}
