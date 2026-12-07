import { syncBoundArrows } from '../connectors/ArrowBinding';
import { syncBoundTextElements } from '../connectors/BoundTextEngine';
import type {
  BaseElement,
  BezierNode,
  BoundingBox,
  Point,
  RedlineMeasureOverlay,
  RedlineSegment,
} from '../core/types';
import {
  bumpElementVersion,
  deepCloneCustomValue,
  generateElementId,
} from '../elements/BaseElement';
import { cloneElementsWithNewIds } from '../elements/ElementFactory';
import { createFrameElement } from '../elements/FrameElement';
import { getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { getElementOutlinePolygon } from '../geometry/ShapeGeometry';
import { scaleElementBox, translateElement } from '../geometry/TransformGeometry';

function moveElementByDelta(el: BaseElement, dx: number, dy: number): BaseElement {
  if (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4) return el;
  return translateElement(el, dx, dy);
}

function isAutoLayoutFlowChild(el: BaseElement, frameId: string): boolean {
  if (el.isDeleted || el.locked || el.type === 'frame') return false;
  if (el.frameId !== frameId) return false;
  if (el.containerId) return false;
  if (el.type === 'arrow' && (el.startBinding || el.endBinding)) return false;
  return true;
}

export function applyFrameAutoLayout(
  elements: BaseElement[],
  frameId: string,
): BaseElement[] {
  const frame = elements.find((e) => e.id === frameId && e.type === 'frame' && !e.isDeleted);
  if (!frame || !frame.autoLayout || frame.autoLayout.direction === 'none') {
    return elements;
  }

  const layout = frame.autoLayout;
  const direction = layout.wrap ? 'wrap' : layout.direction;
  const gap = Math.max(0, Number.isFinite(layout.gap) ? layout.gap : 12);
  const paddingX = Math.max(0, Number.isFinite(layout.paddingX) ? layout.paddingX : 16);
  const paddingY = Math.max(0, Number.isFinite(layout.paddingY) ? layout.paddingY : 16);
  const align = layout.alignItems ?? 'start';

  const children = elements.filter((el) => isAutoLayoutFlowChild(el, frameId));
  if (children.length === 0) return elements;

  const updates = new Map<string, BaseElement>();
  const movedIds = new Set<string>([frameId]);

  const boxes = children.map((child) => ({
    el: child,
    box: getElementBounds(child),
  }));

  if (direction === 'horizontal') {
    const maxChildH = Math.max(...boxes.map((b) => b.box.height), 24);
    const totalW =
      boxes.reduce((sum, item) => sum + item.box.width, 0) +
      gap * Math.max(0, boxes.length - 1);
    const nextFrameW = Math.max(48, Math.round(paddingX * 2 + totalW));
    const nextFrameH = Math.max(48, Math.round(paddingY * 2 + maxChildH));
    const innerH = nextFrameH - paddingY * 2;

    let cursorX = frame.x + paddingX;
    for (const { el, box } of boxes) {
      let targetY = frame.y + paddingY;
      let targetH = box.height;
      if (align === 'center') {
        targetY = frame.y + paddingY + (innerH - box.height) / 2;
      } else if (align === 'end') {
        targetY = frame.y + paddingY + innerH - box.height;
      } else if (align === 'stretch') {
        targetH = innerH;
      }

      const nextBox: BoundingBox = {
        x: cursorX,
        y: targetY,
        width: box.width,
        height: targetH,
      };
      const updated =
        Math.abs(targetH - box.height) > 0.5
          ? scaleElementBox(el, box, nextBox)
          : moveElementByDelta(el, nextBox.x - box.x, nextBox.y - box.y);
      updates.set(el.id, updated);
      movedIds.add(el.id);
      cursorX += box.width + gap;
    }

    updates.set(
      frame.id,
      bumpElementVersion({
        ...frame,
        width: nextFrameW,
        height: nextFrameH,
      }),
    );
  } else if (direction === 'vertical') {
    const maxChildW = Math.max(...boxes.map((b) => b.box.width), 24);
    const totalH =
      boxes.reduce((sum, item) => sum + item.box.height, 0) +
      gap * Math.max(0, boxes.length - 1);
    const nextFrameW = Math.max(48, Math.round(paddingX * 2 + maxChildW));
    const nextFrameH = Math.max(48, Math.round(paddingY * 2 + totalH));
    const innerW = nextFrameW - paddingX * 2;

    let cursorY = frame.y + paddingY;
    for (const { el, box } of boxes) {
      let targetX = frame.x + paddingX;
      let targetW = box.width;
      if (align === 'center') {
        targetX = frame.x + paddingX + (innerW - box.width) / 2;
      } else if (align === 'end') {
        targetX = frame.x + paddingX + innerW - box.width;
      } else if (align === 'stretch') {
        targetW = innerW;
      }

      const nextBox: BoundingBox = {
        x: targetX,
        y: cursorY,
        width: targetW,
        height: box.height,
      };
      const updated =
        Math.abs(targetW - box.width) > 0.5
          ? scaleElementBox(el, box, nextBox)
          : moveElementByDelta(el, nextBox.x - box.x, nextBox.y - box.y);
      updates.set(el.id, updated);
      movedIds.add(el.id);
      cursorY += box.height + gap;
    }

    updates.set(
      frame.id,
      bumpElementVersion({
        ...frame,
        width: nextFrameW,
        height: nextFrameH,
      }),
    );
  } else {
    // Wrap shelf layout preserving frame width (or widening to fit widest item + padding)
    const widestItem = Math.max(...boxes.map((b) => b.box.width), 24);
    const nextFrameW = Math.max(frame.width, paddingX * 2 + widestItem);
    const maxInnerW = Math.max(24, nextFrameW - paddingX * 2);

    type RowItem = { el: BaseElement; box: BoundingBox };
    const rows: Array<{ items: RowItem[]; height: number }> = [];
    let currentRow: RowItem[] = [];
    let currentRowW = 0;
    let currentRowH = 0;

    for (const item of boxes) {
      const nextW =
        currentRow.length === 0 ? item.box.width : currentRowW + gap + item.box.width;
      if (currentRow.length > 0 && nextW > maxInnerW) {
        rows.push({ items: currentRow, height: currentRowH });
        currentRow = [item];
        currentRowW = item.box.width;
        currentRowH = item.box.height;
      } else {
        currentRow.push(item);
        currentRowW = nextW;
        currentRowH = Math.max(currentRowH, item.box.height);
      }
    }
    if (currentRow.length > 0) {
      rows.push({ items: currentRow, height: currentRowH });
    }

    let cursorY = frame.y + paddingY;
    for (const row of rows) {
      let cursorX = frame.x + paddingX;
      for (const { el, box } of row.items) {
        let targetY = cursorY;
        if (align === 'center') {
          targetY = cursorY + (row.height - box.height) / 2;
        } else if (align === 'end') {
          targetY = cursorY + row.height - box.height;
        }
        updates.set(el.id, moveElementByDelta(el, cursorX - box.x, targetY - box.y));
        movedIds.add(el.id);
        cursorX += box.width + gap;
      }
      cursorY += row.height + gap;
    }

    const contentH =
      rows.reduce((sum, r) => sum + r.height, 0) + gap * Math.max(0, rows.length - 1);
    const nextFrameH = Math.max(48, Math.round(paddingY * 2 + contentH));
    updates.set(
      frame.id,
      bumpElementVersion({
        ...frame,
        width: nextFrameW,
        height: nextFrameH,
      }),
    );
  }

  const nextElements = elements.map((el) => updates.get(el.id) ?? el);
  return syncBoundTextElements(syncBoundArrows(nextElements, movedIds));
}

export function applyFrameConstraintsOnResize(
  elements: BaseElement[],
  prevFrame: BaseElement,
  nextFrame: BaseElement,
): BaseElement[] {
  if (
    Math.abs(prevFrame.x - nextFrame.x) < 1e-4 &&
    Math.abs(prevFrame.y - nextFrame.y) < 1e-4 &&
    Math.abs(prevFrame.width - nextFrame.width) < 1e-4 &&
    Math.abs(prevFrame.height - nextFrame.height) < 1e-4
  ) {
    return elements;
  }

  const prevW = Math.max(1, prevFrame.width);
  const prevH = Math.max(1, prevFrame.height);
  const nextW = Math.max(1, nextFrame.width);
  const nextH = Math.max(1, nextFrame.height);

  const movedIds = new Set<string>([nextFrame.id]);
  const updated = elements.map((el) => {
    if (el.id === nextFrame.id) return nextFrame;
    if (!isAutoLayoutFlowChild(el, prevFrame.id)) return el;

    const c = el.constraints ?? { horizontal: 'left', vertical: 'top' };
    const box = getElementBounds(el);

    let targetX = box.x;
    let targetW = box.width;
    const relLeft = box.x - prevFrame.x;
    const relRight = prevFrame.x + prevW - (box.x + box.width);

    if (c.horizontal === 'left') {
      targetX = nextFrame.x + relLeft;
    } else if (c.horizontal === 'right') {
      targetX = nextFrame.x + nextW - relRight - box.width;
    } else if (c.horizontal === 'left_right') {
      targetX = nextFrame.x + relLeft;
      targetW = Math.max(8, nextW - relLeft - relRight);
    } else if (c.horizontal === 'center') {
      const prevCenterOffset = box.x + box.width / 2 - (prevFrame.x + prevW / 2);
      targetX = nextFrame.x + nextW / 2 + prevCenterOffset - box.width / 2;
    } else if (c.horizontal === 'scale') {
      const rx = relLeft / prevW;
      const rw = box.width / prevW;
      targetX = nextFrame.x + rx * nextW;
      targetW = Math.max(8, rw * nextW);
    }

    let targetY = box.y;
    let targetH = box.height;
    const relTop = box.y - prevFrame.y;
    const relBottom = prevFrame.y + prevH - (box.y + box.height);

    if (c.vertical === 'top') {
      targetY = nextFrame.y + relTop;
    } else if (c.vertical === 'bottom') {
      targetY = nextFrame.y + nextH - relBottom - box.height;
    } else if (c.vertical === 'top_bottom') {
      targetY = nextFrame.y + relTop;
      targetH = Math.max(8, nextH - relTop - relBottom);
    } else if (c.vertical === 'center') {
      const prevCenterOffsetY = box.y + box.height / 2 - (prevFrame.y + prevH / 2);
      targetY = nextFrame.y + nextH / 2 + prevCenterOffsetY - box.height / 2;
    } else if (c.vertical === 'scale') {
      const ry = relTop / prevH;
      const rh = box.height / prevH;
      targetY = nextFrame.y + ry * nextH;
      targetH = Math.max(8, rh * nextH);
    }

    movedIds.add(el.id);
    if (Math.abs(targetW - box.width) > 0.5 || Math.abs(targetH - box.height) > 0.5) {
      return scaleElementBox(el, box, {
        x: targetX,
        y: targetY,
        width: targetW,
        height: targetH,
      });
    }
    return moveElementByDelta(el, targetX - box.x, targetY - box.y);
  });

  const synced = syncBoundTextElements(syncBoundArrows(updated, movedIds));
  if (nextFrame.autoLayout && nextFrame.autoLayout.direction !== 'none') {
    return applyFrameAutoLayout(synced, nextFrame.id);
  }
  return synced;
}

export function createComponentMaster(
  elements: BaseElement[],
  selectedIds: string[],
  componentName?: string,
): { elements: BaseElement[]; masterId: string | null } {
  const activeSelected = elements.filter(
    (e) => selectedIds.includes(e.id) && !e.isDeleted,
  );
  if (activeSelected.length === 0) {
    return { elements, masterId: null };
  }

  if (activeSelected.length === 1 && activeSelected[0].type === 'frame') {
    const target = activeSelected[0];
    const nextName = componentName ?? (target.name || target.text || 'Component 1');
    const tagged = elements.map((el) => {
      if (el.id === target.id) {
        return bumpElementVersion({
          ...el,
          isComponentMaster: true,
          componentId: target.id,
          name: nextName,
          text: nextName,
        });
      }
      return el;
    });
    return { elements: tagged, masterId: target.id };
  }

  const bounds = getGroupBounds(activeSelected);
  if (!bounds) {
    return { elements, masterId: '' };
  }
  const pad = 16;
  const masterId = generateElementId();
  const count = elements.filter((e) => e.isComponentMaster && !e.isDeleted).length;
  const name = componentName ?? `Component ${count + 1}`;
  const frameEl = createFrameElement({
    id: masterId,
    type: 'frame',
    x: Math.round(bounds.x - pad),
    y: Math.round(bounds.y - pad),
    width: Math.max(64, Math.round(bounds.width + pad * 2)),
    height: Math.max(64, Math.round(bounds.height + pad * 2)),
    name,
    text: name,
    strokeColor: '#7c3aed',
    backgroundColor: 'rgba(124, 58, 237, 0.05)',
    strokeStyle: 'solid',
    isComponentMaster: true,
    componentId: masterId,
    clipContent: true,
  });

  const selectedSet = new Set(activeSelected.map((e) => e.id));
  const firstIdx = elements.findIndex((e) => selectedSet.has(e.id));
  const updated = elements.map((el) =>
    selectedSet.has(el.id) && el.type !== 'frame'
      ? bumpElementVersion({ ...el, frameId: masterId })
      : el,
  );

  const insertAt = Math.max(0, firstIdx);
  const out = [...updated.slice(0, insertAt), frameEl, ...updated.slice(insertAt)];
  return { elements: out, masterId };
}

export function instantiateComponent(
  elements: BaseElement[],
  masterId: string,
  offsetX = 48,
  offsetY = 48,
): { elements: BaseElement[]; instanceId: string | null; createdIds: string[] } {
  const master = elements.find(
    (e) => e.id === masterId && e.type === 'frame' && !e.isDeleted,
  );
  if (!master) {
    return { elements, instanceId: null, createdIds: [] };
  }

  const children = elements.filter(
    (e) => !e.isDeleted && e.frameId === master.id && e.id !== master.id,
  );
  const bundle = [master, ...children];
  const { clones, idMap } = cloneElementsWithNewIds(bundle, offsetX, offsetY);
  const instanceId = idMap.get(master.id) ?? clones[0]?.id ?? null;

  const prepared = clones.map((clone, idx) => {
    const orig = bundle[idx];
    if (orig.id === master.id) {
      return {
        ...clone,
        isComponentMaster: false,
        componentId: master.id,
        name: `${master.name ?? master.text ?? 'Component'} (Instance)`,
        text: `${master.name ?? master.text ?? 'Component'} (Instance)`,
      };
    }
    return {
      ...clone,
      frameId: instanceId,
      customData: {
        ...(clone.customData ? deepCloneCustomValue(clone.customData) : {}),
        sourceChildId: orig.id,
        syncedMasterText: orig.text,
      },
    };
  });

  return {
    elements: [...elements, ...prepared],
    instanceId,
    createdIds: prepared.map((e) => e.id),
  };
}

export function syncComponentInstances(
  elements: BaseElement[],
  masterId: string,
): BaseElement[] {
  const master = elements.find(
    (e) => e.id === masterId && e.type === 'frame' && !e.isDeleted,
  );
  if (!master) return elements;

  const masterChildren = elements.filter(
    (e) => !e.isDeleted && e.frameId === master.id && e.id !== master.id,
  );
  const masterChildById = new Map(masterChildren.map((c) => [c.id, c]));

  const instanceFrames = elements.filter(
    (e) =>
      !e.isDeleted &&
      e.type === 'frame' &&
      !e.isComponentMaster &&
      e.componentId === master.id,
  );
  if (instanceFrames.length === 0) return elements;

  const instanceFrameById = new Map(instanceFrames.map((f) => [f.id, f]));

  return elements.map((el) => {
    if (el.isDeleted) return el;

    if (instanceFrameById.has(el.id)) {
      return bumpElementVersion({
        ...el,
        backgroundColor: master.backgroundColor,
        strokeStyle: master.strokeStyle,
        strokeWidth: master.strokeWidth,
        cornerRadius: master.cornerRadius,
        clipContent: master.clipContent,
        blendMode: master.blendMode,
        effects: master.effects ? { ...master.effects } : undefined,
        autoLayout: master.autoLayout ? { ...master.autoLayout } : undefined,
      });
    }

    if (el.frameId && instanceFrameById.has(el.frameId)) {
      const parentInst = instanceFrameById.get(el.frameId)!;
      const srcId =
        typeof el.customData?.sourceChildId === 'string'
          ? el.customData.sourceChildId
          : null;
      const src = srcId ? masterChildById.get(srcId) : undefined;
      if (!src) return el;

      const syncedBefore =
        typeof el.customData?.syncedMasterText === 'string'
          ? el.customData.syncedMasterText
          : undefined;
      const textOverridden =
        el.text !== undefined && syncedBefore !== undefined && el.text !== syncedBefore;

      const relX = src.x - master.x;
      const relY = src.y - master.y;
      const scaleX = parentInst.width / Math.max(1, master.width);
      const scaleY = parentInst.height / Math.max(1, master.height);

      return bumpElementVersion({
        ...el,
        x: parentInst.x + relX * scaleX,
        y: parentInst.y + relY * scaleY,
        width: src.width * scaleX,
        height: src.height * scaleY,
        strokeColor: src.strokeColor,
        backgroundColor: src.backgroundColor,
        fillStyle: src.fillStyle,
        strokeWidth: src.strokeWidth,
        strokeStyle: src.strokeStyle,
        roughness: src.roughness,
        roundness: src.roundness,
        cornerRadius: src.cornerRadius,
        blendMode: src.blendMode,
        effects: src.effects ? { ...src.effects } : undefined,
        opacity: src.opacity,
        fontSize: src.fontSize,
        fontFamily: src.fontFamily,
        textAlign: src.textAlign,
        lineHeight: src.lineHeight,
        letterSpacing: src.letterSpacing,
        text: textOverridden ? el.text : src.text,
        customData: {
          ...(el.customData ? deepCloneCustomValue(el.customData) : {}),
          sourceChildId: src.id,
          syncedMasterText: src.text,
        },
      });
    }

    return el;
  });
}

export function detachComponentInstance(
  elements: BaseElement[],
  instanceId: string,
): BaseElement[] {
  return elements.map((el) => {
    if (el.id === instanceId) {
      const cleanName = (el.name ?? el.text ?? 'Frame').replace(/\s*\(Instance\)$/, '');
      return bumpElementVersion({
        ...el,
        componentId: null,
        isComponentMaster: false,
        name: cleanName,
        text: cleanName,
      });
    }
    return el;
  });
}

export function computeAltRedlines(
  sourceBox: BoundingBox,
  targetBox?: BoundingBox | null,
  parentFrameBox?: BoundingBox | null,
): RedlineMeasureOverlay {
  const segments: RedlineSegment[] = [];
  const sRight = sourceBox.x + sourceBox.width;
  const sBottom = sourceBox.y + sourceBox.height;
  const sCx = sourceBox.x + sourceBox.width / 2;
  const sCy = sourceBox.y + sourceBox.height / 2;

  const refBox = targetBox ?? parentFrameBox ?? null;
  if (refBox) {
    const rRight = refBox.x + refBox.width;
    const rBottom = refBox.y + refBox.height;

    const insideTarget =
      sourceBox.x >= refBox.x &&
      sourceBox.y >= refBox.y &&
      sRight <= rRight &&
      sBottom <= rBottom;

    if (insideTarget) {
      const leftGap = Math.round(sourceBox.x - refBox.x);
      const rightGap = Math.round(rRight - sRight);
      const topGap = Math.round(sourceBox.y - refBox.y);
      const bottomGap = Math.round(rBottom - sBottom);

      if (leftGap > 0) {
        segments.push({
          axis: 'x',
          startX: refBox.x,
          startY: sCy,
          endX: sourceBox.x,
          endY: sCy,
          label: `${leftGap}px`,
        });
      }
      if (rightGap > 0) {
        segments.push({
          axis: 'x',
          startX: sRight,
          startY: sCy,
          endX: rRight,
          endY: sCy,
          label: `${rightGap}px`,
        });
      }
      if (topGap > 0) {
        segments.push({
          axis: 'y',
          startX: sCx,
          startY: refBox.y,
          endX: sCx,
          endY: sourceBox.y,
          label: `${topGap}px`,
        });
      }
      if (bottomGap > 0) {
        segments.push({
          axis: 'y',
          startX: sCx,
          startY: sBottom,
          endX: sCx,
          endY: rBottom,
          label: `${bottomGap}px`,
        });
      }
    } else {
      if (sRight < refBox.x) {
        const gap = Math.round(refBox.x - sRight);
        segments.push({
          axis: 'x',
          startX: sRight,
          startY: sCy,
          endX: refBox.x,
          endY: sCy,
          label: `${gap}px`,
        });
      } else if (rRight < sourceBox.x) {
        const gap = Math.round(sourceBox.x - rRight);
        segments.push({
          axis: 'x',
          startX: rRight,
          startY: sCy,
          endX: sourceBox.x,
          endY: sCy,
          label: `${gap}px`,
        });
      }

      if (sBottom < refBox.y) {
        const gap = Math.round(refBox.y - sBottom);
        segments.push({
          axis: 'y',
          startX: sCx,
          startY: sBottom,
          endX: sCx,
          endY: refBox.y,
          label: `${gap}px`,
        });
      } else if (rBottom < sourceBox.y) {
        const gap = Math.round(sourceBox.y - rBottom);
        segments.push({
          axis: 'y',
          startX: sCx,
          startY: rBottom,
          endX: sCx,
          endY: sourceBox.y,
          label: `${gap}px`,
        });
      }

      if (segments.length === 0) {
        const dx = Math.round(refBox.x - sourceBox.x);
        const dy = Math.round(refBox.y - sourceBox.y);
        if (dx !== 0) {
          segments.push({
            axis: 'x',
            startX: sourceBox.x,
            startY: sourceBox.y - 10,
            endX: refBox.x,
            endY: sourceBox.y - 10,
            label: `${Math.abs(dx)}px`,
          });
        }
        if (dy !== 0) {
          segments.push({
            axis: 'y',
            startX: sourceBox.x - 10,
            startY: sourceBox.y,
            endX: sourceBox.x - 10,
            endY: refBox.y,
            label: `${Math.abs(dy)}px`,
          });
        }
      }
    }
  }

  return {
    sourceBox,
    targetBox: refBox ?? undefined,
    segments,
  };
}

export function generateElementCssSnippet(el: BaseElement): string {
  const b = getElementBounds(el);
  const lines: string[] = [
    `width: ${Math.round(b.width)}px;`,
    `height: ${Math.round(b.height)}px;`,
  ];

  const effects = el.effects;
  if (effects?.gradientStartColor && effects?.gradientEndColor) {
    const angle = effects.gradientAngleDeg ?? 180;
    lines.push(
      `background: linear-gradient(${angle}deg, ${effects.gradientStartColor}, ${effects.gradientEndColor});`,
    );
  } else if (el.backgroundColor && el.backgroundColor !== 'transparent') {
    lines.push(`background: ${el.backgroundColor};`);
  }

  if (el.type === 'ellipse') {
    lines.push('border-radius: 50%;');
  } else if (typeof el.cornerRadius === 'number' && el.cornerRadius > 0) {
    lines.push(`border-radius: ${Math.round(el.cornerRadius)}px;`);
  } else if (el.roundness) {
    lines.push('border-radius: 12px;');
  }

  if (el.strokeWidth > 0 && el.strokeColor !== 'transparent') {
    const borderStyle =
      el.strokeStyle === 'dashed'
        ? 'dashed'
        : el.strokeStyle === 'dotted'
          ? 'dotted'
          : 'solid';
    lines.push(`border: ${el.strokeWidth}px ${borderStyle} ${el.strokeColor};`);
  }

  if (el.opacity < 100) {
    lines.push(`opacity: ${(el.opacity / 100).toFixed(2)};`);
  }

  if (el.blendMode && el.blendMode !== 'source-over') {
    lines.push(`mix-blend-mode: ${el.blendMode};`);
  }

  if (effects?.shadowBlur && effects.shadowColor) {
    lines.push(
      `box-shadow: ${effects.shadowOffsetX ?? 0}px ${effects.shadowOffsetY ?? 4}px ${effects.shadowBlur}px ${effects.shadowColor};`,
    );
  }

  if (effects?.softBlurPx && effects.softBlurPx > 0) {
    lines.push(`filter: blur(${effects.softBlurPx}px);`);
  }

  if (el.type === 'frame' && el.autoLayout && el.autoLayout.direction !== 'none') {
    lines.push('display: flex;');
    lines.push(
      `flex-direction: ${el.autoLayout.direction === 'vertical' ? 'column' : 'row'};`,
    );
    if (el.autoLayout.wrap || el.autoLayout.direction === 'wrap') {
      lines.push('flex-wrap: wrap;');
    }
    lines.push(`gap: ${el.autoLayout.gap}px;`);
    lines.push(`padding: ${el.autoLayout.paddingY}px ${el.autoLayout.paddingX}px;`);
  }

  if (el.text) {
    lines.push(`font-size: ${el.fontSize ?? 20}px;`);
    if (el.lineHeight) lines.push(`line-height: ${el.lineHeight};`);
    if (el.letterSpacing) lines.push(`letter-spacing: ${el.letterSpacing}px;`);
    if (el.textAlign) lines.push(`text-align: ${el.textAlign};`);
  }

  return lines.join('\n');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function generateElementSvgSnippet(
  el: BaseElement,
  allElements?: BaseElement[],
): string {
  const rootB = getElementBounds(el);
  const w = Math.max(1, Math.round(rootB.width));
  const h = Math.max(1, Math.round(rootB.height));
  const defs: string[] = [];

  const renderNode = (node: BaseElement, idx: number): string => {
    const b = getElementBounds(node);
    const ox = Number((b.x - rootB.x).toFixed(2));
    const oy = Number((b.y - rootB.y).toFixed(2));
    const nw = Math.max(1, Number(b.width.toFixed(2)));
    const nh = Math.max(1, Number(b.height.toFixed(2)));
    let fill =
      node.backgroundColor && node.backgroundColor !== 'transparent'
        ? node.backgroundColor
        : 'none';
    const stroke = node.strokeColor || '#1e1e1e';
    const sw = node.strokeWidth ?? 2;
    const opacityAttr = node.opacity < 100 ? ` opacity="${(node.opacity / 100).toFixed(2)}"` : '';

    if (node.effects?.gradientStartColor && node.effects?.gradientEndColor) {
      const gradId = `g_${idx}_${node.id.slice(0, 6)}`;
      const angleRad = ((node.effects.gradientAngleDeg ?? 180) * Math.PI) / 180;
      const x1 = Math.round((0.5 - Math.sin(angleRad) * 0.5) * 100);
      const y1 = Math.round((0.5 - Math.cos(angleRad) * 0.5) * 100);
      const x2 = Math.round((0.5 + Math.sin(angleRad) * 0.5) * 100);
      const y2 = Math.round((0.5 + Math.cos(angleRad) * 0.5) * 100);
      defs.push(
        `<linearGradient id="${gradId}" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%"><stop offset="0%" stop-color="${escapeXml(node.effects.gradientStartColor)}" /><stop offset="100%" stop-color="${escapeXml(node.effects.gradientEndColor)}" /></linearGradient>`,
      );
      fill = `url(#${gradId})`;
    }

    let filterAttr = '';
    if (node.effects?.shadowBlur && node.effects.shadowColor) {
      const fid = `f_${idx}_${node.id.slice(0, 6)}`;
      defs.push(
        `<filter id="${fid}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="${node.effects.shadowOffsetX ?? 0}" dy="${node.effects.shadowOffsetY ?? 4}" stdDeviation="${Math.max(1, Math.round(node.effects.shadowBlur / 2))}" flood-color="${escapeXml(node.effects.shadowColor)}" /></filter>`,
      );
      filterAttr = ` filter="url(#${fid})"`;
    }

    let shapeSvg = '';
    if (node.type === 'text') {
      const fs = node.fontSize ?? 20;
      shapeSvg = `<text x="${ox}" y="${Number((oy + fs).toFixed(2))}" font-size="${fs}" fill="${escapeXml(stroke)}"${opacityAttr}>${escapeXml(node.text ?? '')}</text>`;
    } else if (node.type === 'ellipse') {
      shapeSvg = `<ellipse cx="${Number((ox + nw / 2).toFixed(2))}" cy="${Number((oy + nh / 2).toFixed(2))}" rx="${Number((nw / 2).toFixed(2))}" ry="${Number((nh / 2).toFixed(2))}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${opacityAttr}${filterAttr} />`;
    } else if ((node.type === 'line' || node.type === 'arrow') && node.points && node.points.length >= 2) {
      const pts = node.points
        .map((p) => `${(node.x + p.x - rootB.x).toFixed(2)},${(node.y + p.y - rootB.y).toFixed(2)}`)
        .join(' ');
      shapeSvg = `<polyline points="${pts}" fill="none" stroke="${escapeXml(stroke)}" stroke-width="${sw}" stroke-linecap="round"${opacityAttr} />`;
    } else if (node.type === 'bezier' && node.bezierNodes && node.bezierNodes.length >= 2) {
      const first = node.bezierNodes[0];
      const parts: string[] = [
        `M ${(first.x + node.x - rootB.x).toFixed(2)} ${(first.y + node.y - rootB.y).toFixed(2)}`,
      ];
      const segCount = node.closed ? node.bezierNodes.length : node.bezierNodes.length - 1;
      for (let i = 0; i < segCount; i++) {
        const a = node.bezierNodes[i];
        const next = node.bezierNodes[(i + 1) % node.bezierNodes.length];
        parts.push(
          `C ${(a.x + a.outX + node.x - rootB.x).toFixed(2)} ${(a.y + a.outY + node.y - rootB.y).toFixed(2)}, ${(next.x + next.inX + node.x - rootB.x).toFixed(2)} ${(next.y + next.inY + node.y - rootB.y).toFixed(2)}, ${(next.x + node.x - rootB.x).toFixed(2)} ${(next.y + node.y - rootB.y).toFixed(2)}`,
        );
      }
      if (node.closed) parts.push('Z');
      shapeSvg = `<path d="${parts.join(' ')}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${opacityAttr}${filterAttr} />`;
    } else if (
      node.type === 'diamond' ||
      node.type === 'triangle' ||
      node.type === 'polygon' ||
      node.type === 'star' ||
      node.type === 'arc' ||
      node.type === 'custom' ||
      node.type === 'callout'
    ) {
      const poly = getElementOutlinePolygon(node);
      const pts = poly
        .map((p) => `${(p.x - rootB.x).toFixed(2)},${(p.y - rootB.y).toFixed(2)}`)
        .join(' ');
      shapeSvg = `<polygon points="${pts}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${opacityAttr}${filterAttr} />`;
    } else {
      const rx =
        typeof node.cornerRadius === 'number'
          ? node.cornerRadius
          : node.roundness
            ? Math.min(18, nw * 0.22, nh * 0.22)
            : 0;
      shapeSvg = `<rect x="${ox}" y="${oy}" width="${nw}" height="${nh}" rx="${Math.round(rx)}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}"${opacityAttr}${filterAttr} />`;
    }

    if (node.type !== 'text' && node.type !== 'frame' && node.text) {
      const fs = node.fontSize ?? 16;
      const label = `<text x="${Number((ox + nw / 2).toFixed(2))}" y="${Number((oy + nh / 2 + fs * 0.35).toFixed(2))}" font-size="${fs}" text-anchor="middle" fill="${escapeXml(stroke)}">${escapeXml(node.text)}</text>`;
      return `${shapeSvg}\n  ${label}`;
    }
    return shapeSvg;
  };

  const parts: string[] = [renderNode(el, 0)];
  if (el.type === 'frame' && allElements) {
    const children = allElements.filter(
      (c) => !c.isDeleted && !c.layerHidden && c.frameId === el.id && c.id !== el.id,
    );
    children.forEach((child, idx) => parts.push(renderNode(child, idx + 1)));
  }

  const defsBlock = defs.length > 0 ? `\n  <defs>\n    ${defs.join('\n    ')}\n  </defs>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defsBlock}\n  ${parts.join('\n  ')}\n</svg>`;
}

export function splitCubicBezierAt(
  p0: Point,
  c1: Point,
  c2: Point,
  p1: Point,
  t: number,
): {
  leftC1: Point;
  leftC2: Point;
  mid: Point;
  rightC1: Point;
  rightC2: Point;
} {
  const lerp = (a: Point, b: Point, ratio: number): Point => ({
    x: a.x + (b.x - a.x) * ratio,
    y: a.y + (b.y - a.y) * ratio,
  });
  const q0 = lerp(p0, c1, t);
  const q1 = lerp(c1, c2, t);
  const q2 = lerp(c2, p1, t);
  const r0 = lerp(q0, q1, t);
  const r1 = lerp(q1, q2, t);
  const mid = lerp(r0, r1, t);
  return { leftC1: q0, leftC2: r0, mid, rightC1: r1, rightC2: q2 };
}

export function findClosestBezierSegment(
  el: BaseElement,
  worldX: number,
  worldY: number,
  tolerance = 10,
): { segIndex: number; t: number; point: Point; dist: number } | null {
  const nodes = el.bezierNodes ?? [];
  if (nodes.length < 2) return null;

  const segCount = el.closed ? nodes.length : nodes.length - 1;
  let best: { segIndex: number; t: number; point: Point; dist: number } | null = null;

  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const p0x = el.x + a.x;
    const p0y = el.y + a.y;
    const c1x = p0x + a.outX;
    const c1y = p0y + a.outY;
    const p3x = el.x + b.x;
    const p3y = el.y + b.y;
    const c2x = p3x + b.inX;
    const c2y = p3y + b.inY;

    const steps = 24;
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const mt = 1 - t;
      const px =
        mt * mt * mt * p0x +
        3 * mt * mt * t * c1x +
        3 * mt * t * t * c2x +
        t * t * t * p3x;
      const py =
        mt * mt * mt * p0y +
        3 * mt * mt * t * c1y +
        3 * mt * t * t * c2y +
        t * t * t * p3y;
      const dist = Math.hypot(worldX - px, worldY - py);
      if (dist <= tolerance && (!best || dist < best.dist)) {
        best = { segIndex: i, t, point: { x: px, y: py }, dist };
      }
    }
  }

  return best;
}

export function insertBezierNodeAtSegment(
  el: BaseElement,
  segIndex: number,
  t: number,
): BezierNode[] {
  const nodes = (el.bezierNodes ?? []).map((n) => ({ ...n }));
  if (nodes.length < 2 || segIndex < 0 || segIndex >= nodes.length) return nodes;

  const nextIdx = (segIndex + 1) % nodes.length;
  const a = nodes[segIndex];
  const b = nodes[nextIdx];

  const p0 = { x: a.x, y: a.y };
  const c1 = { x: a.x + a.outX, y: a.y + a.outY };
  const c2 = { x: b.x + b.inX, y: b.y + b.inY };
  const p1 = { x: b.x, y: b.y };

  const split = splitCubicBezierAt(p0, c1, c2, p1, Math.max(0.05, Math.min(0.95, t)));

  a.outX = split.leftC1.x - a.x;
  a.outY = split.leftC1.y - a.y;

  const inserted: BezierNode = {
    x: split.mid.x,
    y: split.mid.y,
    inX: split.leftC2.x - split.mid.x,
    inY: split.leftC2.y - split.mid.y,
    outX: split.rightC1.x - split.mid.x,
    outY: split.rightC1.y - split.mid.y,
  };

  b.inX = split.rightC2.x - b.x;
  b.inY = split.rightC2.y - b.y;

  nodes.splice(segIndex + 1, 0, inserted);
  return nodes;
}
