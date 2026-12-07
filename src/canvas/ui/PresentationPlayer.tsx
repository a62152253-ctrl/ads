import { useEffect } from 'react';
import type { ThemeMode } from '../core/types';
import type { PresentationSlide } from '../viewport/PresentationEngine';

interface PresentationPlayerProps {
  open: boolean;
  theme: ThemeMode;
  slides: PresentationSlide[];
  activeIndex: number;
  laserActive: boolean;
  onSelectSlide: (index: number) => void;
  onToggleLaser: () => void;
  onExit: () => void;
}

export function PresentationPlayer({
  open,
  theme,
  slides,
  activeIndex,
  laserActive,
  onSelectSlide,
  onToggleLaser,
  onExit,
}: PresentationPlayerProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        if (activeIndex < slides.length - 1) onSelectSlide(activeIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        if (activeIndex > 0) onSelectSlide(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, activeIndex, slides.length, onSelectSlide, onExit]);

  if (!open || slides.length === 0) return null;

  const safeIdx = Math.max(0, Math.min(slides.length - 1, activeIndex));
  const current = slides[safeIdx];
  const isDark = theme === 'dark';

  return (
    <div
      className={`fixed bottom-4 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-2xl border px-3.5 py-2 shadow-2xl backdrop-blur ${
        isDark
          ? 'border-[#363640] bg-[#1a1a22]/96 text-slate-100'
          : 'border-slate-200 bg-white/96 text-slate-800'
      }`}
    >
      <span className="rounded-lg bg-[#6965db] px-2 py-0.5 text-[11px] font-bold text-white">
        Slajd {safeIdx + 1} / {slides.length}
      </span>

      <div className="min-w-0 max-w-[240px]">
        <p className="truncate text-xs font-bold">{current.title}</p>
        {current.bullets.length > 0 && (
          <p className="truncate text-[10px] opacity-65">
            {current.bullets.slice(0, 3).join(' · ')}
          </p>
        )}
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safeIdx === 0}
          onClick={() => onSelectSlide(safeIdx - 1)}
          className="rounded-lg border border-slate-400/35 px-2 py-1 text-xs font-semibold hover:bg-slate-500/15 disabled:opacity-35"
          title="Poprzedni slajd (←)"
        >
          ←
        </button>

        <div className="hidden items-center gap-1 sm:flex">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectSlide(idx)}
              title={s.title}
              className={`h-2 rounded-full transition-all ${
                idx === safeIdx ? 'w-5 bg-[#6965db]' : 'w-2 bg-slate-400/50 hover:bg-[#6965db]/60'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={safeIdx >= slides.length - 1}
          onClick={() => onSelectSlide(safeIdx + 1)}
          className="rounded-lg border border-slate-400/35 px-2 py-1 text-xs font-semibold hover:bg-slate-500/15 disabled:opacity-35"
          title="Następny slajd (→ lub Spacja)"
        >
          →
        </button>
      </div>

      <button
        type="button"
        onClick={onToggleLaser}
        className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
          laserActive
            ? 'bg-rose-500 text-white'
            : 'border border-slate-400/35 hover:bg-slate-500/15'
        }`}
        title="Wskaźnik laserowy podczas prezentacji"
      >
        Laser
      </button>

      <button
        type="button"
        onClick={onExit}
        className="rounded-lg bg-slate-500/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-rose-500 hover:text-white"
        title="Zakończ prezentację (Esc)"
      >
        Zakończ
      </button>
    </div>
  );
}
