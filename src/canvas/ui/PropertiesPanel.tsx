import { WORKSPACE_KIND_META } from '../../core/objects/WorkspaceObjects';
import {
  getElementWorkspaceLink,
  type WorkspaceLinkMetadata,
} from '../workspace/WorkspaceCanvasBridge';
import type { AutoLayoutDirection } from '../connectors/AutoLayoutEngine';
import type { FlowchartDirection } from '../connectors/FlowchartController';
import type {
  ArrowheadType,
  BaseElement,
  BlendMode,
  CustomShapeKind,
  ElementConstraints,
  FillStyle,
  FontFamily,
  FrameAutoLayoutSpec,
  HorizontalConstraint,
  ImageCropShape,
  RedactMode,
  StepPreset,
  StrokeStyle,
  StyleDefaults,
  TextAlign,
  ThemeMode,
  ToolId,
  VerticalConstraint,
} from '../core/types';
import type { AlignmentKind } from '../editing/AlignmentEngine';
import type { BooleanOpMode, MorphTargetType } from '../geometry/BooleanOps';
import type { ZOrderAction } from '../selection/ZOrderManager';
import { isFrontendCodeEnabled } from '../smart/codeBridge';
import { buildDefaultSmartProps, DESIGN_THEMES, evaluateSmartBlock } from '../smart/coreRegistry';
import { resolveAccessibleTextColor } from '../rendering/ThemeAndPaletteEngine';

interface PropertiesPanelProps {
  activeTool: ToolId;
  selectedElements: BaseElement[];
  currentStyle: StyleDefaults;
  theme: ThemeMode;
  onStyleChange: (patch: Partial<StyleDefaults>) => void;
  onOpenLinkDialog: () => void;
  onAlign: (kind: AlignmentKind) => void;
  onDistribute: (axis: 'horizontal' | 'vertical') => void;
  onReorder: (action: ZOrderAction) => void;
  onFlip: (axis: 'horizontal' | 'vertical') => void;
  onGroup: () => void;
  onUngroup: () => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onResetCrop: () => void;
  onToggleRevealTape?: () => void;
  onToggleBezierClosed?: () => void;
  onStartCrop?: () => void;
  onUpdateTransform?: (patch: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    angleDeg?: number;
  }) => void;
  onEditText?: () => void;
  onCreateFlowchartNode?: (dir: FlowchartDirection) => void;
  onUpdateSmartProps?: (id: string, patch: Record<string, unknown>) => void;
  onOpenCodeEditor?: (id: string) => void;
  onBooleanOp?: (mode: BooleanOpMode) => void;
  onConvertToBezier?: () => void;
  onMorphShape?: (target: MorphTargetType) => void;
  onAutoLayout?: (dir: AutoLayoutDirection) => void;
  onApplyDesignTheme?: (themeId: string) => void;
  onAskAiSelection?: () => void;
  allFrames?: BaseElement[];
  onPatchSelectedElements?: (patch: Partial<BaseElement>) => void;
  onFrameAutoLayoutChange?: (frameId: string, spec: FrameAutoLayoutSpec) => void;
  onComponentAction?: (
    action: 'make_master' | 'create_instance' | 'sync_instances' | 'detach_instance',
  ) => void;
  onCopyDevCode?: (format: 'css' | 'svg') => void;
  onOpenWorkspaceLink?: (link: WorkspaceLinkMetadata) => void;
  onQuickAddProjectChild?: (kind: 'note' | 'text') => void;
}

const STROKE_COLORS = [
  '#1e1e1e',
  '#ffffff',
  '#e03131',
  '#2f9e44',
  '#1971c2',
  '#f08c00',
  '#7950f2',
];
const BG_COLORS = [
  'transparent',
  '#ffc9c9',
  '#b2f2bb',
  '#a5d8ff',
  '#ffec99',
  '#e5dbff',
  '#e2e8f0',
];

function normalizeHexForColorInput(color: string, fallback = '#1e1e1e'): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
}

export function PropertiesPanel({
  activeTool,
  selectedElements,
  currentStyle,
  theme,
  onStyleChange,
  onOpenLinkDialog,
  onAlign,
  onDistribute,
  onReorder,
  onFlip,
  onGroup,
  onUngroup,
  onToggleLock,
  onDuplicate,
  onDelete,
  onResetCrop,
  onToggleRevealTape,
  onToggleBezierClosed,
  onStartCrop,
  onUpdateTransform,
  onEditText,
  onCreateFlowchartNode,
  onUpdateSmartProps,
  onOpenCodeEditor,
  onBooleanOp,
  onConvertToBezier,
  onMorphShape,
  onAutoLayout,
  onApplyDesignTheme,
  onAskAiSelection,
  allFrames = [],
  onPatchSelectedElements,
  onFrameAutoLayoutChange,
  onComponentAction,
  onCopyDevCode,
  onOpenWorkspaceLink,
  onQuickAddProjectChild,
}: PropertiesPanelProps) {
  const first = selectedElements[0] ?? null;
  const activeType = first?.type ?? activeTool;
  const smartEval = selectedElements.length === 1 && first ? evaluateSmartBlock(first) : null;

  const showPanel =
    selectedElements.length > 0 ||
    (activeTool !== 'select' &&
      activeTool !== 'hand' &&
      activeTool !== 'eraser' &&
      activeTool !== 'laser' &&
      activeTool !== 'zoom' &&
      activeTool !== 'measure' &&
      activeTool !== 'screenshot');

  if (!showPanel) return null;

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'border-white/[0.09] bg-[#18181f]/90 text-[#e4e4ec] shadow-[0_14px_40px_-8px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.06)]'
    : 'border-slate-200/80 bg-white/88 text-[#18181b] shadow-[0_10px_32px_-6px_rgba(15,23,42,0.12),0_0_0_1px_rgba(15,23,42,0.04)]';

  const btnInactive = isDark
    ? 'bg-white/[0.06] text-[#d4d4dc] hover:bg-white/[0.11]'
    : 'bg-slate-900/[0.045] text-[#374151] hover:bg-slate-900/[0.09]';
  const btnActive = isDark
    ? 'bg-[#6965db]/30 text-[#e0dfff] ring-1 ring-[#6965db]'
    : 'bg-[#6965db]/12 text-[#4338ca] ring-1 ring-[#6965db]/60';

  const val = {
    strokeColor: first?.strokeColor ?? currentStyle.strokeColor,
    backgroundColor: first?.backgroundColor ?? currentStyle.backgroundColor,
    fillStyle: first?.fillStyle ?? currentStyle.fillStyle,
    strokeWidth: first?.strokeWidth ?? currentStyle.strokeWidth,
    strokeStyle: first?.strokeStyle ?? currentStyle.strokeStyle,
    roughness: first?.roughness ?? currentStyle.roughness,
    roundness: first?.roundness ?? currentStyle.roundness,
    opacity: first?.opacity ?? currentStyle.opacity,
    fontSize: first?.fontSize ?? currentStyle.fontSize,
    fontFamily: first?.fontFamily ?? currentStyle.fontFamily,
    textAlign: first?.textAlign ?? currentStyle.textAlign,
    polygonSides: first?.polygonSides ?? currentStyle.polygonSides,
    customKind: first?.customKind ?? currentStyle.customKind,
    startArrowhead: first?.startArrowhead ?? currentStyle.startArrowhead,
    endArrowhead: first?.endArrowhead ?? currentStyle.endArrowhead,
    elbowed: first?.elbowed ?? currentStyle.elbowed,
    startAngle: first?.startAngle ?? currentStyle.startAngle,
    endAngle: first?.endAngle ?? currentStyle.endAngle,
    stepPreset: first?.stepPreset ?? currentStyle.stepPreset,
    redactMode: first?.redactMode ?? currentStyle.redactMode,
    cropShape: first?.cropShape ?? currentStyle.cropShape,
  };

  const supportsFill =
    activeType === 'rectangle' ||
    activeType === 'diamond' ||
    activeType === 'ellipse' ||
    activeType === 'triangle' ||
    activeType === 'polygon' ||
    activeType === 'star' ||
    activeType === 'arc' ||
    activeType === 'callout' ||
    activeType === 'bezier' ||
    activeType === 'step' ||
    activeType === 'tape' ||
    activeType === 'custom' ||
    activeType === 'note' ||
    activeType === 'frame';

  const supportsLinear =
    activeType === 'arrow' || activeType === 'line';
  const supportsText =
    activeType === 'text' ||
    activeType === 'note' ||
    activeType === 'rectangle' ||
    activeType === 'diamond' ||
    activeType === 'ellipse' ||
    activeType === 'triangle' ||
    activeType === 'polygon' ||
    activeType === 'star' ||
    activeType === 'callout' ||
    activeType === 'step' ||
    activeType === 'tape' ||
    activeType === 'arrow' ||
    activeType === 'line' ||
    activeType === 'frame';

  const labelCls = 'mb-1.5 block text-[10px] font-bold uppercase tracking-wider opacity-55';
  const sectionBtn = 'flex h-7 items-center justify-center rounded-lg transition-all duration-150 active:scale-95';

  const inputCls = isDark
    ? 'w-full rounded-lg border border-white/[0.1] bg-[#111116] px-2 py-1 text-[11px] text-slate-100 outline-none transition-colors focus:border-[#6965db]'
    : 'w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none transition-colors focus:border-[#6965db]';

  return (
    <aside
      className={`animate-studio-pop absolute top-28 left-3 z-20 max-h-[calc(100vh-9.5rem)] ${
        smartEval ? 'w-[252px]' : 'w-[236px]'
      } space-y-3 overflow-y-auto rounded-2xl border p-3.5 backdrop-blur-xl 2xl:top-16 ${cardCls}`}
    >
      {/* Frontend HTML + CSS Code Editor shortcut + Ask AI */}
      {first && (
        <div className="space-y-1.5">
          {onOpenCodeEditor && (
            <button
              type="button"
              onClick={() => onOpenCodeEditor(first.id)}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[11px] font-bold shadow-sm transition-all active:scale-[0.98] ${
                isFrontendCodeEnabled(first)
                  ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                  : 'bg-gradient-to-r from-[#6965db] to-[#5753d0] text-white hover:brightness-110'
              }`}
            >
              <span className="font-mono">{'</> Kod HTML + CSS'}</span>
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[9px]">
                {isFrontendCodeEnabled(first) ? 'Live ✓' : '2× klik'}
              </span>
            </button>
          )}
          {onAskAiSelection && (
            <button
              type="button"
              onClick={onAskAiSelection}
              className="flex w-full items-center justify-center gap-1 rounded-xl border border-fuchsia-500/20 bg-fuchsia-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-600 transition-all hover:bg-fuchsia-500/20 active:scale-[0.98]"
            >
              <span>✨ Rozwiń / ulepsz z AI</span>
            </button>
          )}
        </div>
      )}

      {/* Smart Block Declarative Configurator */}
      {smartEval && first && onUpdateSmartProps && (
        <div className="space-y-2 border-b border-slate-300/30 pb-3">
          <div className="flex items-center justify-between gap-1">
            <div className="min-w-0">
              <span className="block truncate text-[10px] font-bold uppercase tracking-wider text-[#6965db]">
                Smart Block
              </span>
              <span className="block truncate text-xs font-semibold">
                {smartEval.manifest.title}
              </span>
            </div>
            <button
              type="button"
              title="Przywróć domyślne właściwości bloku"
              onClick={() =>
                onUpdateSmartProps(first.id, buildDefaultSmartProps(smartEval.manifest))
              }
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${btnInactive}`}
            >
              Reset
            </button>
          </div>

          {/* 1-click Visual Theme Skin + Sketch/Clean preset */}
          <div>
            <span className="mb-1 block text-[10px] font-medium opacity-70">
              Motyw i styl rysowania
            </span>
            <div className="flex items-center justify-between gap-1">
              <div className="flex gap-1">
                {[
                  { stroke: '#6965db', bg: '#eef2ff', name: 'Indygo' },
                  { stroke: '#0ca678', bg: '#e6fcf5', name: 'Szmaragd' },
                  { stroke: '#f08c00', bg: '#fff9db', name: 'Bursztyn' },
                  { stroke: '#e03131', bg: '#fff5f5', name: 'Karmazyn' },
                  { stroke: '#334155', bg: '#f1f5f9', name: 'Grafit' },
                ].map((skin) => (
                  <button
                    key={skin.name}
                    type="button"
                    title={skin.name}
                    onClick={() =>
                      onStyleChange({ strokeColor: skin.stroke, backgroundColor: skin.bg })
                    }
                    style={{ backgroundColor: skin.bg, borderColor: skin.stroke }}
                    className="h-5 w-5 rounded-full border-2 transition-transform hover:scale-110"
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  onStyleChange({ roughness: val.roughness > 0.5 ? 0 : 1.1 })
                }
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  val.roughness === 0 ? btnActive : btnInactive
                }`}
                title="Przełącz styl Szkic vs Czyste linie UI"
              >
                {val.roughness === 0 ? 'UI Clean' : 'Szkic'}
              </button>
            </div>
          </div>

          {smartEval.manifest.propsSchema.map((field) => {
            const rawVal = smartEval.instance.props[field.key] ?? field.defaultValue;
            if (field.type === 'boolean') {
              const checked = Boolean(rawVal);
              return (
                <div key={field.key} className="flex items-center justify-between gap-2">
                  <span className="text-[11px] opacity-80">{field.label}</span>
                  <button
                    type="button"
                    onClick={() => onUpdateSmartProps(first.id, { [field.key]: !checked })}
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                      checked ? btnActive : btnInactive
                    }`}
                  >
                    {checked ? 'TAK' : 'NIE'}
                  </button>
                </div>
              );
            }
            if (field.type === 'select' && field.options) {
              const strVal = String(rawVal ?? '');
              return (
                <div key={field.key}>
                  <span className="mb-1 block text-[10px] font-medium opacity-70">
                    {field.label}
                  </span>
                  {field.options.length <= 3 ? (
                    <div className="grid grid-cols-3 gap-1">
                      {field.options.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            onUpdateSmartProps(first.id, { [field.key]: opt.value })
                          }
                          className={`truncate rounded-md px-1.5 py-1 text-[10px] font-semibold ${
                            strVal === opt.value ? btnActive : btnInactive
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <select
                      value={strVal}
                      onChange={(e) =>
                        onUpdateSmartProps(first.id, { [field.key]: e.target.value })
                      }
                      className={inputCls}
                    >
                      {field.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            }
            if (field.type === 'number') {
              return (
                <label key={field.key} className="block">
                  <span className="mb-1 block text-[10px] font-medium opacity-70">
                    {field.label}
                  </span>
                  <input
                    type="number"
                    min={field.min}
                    max={field.max}
                    value={Number(rawVal ?? 0)}
                    onChange={(e) =>
                      onUpdateSmartProps(first.id, { [field.key]: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
              );
            }
            if (field.type === 'multiline') {
              return (
                <label key={field.key} className="block">
                  <span className="mb-1 block text-[10px] font-medium opacity-70">
                    {field.label}
                  </span>
                  <textarea
                    rows={3}
                    value={String(rawVal ?? '')}
                    onChange={(e) =>
                      onUpdateSmartProps(first.id, { [field.key]: e.target.value })
                    }
                    className={`${inputCls} font-mono leading-snug`}
                  />
                </label>
              );
            }
            return (
              <label key={field.key} className="block">
                <span className="mb-1 block text-[10px] font-medium opacity-70">
                  {field.label}
                </span>
                <input
                  type="text"
                  value={String(rawVal ?? '')}
                  onChange={(e) =>
                    onUpdateSmartProps(first.id, { [field.key]: e.target.value })
                  }
                  className={inputCls}
                />
              </label>
            );
          })}
        </div>
      )}

      {/* Stroke Color */}
      <div>
        <span className={labelCls}>Kolor obrysu</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {STROKE_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              onClick={() => onStyleChange({ strokeColor: color })}
              style={{ backgroundColor: color }}
              aria-label={`Obrys ${color}`}
              className={`h-5 w-5 rounded-md border border-slate-400/40 transition-transform hover:scale-105 ${
                val.strokeColor === color
                  ? 'ring-2 ring-[#6965db] ring-offset-1'
                  : ''
              }`}
            />
          ))}
          <label
            title="Własny kolor obrysu"
            className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-slate-400/50"
            style={{ backgroundColor: val.strokeColor }}
          >
            <input
              type="color"
              value={normalizeHexForColorInput(val.strokeColor, '#1e1e1e')}
              onChange={(e) => onStyleChange({ strokeColor: e.target.value })}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>
      </div>

      {/* Background Color & Fill Style */}
      {supportsFill && (
        <>
          <div>
            <span className={labelCls}>Tło</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {BG_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => onStyleChange({ backgroundColor: color })}
                  aria-label={`Tło ${color}`}
                  style={
                    color === 'transparent'
                      ? {
                          backgroundImage:
                            'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                          backgroundSize: '8px 8px',
                          backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                        }
                      : { backgroundColor: color }
                  }
                  className={`h-5 w-5 rounded-md border border-slate-400/40 transition-transform hover:scale-105 ${
                    val.backgroundColor === color
                      ? 'ring-2 ring-[#6965db] ring-offset-1'
                      : ''
                  }`}
                />
              ))}
              <label
                title="Własny kolor tła"
                className="relative flex h-5 w-5 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-slate-400/50 bg-gradient-to-tr from-rose-200 via-amber-200 to-sky-200"
              >
                <input
                  type="color"
                  value={normalizeHexForColorInput(val.backgroundColor, '#ffffff')}
                  onChange={(e) =>
                    onStyleChange({ backgroundColor: e.target.value })
                  }
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </div>
          </div>

          <div>
            <span className={labelCls}>Wypełnienie</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  ['none', 'Brak'],
                  ['hachure', 'Kreski'],
                  ['cross-hatch', 'Kratka'],
                  ['solid', 'Pełne'],
                ] as Array<[FillStyle, string]>
              ).map(([fs, title]) => (
                <button
                  key={fs}
                  type="button"
                  title={title}
                  onClick={() => onStyleChange({ fillStyle: fs })}
                  className={`${sectionBtn} ${val.fillStyle === fs ? btnActive : btnInactive}`}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    {fs === 'none' && <rect x="4" y="4" width="16" height="16" rx="2" />}
                    {fs === 'hachure' && (
                      <>
                        <rect x="4" y="4" width="16" height="16" rx="2" />
                        <path d="M7 17L17 7M7 12l5-5M12 17l5-5" />
                      </>
                    )}
                    {fs === 'cross-hatch' && (
                      <>
                        <rect x="4" y="4" width="16" height="16" rx="2" />
                        <path d="M7 17L17 7M7 7l10 10" />
                      </>
                    )}
                    {fs === 'solid' && (
                      <rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" />
                    )}
                  </svg>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Stroke Width */}
      <div>
        <span className={labelCls}>Grubość linii</span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { w: 2, h: 1.5, title: 'Cienka' },
            { w: 3.5, h: 3, title: 'Średnia' },
            { w: 6, h: 5, title: 'Gruba' },
          ].map((item) => (
            <button
              key={item.w}
              type="button"
              title={item.title}
              onClick={() => onStyleChange({ strokeWidth: item.w })}
              className={`${sectionBtn} ${val.strokeWidth === item.w ? btnActive : btnInactive}`}
            >
              <svg width="20" height="14" viewBox="0 0 20 14">
                <line x1="2" y1="7" x2="18" y2="7" stroke="currentColor" strokeWidth={item.h} strokeLinecap="round" />
              </svg>
            </button>
          ))}
        </div>
      </div>

      {/* Stroke Style */}
      <div>
        <span className={labelCls}>Styl linii</span>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['solid', 'Ciągła', ''],
              ['dashed', 'Przerywana', '4 3'],
              ['dotted', 'Kropkowana', '1.5 3'],
            ] as Array<[StrokeStyle, string, string]>
          ).map(([st, title, dash]) => (
            <button
              key={st}
              type="button"
              title={title}
              onClick={() => onStyleChange({ strokeStyle: st })}
              className={`${sectionBtn} ${val.strokeStyle === st ? btnActive : btnInactive}`}
            >
              <svg width="20" height="14" viewBox="0 0 20 14">
                <line x1="2" y1="7" x2="18" y2="7" stroke="currentColor" strokeWidth="2" strokeDasharray={dash || undefined} strokeLinecap="round" />
              </svg>
            </button>
          ))}
        </div>
      </div>

      {/* Sloppiness (Roughness) */}
      <div>
        <span className={labelCls}>Styl szkicu</span>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { r: 0, title: 'Architect (czysty)', path: 'M2 7H18' },
            { r: 1, title: 'Artist (odręcz.', path: 'M2 7Q6 4 10 7T18 7' },
            { r: 2, title: 'Sketch (szkic)', path: 'M2 8Q5 3 8 8T14 6T18 8' },
          ].map((item) => (
            <button
              key={item.r}
              type="button"
              title={item.title}
              onClick={() => onStyleChange({ roughness: item.r })}
              className={`${sectionBtn} ${val.roughness === item.r ? btnActive : btnInactive}`}
            >
              <svg width="20" height="14" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d={item.path} />
              </svg>
            </button>
          ))}
        </div>
      </div>

      {/* Edges (Roundness & Numeric Corner Radius) */}
      {(activeType === 'rectangle' || activeType === 'frame') && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className={labelCls}>Narożniki</span>
            <span className="font-mono text-[10px] opacity-65">
              {typeof first?.cornerRadius === 'number'
                ? `${first.cornerRadius}px`
                : val.roundness
                  ? 'Auto'
                  : '0px'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              title="Ostre"
              onClick={() => {
                onStyleChange({ roundness: false });
                if (first) onPatchSelectedElements?.({ cornerRadius: 0, roundness: false });
              }}
              className={`${sectionBtn} ${!val.roundness && !(first?.cornerRadius ?? 0) ? btnActive : btnInactive}`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 19V5h14" />
              </svg>
            </button>
            <button
              type="button"
              title="Zaokrąglone"
              onClick={() => {
                onStyleChange({ roundness: true });
                if (first && !first.cornerRadius) {
                  onPatchSelectedElements?.({ cornerRadius: 12, roundness: true });
                }
              }}
              className={`${sectionBtn} ${val.roundness || (first?.cornerRadius ?? 0) > 0 ? btnActive : btnInactive}`}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 19v-7a7 7 0 0 1 7-7h7" />
              </svg>
            </button>
          </div>
          {first && onPatchSelectedElements && (
            <input
              type="range"
              min={0}
              max={64}
              step={2}
              value={first.cornerRadius ?? (first.roundness ? 12 : 0)}
              onChange={(e) => {
                const r = Number(e.target.value);
                onPatchSelectedElements({ cornerRadius: r, roundness: r > 0 });
              }}
              className="h-1.5 w-full cursor-pointer accent-[#6965db]"
              title="Dokładny promień narożników (px)"
            />
          )}
        </div>
      )}

      {/* Polygon / Star sides & star inner ratio */}
      {(activeType === 'polygon' || activeType === 'star') && (
        <div className="space-y-1.5">
          <span className={labelCls}>Boki / Ramiona ({val.polygonSides})</span>
          <div className="grid grid-cols-4 gap-1">
            {[3, 5, 6, 8].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onStyleChange({ polygonSides: s })}
                className={`${sectionBtn} text-xs font-semibold ${val.polygonSides === s ? btnActive : btnInactive}`}
              >
                {s}
              </button>
            ))}
          </div>
          {activeType === 'star' && first && onPatchSelectedElements && (
            <div>
              <div className="flex justify-between text-[10px] opacity-65">
                <span>Wcięcie gwiazdy</span>
                <span>{Math.round((first.starInnerRatio ?? 0.45) * 100)}%</span>
              </div>
              <input
                type="range"
                min={15}
                max={85}
                step={5}
                value={Math.round((first.starInnerRatio ?? 0.45) * 100)}
                onChange={(e) =>
                  onPatchSelectedElements({ starInnerRatio: Number(e.target.value) / 100 })
                }
                className="h-1.5 w-full cursor-pointer accent-[#6965db]"
              />
            </div>
          )}
        </div>
      )}

      {/* Custom shape kind */}
      {activeType === 'custom' && (
        <div>
          <span className={labelCls}>Kształt Custom</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['heart', 'Serce'],
                ['cloud', 'Chmura'],
                ['callout', 'Dymek'],
                ['bolt', 'Błysk'],
              ] as Array<[CustomShapeKind, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => onStyleChange({ customKind: k })}
                className={`${sectionBtn} text-[11px] font-medium ${val.customKind === k ? btnActive : btnInactive}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Arrowheads & Elbow */}
      {supportsLinear && (
        <div className="space-y-2 border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Groty (Początek → Koniec)</span>
          <div className="grid grid-cols-5 gap-1">
            {(['none', 'arrow', 'triangle', 'dot', 'bar'] as ArrowheadType[]).map((ah) => (
              <button
                key={`start_${ah}`}
                type="button"
                title={`Początek: ${ah}`}
                onClick={() => onStyleChange({ startArrowhead: ah })}
                className={`${sectionBtn} text-[10px] font-semibold ${val.startArrowhead === ah ? btnActive : btnInactive}`}
              >
                {ah === 'none' ? '—' : ah === 'arrow' ? '←' : ah === 'triangle' ? '◂' : ah === 'dot' ? '●' : '⇤'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-5 gap-1">
            {(['none', 'arrow', 'triangle', 'dot', 'bar'] as ArrowheadType[]).map((ah) => (
              <button
                key={`end_${ah}`}
                type="button"
                title={`Koniec: ${ah}`}
                onClick={() => onStyleChange({ endArrowhead: ah })}
                className={`${sectionBtn} text-[10px] font-semibold ${val.endArrowhead === ah ? btnActive : btnInactive}`}
              >
                {ah === 'none' ? '—' : ah === 'arrow' ? '→' : ah === 'triangle' ? '▸' : ah === 'dot' ? '●' : '⇥'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onStyleChange({ elbowed: false })}
              className={`${sectionBtn} text-[11px] font-medium ${!val.elbowed ? btnActive : btnInactive}`}
            >
              Prosta
            </button>
            <button
              type="button"
              onClick={() => onStyleChange({ elbowed: true })}
              className={`${sectionBtn} text-[11px] font-medium ${val.elbowed ? btnActive : btnInactive}`}
            >
              Łamana
            </button>
          </div>
        </div>
      )}

      {/* Typography */}
      {supportsText && (
        <div className="space-y-2 border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Typografia</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(['virgil', 'helvetica', 'cascadia'] as FontFamily[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onStyleChange({ fontFamily: f })}
                className={`${sectionBtn} text-[11px] font-medium ${val.fontFamily === f ? btnActive : btnInactive}`}
              >
                {f === 'virgil' ? 'Odrę.' : f === 'helvetica' ? 'Sans' : 'Mono'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {[16, 20, 28, 38].map((sz, i) => (
              <button
                key={sz}
                type="button"
                onClick={() => onStyleChange({ fontSize: sz })}
                className={`${sectionBtn} text-[11px] font-semibold ${val.fontSize === sz ? btnActive : btnInactive}`}
              >
                {['S', 'M', 'L', 'XL'][i]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['left', 'center', 'right'] as TextAlign[]).map((al) => (
              <button
                key={al}
                type="button"
                onClick={() => onStyleChange({ textAlign: al })}
                className={`${sectionBtn} ${val.textAlign === al ? btnActive : btnInactive}`}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  {al === 'left' && <><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="15" y2="12" /><line x1="3" y1="18" x2="18" y2="18" /></>}
                  {al === 'center' && <><line x1="3" y1="6" x2="21" y2="6" /><line x1="6" y1="12" x2="18" y2="12" /><line x1="4" y1="18" x2="20" y2="18" /></>}
                  {al === 'right' && <><line x1="3" y1="6" x2="21" y2="6" /><line x1="9" y1="12" x2="21" y2="12" /><line x1="6" y1="18" x2="21" y2="18" /></>}
                </svg>
              </button>
            ))}
          </div>
          {first && onPatchSelectedElements && (
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                <span className="opacity-65">Interlinia</span>
                <input
                  type="number"
                  step={0.1}
                  min={0.8}
                  max={2.6}
                  value={first.lineHeight ?? 1.32}
                  onChange={(e) =>
                    onPatchSelectedElements({ lineHeight: Math.max(0.8, Number(e.target.value)) })
                  }
                  className="w-11 bg-transparent text-right font-mono outline-none"
                />
              </label>
              <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                <span className="opacity-65">Rozstrz.</span>
                <input
                  type="number"
                  step={0.5}
                  min={-4}
                  max={20}
                  value={first.letterSpacing ?? 0}
                  onChange={(e) =>
                    onPatchSelectedElements({ letterSpacing: Number(e.target.value) })
                  }
                  className="w-10 bg-transparent text-right font-mono outline-none"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Figma Blend Mode & Vector Effects */}
      {first && onPatchSelectedElements && (
        <div className="space-y-2 rounded-xl border border-indigo-500/20 bg-indigo-500/[0.04] p-2.5">
          <span className={labelCls}>Mieszanie i Efekty (Figma)</span>
          <select
            value={first.blendMode ?? 'source-over'}
            onChange={(e) => onPatchSelectedElements({ blendMode: e.target.value as BlendMode })}
            className={`w-full rounded-md px-2 py-1 text-[11px] font-medium outline-none ${btnInactive}`}
          >
            <option value="source-over">Normal (Domyślne)</option>
            <option value="multiply">Multiply (Pomnóż)</option>
            <option value="screen">Screen (Ekran)</option>
            <option value="overlay">Overlay (Nakładka)</option>
            <option value="darken">Darken (Ściemnij)</option>
            <option value="lighten">Lighten (Rozjaśnij)</option>
            <option value="soft-light">Soft Light</option>
          </select>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                const hasShadow = (first.effects?.shadowBlur ?? 0) > 0;
                onPatchSelectedElements({
                  effects: {
                    ...(first.effects ?? {}),
                    shadowColor: hasShadow ? undefined : 'rgba(15, 23, 42, 0.25)',
                    shadowBlur: hasShadow ? 0 : 14,
                    shadowOffsetX: 0,
                    shadowOffsetY: hasShadow ? 0 : 6,
                  },
                });
              }}
              className={`${sectionBtn} text-[10px] font-semibold ${(first.effects?.shadowBlur ?? 0) > 0 ? btnActive : btnInactive}`}
            >
              Cień (Shadow)
            </button>
            <button
              type="button"
              onClick={() => {
                const hasGrad = Boolean(first.effects?.gradientStartColor);
                const start = normalizeHexForColorInput(first.backgroundColor, '#6965db');
                onPatchSelectedElements({
                  fillStyle: 'solid',
                  backgroundColor:
                    first.backgroundColor === 'transparent' ? start : first.backgroundColor,
                  effects: {
                    ...(first.effects ?? {}),
                    gradientType: 'linear',
                    gradientAngleDeg: first.effects?.gradientAngleDeg ?? 135,
                    gradientStartColor: hasGrad ? undefined : start,
                    gradientEndColor: hasGrad ? undefined : '#a855f7',
                  },
                });
              }}
              className={`${sectionBtn} text-[10px] font-semibold ${first.effects?.gradientStartColor ? btnActive : btnInactive}`}
            >
              Gradient 2×
            </button>
          </div>
          {first.effects?.gradientStartColor && (
            <div className="flex items-center gap-1.5 text-[10px]">
              <input
                type="color"
                value={normalizeHexForColorInput(first.effects.gradientStartColor, '#6965db')}
                onChange={(e) =>
                  onPatchSelectedElements({
                    effects: { ...(first.effects ?? {}), gradientStartColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
              />
              <span className="opacity-50">→</span>
              <input
                type="color"
                value={normalizeHexForColorInput(first.effects.gradientEndColor ?? '#a855f7', '#a855f7')}
                onChange={(e) =>
                  onPatchSelectedElements({
                    effects: { ...(first.effects ?? {}), gradientEndColor: e.target.value },
                  })
                }
                className="h-5 w-7 cursor-pointer rounded border-0 bg-transparent"
              />
              <input
                type="number"
                value={first.effects.gradientAngleDeg ?? 135}
                min={0}
                max={360}
                step={15}
                onChange={(e) =>
                  onPatchSelectedElements({
                    effects: { ...(first.effects ?? {}), gradientAngleDeg: Number(e.target.value) },
                  })
                }
                className={`ml-auto w-12 rounded px-1.5 py-0.5 text-right font-mono ${btnInactive}`}
                title="Kąt gradientu (°)"
              />
            </div>
          )}
          <div className="flex items-center justify-between text-[10px] opacity-75">
            <span>Rozmycie (Blur)</span>
            <span>{first.effects?.softBlurPx ?? 0}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={24}
            step={1}
            value={first.effects?.softBlurPx ?? 0}
            onChange={(e) =>
              onPatchSelectedElements({
                effects: { ...(first.effects ?? {}), softBlurPx: Number(e.target.value) },
              })
            }
            className="h-1.5 w-full cursor-pointer accent-[#6965db]"
          />
        </div>
      )}

      {/* Opacity */}
      <div>
        <div className="mb-1 flex justify-between text-[11px] font-medium opacity-70">
          <span>Krycie</span>
          <span>{val.opacity}%</span>
        </div>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={val.opacity}
          onChange={(e) => onStyleChange({ opacity: Number(e.target.value) })}
          className="h-1.5 w-full cursor-pointer accent-[#6965db]"
        />
      </div>

      {/* Selected element actions */}
      {selectedElements.length > 0 && (
        <div className="space-y-2 border-t border-slate-300/30 pt-2">
          {selectedElements.length === 1 && first && onUpdateTransform && (
            <div>
              <span className={labelCls}>Pozycja i wymiary</span>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                  <span className="opacity-65">X</span>
                  <input
                    type="number"
                    value={Math.round(first.x)}
                    onChange={(e) => onUpdateTransform({ x: Number(e.target.value) })}
                    className="w-12 bg-transparent text-right font-mono outline-none"
                  />
                </label>
                <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                  <span className="opacity-65">Y</span>
                  <input
                    type="number"
                    value={Math.round(first.y)}
                    onChange={(e) => onUpdateTransform({ y: Number(e.target.value) })}
                    className="w-12 bg-transparent text-right font-mono outline-none"
                  />
                </label>
                <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                  <span className="opacity-65">W</span>
                  <input
                    type="number"
                    min={4}
                    value={Math.round(Math.abs(first.width))}
                    onChange={(e) => onUpdateTransform({ width: Math.max(4, Number(e.target.value)) })}
                    className="w-12 bg-transparent text-right font-mono outline-none"
                  />
                </label>
                <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                  <span className="opacity-65">H</span>
                  <input
                    type="number"
                    min={4}
                    value={Math.round(Math.abs(first.height))}
                    onChange={(e) => onUpdateTransform({ height: Math.max(4, Number(e.target.value)) })}
                    className="w-12 bg-transparent text-right font-mono outline-none"
                  />
                </label>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <label className={`flex flex-1 items-center justify-between rounded-md px-2 py-1 text-[10px] ${btnInactive}`}>
                  <span className="opacity-65">Kąt (°)</span>
                  <input
                    type="number"
                    value={Math.round((first.angle * 180) / Math.PI)}
                    onChange={(e) => onUpdateTransform({ angleDeg: Number(e.target.value) })}
                    className="w-12 bg-transparent text-right font-mono outline-none"
                  />
                </label>
                {supportsText && onEditText && (
                  <button
                    type="button"
                    onClick={onEditText}
                    title="Edytuj tekst (lub kliknij 2×)"
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold ${btnInactive}`}
                  >
                    Tekst
                  </button>
                )}
              </div>
            </div>
          )}

          {selectedElements.length === 1 &&
            first &&
            onCreateFlowchartNode &&
            (first.type === 'rectangle' ||
              first.type === 'diamond' ||
              first.type === 'ellipse' ||
              first.type === 'triangle' ||
              first.type === 'callout' ||
              first.type === 'note') && (
              <div>
                <span className={labelCls}>Dodaj kolejny krok schematu</span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['left', 'Dodaj krok w lewo', 'M19 12H5M11 6l-6 6 6 6'],
                      ['up', 'Dodaj krok w górę', 'M12 19V5M6 11l6-6 6 6'],
                      ['down', 'Dodaj krok w dół', 'M12 5v14M6 13l6 6 6-6'],
                      ['right', 'Dodaj krok w prawo', 'M5 12h14M13 6l6 6-6 6'],
                    ] as Array<[FlowchartDirection, string, string]>
                  ).map(([dir, title, path]) => (
                    <button
                      key={dir}
                      type="button"
                      title={title}
                      onClick={() => onCreateFlowchartNode(dir)}
                      className={`${sectionBtn} ${btnInactive}`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d={path} />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>
            )}

          {selectedElements.length >= 2 && (
            <div>
              <span className={labelCls}>Wyrównanie</span>
              <div className="grid grid-cols-6 gap-1">
                {(
                  [
                    ['left', 'Wyrównaj do lewej', 'M4 3v18M8 7h12v4H8zM8 13h8v4H8z'],
                    ['centerX', 'Wyśrodkuj w poziomie', 'M12 3v18M6 7h12v4H6zM8 13h8v4H8z'],
                    ['right', 'Wyrównaj do prawej', 'M20 3v18M4 7h12v4H4zM8 13h8v4H8z'],
                    ['top', 'Wyrównaj do góry', 'M3 4h18M7 8v12h4V8zM13 8v8h4V8z'],
                    ['centerY', 'Wyśrodkuj w pionie', 'M3 12h18M7 6v12h4V6zM13 8v8h4V8z'],
                    ['bottom', 'Wyrównaj do dołu', 'M3 20h18M7 4v12h4V4zM13 8v8h4V8z'],
                  ] as Array<[AlignmentKind, string, string]>
                ).map(([kind, title, d]) => (
                  <button
                    key={kind}
                    type="button"
                    title={title}
                    onClick={() => onAlign(kind)}
                    className={`${sectionBtn} ${btnInactive}`}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d={d} />
                    </svg>
                  </button>
                ))}
              </div>
              {selectedElements.length >= 3 && (
                <div className="mt-1 grid grid-cols-2 gap-1">
                  <button type="button" onClick={() => onDistribute('horizontal')} className={`${sectionBtn} text-[10px] font-medium ${btnInactive}`}>Rozłóż X</button>
                  <button type="button" onClick={() => onDistribute('vertical')} className={`${sectionBtn} text-[10px] font-medium ${btnInactive}`}>Rozłóż Y</button>
                </div>
              )}
              {onAutoLayout && (
                <div className="mt-1.5 grid grid-cols-3 gap-1">
                  <button type="button" onClick={() => onAutoLayout('LR')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`} title="Automatyczny układ diagramu od lewej do prawej">Układ →</button>
                  <button type="button" onClick={() => onAutoLayout('TD')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`} title="Automatyczny układ diagramu z góry na dół">Układ ↓</button>
                  <button type="button" onClick={() => onAutoLayout('grid')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`} title="Siatka bez nakładania">Siatka</button>
                </div>
              )}
            </div>
          )}

          {/* Boolean shape combination (when 2 shapes selected) */}
          {selectedElements.length === 2 && onBooleanOp && (
            <div>
              <span className={labelCls}>Operacje Boole’a</span>
              <div className="grid grid-cols-3 gap-1">
                <button type="button" onClick={() => onBooleanOp('union')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`}>Połącz</button>
                <button type="button" onClick={() => onBooleanOp('subtract')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`}>Odejmij</button>
                <button type="button" onClick={() => onBooleanOp('intersect')} className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`}>Część wsp.</button>
              </div>
            </div>
          )}

          {/* Shape morph & convert to bezier */}
          {selectedElements.length === 1 && first && !smartEval && (onMorphShape || onConvertToBezier) && (
            <div>
              <span className={labelCls}>Przekształć kształt</span>
              <div className="grid grid-cols-4 gap-1">
                {onMorphShape && (
                  <>
                    <button type="button" onClick={() => onMorphShape('rectangle')} title="Zamień na prostokąt" className={`${sectionBtn} text-[10px] ${btnInactive}`}>▢</button>
                    <button type="button" onClick={() => onMorphShape('diamond')} title="Zamień na romb" className={`${sectionBtn} text-[10px] ${btnInactive}`}>◇</button>
                    <button type="button" onClick={() => onMorphShape('ellipse')} title="Zamień na elipsę" className={`${sectionBtn} text-[10px] ${btnInactive}`}>○</button>
                    <button type="button" onClick={() => onMorphShape('star')} title="Zamień na gwiazdę" className={`${sectionBtn} text-[10px] ${btnInactive}`}>★</button>
                  </>
                )}
              </div>
              {onConvertToBezier && first.type !== 'bezier' && (
                <button
                  type="button"
                  onClick={onConvertToBezier}
                  className={`mt-1 w-full ${sectionBtn} text-[10px] font-medium ${btnInactive}`}
                >
                  Zamień na krzywą Bézier
                </button>
              )}
            </div>
          )}

          {/* Architectural color themes */}
          {onApplyDesignTheme && (
            <div>
              <span className={labelCls}>Paleta motywu (zazn.)</span>
              <div className="grid grid-cols-4 gap-1">
                {DESIGN_THEMES.map((dt) => (
                  <button
                    key={dt.id}
                    type="button"
                    title={`${dt.name} — ${dt.description}`}
                    onClick={() => onApplyDesignTheme(dt.id)}
                    className="flex h-6 items-center justify-center rounded-md border border-slate-400/35 text-[9px] font-bold hover:ring-1 hover:ring-[#6965db]"
                    style={{ background: dt.fills[0], color: dt.stroke, borderColor: dt.accentStroke }}
                  >
                    {dt.name.slice(0, 3)}
                  </button>
                ))}
              </div>
              {selectedElements.length > 0 && selectedElements[0].backgroundColor && selectedElements[0].backgroundColor !== 'transparent' && (() => {
                const wcag = resolveAccessibleTextColor(
                  selectedElements[0].backgroundColor,
                  selectedElements[0].strokeColor || '#0f172a',
                );
                return (
                  <div className="mt-1.5 flex items-center justify-between rounded-lg border border-slate-400/25 px-2 py-1 text-[10px]">
                    <span>Kontrast WCAG: <strong>{wcag.ratio.toFixed(1)}:1</strong></span>
                    {wcag.adjusted && (
                      <button
                        type="button"
                        onClick={() => onStyleChange({ strokeColor: wcag.color })}
                        className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-bold text-emerald-500 hover:bg-emerald-500 hover:text-white"
                      >
                        Napraw kontrast
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          <div>
            <span className={labelCls}>Warstwy</span>
            <div className="grid grid-cols-4 gap-1">
              <button type="button" onClick={() => onReorder('back')} title="Przesuń na spód" className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
              </button>
              <button type="button" onClick={() => onReorder('backward')} title="Warstwa niżej ([)" className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M7 14l5 5 5-5" /></svg>
              </button>
              <button type="button" onClick={() => onReorder('forward')} title="Warstwa wyżej (])" className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M7 10l5-5 5 5" /></svg>
              </button>
              <button type="button" onClick={() => onReorder('front')} title="Przesuń na wierzch" className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h14M12 20V9M7 14l5-5 5 5" /></svg>
              </button>
            </div>
          </div>

          <div>
            <span className={labelCls}>Akcje</span>
            <div className="grid grid-cols-4 gap-1">
              <button type="button" title="Odbij poziomo" onClick={() => onFlip('horizontal')} className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M8 7l-5 5 5 5V7zM16 7l5 5-5 5V7z" /></svg>
              </button>
              <button type="button" title="Odbij pionowo" onClick={() => onFlip('vertical')} className={`${sectionBtn} ${btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12h18M7 8l5-5 5 5H7zM7 16l5 5 5-5H7z" /></svg>
              </button>
              <button type="button" title={first?.locked ? 'Odblokuj' : 'Zablokuj'} onClick={onToggleLock} className={`${sectionBtn} ${first?.locked ? btnActive : btnInactive}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d={first?.locked ? 'M7 11V7a5 5 0 0 1 10 0v4' : 'M7 11V7a5 5 0 0 1 9.9-1'} />
                </svg>
              </button>
              <button
                type="button"
                title="Link URL"
                onClick={onOpenLinkDialog}
                className={`${sectionBtn} ${first?.link ? btnActive : btnInactive}`}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
              </button>
              {selectedElements.length >= 2 && (
                <button type="button" onClick={onGroup} className={`col-span-2 ${sectionBtn} text-[11px] font-medium ${btnInactive}`}>Grupuj</button>
              )}
              {selectedElements.some((e) => e.groupIds.length > 0) && (
                <button type="button" onClick={onUngroup} className={`col-span-2 ${sectionBtn} text-[11px] font-medium ${btnInactive}`}>Rozgrupuj</button>
              )}
              {first?.type === 'image' && first.crop && (
                <button type="button" onClick={onResetCrop} className={`col-span-4 ${sectionBtn} text-[11px] font-medium ${btnInactive}`}>
                  Reset kadrowania
                </button>
              )}
              {first?.type === 'image' && onStartCrop && (
                <button type="button" onClick={onStartCrop} className={`col-span-4 ${sectionBtn} text-[11px] font-medium ${btnInactive}`}>
                  Kadruj obraz
                </button>
              )}
              {first?.type === 'tape' && onToggleRevealTape && (
                <button type="button" onClick={onToggleRevealTape} className={`col-span-4 ${sectionBtn} text-[11px] font-semibold ${first.revealed ? btnActive : btnInactive}`}>
                  {first.revealed ? 'Zasłoń taśmą' : 'Odkryj spoiler'}
                </button>
              )}
              {first?.type === 'bezier' && onToggleBezierClosed && (
                <button type="button" onClick={onToggleBezierClosed} className={`col-span-4 ${sectionBtn} text-[11px] font-medium ${first.closed ? btnActive : btnInactive}`}>
                  {first.closed ? 'Otwórz ścieżkę' : 'Zamknij krzywą'}
                </button>
              )}
              <button type="button" onClick={onDuplicate} className={`col-span-2 ${sectionBtn} text-[11px] font-semibold ${btnActive}`}>
                Duplikuj
              </button>
              <button type="button" onClick={onDelete} className={`col-span-2 ${sectionBtn} bg-rose-500/15 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/25`}>
                Usuń
              </button>
            </div>
          </div>

          {/* Frame Auto-Layout & Clip Content */}
          {selectedElements.length === 1 && first?.type === 'frame' && onFrameAutoLayoutChange && onPatchSelectedElements && (
            <div className="space-y-1.5 border-t border-slate-300/30 pt-2">
              <div className="flex items-center justify-between">
                <span className={labelCls}>Ramka & Auto-Layout</span>
                <button
                  type="button"
                  onClick={() =>
                    onPatchSelectedElements({ clipContent: first.clipContent === false })
                  }
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    first.clipContent !== false ? btnActive : btnInactive
                  }`}
                >
                  {first.clipContent !== false ? '✂ Przytnij: Wł' : 'Przytnij: Wył'}
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['none', 'Brak'],
                    ['horizontal', 'Poziom ⇄'],
                    ['vertical', 'Pion ⇅'],
                    ['wrap', 'Siatka ⊞'],
                  ] as const
                ).map(([dir, lbl]) => {
                  const activeDir = first.autoLayout?.direction ?? 'none';
                  return (
                    <button
                      key={dir}
                      type="button"
                      onClick={() =>
                        onFrameAutoLayoutChange(first.id, {
                          direction: dir,
                          gap: first.autoLayout?.gap ?? 12,
                          paddingX: first.autoLayout?.paddingX ?? 16,
                          paddingY: first.autoLayout?.paddingY ?? 16,
                          alignItems: first.autoLayout?.alignItems ?? 'start',
                          wrap: dir === 'wrap',
                        })
                      }
                      className={`${sectionBtn} text-[9px] font-semibold ${
                        activeDir === dir ? btnActive : btnInactive
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              {first.autoLayout && first.autoLayout.direction !== 'none' && (
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                    <span className="opacity-65">Gap</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={first.autoLayout.gap}
                      onChange={(e) =>
                        onFrameAutoLayoutChange(first.id, {
                          ...first.autoLayout!,
                          gap: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="w-10 bg-transparent text-right font-mono outline-none"
                    />
                  </label>
                  <label className={`flex items-center justify-between rounded-md px-2 py-1 ${btnInactive}`}>
                    <span className="opacity-65">Pad</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={first.autoLayout.paddingX}
                      onChange={(e) => {
                        const p = Math.max(0, Number(e.target.value));
                        onFrameAutoLayoutChange(first.id, {
                          ...first.autoLayout!,
                          paddingX: p,
                          paddingY: p,
                        });
                      }}
                      className="w-10 bg-transparent text-right font-mono outline-none"
                    />
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Element Constraints inside a Frame */}
          {selectedElements.length === 1 && first?.frameId && onPatchSelectedElements && (
            <div className="space-y-1 border-t border-slate-300/30 pt-2">
              <span className={labelCls}>Constraints w ramce</span>
              <div className="grid grid-cols-2 gap-1">
                <select
                  value={first.constraints?.horizontal ?? 'left'}
                  onChange={(e) =>
                    onPatchSelectedElements({
                      constraints: {
                        horizontal: e.target.value as HorizontalConstraint,
                        vertical: first.constraints?.vertical ?? 'top',
                      } as ElementConstraints,
                    })
                  }
                  className={`rounded-md px-1.5 py-1 text-[10px] outline-none ${btnInactive}`}
                >
                  <option value="left">H: Lewa</option>
                  <option value="right">H: Prawa</option>
                  <option value="left_right">H: Lewa + Prawa</option>
                  <option value="center">H: Środek</option>
                  <option value="scale">H: Skaluj</option>
                </select>
                <select
                  value={first.constraints?.vertical ?? 'top'}
                  onChange={(e) =>
                    onPatchSelectedElements({
                      constraints: {
                        horizontal: first.constraints?.horizontal ?? 'left',
                        vertical: e.target.value as VerticalConstraint,
                      } as ElementConstraints,
                    })
                  }
                  className={`rounded-md px-1.5 py-1 text-[10px] outline-none ${btnInactive}`}
                >
                  <option value="top">V: Góra</option>
                  <option value="bottom">V: Dół</option>
                  <option value="top_bottom">V: Góra + Dół</option>
                  <option value="center">V: Środek</option>
                  <option value="scale">V: Skaluj</option>
                </select>
              </div>
            </div>
          )}

          {/* Figma Components, Mask, Prototype & Dev Mode Inspect */}
          {(onComponentAction || onPatchSelectedElements || onCopyDevCode) && (
            <div className="space-y-2 rounded-xl border border-violet-500/20 bg-violet-500/[0.04] p-2.5">
              <span className={labelCls}>Komponenty, Maska & Dev</span>
              {onComponentAction && (
                <div className="grid grid-cols-2 gap-1">
                  {!first?.isComponentMaster && !first?.componentId && (
                    <button
                      type="button"
                      onClick={() => onComponentAction('make_master')}
                      className={`col-span-2 ${sectionBtn} text-[10px] font-semibold ${btnInactive}`}
                    >
                      ❖ Utwórz Komponent
                    </button>
                  )}
                  {first?.isComponentMaster && (
                    <>
                      <button
                        type="button"
                        onClick={() => onComponentAction('create_instance')}
                        className={`${sectionBtn} text-[10px] font-semibold ${btnActive}`}
                      >
                        + Instancja ◇
                      </button>
                      <button
                        type="button"
                        onClick={() => onComponentAction('sync_instances')}
                        className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`}
                      >
                        ↻ Synchronizuj
                      </button>
                    </>
                  )}
                  {first?.componentId && !first?.isComponentMaster && (
                    <button
                      type="button"
                      onClick={() => onComponentAction('detach_instance')}
                      className={`col-span-2 ${sectionBtn} text-[10px] font-semibold ${btnInactive}`}
                    >
                      Odłącz instancję
                    </button>
                  )}
                </div>
              )}

              {first && onPatchSelectedElements && first.type !== 'frame' && (
                <button
                  type="button"
                  onClick={() => onPatchSelectedElements({ isMask: !first.isMask })}
                  className={`w-full ${sectionBtn} text-[10px] font-semibold ${
                    first.isMask ? btnActive : btnInactive
                  }`}
                >
                  {first.isMask ? '◑ Maska aktywna (Wyłącz)' : '◑ Użyj jako maski (Clip)'}
                </button>
              )}

              {selectedElements.length === 1 && first && onPatchSelectedElements && allFrames.length > 0 && (
                <div>
                  <span className="mb-1 block text-[10px] font-medium opacity-65">
                    Prototyp — klik przechodzi do ramki:
                  </span>
                  <select
                    value={first.prototypeLink?.targetFrameId ?? ''}
                    onChange={(e) => {
                      const targetId = e.target.value;
                      onPatchSelectedElements({
                        prototypeLink: targetId
                          ? { targetFrameId: targetId, trigger: 'click', transition: 'slide' }
                          : null,
                      });
                    }}
                    className={`w-full rounded-md px-2 py-1 text-[10px] outline-none ${btnInactive}`}
                  >
                    <option value="">(Brak akcji kliknięcia)</option>
                    {allFrames
                      .filter((f) => f.id !== first.id)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          ⚡ {f.name || f.text || 'Frame'}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {selectedElements.length === 1 && onCopyDevCode && (
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => onCopyDevCode('css')}
                    className={`${sectionBtn} text-[10px] font-mono font-semibold ${btnInactive}`}
                  >
                    {'</> CSS'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyDevCode('svg')}
                    className={`${sectionBtn} text-[10px] font-mono font-semibold ${btnInactive}`}
                  >
                    {'<svg/> SVG'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Arc angles */}
      {activeType === 'arc' && (
        <div className="space-y-1.5 border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Kąt łuku ({val.startAngle}° → {val.endAngle}°)</span>
          <div className="grid grid-cols-4 gap-1">
            {[
              [-90, 0, '90°'],
              [-90, 90, '180°'],
              [-45, 225, '270°'],
              [0, 120, '120°'],
            ].map(([sa, ea, lbl]) => (
              <button
                key={String(lbl)}
                type="button"
                onClick={() => onStyleChange({ startAngle: Number(sa), endAngle: Number(ea) })}
                className={`${sectionBtn} text-[10px] font-semibold ${btnInactive}`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-0.5 text-[10px]">
            <label className="space-y-0.5">
              <span className="opacity-65">Start: {val.startAngle}°</span>
              <input
                type="range"
                min={-180}
                max={360}
                step={5}
                value={val.startAngle}
                onChange={(e) => onStyleChange({ startAngle: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer accent-[#6965db]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="opacity-65">Koniec: {val.endAngle}°</span>
              <input
                type="range"
                min={-180}
                max={360}
                step={5}
                value={val.endAngle}
                onChange={(e) => onStyleChange({ endAngle: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer accent-[#6965db]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Step badge preset */}
      {activeType === 'step' && (
        <div className="border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Typ stempla</span>
          <div className="grid grid-cols-5 gap-1">
            {(
              [
                ['number', '123'],
                ['check', '✓'],
                ['cross', '✕'],
                ['warn', '!'],
                ['star', '★'],
              ] as Array<[StepPreset, string]>
            ).map(([preset, glyph]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onStyleChange({ stepPreset: preset })}
                className={`${sectionBtn} text-[11px] font-bold ${
                  val.stepPreset === preset ? btnActive : btnInactive
                }`}
              >
                {glyph}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Redact blur mode */}
      {activeType === 'redact' && (
        <div className="border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Tryb cenzury</span>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ['pixelate', 'Mozaika'],
                ['blur', 'Rozmyj'],
                ['solid', 'Czarny'],
              ] as Array<[RedactMode, string]>
            ).map(([rm, lbl]) => (
              <button
                key={rm}
                type="button"
                onClick={() => onStyleChange({ redactMode: rm })}
                className={`${sectionBtn} text-[10px] font-semibold ${
                  val.redactMode === rm ? btnActive : btnInactive
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Image crop mask shape */}
      {(activeType === 'image' || activeTool === 'crop') && (
        <div className="border-t border-slate-300/30 pt-2">
          <span className={labelCls}>Maska obrazu</span>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['rect', 'Prost.'],
                ['rounded', 'Zaokr.'],
                ['circle', 'Koło'],
                ['hex', 'Hex'],
              ] as Array<[ImageCropShape, string]>
            ).map(([cs, lbl]) => (
              <button
                key={cs}
                type="button"
                onClick={() => onStyleChange({ cropShape: cs })}
                className={`${sectionBtn} text-[10px] font-semibold ${
                  val.cropShape === cs ? btnActive : btnInactive
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      {first && (() => {
        const wsLink = getElementWorkspaceLink(first);
        if (!wsLink) return null;
        const meta = WORKSPACE_KIND_META[wsLink.kind];
        return (
          <div className={`mt-2 space-y-1.5 rounded-xl border p-2.5 ${isDark ? 'border-indigo-500/30 bg-indigo-500/10' : 'border-indigo-200 bg-indigo-50/70'}`}>
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold text-indigo-400">
                {meta.icon} {meta.label} Link
              </span>
              <span className="truncate text-[10px] opacity-75">
                {wsLink.filePath || wsLink.title}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {onOpenWorkspaceLink && (
                <button
                  type="button"
                  onClick={() => onOpenWorkspaceLink(wsLink)}
                  className="rounded-lg bg-[#6965db] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#5753d0]"
                >
                  ↗ Otwórz w module
                </button>
              )}
            </div>
            {wsLink.kind === 'project' && onQuickAddProjectChild && (
              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onQuickAddProjectChild('note')}
                  className="flex-1 rounded-lg bg-amber-500/20 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/30"
                >
                  + Notatka
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAddProjectChild('text')}
                  className="flex-1 rounded-lg bg-slate-500/20 px-2 py-1 text-[10px] font-semibold hover:bg-slate-500/30"
                >
                  + Tekst
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </aside>
  );
}
