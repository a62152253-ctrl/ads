import type {
  ArrowEndBinding,
  ArrowheadType,
  BaseElement,
  BezierNode,
  BlendMode,
  CustomShapeKind,
  ElementBinding,
  ElementConstraints,
  ElementType,
  FontFamily,
  FrameAutoLayoutSpec,
  ImageCrop,
  ImageCropShape,
  Point,
  PrototypeLinkSpec,
  RedactMode,
  RichTextRun,
  SceneData,
  StepPreset,
  TextAlign,
  VectorEffectsSpec,
} from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { sanitizeEmbedUrl } from '../elements/EmbeddableElement';

interface ExcalidrawV2File {
  type: 'excalidraw';
  version: 2;
  source: string;
  elements: Array<Record<string, unknown>>;
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
}

const VALID_TYPES = new Set<string>([
  'rectangle',
  'diamond',
  'ellipse',
  'triangle',
  'polygon',
  'star',
  'arc',
  'callout',
  'custom',
  'line',
  'arrow',
  'bezier',
  'freedraw',
  'pencil',
  'pen',
  'brush',
  'marker',
  'calligraphy',
  'spray',
  'text',
  'image',
  'frame',
  'note',
  'step',
  'tape',
  'redact',
  'embeddable',
]);

const VALID_ARROWHEADS = new Set<ArrowheadType>(['none', 'arrow', 'triangle', 'dot', 'bar']);
const VALID_FONTS = new Set<FontFamily>(['virgil', 'helvetica', 'cascadia']);
const VALID_ALIGNS = new Set<TextAlign>(['left', 'center', 'right']);
const VALID_CUSTOM_KINDS = new Set<CustomShapeKind>(['heart', 'cloud', 'callout', 'bolt']);
const VALID_CROP_SHAPES = new Set<ImageCropShape>(['rect', 'rounded', 'circle', 'hex']);
const VALID_STEP_PRESETS = new Set<StepPreset>(['number', 'check', 'cross', 'warn', 'star']);
const VALID_REDACT_MODES = new Set<RedactMode>(['pixelate', 'blur', 'solid']);

function sanitizeImportedLink(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}

export function exportToExcalidrawJson(scene: SceneData): string {
  const payload: ExcalidrawV2File = {
    type: 'excalidraw',
    version: 2,
    source: 'https://excalicanvas.local',
    elements: scene.elements
      .filter((el) => !el.isDeleted)
      .map((el) => ({
        ...el,
        roundness:
          el.roundness || (typeof el.cornerRadius === 'number' && el.cornerRadius > 0)
            ? el.cornerRadius !== undefined
              ? { type: 3, value: el.cornerRadius }
              : { type: 3 }
            : null,
      })),
    appState: {
      theme: scene.appState?.theme ?? 'light',
      gridSize: scene.appState?.gridEnabled ? scene.appState.gridSize ?? 24 : null,
      viewBackgroundColor:
        scene.appState?.theme === 'dark' ? '#121212' : '#ffffff',
    },
    files: scene.files ?? {},
  };
  return JSON.stringify(payload, null, 2);
}

export function importFromExcalidrawJson(raw: string): {
  scene: SceneData | null;
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || !Array.isArray(parsed.elements)) {
      return { scene: null, error: 'Nieprawidłowy format .excalidraw.' };
    }

    const elements: BaseElement[] = [];
    for (const item of parsed.elements) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      if (e.isDeleted) continue;

      const mappedType: ElementType = VALID_TYPES.has(String(e.type))
        ? (String(e.type) as ElementType)
        : 'rectangle';

      const pts: Point[] | undefined = Array.isArray(e.points)
        ? e.points.map((pt) =>
            Array.isArray(pt)
              ? { x: Number(pt[0] ?? 0), y: Number(pt[1] ?? 0) }
              : {
                  x: Number((pt as { x?: number }).x ?? 0),
                  y: Number((pt as { y?: number }).y ?? 0),
                  ...(typeof (pt as { pressure?: number }).pressure === 'number'
                    ? { pressure: (pt as { pressure: number }).pressure }
                    : {}),
                },
          )
        : undefined;

      const bezierNodes: BezierNode[] | undefined = Array.isArray(e.bezierNodes)
        ? e.bezierNodes
            .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
            .map((n) => ({
              x: Number(n.x ?? 0),
              y: Number(n.y ?? 0),
              inX: Number(n.inX ?? 0),
              inY: Number(n.inY ?? 0),
              outX: Number(n.outX ?? 0),
              outY: Number(n.outY ?? 0),
            }))
        : undefined;

      const tailRaw = e.tailPoint as Record<string, unknown> | undefined;
      const tailPoint: Point | undefined =
        tailRaw && typeof tailRaw === 'object'
          ? { x: Number(tailRaw.x ?? 0), y: Number(tailRaw.y ?? 0) }
          : undefined;

      const cropRaw = e.crop as Record<string, unknown> | undefined;
      const crop: ImageCrop | null =
        cropRaw && typeof cropRaw === 'object'
          ? {
              x: Number(cropRaw.x ?? 0),
              y: Number(cropRaw.y ?? 0),
              width: Math.max(1, Number(cropRaw.width ?? 100)),
              height: Math.max(1, Number(cropRaw.height ?? 100)),
            }
          : null;

      const parseBinding = (b: unknown): ArrowEndBinding | null => {
        if (!b || typeof b !== 'object') return null;
        const rec = b as Record<string, unknown>;
        if (typeof rec.elementId !== 'string') return null;
        return {
          elementId: rec.elementId,
          focus: Number(rec.focus ?? 0),
          gap: Number(rec.gap ?? 4),
        };
      };

      const boundElements: ElementBinding[] | undefined = Array.isArray(e.boundElements)
        ? e.boundElements
            .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
            .filter((b) => typeof b.id === 'string' && (b.type === 'arrow' || b.type === 'text'))
            .map((b) => ({ id: String(b.id), type: b.type as 'arrow' | 'text' }))
        : undefined;

      const groupIds = Array.isArray(e.groupIds)
        ? e.groupIds.filter((g): g is string => typeof g === 'string')
        : undefined;

      const safeUrl =
        mappedType === 'embeddable' && typeof e.url === 'string'
          ? sanitizeEmbedUrl(e.url) ?? undefined
          : undefined;

      elements.push(
        createElement({
          id: typeof e.id === 'string' ? e.id : undefined,
          type: mappedType,
          x: Number(e.x ?? 0),
          y: Number(e.y ?? 0),
          width: Number(e.width ?? 100),
          height: Number(e.height ?? 80),
          angle: Number(e.angle ?? 0),
          strokeColor: String(e.strokeColor ?? '#1e1e1e'),
          backgroundColor: String(e.backgroundColor ?? 'transparent'),
          fillStyle:
            e.fillStyle === 'none' ||
            e.fillStyle === 'solid' ||
            e.fillStyle === 'hachure' ||
            e.fillStyle === 'cross-hatch'
              ? e.fillStyle
              : 'hachure',
          strokeWidth: Number(e.strokeWidth ?? 2),
          strokeStyle:
            e.strokeStyle === 'dashed' || e.strokeStyle === 'dotted'
              ? e.strokeStyle
              : 'solid',
          roughness: Number(e.roughness ?? 1),
          roundness: Boolean(e.roundness),
          cornerRadius:
            typeof e.cornerRadius === 'number'
              ? e.cornerRadius
              : e.roundness && typeof (e.roundness as { value?: unknown }).value === 'number'
                ? Number((e.roundness as { value: number }).value)
                : undefined,
          blendMode: typeof e.blendMode === 'string' ? (e.blendMode as BlendMode) : undefined,
          effects:
            e.effects && typeof e.effects === 'object'
              ? (e.effects as VectorEffectsSpec)
              : undefined,
          clipContent: typeof e.clipContent === 'boolean' ? e.clipContent : undefined,
          autoLayout:
            e.autoLayout && typeof e.autoLayout === 'object'
              ? (e.autoLayout as FrameAutoLayoutSpec)
              : undefined,
          constraints:
            e.constraints && typeof e.constraints === 'object'
              ? (e.constraints as ElementConstraints)
              : undefined,
          componentId: typeof e.componentId === 'string' ? e.componentId : undefined,
          isComponentMaster:
            typeof e.isComponentMaster === 'boolean' ? e.isComponentMaster : undefined,
          isMask: typeof e.isMask === 'boolean' ? e.isMask : undefined,
          prototypeLink:
            e.prototypeLink && typeof e.prototypeLink === 'object'
              ? (e.prototypeLink as PrototypeLinkSpec)
              : undefined,
          lineHeight: typeof e.lineHeight === 'number' ? e.lineHeight : undefined,
          letterSpacing: typeof e.letterSpacing === 'number' ? e.letterSpacing : undefined,
          richTextRuns: Array.isArray(e.richTextRuns)
            ? (e.richTextRuns as RichTextRun[])
            : undefined,
          opacity: Number(e.opacity ?? 100),
          seed: typeof e.seed === 'number' ? e.seed : undefined,
          groupIds,
          frameId: typeof e.frameId === 'string' ? e.frameId : null,
          containerId: typeof e.containerId === 'string' ? e.containerId : null,
          boundElements,
          locked: Boolean(e.locked),
          text: typeof e.text === 'string' ? e.text : undefined,
          fontSize: typeof e.fontSize === 'number' ? e.fontSize : undefined,
          fontFamily: VALID_FONTS.has(e.fontFamily as FontFamily)
            ? (e.fontFamily as FontFamily)
            : undefined,
          textAlign: VALID_ALIGNS.has(e.textAlign as TextAlign)
            ? (e.textAlign as TextAlign)
            : undefined,
          points: pts,
          startBinding: parseBinding(e.startBinding),
          endBinding: parseBinding(e.endBinding),
          startArrowhead: VALID_ARROWHEADS.has(e.startArrowhead as ArrowheadType)
            ? (e.startArrowhead as ArrowheadType)
            : undefined,
          endArrowhead: VALID_ARROWHEADS.has(e.endArrowhead as ArrowheadType)
            ? (e.endArrowhead as ArrowheadType)
            : undefined,
          elbowed: typeof e.elbowed === 'boolean' ? e.elbowed : undefined,
          fileId: typeof e.fileId === 'string' ? e.fileId : null,
          crop,
          cropShape: VALID_CROP_SHAPES.has(e.cropShape as ImageCropShape)
            ? (e.cropShape as ImageCropShape)
            : undefined,
          url: safeUrl,
          name: typeof e.name === 'string' ? e.name : undefined,
          polygonSides: typeof e.polygonSides === 'number' ? e.polygonSides : undefined,
          customKind: VALID_CUSTOM_KINDS.has(e.customKind as CustomShapeKind)
            ? (e.customKind as CustomShapeKind)
            : undefined,
          startAngle: typeof e.startAngle === 'number' ? e.startAngle : undefined,
          endAngle: typeof e.endAngle === 'number' ? e.endAngle : undefined,
          tailPoint,
          bezierNodes,
          closed: typeof e.closed === 'boolean' ? e.closed : undefined,
          revealed: typeof e.revealed === 'boolean' ? e.revealed : undefined,
          redactMode: VALID_REDACT_MODES.has(e.redactMode as RedactMode)
            ? (e.redactMode as RedactMode)
            : undefined,
          stepPreset: VALID_STEP_PRESETS.has(e.stepPreset as StepPreset)
            ? (e.stepPreset as StepPreset)
            : undefined,
          link: sanitizeImportedLink(e.link),
          customData:
            e.customData && typeof e.customData === 'object'
              ? (e.customData as Record<string, unknown>)
              : undefined,
        }),
      );
    }

    const appRaw = (parsed.appState ?? {}) as Record<string, unknown>;
    return {
      scene: {
        elements,
        files:
          parsed.files && typeof parsed.files === 'object'
            ? (parsed.files as SceneData['files'])
            : {},
        appState: {
          theme: appRaw.theme === 'dark' ? 'dark' : 'light',
          gridEnabled: Boolean(appRaw.gridSize),
          gridSize: typeof appRaw.gridSize === 'number' ? appRaw.gridSize : undefined,
        },
      },
    };
  } catch {
    return { scene: null, error: 'Błąd odczytu pliku .excalidraw.' };
  }
}
