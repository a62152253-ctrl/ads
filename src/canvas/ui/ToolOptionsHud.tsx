import type {
  CustomShapeKind,
  EraserMode,
  GridStyle,
  StyleDefaults,
  ThemeMode,
  ToolId,
} from '../core/types';

interface ToolOptionsHudProps {
  activeTool: ToolId;
  theme: ThemeMode;
  gridEnabled: boolean;
  gridStyle: GridStyle;
  style: StyleDefaults;
  onStyleChange: (patch: Partial<StyleDefaults>) => void;
  onGridStyleChange: (style: GridStyle) => void;
  onToggleGrid: () => void;
}

const FREEHAND_TOOLS = new Set<ToolId>([
  'freedraw',
  'pencil',
  'pen',
  'brush',
  'marker',
  'calligraphy',
  'spray',
]);

export function ToolOptionsHud({
  activeTool,
  theme,
  gridEnabled,
  gridStyle,
  style,
  onStyleChange,
  onGridStyleChange,
  onToggleGrid,
}: ToolOptionsHudProps) {
  const isDark = theme === 'dark';
  const showHud =
    activeTool === 'polygon'
    || activeTool === 'star'
    || activeTool === 'custom'
    || activeTool === 'eraser'
    || activeTool === 'arrow'
    || activeTool === 'connector'
    || activeTool === 'line'
    || activeTool === 'frame'
    || FREEHAND_TOOLS.has(activeTool);

  if (!showHud) return null;

  const pillCls = isDark
    ? 'border-white/[0.09] bg-[#18181f]/88 text-slate-200 shadow-[0_14px_38px_-8px_rgba(0,0,0,0.65)]'
    : 'border-slate-200/80 bg-white/88 text-slate-700 shadow-[0_10px_28px_-6px_rgba(15,23,42,0.14)]';

  const btnCls = (active: boolean) =>
    active
      ? 'bg-[#6965db] text-white shadow-sm'
      : isDark
        ? 'bg-white/[0.06] hover:bg-white/[0.12]'
        : 'bg-slate-900/[0.05] hover:bg-slate-900/[0.1]';

  return (
    <div
      className={`animate-studio-pop fixed bottom-14 left-1/2 z-20 flex max-w-[94vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-2xl border px-3.5 py-1.5 text-[11px] backdrop-blur-xl ${pillCls}`}
    >
      {activeTool === 'polygon' && (
        <>
          <span className="font-semibold opacity-75">Boki: {style.polygonSides}</span>
          <input
            type="range"
            min={3}
            max={12}
            value={style.polygonSides}
            onChange={(e) => onStyleChange({ polygonSides: Number(e.target.value) })}
            className="w-20 accent-[#6965db]"
          />
        </>
      )}

      {activeTool === 'star' && (
        <>
          <span className="font-semibold opacity-75">Ramiona: {style.polygonSides}</span>
          <input
            type="range"
            min={3}
            max={12}
            value={style.polygonSides}
            onChange={(e) => onStyleChange({ polygonSides: Number(e.target.value) })}
            className="w-16 accent-[#6965db]"
          />
          <span className="font-semibold opacity-75">
            Ostrość: {Math.round((style.starInnerRatio ?? 0.44) * 100)}%
          </span>
          <input
            type="range"
            min={20}
            max={80}
            value={Math.round((style.starInnerRatio ?? 0.44) * 100)}
            onChange={(e) => onStyleChange({ starInnerRatio: Number(e.target.value) / 100 })}
            className="w-16 accent-[#6965db]"
          />
        </>
      )}

      {activeTool === 'custom' && (
        <div className="flex items-center gap-1">
          {(
            [
              ['heart', 'Serce'],
              ['cloud', 'Chmura'],
              ['bolt', 'Błysk'],
              ['shield', 'Tarcza'],
              ['hexagon', 'Hex'],
              ['database', 'Baza'],
              ['gear', 'Koło'],
            ] as Array<[CustomShapeKind, string]>
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              onClick={() => onStyleChange({ customKind: kind })}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${btnCls(style.customKind === kind)}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {FREEHAND_TOOLS.has(activeTool) && (
        <>
          {activeTool === 'spray' ? (
            <>
              <span className="font-semibold opacity-75">Rozrzut: {style.sprayRadius ?? 18}px</span>
              <input
                type="range"
                min={8}
                max={48}
                value={style.sprayRadius ?? 18}
                onChange={(e) => onStyleChange({ sprayRadius: Number(e.target.value) })}
                className="w-20 accent-[#6965db]"
              />
            </>
          ) : (
            <>
              <span className="font-semibold opacity-75">
                Wygładzanie: {(style.freehandSmoothing ?? 1.25).toFixed(1)}
              </span>
              <input
                type="range"
                min={0}
                max={30}
                value={Math.round((style.freehandSmoothing ?? 1.25) * 10)}
                onChange={(e) => onStyleChange({ freehandSmoothing: Number(e.target.value) / 10 })}
                className="w-20 accent-[#6965db]"
              />
              {activeTool !== 'marker' && (
                <button
                  type="button"
                  onClick={() => onStyleChange({ autoShapeDraw: !style.autoShapeDraw })}
                  className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${btnCls(Boolean(style.autoShapeDraw))}`}
                  title="Automatycznie zamieniaj odręczne koło/prostokąt/trójkąt/linię na idealny kształt"
                >
                  Auto-kształt {style.autoShapeDraw ? '✓' : ''}
                </button>
              )}
            </>
          )}
        </>
      )}

      {activeTool === 'eraser' && (
        <div className="flex items-center gap-1">
          <span className="mr-1 font-semibold opacity-75">Tryb gumki:</span>
          {(
            [
              ['whole', 'Cały obiekt'],
              ['split', 'Przetnij kreskę'],
            ] as Array<[EraserMode, string]>
          ).map(([mode, lbl]) => (
            <button
              key={mode}
              type="button"
              onClick={() => onStyleChange({ eraserMode: mode })}
              className={`rounded-md px-2 py-0.5 font-semibold transition-colors ${btnCls((style.eraserMode ?? 'whole') === mode)}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      )}

      {(activeTool === 'arrow' || activeTool === 'connector' || activeTool === 'line') && (
        <>
          <button
            type="button"
            onClick={() => onStyleChange({ elbowed: !style.elbowed })}
            className={`rounded-md px-2 py-0.5 font-semibold ${btnCls(style.elbowed)}`}
          >
            Łamana {style.elbowed ? '✓' : ''}
          </button>
          <span className="opacity-65">Klikaj punkty lub przeciągnij · 2×klik kończy</span>
        </>
      )}

      {activeTool === 'frame' && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleGrid}
            className={`rounded-md px-2 py-0.5 font-semibold ${btnCls(gridEnabled)}`}
          >
            Siatka {gridEnabled ? '✓' : ''}
          </button>
          {(['dots', 'lines', 'isometric'] as GridStyle[]).map((gs) => (
            <button
              key={gs}
              type="button"
              onClick={() => onGridStyleChange(gs)}
              className={`rounded-md px-2 py-0.5 font-medium ${btnCls(gridStyle === gs)}`}
            >
              {gs === 'dots' ? 'Kropki' : gs === 'lines' ? 'Kratka' : 'Iso'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
