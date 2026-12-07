import { useMemo } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';

interface PresentationModeOverlayProps {
  active: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  currentFrameIndex: number;
  onSelectFrameIndex: (index: number) => void;
  onFocusFrame: (frame: BaseElement) => void;
  onExit: () => void;
}

export function PresentationModeOverlay({
  active,
  theme,
  elements,
  currentFrameIndex,
  onSelectFrameIndex,
  onFocusFrame,
  onExit,
}: PresentationModeOverlayProps) {
  const frames = useMemo(
    () =>
      elements
        .filter((e) => !e.isDeleted && !e.layerHidden && e.type === 'frame')
        .sort((a, b) => a.x - b.x || a.y - b.y),
    [elements],
  );

  if (!active) return null;

  const isDark = theme === 'dark';
  const total = frames.length;
  const safeIndex = Math.max(0, Math.min(total - 1, currentFrameIndex));
  const currentFrame = frames[safeIndex] ?? null;

  const go = (idx: number) => {
    if (total === 0) return;
    const bounded = Math.max(0, Math.min(total - 1, idx));
    onSelectFrameIndex(bounded);
    const f = frames[bounded];
    if (f) onFocusFrame(f);
  };

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-40 -translate-x-1/2">
      <div
        className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-2.5 shadow-2xl backdrop-blur-md ${
          isDark
            ? 'border-slate-700 bg-slate-900/95 text-slate-100'
            : 'border-slate-200 bg-white/95 text-slate-800'
        }`}
      >
        <span className="rounded-lg bg-indigo-500/15 px-2 py-1 text-[11px] font-bold text-indigo-500">
          Prezentacja
        </span>

        {total === 0 ? (
          <span className="text-xs opacity-75">
            Dodaj ramki (Frame), aby nawigować jak po slajdach.
          </span>
        ) : (
          <>
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => go(safeIndex - 1)}
              className="rounded-lg border border-slate-400/30 px-2.5 py-1 text-xs font-semibold hover:bg-slate-500/15 disabled:opacity-40"
            >
              ← Poprzedni
            </button>
            <div className="min-w-[140px] text-center">
              <div className="text-xs font-bold">
                {currentFrame?.name || `Slajd ${safeIndex + 1}`}
              </div>
              <div className="text-[10px] opacity-65">
                Slajd {safeIndex + 1} z {total}
              </div>
            </div>
            <button
              type="button"
              disabled={safeIndex >= total - 1}
              onClick={() => go(safeIndex + 1)}
              className="rounded-lg border border-slate-400/30 px-2.5 py-1 text-xs font-semibold hover:bg-slate-500/15 disabled:opacity-40"
            >
              Następny →
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onExit}
          className="rounded-lg bg-slate-500/15 px-2.5 py-1 text-xs font-semibold hover:bg-rose-500 hover:text-white"
        >
          Zakończ
        </button>
      </div>
    </div>
  );
}
