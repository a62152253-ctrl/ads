import type { AppStateData, StyleDefaults } from './types';

export function createDefaultStyle(): StyleDefaults {
  return {
    strokeColor: '#1e1e1e',
    backgroundColor: 'transparent',
    fillStyle: 'hachure',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    roundness: false,
    opacity: 100,
    fontSize: 20,
    fontFamily: 'virgil',
    textAlign: 'left',
    startArrowhead: 'none',
    endArrowhead: 'arrow',
    elbowed: false,
    polygonSides: 6,
    starInnerRatio: 0.44,
    customKind: 'heart',
    startAngle: -45,
    endAngle: 225,
    stepPreset: 'number',
    redactMode: 'pixelate',
    cropShape: 'rect',
    freehandSmoothing: 1.25,
    autoShapeDraw: false,
    eraserMode: 'whole',
    calligraphyAngleDeg: 38,
    sprayRadius: 18,
  };
}

export function createInitialAppState(
  partial?: Partial<AppStateData>,
): AppStateData {
  return {
    activeTool: partial?.activeTool ?? 'select',
    toolLocked: partial?.toolLocked ?? false,
    selectedIds: partial?.selectedIds ? [...partial.selectedIds] : [],
    hoveredId: partial?.hoveredId ?? null,
    editingTextId: partial?.editingTextId ?? null,
    croppingImageId: partial?.croppingImageId ?? null,
    copiedStyle: partial?.copiedStyle ?? null,
    mode: partial?.mode ?? 'edit',
    theme: partial?.theme ?? 'light',
    gridEnabled: partial?.gridEnabled ?? false,
    gridSize: partial?.gridSize ?? 24,
    gridStyle: partial?.gridStyle ?? 'lines',
    snapToObjects: partial?.snapToObjects ?? true,
    penMode: partial?.penMode ?? false,
    showMinimap: partial?.showMinimap ?? true,
    camera: {
      scrollX: partial?.camera?.scrollX ?? 0,
      scrollY: partial?.camera?.scrollY ?? 0,
      zoom: partial?.camera?.zoom ?? 1,
    },
    currentStyle: {
      ...createDefaultStyle(),
      ...(partial?.currentStyle ?? {}),
    },
    canvasTitle: partial?.canvasTitle ?? 'Untitled canvas',
  };
}
