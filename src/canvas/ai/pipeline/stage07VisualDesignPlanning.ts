import type { BoundingBox, FontFamily, ThemeMode } from '../../core/types';
import { measureTextLayoutMetrics } from '../../rendering/TextRenderer';
import { DESIGN_THEMES, getSmartShapeManifest } from '../../smart/coreRegistry';
import { recommendDesignTheme } from '../../smart/themesAndPresets';
import { computeContrastRatio } from '../staging/OffscreenInspector';
import { tryComputeSpecializedNodePositions } from './stage07SpecializedLayouts';
import type {
  CanvasContextAnalysis,
  ComponentAdaptationReport,
  ComponentSelectionReport,
  DesignSystemTokens,
  ExecutionPlan,
  ExecutionPlanNode,
  IntentAnalysisResult,
  PlannedEdgeRouteHint,
  PlannedNodeGeometry,
  PlannedSectionFrame,
  VisualDesignSpec,
} from './types';

function resolveDesignTokens(
  intent: IntentAnalysisResult,
  context: CanvasContextAnalysis,
): DesignSystemTokens {
  const themeMode: ThemeMode = intent.styleHints.preferDark
    ? 'dark'
    : intent.styleHints.preferLight
      ? 'light'
      : context.styleProfile.theme;

  const preferredId =
    intent.styleHints.requestedThemeId ??
    context.recommendedDesignThemeId ??
    recommendDesignTheme(`${intent.rawPrompt} ${intent.diagramType}`).id;

  let paletteId = preferredId;
  if (themeMode === 'dark' && !paletteId.includes('cyber') && !paletteId.includes('dark')) {
    paletteId = intent.styleHints.requestedThemeId ?? 'cyber_dark';
  } else if (intent.diagramType === 'sticky_notes') {
    paletteId = 'pastel_sticky';
  } else if (intent.styleHints.preferSketch) {
    paletteId = 'slate_wireframe';
  } else if (intent.styleHints.preferClean && !intent.styleHints.requestedThemeId) {
    paletteId = 'vercel_minimal';
  }

  const palette = DESIGN_THEMES.find((t) => t.id === paletteId) ?? DESIGN_THEMES[0];
  const isDark = themeMode === 'dark';

  const fontFamily: FontFamily =
    intent.diagramType === 'sticky_notes'
      ? 'virgil'
      : intent.diagramType === 'erd'
        ? 'cascadia'
        : context.styleProfile.dominantFontFamily || 'helvetica';

  return {
    paletteId: palette.id,
    paletteName: palette.name,
    themeMode,
    backgroundCanvas: isDark ? '#121212' : '#ffffff',
    surfacePrimary: isDark ? '#1e293b' : palette.fills[0],
    surfaceSecondary: isDark ? '#1e1b4b' : palette.fills[1] ?? palette.fills[0],
    surfaceAccent: isDark ? '#312e81' : palette.accentFill,
    textPrimary: isDark ? '#f8fafc' : '#0f172a',
    textSecondary: isDark ? '#cbd5e1' : '#475569',
    strokePrimary: isDark ? '#60a5fa' : palette.stroke,
    strokeAccent: isDark ? '#a855f7' : palette.accentStroke,
    frameStroke: isDark ? '#818cf8' : palette.frameStroke,
    frameFill: palette.frameBg,
    edgePrimary: isDark ? '#94a3b8' : '#334155',
    edgeAsync: isDark ? '#818cf8' : '#6366f1',
    edgeError: '#e03131',
    fontFamily,
    titleFontSize: 15,
    bodyFontSize: 13,
    edgeFontSize: 12,
    roughness: intent.styleHints.preferSketch ? 1.25 : palette.roughness,
    fillStyle: palette.fillStyle,
    gridUnit: 16,
    nodeGapX: 108,
    nodeGapY: 72,
    framePadding: 42,
  };
}

function snapGrid(v: number, unit = 8): number {
  return Math.round(v / unit) * unit;
}

/**
 * 2-pass Barycenter heuristic within each DAG layer to minimize edge crossings before geometry assignment.
 */
function orderLayersWithBarycenter(
  layers: Map<number, ExecutionPlanNode[]>,
  sortedLayerNums: number[],
  plan: ExecutionPlan,
): void {
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  for (const e of plan.edges) {
    const ps = parentsOf.get(e.toRef) ?? [];
    ps.push(e.fromRef);
    parentsOf.set(e.toRef, ps);
    const cs = childrenOf.get(e.fromRef) ?? [];
    cs.push(e.toRef);
    childrenOf.set(e.fromRef, cs);
  }

  const posInLayer = new Map<string, number>();
  const syncPositions = () => {
    for (const l of sortedLayerNums) {
      (layers.get(l) ?? []).forEach((n, idx) => posInLayer.set(n.ref, idx));
    }
  };
  syncPositions();

  // Forward & backward sweep
  for (let pass = 0; pass < 2; pass++) {
    const seq = pass === 0 ? sortedLayerNums.slice(1) : [...sortedLayerNums].reverse().slice(1);
    for (const l of seq) {
      const bucket = layers.get(l);
      if (!bucket || bucket.length < 2) continue;
      bucket.sort((a, b) => {
        const adjA = pass === 0 ? parentsOf.get(a.ref) ?? [] : childrenOf.get(a.ref) ?? [];
        const adjB = pass === 0 ? parentsOf.get(b.ref) ?? [] : childrenOf.get(b.ref) ?? [];
        const baryA =
          adjA.length > 0
            ? adjA.reduce((s, ref) => s + (posInLayer.get(ref) ?? a.orderInLayer), 0) / adjA.length
            : a.orderInLayer;
        const baryB =
          adjB.length > 0
            ? adjB.reduce((s, ref) => s + (posInLayer.get(ref) ?? b.orderInLayer), 0) / adjB.length
            : b.orderInLayer;
        return baryA - baryB || a.orderInLayer - b.orderInLayer;
      });
      syncPositions();
    }
  }
}

/**
 * Stage 07 — Visual Design Planning
 * Establishes full theme design tokens, 2-pass barycenter crossing reduction,
 * non-overlapping section band packing, text-safe sizing, and WCAG contrast verification.
 */
export function runStage07VisualDesignPlanning(options: {
  plan: ExecutionPlan;
  intent: IntentAnalysisResult;
  context: CanvasContextAnalysis;
  selectionReport: ComponentSelectionReport;
  adaptationReport: ComponentAdaptationReport;
}): VisualDesignSpec {
  const { plan, intent, context, selectionReport, adaptationReport } = options;
  const tokens = resolveDesignTokens(intent, context);
  const nodeGeom: Record<string, PlannedNodeGeometry> = {};
  const creatableNodes = plan.nodes.filter((n) => n.operation === 'create');

  // If pure refactor plan (all nodes preserved), compute framing around preserved nodes only
  if (creatableNodes.length === 0) {
    const anchorOrigin = {
      x: snapGrid(context.recommendedOrigin.x),
      y: snapGrid(context.recommendedOrigin.y),
    };
    const frames: PlannedSectionFrame[] = [];
    if (plan.sections.length > 0 && context.sceneBounds) {
      const pad = tokens.framePadding;
      frames.push({
        sectionId: plan.sections[0].id,
        title: plan.sections[0].title,
        x: Math.round(context.sceneBounds.x - pad),
        y: Math.round(context.sceneBounds.y - pad - 20),
        width: Math.round(context.sceneBounds.width + pad * 2),
        height: Math.round(context.sceneBounds.height + pad * 2 + 20),
        strokeColor: tokens.frameStroke,
        backgroundColor: tokens.frameFill,
      });
    }
    return {
      tokens,
      nodes: {},
      edges: {},
      frames,
      anchorOrigin,
      totalEstimatedBounds: context.sceneBounds ?? { x: anchorOrigin.x, y: anchorOrigin.y, width: 400, height: 240 },
      minContrastRatio: 7,
    };
  }

  // 1. Compute safe text-fit dimensions for each node
  const sized = new Map<string, { w: number; h: number }>();
  for (const node of creatableNodes) {
    const sel = selectionReport.selections[node.ref];
    const adapt = adaptationReport.adaptations[node.ref];
    const manifest = sel?.shapeId ? getSmartShapeManifest(sel.shapeId) : undefined;

    let w = adapt?.recommendedSize?.width ?? sel?.defaultWidth ?? 216;
    let h = adapt?.recommendedSize?.height ?? sel?.defaultHeight ?? 100;

    const titleMetric = measureTextLayoutMetrics({
      text: node.label,
      boxWidth: w,
      boxHeight: Math.max(40, h * 0.55),
      fontSize: tokens.bodyFontSize,
      fontFamily: tokens.fontFamily,
      paddingX: 28,
      paddingY: 12,
    });
    if (titleMetric.clippedHorizontally) {
      w = Math.max(w, Math.min(368, titleMetric.recommendedWidth + 18));
    }

    if (node.subtitle) {
      const subMetric = measureTextLayoutMetrics({
        text: node.subtitle,
        boxWidth: w,
        boxHeight: Math.max(32, h * 0.45),
        fontSize: 10.5,
        fontFamily: tokens.fontFamily,
        paddingX: 24,
        paddingY: 8,
      });
      if (subMetric.clippedHorizontally) {
        w = Math.max(w, Math.min(340, subMetric.recommendedWidth + 16));
      }
      const isRichArch = Boolean(manifest && (manifest.category === 'architecture' || manifest.category === 'security_devops' || manifest.category === 'uml_c4'));
      const headerAndBadgeReserve = isRichArch ? 78 : 48;
      const neededTotalH = headerAndBadgeReserve + subMetric.recommendedHeight;
      if (neededTotalH > h || subMetric.clippedVertically) {
        h = Math.max(h, Math.min(280, neededTotalH));
      }
    }

    const erdCols = sel?.selectedProps?.columnsText;
    if (typeof erdCols === 'string' && manifest?.category === 'erd') {
      const lines = erdCols.split('\n').filter(Boolean).length;
      h = Math.max(h, 48 + lines * 20);
    }

    if (sel?.elementType === 'note') {
      const noteText = `${node.label}\n\n${node.subtitle ?? ''}`.trim();
      const nm = measureTextLayoutMetrics({
        text: noteText,
        boxWidth: w,
        boxHeight: h,
        fontSize: 15,
        fontFamily: 'virgil',
        paddingX: 24,
        paddingY: 28,
      });
      h = Math.max(h, Math.min(280, nm.recommendedHeight));
    }

    sized.set(node.ref, {
      w: snapGrid(Math.max(manifest?.minSize.width ?? 64, w)),
      h: snapGrid(Math.max(manifest?.minSize.height ?? 50, h)),
    });
  }

  function assignNodeStyleAndPosition(
    ref: string,
    x: number,
    y: number,
    width: number,
    height: number,
    idx: number,
  ): void {
    const node = plan.nodes.find((n) => n.ref === ref);
    const sel = selectionReport.selections[ref];
    const manifest = sel?.shapeId ? getSmartShapeManifest(sel.shapeId) : undefined;
    const isDark = tokens.themeMode === 'dark';

    let strokeColor = isDark
      ? '#60a5fa'
      : (manifest?.defaultStyle?.strokeColor ?? tokens.strokePrimary);
    let backgroundColor = isDark
      ? tokens.surfacePrimary
      : (manifest?.defaultStyle?.backgroundColor ?? tokens.surfacePrimary);

    if (sel?.elementType === 'note') {
      const notePalette = [
        { bg: '#bae6fd', stroke: '#0284c7' },
        { bg: '#fef08a', stroke: '#ca8a04' },
        { bg: '#bbf7d0', stroke: '#15803d' },
        { bg: '#fecdd3', stroke: '#e11d48' },
        { bg: '#e9d5ff', stroke: '#7e22ce' },
      ];
      const pal = notePalette[idx % notePalette.length];
      strokeColor = pal.stroke;
      backgroundColor = pal.bg;
    } else if (node?.domainKind === 'gateway' || node?.role === 'decision') {
      strokeColor = tokens.strokeAccent;
      backgroundColor = tokens.surfaceAccent;
    } else if (node?.domainKind === 'security' || sel?.shapeId?.startsWith('sec.')) {
      strokeColor = isDark ? '#fb7185' : '#be123c';
      backgroundColor = isDark ? '#3f1524' : '#fff1f2';
    } else if (sel?.shapeId?.startsWith('data.') || sel?.shapeId?.startsWith('de.')) {
      strokeColor = isDark ? '#34d399' : '#047857';
      backgroundColor = isDark ? '#0d3326' : '#ecfdf5';
    }

    // Guarantee WCAG contrast >= 3.8 between stroke/text and surface fill
    let contrastRatio = computeContrastRatio(strokeColor, backgroundColor, tokens.themeMode);
    if (contrastRatio < 3.8) {
      strokeColor = isDark ? '#f8fafc' : '#0f172a';
      contrastRatio = computeContrastRatio(strokeColor, backgroundColor, tokens.themeMode);
    }

    nodeGeom[ref] = {
      ref,
      x,
      y,
      width,
      height,
      strokeColor,
      backgroundColor,
      fillStyle: tokens.fillStyle,
      strokeWidth: 1.75,
      fontFamily: sel?.elementType === 'note' ? 'virgil' : tokens.fontFamily,
      fontSize: sel?.elementType === 'note' ? 15 : tokens.bodyFontSize,
      roundness: true,
      contrastRatio: Number(contrastRatio.toFixed(2)),
    };
  }

  // 2. Position nodes deterministically: try specialized composers first (radial/mindmap/swimlane/comparison), else grid or barycenter-ordered DAG
  const origin = {
    x: snapGrid(context.recommendedOrigin.x),
    y: snapGrid(context.recommendedOrigin.y),
  };

  const specialized = tryComputeSpecializedNodePositions({
    creatableNodes,
    plan,
    intent,
    sized,
    origin,
    gapX: tokens.nodeGapX,
    gapY: tokens.nodeGapY,
  });

  if (specialized) {
    creatableNodes.forEach((n, idx) => {
      const box = specialized[n.ref];
      if (box) {
        assignNodeStyleAndPosition(n.ref, box.x, box.y, box.width, box.height, idx);
      }
    });
  } else if (plan.layoutDirection === 'grid' || intent.diagramType === 'sticky_notes') {
    const cols = creatableNodes.length <= 2 ? creatableNodes.length : creatableNodes.length === 4 ? 2 : 3;
    const colWidths: number[] = [];
    const rowHeights: number[] = [];
    creatableNodes.forEach((n, idx) => {
      const sz = sized.get(n.ref)!;
      const col = idx % Math.max(1, cols);
      const row = Math.floor(idx / Math.max(1, cols));
      colWidths[col] = Math.max(colWidths[col] ?? 0, sz.w);
      rowHeights[row] = Math.max(rowHeights[row] ?? 0, sz.h);
    });

    const colOffsets: number[] = [origin.x];
    for (let c = 1; c < colWidths.length; c += 1) {
      colOffsets[c] = colOffsets[c - 1] + colWidths[c - 1] + tokens.nodeGapX * 0.65;
    }
    const rowOffsets: number[] = [origin.y];
    for (let r = 1; r < rowHeights.length; r += 1) {
      rowOffsets[r] = rowOffsets[r - 1] + rowHeights[r - 1] + tokens.nodeGapY * 0.72;
    }

    creatableNodes.forEach((n, idx) => {
      const sz = sized.get(n.ref)!;
      const col = idx % Math.max(1, cols);
      const row = Math.floor(idx / Math.max(1, cols));
      assignNodeStyleAndPosition(n.ref, colOffsets[col], rowOffsets[row], sz.w, sz.h, idx);
    });
  } else {
    const isHorizontal = plan.layoutDirection !== 'TD' && plan.layoutDirection !== 'BT';
    const layerBuckets = new Map<number, typeof creatableNodes>();
    for (const n of creatableNodes) {
      const arr = layerBuckets.get(n.layerIndex) ?? [];
      arr.push(n);
      layerBuckets.set(n.layerIndex, arr);
    }
    const sortedLayers = Array.from(layerBuckets.keys()).sort((a, b) => a - b);
    if (plan.layoutDirection === 'RL' || plan.layoutDirection === 'BT') {
      sortedLayers.reverse();
    }
    for (const l of sortedLayers) {
      layerBuckets.get(l)!.sort((a, b) => a.orderInLayer - b.orderInLayer);
    }
    orderLayersWithBarycenter(layerBuckets, sortedLayers, plan);

    const layerPrimaryMax = new Map<number, number>();
    const layerCrossTotal = new Map<number, number>();
    let maxCrossSpan = 0;

    for (const l of sortedLayers) {
      const bucket = layerBuckets.get(l) ?? [];
      let maxP = 0;
      let totalC = 0;
      bucket.forEach((n, idx) => {
        const sz = sized.get(n.ref)!;
        if (isHorizontal) {
          maxP = Math.max(maxP, sz.w);
          totalC += sz.h + (idx > 0 ? tokens.nodeGapY : 0);
        } else {
          maxP = Math.max(maxP, sz.h);
          totalC += sz.w + (idx > 0 ? tokens.nodeGapX : 0);
        }
      });
      layerPrimaryMax.set(l, maxP);
      layerCrossTotal.set(l, totalC);
      maxCrossSpan = Math.max(maxCrossSpan, totalC);
    }

    let primaryCursor = isHorizontal ? origin.x : origin.y;
    let colorIdx = 0;
    for (const l of sortedLayers) {
      const bucket = layerBuckets.get(l) ?? [];
      const pMax = layerPrimaryMax.get(l) ?? 200;
      const cTotal = layerCrossTotal.get(l) ?? 0;
      let crossCursor = (isHorizontal ? origin.y : origin.x) + Math.max(0, (maxCrossSpan - cTotal) / 2);

      for (const n of bucket) {
        const sz = sized.get(n.ref)!;
        const x = isHorizontal
          ? snapGrid(primaryCursor + (pMax - sz.w) / 2)
          : snapGrid(crossCursor);
        const y = isHorizontal
          ? snapGrid(crossCursor)
          : snapGrid(primaryCursor + (pMax - sz.h) / 2);

        assignNodeStyleAndPosition(n.ref, x, y, sz.w, sz.h, colorIdx++);
        crossCursor += isHorizontal ? sz.h + tokens.nodeGapY : sz.w + tokens.nodeGapX;
      }
      primaryCursor += pMax + (isHorizontal ? tokens.nodeGapX : tokens.nodeGapY);
    }
  }

  // 3. Separate overlapping section zone bands cleanly OR frame cohesive single group
  const frames: PlannedSectionFrame[] = [];
  if (intent.styleHints.wrapInFrames && plan.sections.length > 0 && creatableNodes.length > 0) {
    if (plan.sections.length >= 2) {
      // First deduplicate section membership so each node belongs to at most one frame
      const claimedRefs = new Set<string>();
      const normalizedSections = plan.sections
        .map((sec, sIdx) => {
          const refs = sec.nodeRefs.filter((r) => {
            if (!nodeGeom[r] || claimedRefs.has(r)) return false;
            claimedRefs.add(r);
            return true;
          });
          return {
            sec,
            title: sec.title?.trim() || `Sekcja ${sIdx + 1}`,
            refs,
          };
        })
        .filter((s) => s.refs.length > 0);

      // Order sections by their leftmost (or topmost) node so natural left-to-right flow doesn't invert sections
      const isHoriz = plan.layoutDirection !== 'TD' && plan.layoutDirection !== 'BT';
      normalizedSections.sort((a, b) => {
        const aCoord = Math.min(...a.refs.map((r) => (isHoriz ? nodeGeom[r].x : nodeGeom[r].y)));
        const bCoord = Math.min(...b.refs.map((r) => (isHoriz ? nodeGeom[r].x : nodeGeom[r].y)));
        return aCoord - bCoord;
      });

      const placedFrameBoxes: BoundingBox[] = [];
      const minFrameGap = 56;

      normalizedSections.forEach(({ sec, title, refs }) => {
        let minX = Math.min(...refs.map((r) => nodeGeom[r].x));
        let minY = Math.min(...refs.map((r) => nodeGeom[r].y));
        let maxX = Math.max(...refs.map((r) => nodeGeom[r].x + nodeGeom[r].width));
        let maxY = Math.max(...refs.map((r) => nodeGeom[r].y + nodeGeom[r].height));

        const headerExtra = 26;
        let frameBox: BoundingBox = {
          x: minX - tokens.framePadding,
          y: minY - tokens.framePadding - headerExtra,
          width: maxX - minX + tokens.framePadding * 2,
          height: maxY - minY + tokens.framePadding * 2 + headerExtra,
        };

        // Iteratively shift entire section out of any overlap with already placed section frames
        for (let guard = 0; guard < 12; guard += 1) {
          const collider = placedFrameBoxes.find(
            (pb) =>
              !(
                frameBox.x + frameBox.width + minFrameGap <= pb.x ||
                pb.x + pb.width + minFrameGap <= frameBox.x ||
                frameBox.y + frameBox.height + minFrameGap <= pb.y ||
                pb.y + pb.height + minFrameGap <= frameBox.y
              ),
          );
          if (!collider) break;
          if (isHoriz) {
            const shiftX = snapGrid(collider.x + collider.width + minFrameGap - frameBox.x);
            refs.forEach((r) => {
              nodeGeom[r].x += shiftX;
            });
            minX += shiftX;
            maxX += shiftX;
            frameBox = { ...frameBox, x: minX - tokens.framePadding };
          } else {
            const shiftY = snapGrid(collider.y + collider.height + minFrameGap - frameBox.y);
            refs.forEach((r) => {
              nodeGeom[r].y += shiftY;
            });
            minY += shiftY;
            maxY += shiftY;
            frameBox = { ...frameBox, y: minY - tokens.framePadding - headerExtra };
          }
        }

        placedFrameBoxes.push(frameBox);

        frames.push({
          sectionId: sec.id,
          title,
          x: frameBox.x,
          y: frameBox.y,
          width: frameBox.width,
          height: frameBox.height,
          strokeColor: sec.accentColor || tokens.frameStroke,
          backgroundColor: tokens.frameFill,
        });
      });
    } else {
      const allBoxes = Object.values(nodeGeom).map((g) => ({
        x: g.x,
        y: g.y,
        width: g.width,
        height: g.height,
      }));
      if (allBoxes.length > 0) {
        const minX = Math.min(...allBoxes.map((b) => b.x));
        const minY = Math.min(...allBoxes.map((b) => b.y));
        const maxX = Math.max(...allBoxes.map((b) => b.x + b.width));
        const maxY = Math.max(...allBoxes.map((b) => b.y + b.height));
        frames.push({
          sectionId: plan.sections[0].id,
          title: plan.sections[0].title?.trim() || plan.title,
          x: minX - tokens.framePadding,
          y: minY - tokens.framePadding - 26,
          width: maxX - minX + tokens.framePadding * 2,
          height: maxY - minY + tokens.framePadding * 2 + 26,
          strokeColor: tokens.frameStroke,
          backgroundColor: tokens.frameFill,
        });
      }
    }
  }

  // 4. Plan edge routes & parallel lane offsets
  const edges: Record<string, PlannedEdgeRouteHint> = {};
  const pairCount = new Map<string, number>();
  for (const edge of plan.edges) {
    const pairKey = [edge.fromRef, edge.toRef].sort().join('|');
    const idx = pairCount.get(pairKey) ?? 0;
    pairCount.set(pairKey, idx + 1);

    const fromG = nodeGeom[edge.fromRef];
    const toG = nodeGeom[edge.toRef];
    const dx = fromG && toG ? toG.x + toG.width / 2 - (fromG.x + fromG.width / 2) : 100;
    const dy = fromG && toG ? toG.y + toG.height / 2 - (fromG.y + fromG.height / 2) : 0;

    const horizontalDominant = Math.abs(dx) >= Math.abs(dy);
    const fromSide = horizontalDominant ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'bottom' : 'top');
    const toSide = horizontalDominant ? (dx >= 0 ? 'left' : 'right') : (dy >= 0 ? 'top' : 'bottom');

    edges[edge.ref] = {
      ref: edge.ref,
      fromRef: edge.fromRef,
      toRef: edge.toRef,
      fromSide,
      toSide,
      elbowed: edge.elbowed ?? true,
      dashed: Boolean(edge.dashed),
      strokeColor:
        edge.styleVariant === 'error'
          ? tokens.edgeError
          : edge.styleVariant === 'async'
            ? tokens.edgeAsync
            : tokens.edgePrimary,
      laneOffset: idx * 14,
    };
  }

  const geomValues = Object.values(nodeGeom);
  const totalEstimatedBounds: BoundingBox =
    geomValues.length > 0
      ? {
          x: Math.min(...geomValues.map((g) => g.x)),
          y: Math.min(...geomValues.map((g) => g.y)),
          width:
            Math.max(...geomValues.map((g) => g.x + g.width)) -
            Math.min(...geomValues.map((g) => g.x)),
          height:
            Math.max(...geomValues.map((g) => g.y + g.height)) -
            Math.min(...geomValues.map((g) => g.y)),
        }
      : { x: origin.x, y: origin.y, width: 400, height: 240 };

  const minContrastRatio =
    geomValues.length > 0
      ? Math.min(...geomValues.map((g) => g.contrastRatio))
      : 7;

  return {
    tokens,
    nodes: nodeGeom,
    edges,
    frames,
    anchorOrigin: origin,
    totalEstimatedBounds,
    minContrastRatio,
  };
}
