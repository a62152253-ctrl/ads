import { autoSnapDanglingEndpoints, createEndBinding } from '../connectors/ArrowBinding';
import { autoLayoutElements, resolveElementOverlaps } from '../connectors/AutoLayoutEngine';
import { auditAndRepairConnectorHealth, validateAndRepairBindings } from '../connectors/BindingValidator';
import { routeMultiChannelConnectors, routeObstacleAvoidingElbow } from '../connectors/ElbowRouting';
import type { BaseElement } from '../core/types';
import { bumpElementVersion } from '../elements/BaseElement';
import { createElement } from '../elements/ElementFactory';
import { createLinearElement } from '../elements/LinearElement';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { createSmartElement, getSmartBlockPayload } from '../smart/coreRegistry';
import { computeContrastRatio, parseCssColor } from '../ai/staging/OffscreenInspector';

export interface AutoHealSummary {
  elements: BaseElement[];
  repairedBindings: number;
  resolvedOverlaps: boolean;
  fixedContrastCount: number;
  reroutedMultiChannel: boolean;
  reportLines: string[];
}

/**
 * Spawns a connected child or sibling node from any selected node (ideal for Mindmaps & rapid flowcharts).
 */
export function spawnMindmapBranch(
  elements: BaseElement[],
  parentId: string,
  relation: 'child' | 'sibling' = 'child',
  label?: string,
): { elements: BaseElement[]; newElementId: string | null } {
  const active = elements.filter((e) => !e.isDeleted);
  let anchorEl = active.find((e) => e.id === parentId);
  if (!anchorEl) return { elements, newElementId: null };

  if (relation === 'sibling') {
    const incomingArrow = active.find(
      (e) => e.type === 'arrow' && e.endBinding?.elementId === parentId && e.startBinding?.elementId,
    );
    if (incomingArrow?.startBinding?.elementId) {
      const parentOfParent = active.find((e) => e.id === incomingArrow.startBinding!.elementId);
      if (parentOfParent) {
        anchorEl = parentOfParent;
      }
    }
  }

  const existingOutArrows = active.filter(
    (e) => e.type === 'arrow' && e.startBinding?.elementId === anchorEl!.id,
  );
  const siblingIndex = existingOutArrows.length;
  const anchorBox = getElementBounds(anchorEl);
  const dx = 248;
  const verticalStep = 98;
  const staggerOffset =
    siblingIndex === 0
      ? 0
      : (siblingIndex % 2 === 1 ? 1 : -1) * Math.ceil(siblingIndex / 2) * verticalStep;

  const targetX = Math.round(anchorBox.x + anchorBox.width + dx);
  const targetY = Math.round(anchorBox.y + staggerOffset);

  const branchColors = [
    { stroke: '#0284c7', bg: '#e0f2fe' },
    { stroke: '#15803d', bg: '#dcfce7' },
    { stroke: '#7c3aed', bg: '#f3e8ff' },
    { stroke: '#d97706', bg: '#fef3c7' },
    { stroke: '#e11d48', bg: '#ffe4e6' },
  ];
  const palette = branchColors[siblingIndex % branchColors.length];

  const parentSmart = getSmartBlockPayload(anchorEl);
  const newNode = parentSmart
    ? createSmartElement('flow.process', targetX, targetY, {
        title: label?.trim() || `Gałąź ${siblingIndex + 1}`,
        subtitle: 'Podtemat / moduł',
      })
    : createElement({
        type: 'rectangle',
        x: targetX,
        y: targetY,
        width: Math.max(176, Math.min(240, anchorEl.width)),
        height: Math.max(64, Math.min(96, anchorEl.height)),
        roundness: true,
        strokeColor: palette.stroke,
        backgroundColor: palette.bg,
        fillStyle: 'solid',
        text: label?.trim() || `Węzeł ${siblingIndex + 1}`,
        frameId: anchorEl.frameId ?? null,
      });

  if (parentSmart && anchorEl.frameId) {
    newNode.frameId = anchorEl.frameId;
  }

  const startPt = {
    x: anchorBox.x + anchorBox.width,
    y: anchorBox.y + anchorBox.height / 2,
  };
  const endPt = {
    x: newNode.x,
    y: newNode.y + newNode.height / 2,
  };
  const worldPts = routeObstacleAvoidingElbow(startPt, endPt, anchorEl, newNode, active);
  const origin = worldPts[0] ?? startPt;
  const arrow = createLinearElement('arrow', origin, {
    strokeColor: palette.stroke,
    strokeWidth: 2,
    endArrowhead: 'arrow',
    elbowed: true,
  });
  arrow.points = worldPts.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
  arrow.width = (worldPts[worldPts.length - 1]?.x ?? endPt.x) - origin.x;
  arrow.height = (worldPts[worldPts.length - 1]?.y ?? endPt.y) - origin.y;
  arrow.startBinding = createEndBinding(anchorEl, startPt, active);
  arrow.endBinding = createEndBinding(newNode, endPt, active);
  arrow.frameId = anchorEl.frameId ?? null;

  const updated = validateAndRepairBindings([...elements, newNode, arrow]);
  const nonOverlapping = resolveElementOverlaps(updated, [newNode.id], 24);
  return { elements: nonOverlapping, newElementId: newNode.id };
}

/**
 * Generates a structured Kanban board with named columns and starter task cards.
 */
export function createKanbanBoardScaffold(
  originX: number,
  originY: number,
  boardTitle = 'Sprint Board',
  columns: string[] = ['Backlog', 'W trakcie', 'Code Review', 'Gotowe'],
): BaseElement[] {
  const colW = 248;
  const colGap = 24;
  const boardPad = 24;
  const totalW = columns.length * colW + (columns.length - 1) * colGap + boardPad * 2;
  const boardH = 470;

  const boardFrame = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: totalW,
    height: boardH,
    name: boardTitle,
    strokeColor: '#4f46e5',
    backgroundColor: 'rgba(79, 70, 229, 0.04)',
  });

  const result: BaseElement[] = [boardFrame];
  const colColors = [
    { stroke: '#64748b', bg: '#f1f5f9' },
    { stroke: '#0284c7', bg: '#e0f2fe' },
    { stroke: '#7c3aed', bg: '#f3e8ff' },
    { stroke: '#15803d', bg: '#dcfce7' },
  ];

  columns.forEach((colName, cIdx) => {
    const cx = originX + boardPad + cIdx * (colW + colGap);
    const cy = originY + 52;
    const pal = colColors[cIdx % colColors.length];

    result.push(
      createElement({
        type: 'rectangle',
        x: cx,
        y: cy,
        width: colW,
        height: 44,
        roundness: true,
        strokeColor: pal.stroke,
        backgroundColor: pal.bg,
        fillStyle: 'solid',
        text: `${colName} (2)`,
        frameId: boardFrame.id,
      }),
    );

    for (let r = 0; r < 2; r++) {
      result.push(
        createSmartElement('flow.process', cx, cy + 64 + r * 124, {
          title: `${colName} — Zadanie ${r + 1}`,
          subtitle: r === 0 ? 'Priorytet P1 · Do realizacji' : 'Zależność modułu core',
        }),
      );
      result[result.length - 1].width = colW;
      result[result.length - 1].height = 104;
      result[result.length - 1].frameId = boardFrame.id;
    }
  });

  return result;
}

/**
 * Generates multi-slide presentation frames (16:9, 4:3, A4, or Mobile) in horizontal sequence.
 */
export function createPresentationSlideDeck(
  originX: number,
  originY: number,
  slideTitles: string[] = ['1. Przegląd Systemu', '2. Architektura Danych', '3. Bezpieczeństwo & SLA'],
  preset: '16:9' | '4:3' | 'a4' | 'mobile' = '16:9',
): BaseElement[] {
  const dims =
    preset === '4:3'
      ? { w: 1024, h: 768 }
      : preset === 'a4'
        ? { w: 794, h: 1123 }
        : preset === 'mobile'
          ? { w: 390, h: 844 }
          : { w: 1280, h: 720 };
  const gap = 84;
  const elements: BaseElement[] = [];

  slideTitles.forEach((title, idx) => {
    const sx = originX + idx * (dims.w + gap);
    const frame = createElement({
      type: 'frame',
      x: sx,
      y: originY,
      width: dims.w,
      height: dims.h,
      name: title,
      strokeColor: '#4338ca',
      backgroundColor: 'rgba(67, 56, 202, 0.03)',
    });
    elements.push(frame);
    elements.push(
      createElement({
        type: 'text',
        x: sx + 36,
        y: originY + 28,
        text: title,
        fontSize: 24,
        strokeColor: '#0f172a',
        frameId: frame.id,
      }),
    );
  });

  return elements;
}

/**
 * One-click scene quality repair: fixes dangling arrow bindings, resolves collisions, separates parallel edges, and improves low-contrast text.
 */
export function autoHealCanvasScene(
  elements: BaseElement[],
  targetIds?: string[],
): AutoHealSummary {
  const reportLines: string[] = [];

  const audit = auditAndRepairConnectorHealth(elements);
  let next = autoSnapDanglingEndpoints(audit.elements, 44);
  if (audit.repairedCount > 0 || audit.danglingIds.length > 0) {
    reportLines.push(
      `Naprawiono ${audit.repairedCount} referencji wiązań; sprawdzono ${audit.danglingIds.length} luźnych strzałek.`,
    );
  }

  const beforeBounds = JSON.stringify(
    next.filter((e) => !e.isDeleted && e.type !== 'frame').map((e) => [e.id, e.x, e.y]),
  );
  next = resolveElementOverlaps(next, targetIds, 28);
  const afterBounds = JSON.stringify(
    next.filter((e) => !e.isDeleted && e.type !== 'frame').map((e) => [e.id, e.x, e.y]),
  );
  const resolvedOverlaps = beforeBounds !== afterBounds;
  if (resolvedOverlaps) {
    reportLines.push('Rozdzielono kolidujące elementy z zachowaniem minimalnego odstępu 28px.');
  }

  // Separate parallel stacked elbow connectors
  next = routeMultiChannelConnectors(next, 14);
  reportLines.push('Rozdzielono równoległe kanały przewodów ortogonalnych.');

  // Repair severe low-contrast labels on solid backgrounds
  let fixedContrastCount = 0;
  next = next.map((el) => {
    if (el.isDeleted || el.locked || el.type === 'frame' || el.type === 'arrow' || el.type === 'line') {
      return el;
    }
    if (!el.backgroundColor || el.backgroundColor === 'transparent') return el;
    const bg = parseCssColor(el.backgroundColor);
    const fg = parseCssColor(el.strokeColor);
    if (!bg || !fg || bg.a < 0.25) return el;
    const luma = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b;
    const inferredTheme = luma > 140 ? 'light' : 'dark';
    const ratio = computeContrastRatio(el.strokeColor || '#0f172a', el.backgroundColor, inferredTheme);
    if (ratio < 3.6) {
      const accessibleStroke = luma > 140 ? '#0f172a' : '#f8fafc';
      fixedContrastCount++;
      return bumpElementVersion({ ...el, strokeColor: accessibleStroke });
    }
    return el;
  });

  if (fixedContrastCount > 0) {
    reportLines.push(`Skorygowano kontrast kolorów dla ${fixedContrastCount} elementów (WCAG AA).`);
  }

  // Re-tighten non-empty frames cleanly around updated children
  next = next.map((el) => {
    if (el.isDeleted || el.type !== 'frame' || el.locked) return el;
    const kids = next.filter((c) => !c.isDeleted && c.frameId === el.id && c.type !== 'frame');
    if (kids.length === 0) return el;
    const box = getGroupBounds(kids);
    if (!box) return el;
    const pad = 28;
    const needsExpand =
      box.x < el.x + 12 ||
      box.y < el.y + 32 ||
      box.x + box.width > el.x + el.width - 12 ||
      box.y + box.height > el.y + el.height - 12;
    if (!needsExpand) return el;
    return bumpElementVersion({
      ...el,
      x: Math.min(el.x, Math.round(box.x - pad)),
      y: Math.min(el.y, Math.round(box.y - 48)),
      width: Math.max(el.width, Math.round(box.width + pad * 2)),
      height: Math.max(el.height, Math.round(box.height + pad + 48)),
    });
  });

  if (reportLines.length === 0) {
    reportLines.push('Scena jest spójna strukturalnie i wizualnie.');
  }

  return {
    elements: next,
    repairedBindings: audit.repairedCount,
    resolvedOverlaps,
    fixedContrastCount,
    reroutedMultiChannel: true,
    reportLines,
  };
}

/**
 * Generates an aligned architecture grid from structured rows & columns (table/matrix alternative).
 */
export function buildArchitectureComparisonMatrix(
  originX: number,
  originY: number,
  title: string,
  headers: string[],
  rows: string[][],
): BaseElement[] {
  const cols = Math.max(2, headers.length);
  const colW = 200;
  const cellH = 56;
  const gap = 10;
  const pad = 24;
  const totalW = cols * colW + (cols - 1) * gap + pad * 2;
  const totalH = (rows.length + 1) * (cellH + gap) + pad + 48;

  const frame = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: totalW,
    height: totalH,
    name: title,
    strokeColor: '#0f766e',
    backgroundColor: 'rgba(15, 118, 110, 0.04)',
  });

  const out: BaseElement[] = [frame];
  headers.forEach((h, c) => {
    out.push(
      createElement({
        type: 'rectangle',
        x: originX + pad + c * (colW + gap),
        y: originY + 48,
        width: colW,
        height: cellH,
        roundness: true,
        strokeColor: '#0f766e',
        backgroundColor: '#ccfbf1',
        fillStyle: 'solid',
        text: h,
        frameId: frame.id,
      }),
    );
  });

  rows.forEach((row, r) => {
    for (let c = 0; c < cols; c++) {
      out.push(
        createElement({
          type: 'rectangle',
          x: originX + pad + c * (colW + gap),
          y: originY + 48 + (r + 1) * (cellH + gap),
          width: colW,
          height: cellH,
          roundness: true,
          strokeColor: '#cbd5e1',
          backgroundColor: c === 0 ? '#f8fafc' : '#ffffff',
          fillStyle: 'solid',
          text: row[c] ?? '—',
          frameId: frame.id,
        }),
      );
    }
  });

  return out;
}

export function tidySelectionByMode(
  elements: BaseElement[],
  targetIds: string[],
  mode: 'LR' | 'TD' | 'grid' | 'radial' | 'mindmap' | 'swimlane' | 'org_tree' | 'force',
): BaseElement[] {
  const laid = autoLayoutElements(elements, targetIds, { direction: mode });
  return routeMultiChannelConnectors(laid, 14);
}
