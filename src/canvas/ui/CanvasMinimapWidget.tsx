import { useMemo } from 'react';
import type { BaseElement, CameraState, ThemeMode } from '../core/types';
import { buildMinimapProjection } from '../rendering/ThemeAndPaletteEngine';

interface CanvasMinimapWidgetProps {
  visible: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  onPanToWorldPoint: (worldX: number, worldY: number) => void;
  onToggleHide?: () => void;
}

export function CanvasMinimapWidget({
  visible,
  theme,
  elements,
  selectedIds,
  camera,
  viewportWidth,
  viewportHeight,
  onPanToWorldPoint,
  onToggleHide,
}: CanvasMinimapWidgetProps) {
  const width = 188;
  const height = 116;

  const proj = useMemo(
    () =>
      visible
        ? buildMinimapProjection(
            elements,
            selectedIds,
            camera,
            viewportWidth,
            viewportHeight,
            width,
            height,
          )
        : null,
    [visible, elements, selectedIds, camera, viewportWidth, viewportHeight],
  );

  if (!visible || !proj) return null;

  const isDark = theme === 'dark';

  const handlePointerClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    const wx = proj.worldBounds.minX + lx / proj.scale;
    const wy = proj.worldBounds.minY + ly / proj.scale;
    onPanToWorldPoint(wx, wy);
  };

  return (
    <div
      className={`fixed bottom-14 right-3 z-30 hidden overflow-hidden rounded-xl border shadow-xl backdrop-blur-md sm:block ${
        isDark
          ? 'border-slate-700 bg-slate-900/90 text-slate-200'
          : 'border-slate-200 bg-white/92 text-slate-700'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-400/15 px-2.5 py-1 text-[10px] font-semibold">
        <span>Minimapa ({proj.items.length})</span>
        {onToggleHide && (
          <button
            type="button"
            onClick={onToggleHide}
            title="Ukryj minimapę"
            className="opacity-60 hover:opacity-100"
          >
            ✕
          </button>
        )}
      </div>

      <svg
        width={width}
        height={height}
        onClick={handlePointerClick}
        className="block cursor-crosshair"
      >
        {proj.items.map((item) => (
          <rect
            key={item.id}
            x={item.x}
            y={item.y}
            width={item.width}
            height={item.height}
            rx={1.5}
            fill={item.fill}
            stroke={item.isSelected ? '#6366f1' : item.stroke}
            strokeWidth={item.isSelected ? 1.5 : 0.7}
            strokeDasharray={item.isFrame ? '3 2' : undefined}
          />
        ))}

        <rect
          x={proj.viewportRect.x}
          y={proj.viewportRect.y}
          width={proj.viewportRect.width}
          height={proj.viewportRect.height}
          rx={2}
          fill="rgba(99, 102, 241, 0.12)"
          stroke="#6366f1"
          strokeWidth={1.5}
        />
      </svg>
    </div>
  );
}
