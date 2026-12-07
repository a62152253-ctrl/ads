import type { BaseElement, BinaryFileData, BoundingBox, ThemeMode } from '../../core/types';
import { getElementBounds, getGroupBounds, normalizeRect } from '../../geometry/Bounds';
import { lineIntersectsBox } from '../../geometry/Intersections';
import { getAbsolutePoints } from '../../geometry/LinearGeometry';
import { CanvasRenderer } from '../../rendering/CanvasRenderer';
import { measureTextLayoutMetrics } from '../../rendering/TextRenderer';
import { getFrontendCodePayload } from '../../smart/codeBridge';
import { evaluateSmartBlock } from '../../smart/coreRegistry';
import { getSmartBlockPayload } from '../../smart/types';
import type { VisualInspectionMetrics, VisualInspectionReport, VisualIssue } from '../pipeline/types';

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  indigo: '#4f46e5',
  slate: '#475569',
  gray: '#64748b',
  grey: '#64748b',
  yellow: '#facc15',
};

export function parseCssColor(raw: string | undefined): RgbColor | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none' || s === 'inherit') return null;

  const named = NAMED_COLORS[s];
  const target = named ?? s;

  if (target.startsWith('#')) {
    const hex = target.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
      return { r, g, b, a };
    }
  }

  const rgbMatch = target.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*([0-9.]+))?\s*\)$/,
  );
  if (rgbMatch) {
    return {
      r: Math.min(255, Number(rgbMatch[1])),
      g: Math.min(255, Number(rgbMatch[2])),
      b: Math.min(255, Number(rgbMatch[3])),
      a: rgbMatch[4] !== undefined ? Math.max(0, Math.min(1, Number(rgbMatch[4]))) : 1,
    };
  }
  return null;
}

function relativeLuminance(c: RgbColor): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

function blendColors(fg: RgbColor, bg: RgbColor): RgbColor {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

export function computeContrastRatio(foreground: string, background: string, theme: ThemeMode): number {
  const themeBg: RgbColor =
    theme === 'dark' ? { r: 18, g: 18, b: 18, a: 1 } : { r: 255, g: 255, b: 255, a: 1 };
  const rawBg = parseCssColor(background);
  const effectiveBg = rawBg ? (rawBg.a < 1 ? blendColors(rawBg, themeBg) : rawBg) : themeBg;

  const rawFg = parseCssColor(foreground);
  if (!rawFg) return 7;
  const effectiveFg = rawFg.a < 1 ? blendColors(rawFg, effectiveBg) : rawFg;

  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(effectiveBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function boxesIntersect(a: BoundingBox, b: BoundingBox, minMargin = 4): boolean {
  return !(
    a.x + a.width + minMargin <= b.x ||
    b.x + b.width + minMargin <= a.x ||
    a.y + a.height + minMargin <= b.y ||
    b.y + b.height + minMargin <= a.y
  );
}

function intersectionArea(a: BoundingBox, b: BoundingBox): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return ox * oy;
}

export interface OffscreenInspectOptions {
  elements: BaseElement[];
  files: Record<string, BinaryFileData>;
  theme: ThemeMode;
  targetGeneratedIds?: string[];
  measureContext?: CanvasRenderingContext2D | null;
  executionMode?: 'diagram' | 'chart' | 'tool_plan';
}

interface OffscreenRenderAttempt {
  renderedOffscreen: boolean;
  width: number;
  height: number;
  pixelCoverageRatio: number;
  context2d: CanvasRenderingContext2D | null;
}

/**
 * Offscreen Staging Visual Inspector (Stages 10, 13, 16).
 * Renders the staging scene onto an invisible detached offscreen canvas when 2D canvas is available,
 * and computes exact typography clipping, WCAG contrast, overlap, routing, and alignment metrics.
 */
export class OffscreenVisualInspector {
  private readonly renderer = new CanvasRenderer();
  private detachedCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;

  private attemptOffscreenRender(
    elements: BaseElement[],
    files: Record<string, BinaryFileData>,
    theme: ThemeMode,
  ): OffscreenRenderAttempt {
    const active = elements.filter((e) => !e.isDeleted);
    const bounds = getGroupBounds(active);
    const pad = 60;
    const width = Math.min(2400, Math.max(480, Math.ceil((bounds?.width ?? 640) + pad * 2)));
    const height = Math.min(1800, Math.max(360, Math.ceil((bounds?.height ?? 400) + pad * 2)));
    const camera = bounds
      ? {
          zoom: Math.min(1, Math.min((width - pad * 2) / Math.max(1, bounds.width), (height - pad * 2) / Math.max(1, bounds.height))),
          scrollX: pad - bounds.x * Math.min(1, Math.min((width - pad * 2) / Math.max(1, bounds.width), (height - pad * 2) / Math.max(1, bounds.height))),
          scrollY: pad - bounds.y * Math.min(1, Math.min((width - pad * 2) / Math.max(1, bounds.width), (height - pad * 2) / Math.max(1, bounds.height))),
        }
      : { zoom: 1, scrollX: 0, scrollY: 0 };

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      if (typeof OffscreenCanvas !== 'undefined') {
        const off = new OffscreenCanvas(width, height);
        this.detachedCanvas = off;
        ctx = off.getContext('2d') as unknown as CanvasRenderingContext2D | null;
      } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        this.detachedCanvas = canvas;
        ctx = canvas.getContext('2d');
      }
    } catch {
      ctx = null;
    }

    if (!ctx) {
      // Headless environment fallback: compute deterministic coverage ratio from element area vs scene area
      const sceneArea = Math.max(1, (bounds?.width ?? 640) * (bounds?.height ?? 400));
      const unionArea = active
        .filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line')
        .reduce((acc, e) => {
          const b = getElementBounds(e);
          return acc + b.width * b.height;
        }, 0);
      return {
        renderedOffscreen: false,
        width,
        height,
        pixelCoverageRatio: Number(Math.min(1, unionArea / sceneArea).toFixed(3)),
        context2d: null,
      };
    }

    try {
      this.renderer.renderScene(
        ctx,
        width,
        height,
        active,
        files,
        camera,
        theme,
        false,
        20,
      );

      let nonBgPixels = 0;
      let sampledPixels = 0;
      try {
        const img = ctx.getImageData(0, 0, width, height);
        const data = img.data;
        const bgR = theme === 'dark' ? 18 : 255;
        const bgG = theme === 'dark' ? 18 : 255;
        const bgB = theme === 'dark' ? 18 : 255;
        // Stride sampling for high speed (< 2ms)
        const stride = 16;
        for (let i = 0; i < data.length; i += 4 * stride) {
          sampledPixels += 1;
          const dr = Math.abs(data[i] - bgR);
          const dg = Math.abs(data[i + 1] - bgG);
          const db = Math.abs(data[i + 2] - bgB);
          if (dr + dg + db > 18) {
            nonBgPixels += 1;
          }
        }
      } catch {
        // Ignore tainted canvas readback
      }

      const ratio = sampledPixels > 0 ? nonBgPixels / sampledPixels : 0.25;
      return {
        renderedOffscreen: true,
        width,
        height,
        pixelCoverageRatio: Number(ratio.toFixed(3)),
        context2d: ctx,
      };
    } catch {
      return {
        renderedOffscreen: false,
        width,
        height,
        pixelCoverageRatio: 0.25,
        context2d: null,
      };
    }
  }

  public inspect(options: OffscreenInspectOptions): VisualInspectionReport {
    const t0 = Date.now();
    const active = options.elements.filter((e) => !e.isDeleted);
    const targetSet =
      options.targetGeneratedIds && options.targetGeneratedIds.length > 0
        ? new Set(options.targetGeneratedIds)
        : null;

    const renderInfo = this.attemptOffscreenRender(
      active,
      options.files,
      options.theme,
    );
    const measureCtx = options.measureContext ?? renderInfo.context2d ?? null;

    const issues: VisualIssue[] = [];
    const targetElements = targetSet
      ? active.filter((e) => targetSet.has(e.id))
      : active;

    const getChartGroupId = (e: BaseElement): string | undefined =>
      e.customData && typeof e.customData === 'object'
        ? ((e.customData as { chartGroupId?: unknown }).chartGroupId as string | undefined)
        : undefined;
    const isIllustrationPart = (e: BaseElement): boolean =>
      Boolean(e.customData && typeof e.customData === 'object' && (e.customData as { illustrationPart?: unknown }).illustrationPart);
    const isConnector = (e: BaseElement) =>
      e.type === 'arrow' || e.type === 'line' || e.type === 'bezier';
    const isFreeStrokeOrAnnotation = (e: BaseElement) =>
      e.type === 'freedraw' ||
      e.type === 'pencil' ||
      e.type === 'pen' ||
      e.type === 'brush' ||
      e.type === 'marker' ||
      e.type === 'calligraphy' ||
      e.type === 'spray' ||
      e.type === 'bezier' ||
      e.type === 'step' ||
      e.type === 'tape' ||
      e.type === 'redact';
    const isShapeNode = (e: BaseElement) => e.type !== 'frame' && !isConnector(e);

    const nodes = active.filter(isShapeNode);
    const targetNodes = targetElements.filter(isShapeNode);
    const frames = active.filter((e) => e.type === 'frame');
    const frameMap = new Map(frames.map((f) => [f.id, getElementBounds(f)]));
    const connectors = targetElements.filter(isConnector);

    let overlapPairCount = 0;
    let clippedTextCount = 0;
    let lowContrastCount = 0;
    let edgeNodeCrossingCount = 0;
    let frameOverflowCount = 0;

    // 1. Offscreen empty check
    if (targetNodes.length > 0 && renderInfo.renderedOffscreen && renderInfo.pixelCoverageRatio < 0.002) {
      issues.push({
        id: 'vis_empty_offscreen',
        severity: 'critical',
        kind: 'offscreen_empty_render',
        elementId: targetNodes[0].id,
        message: 'Offscreen rendering returned nearly empty pixel coverage despite generated nodes.',
      });
    }

    // 2. Degenerate bounds, Smart Block & HTML/CSS validation, Text clipping & Contrast
    for (const el of targetElements) {
      const b = getElementBounds(el);
      const isThinStroke = isConnector(el) || isFreeStrokeOrAnnotation(el) || isIllustrationPart(el);
      if (
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        !Number.isFinite(b.width) ||
        !Number.isFinite(b.height) ||
        (isThinStroke ? (b.width < 1 && b.height < 1) : (b.width < 12 || b.height < 12))
      ) {
        issues.push({
          id: `vis_deg_${el.id}`,
          severity: 'critical',
          kind: 'degenerate_bounds',
          elementId: el.id,
          message: `Element ${el.id} ma nieprawidłowe lub zdegenerowane wymiary (${Math.round(b.width)}x${Math.round(b.height)}).`,
        });
        continue;
      }

      // Check HTML+CSS payload validity & text capacity fit
      const htmlPayload = getFrontendCodePayload(el);
      if (htmlPayload?.enabled) {
        const rawHtml = htmlPayload.html || '';
        const rawCss = htmlPayload.css || '';
        if (/<script\b/i.test(rawHtml) || /\son[a-z]+\s*=/i.test(rawHtml) || /javascript:/i.test(rawHtml) || /@import/i.test(rawCss)) {
          issues.push({
            id: `vis_html_unsafe_${el.id}`,
            severity: 'critical',
            kind: 'html_css_invalid',
            elementId: el.id,
            message: `Element ${el.id} zawiera niezsanityzowany kod HTML/CSS.`,
          });
        }
        if (!rawHtml.trim()) {
          issues.push({
            id: `vis_html_empty_${el.id}`,
            severity: 'major',
            kind: 'html_css_invalid',
            elementId: el.id,
            message: `Element ${el.id} ma włączony Live HTML, ale pusty szablon HTML.`,
          });
        } else {
          const strippedText = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const estAreaNeed = strippedText.length * 145;
          if (estAreaNeed > b.width * b.height * 1.45 && b.width < 320) {
            clippedTextCount += 1;
            issues.push({
              id: `vis_html_clip_${el.id}`,
              severity: 'minor',
              kind: 'text_overflow',
              elementId: el.id,
              message: `Widget HTML "${strippedText.slice(0, 26)}" może wymagać większego kontenera.`,
              metrics: {
                recommendedWidth: Math.min(360, Math.round(b.width + 44)),
                recommendedHeight: Math.min(240, Math.round(b.height + 28)),
              },
            });
          }
        }
      }

      // Check Smart Block evaluation & text sizing
      const smartPayload = getSmartBlockPayload(el);
      if (smartPayload) {
        const evaluated = evaluateSmartBlock(el);
        if (!evaluated) {
          issues.push({
            id: `vis_smart_fail_${el.id}`,
            severity: 'critical',
            kind: 'html_css_invalid',
            elementId: el.id,
            message: `Smart Block "${smartPayload.shapeId}" nie przeszedł ewaluacji renderera.`,
          });
        } else {
          // Inspect text primitives for clipping inside Smart Block
          const titleStr = String(evaluated.instance.props.title ?? el.text ?? '');
          const subtitleStr = String(evaluated.instance.props.subtitle ?? '');
          const colsStr = String(evaluated.instance.props.columnsText ?? '');

          if (titleStr) {
            const tm = measureTextLayoutMetrics({
              text: titleStr,
              boxWidth: b.width - 20,
              boxHeight: Math.max(32, b.height * 0.52),
              fontSize: Math.min(15, el.fontSize ?? 14),
              fontFamily: el.fontFamily ?? 'helvetica',
              paddingX: 16,
              paddingY: 8,
              ctx: measureCtx,
            });
            if (tm.clippedHorizontally || (tm.lines.length > 2 && b.height < 84)) {
              clippedTextCount += 1;
              issues.push({
                id: `vis_clip_smart_${el.id}`,
                severity: 'major',
                kind: 'text_clipped',
                elementId: el.id,
                message: `Tytuł Smart Blocka "${titleStr.slice(0, 32)}" może być przycięty w ${Math.round(b.width)}x${Math.round(b.height)}px.`,
                suggestedFix: `Poszerz blok do min. ${Math.max(b.width, tm.recommendedWidth + 24)}px.`,
                metrics: {
                  recommendedWidth: Math.max(Math.round(b.width), tm.recommendedWidth + 24),
                  recommendedHeight: Math.max(Math.round(b.height), evaluated.manifest.minSize.height),
                },
              });
            }
          }

          if (subtitleStr) {
            const sm = measureTextLayoutMetrics({
              text: subtitleStr,
              boxWidth: b.width - 20,
              boxHeight: Math.max(24, b.height * 0.45),
              fontSize: 11,
              fontFamily: el.fontFamily ?? 'helvetica',
              paddingX: 18,
              paddingY: 6,
              ctx: measureCtx,
            });
            if (sm.clippedVertically || (sm.lines.length > 2 && b.height < 96)) {
              clippedTextCount += 1;
              issues.push({
                id: `vis_clip_sub_${el.id}`,
                severity: 'minor',
                kind: 'text_overflow',
                elementId: el.id,
                message: `Podtytuł Smart Blocka na elemencie ${el.id} wymaga większego marginesu pionowego.`,
                metrics: {
                  recommendedWidth: Math.max(Math.round(b.width), sm.recommendedWidth + 20),
                  recommendedHeight: Math.max(Math.round(b.height), b.height + 24),
                },
              });
            }
          }

          if (colsStr && evaluated.manifest.category === 'erd') {
            const colLines = colsStr.split('\n').filter(Boolean);
            const neededH = 42 + colLines.length * 20;
            if (neededH > b.height) {
              clippedTextCount += 1;
              issues.push({
                id: `vis_clip_erd_${el.id}`,
                severity: 'major',
                kind: 'text_clipped',
                elementId: el.id,
                message: `Tabela ERD "${titleStr}" ma ${colLines.length} kolumn, ale wysokość ${Math.round(b.height)}px obcina dolne pola (potrzeba ~${neededH}px).`,
                metrics: {
                  recommendedWidth: Math.round(b.width),
                  recommendedHeight: neededH + 10,
                },
              });
            }
          }
        }
      } else if (isShapeNode(el) && el.text && el.text.trim() && !(getChartGroupId(el) && el.type === 'text')) {
        const padX = el.type === 'diamond' ? Math.max(36, b.width * 0.34) : el.type === 'note' ? 24 : 18;
        const padY = el.type === 'diamond' ? Math.max(28, b.height * 0.3) : 16;
        const metrics = measureTextLayoutMetrics({
          text: el.text,
          boxWidth: b.width,
          boxHeight: b.height,
          fontSize: el.fontSize ?? (el.type === 'note' ? 16 : 18),
          fontFamily: el.fontFamily,
          paddingX: padX,
          paddingY: padY,
          ctx: measureCtx,
        });
        if (metrics.clippedHorizontally || metrics.clippedVertically) {
          clippedTextCount += 1;
          issues.push({
            id: `vis_clip_${el.id}`,
            severity: metrics.clippedVertically ? 'critical' : 'major',
            kind: 'text_clipped',
            elementId: el.id,
            message: `Tekst w elemencie ${el.type} ("${el.text.slice(0, 28)}") nie mieści się w ${Math.round(b.width)}x${Math.round(b.height)}px.`,
            suggestedFix: `Rozszerz do ${metrics.recommendedWidth}x${metrics.recommendedHeight}px.`,
            metrics: {
              recommendedWidth: metrics.recommendedWidth,
              recommendedHeight: metrics.recommendedHeight,
            },
          });
        }
      }

      // Contrast checks
      if (
        isShapeNode(el) &&
        !isFreeStrokeOrAnnotation(el) &&
        !isIllustrationPart(el) &&
        el.type !== 'image' &&
        el.type !== 'embeddable' &&
        el.strokeColor !== 'transparent'
      ) {
        const effectiveFill =
          el.fillStyle === 'none' || !el.backgroundColor || el.backgroundColor === 'transparent'
            ? (options.theme === 'dark' ? '#121212' : '#ffffff')
            : el.backgroundColor;
        const textFg = el.type === 'note' ? '#1e293b' : el.strokeColor;
        const ratio = computeContrastRatio(textFg, effectiveFill, options.theme);
        if (ratio < 3.4) {
          lowContrastCount += 1;
          issues.push({
            id: `vis_contrast_${el.id}`,
            severity: ratio < 2.2 ? 'critical' : 'major',
            kind: 'low_contrast',
            elementId: el.id,
            message: `Niski kontrast (${ratio.toFixed(2)}:1) między obrysem/tekstem (${textFg}) a tłem (${effectiveFill}).`,
            metrics: { contrastRatio: Number(ratio.toFixed(2)) },
          });
        }
      }

      // Frame containment & header bar zone check
      if (isShapeNode(el) && el.frameId) {
        const fb = frameMap.get(el.frameId);
        if (fb) {
          if (b.y < fb.y + 24 && b.x < fb.x + Math.min(fb.width * 0.75, 220)) {
            frameOverflowCount += 1;
            issues.push({
              id: `vis_frame_hdr_${el.id}`,
              severity: 'minor',
              kind: 'frame_header_collision',
              elementId: el.id,
              secondaryElementId: el.frameId,
              message: `Element ${el.id} wchodzi w nagłówek ramki ${el.frameId}.`,
            });
          } else if (
            b.x < fb.x + 8 ||
            b.y < fb.y + 18 ||
            b.x + b.width > fb.x + fb.width - 8 ||
            b.y + b.height > fb.y + fb.height - 8
          ) {
            frameOverflowCount += 1;
            issues.push({
              id: `vis_frame_ovf_${el.id}`,
              severity: 'major',
              kind: 'frame_overflow',
              elementId: el.id,
              secondaryElementId: el.frameId,
              message: `Element ${el.id} wystaje poza bezpieczny obszar swojej ramki ${el.frameId}.`,
            });
          }
        }
      }
    }

    // 3. Node-to-node overlap detection (checking target nodes against ALL active nodes)
    const seenPairs = new Set<string>();
    for (const aEl of targetNodes) {
      const aBox = getElementBounds(aEl);
      for (const bEl of nodes) {
        if (aEl.id === bEl.id) continue;
        if (isIllustrationPart(aEl) || isIllustrationPart(bEl)) continue;
        const gA = getChartGroupId(aEl);
        const gB = getChartGroupId(bEl);
        if (gA && gA === gB) continue;
        const pairKey = aEl.id < bEl.id ? `${aEl.id}|${bEl.id}` : `${bEl.id}|${aEl.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const bBox = getElementBounds(bEl);
        if (boxesIntersect(aBox, bBox, 8)) {
          const overlapArea = intersectionArea(aBox, bBox);
          // Intentional annotations/overlays (brushes, markers, redact, tape, step badges, callouts) are allowed to sit on target elements
          const isIntentionalOverlay =
            options.executionMode === 'tool_plan' ||
            isFreeStrokeOrAnnotation(aEl) ||
            isFreeStrokeOrAnnotation(bEl) ||
            aEl.type === 'callout' ||
            bEl.type === 'callout';
          if (!isIntentionalOverlay) {
            overlapPairCount += 1;
            issues.push({
              id: `vis_ovl_${pairKey}`,
              severity: overlapArea > 0 ? 'critical' : 'major',
              kind: 'element_overlap',
              elementId: aEl.id,
              secondaryElementId: bEl.id,
              message: `Nakładanie lub zbyt mały odstęp między elementami ${aEl.id} i ${bEl.id}.`,
              metrics: { overlapArea: Math.round(overlapArea) },
            });
          }
        }
      }
    }

    // 4. Edge-through-node intersection check
    for (const edge of connectors) {
      if (getChartGroupId(edge)) continue;
      if (!edge.startBinding?.elementId && !edge.endBinding?.elementId) continue;
      const pts = getAbsolutePoints(edge);
      if (pts.length < 2) continue;
      const startId = edge.startBinding?.elementId;
      const endId = edge.endBinding?.elementId;

      for (const node of nodes) {
        if (node.id === startId || node.id === endId || isFreeStrokeOrAnnotation(node)) continue;
        const nb = getElementBounds(node);
        const shrunk: BoundingBox = {
          x: nb.x + 4,
          y: nb.y + 4,
          width: Math.max(4, nb.width - 8),
          height: Math.max(4, nb.height - 8),
        };
        let crosses = false;
        for (let i = 0; i < pts.length - 1; i += 1) {
          if (lineIntersectsBox(pts[i], pts[i + 1], shrunk)) {
            crosses = true;
            break;
          }
        }
        if (crosses) {
          edgeNodeCrossingCount += 1;
          issues.push({
            id: `vis_cross_${edge.id}_${node.id}`,
            severity: 'major',
            kind: 'edge_crosses_node',
            elementId: edge.id,
            secondaryElementId: node.id,
            message: `Łącznik ${edge.id} przecina niezwiązany blok ${node.id}.`,
          });
          break;
        }
      }
    }

    // 5. Alignment & sizing consistency check among generated nodes
    let alignmentDriftPx = 0;
    let sizeVarianceScore = 100;
    const alignNodes = targetNodes.filter((n) => !getChartGroupId(n));
    if (alignNodes.length >= 2) {
      const boxes = alignNodes.map((n) => getElementBounds(n));
      // Detect near-aligned rows/cols with small jitter (3..14px)
      let driftHits = 0;
      let totalDrift = 0;
      for (let i = 0; i < boxes.length; i += 1) {
        for (let j = i + 1; j < boxes.length; j += 1) {
          const dy = Math.abs(boxes[i].y - boxes[j].y);
          const dx = Math.abs(boxes[i].x - boxes[j].x);
          if (dy > 2 && dy <= 14) {
            driftHits += 1;
            totalDrift += dy;
          }
          if (dx > 2 && dx <= 14) {
            driftHits += 1;
            totalDrift += dx;
          }
        }
      }
      alignmentDriftPx = driftHits > 0 ? Math.round(totalDrift / driftHits) : 0;
      if (alignmentDriftPx >= 4) {
        issues.push({
          id: 'vis_align_drift',
          severity: 'minor',
          kind: 'alignment_jitter',
          elementId: alignNodes[0].id,
          message: `Wykryto drobne rozjechanie wyrównania wierszy/kolumn (~${alignmentDriftPx}px).`,
        });
      }

      // Check sibling height variance on same row
      const rowGroups = new Map<number, BaseElement[]>();
      for (const n of alignNodes) {
        const b = getElementBounds(n);
        const rowBucket = Math.round(b.y / 40) * 40;
        const arr = rowGroups.get(rowBucket) ?? [];
        arr.push(n);
        rowGroups.set(rowBucket, arr);
      }
      let variancePenalty = 0;
      for (const rowNodes of rowGroups.values()) {
        if (rowNodes.length < 2) continue;
        const heights = rowNodes.map((n) => getElementBounds(n).height);
        const diff = Math.max(...heights) - Math.min(...heights);
        if (diff > 24 && diff < 70) {
          variancePenalty += 10;
        }
      }
      sizeVarianceScore = Math.max(50, 100 - variancePenalty);
    }

    // 6. Whitespace balance
    const genBounds = getGroupBounds(targetElements);
    let whitespaceRatio = 0.45;
    if (genBounds) {
      const totalArea = Math.max(1, genBounds.width * genBounds.height);
      const nodeArea = targetNodes.reduce((s, n) => {
        const b = getElementBounds(n);
        return s + b.width * b.height;
      }, 0);
      whitespaceRatio = Number(Math.max(0, Math.min(1, 1 - nodeArea / totalArea)).toFixed(3));
    }

    const criticalCount = issues.filter((i) => i.severity === 'critical').length;
    const majorCount = issues.filter((i) => i.severity === 'major').length;
    const minorCount = issues.filter((i) => i.severity === 'minor').length;

    const rawScore = 100 - criticalCount * 22 - majorCount * 9 - minorCount * 3;
    const visualScore = Math.max(0, Math.min(100, rawScore));

    const metrics: VisualInspectionMetrics = {
      activeGeneratedCount: targetElements.length,
      overlapPairCount,
      clippedTextCount,
      lowContrastCount,
      edgeNodeCrossingCount,
      frameOverflowCount,
      alignmentDriftPx,
      sizeVarianceScore,
      whitespaceRatio,
      pixelCoverageRatio: renderInfo.pixelCoverageRatio,
      renderedOffscreen: renderInfo.renderedOffscreen,
      offscreenWidth: renderInfo.width,
      offscreenHeight: renderInfo.height,
      renderDurationMs: Math.max(1, Date.now() - t0),
    };

    return {
      passed: criticalCount === 0 && visualScore >= 72,
      visualScore,
      metrics,
      issues,
    };
  }

  public captureDataUrl(): string | null {
    try {
      if (
        this.detachedCanvas &&
        'toDataURL' in this.detachedCanvas &&
        typeof (this.detachedCanvas as HTMLCanvasElement).toDataURL === 'function'
      ) {
        return (this.detachedCanvas as HTMLCanvasElement).toDataURL('image/png');
      }
    } catch {
      // Ignore offscreen export failure in headless contexts
    }
    return null;
  }

  public dispose(): void {
    if (this.detachedCanvas && 'width' in this.detachedCanvas) {
      try {
        this.detachedCanvas.width = 0;
        this.detachedCanvas.height = 0;
      } catch {
        // Ignore cleanup errors
      }
    }
    this.detachedCanvas = null;
  }
}

export function normalizeRectBox(el: BaseElement): BoundingBox {
  return normalizeRect(el.x, el.y, el.width, el.height);
}
