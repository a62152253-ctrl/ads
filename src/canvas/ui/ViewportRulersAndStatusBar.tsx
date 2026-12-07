import { useMemo } from 'react';
import type { CameraState, ThemeMode } from '../core/types';
import { computeViewportRulerTicks } from '../viewport/CameraNavigationEngine';

interface ViewportRulersProps {
  visible: boolean;
  theme: ThemeMode;
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
}

export function ViewportRulersOverlay({
  visible,
  theme,
  camera,
  viewportWidth,
  viewportHeight,
}: ViewportRulersProps) {
  const hTicks = useMemo(
    () => (visible ? computeViewportRulerTicks(camera.scrollX, camera.zoom, viewportWidth, 72) : []),
    [visible, camera.scrollX, camera.zoom, viewportWidth],
  );
  const vTicks = useMemo(
    () => (visible ? computeViewportRulerTicks(camera.scrollY, camera.zoom, viewportHeight, 72) : []),
    [visible, camera.scrollY, camera.zoom, viewportHeight],
  );

  if (!visible) return null;

  const isDark = theme === 'dark';
  const barCls = isDark
    ? 'bg-slate-900/85 text-slate-400 border-slate-800'
    : 'bg-white/85 text-slate-500 border-slate-200';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden select-none">
      {/* Top horizontal ruler */}
      <div className={`absolute top-0 left-5 right-0 h-4 border-b backdrop-blur-sm ${barCls}`}>
        {hTicks.map((tick) => (
          <div
            key={`hx_${tick.worldPos}`}
            style={{ transform: `translateX(${Math.round(tick.screenPx - 20)}px)` }}
            className="absolute top-0 bottom-0 flex flex-col justify-end border-l border-slate-400/35 pl-0.5 text-[8px] font-mono leading-none"
          >
            {tick.major && <span className="pb-0.5">{tick.label}</span>}
          </div>
        ))}
      </div>

      {/* Left vertical ruler */}
      <div className={`absolute top-4 bottom-0 left-0 w-5 border-r backdrop-blur-sm ${barCls}`}>
        {vTicks.map((tick) => (
          <div
            key={`vy_${tick.worldPos}`}
            style={{ transform: `translateY(${Math.round(tick.screenPx - 16)}px)` }}
            className="absolute left-0 right-0 flex items-start border-t border-slate-400/35 pt-0.5 text-[8px] font-mono leading-none"
          >
            {tick.major && (
              <span className="block origin-top-left pl-0.5">{tick.label}</span>
            )}
          </div>
        ))}
      </div>

      {/* Corner square */}
      <div
        className={`absolute top-0 left-0 h-4 w-5 border-r border-b ${barCls}`}
      />
    </div>
  );
}
