import { useEffect, useRef, useState } from 'react';
import type { BaseElement, CameraState, Collaborator, ThemeMode } from '../core/types';
import { buildMinimapSnapshot, minimapClickToCamera } from '../viewport/MinimapEngine';
import { zoomAtPoint } from '../viewport/ZoomController';

interface ViewportControlsProps {
  camera: CameraState;
  theme: ThemeMode;
  elements: BaseElement[];
  gridEnabled: boolean;
  showMinimap: boolean;
  canUndo: boolean;
  canRedo: boolean;
  saveStatus: 'saved' | 'local' | 'saving' | 'dirty' | 'error';
  isOnline: boolean;
  collaborators: Collaborator[];
  onUndo: () => void;
  onRedo: () => void;
  onZoomStep: (factor: number) => void;
  onResetZoom: () => void;
  onFitToContent: () => void;
  onToggleMinimap: () => void;
  onCameraChange: (camera: CameraState) => void;
}

export function ViewportControls({
  camera,
  theme,
  elements,
  gridEnabled,
  showMinimap,
  canUndo,
  canRedo,
  saveStatus,
  isOnline,
  collaborators,
  onUndo,
  onRedo,
  onZoomStep,
  onResetZoom,
  onFitToContent,
  onToggleMinimap,
  onCameraChange,
}: ViewportControlsProps) {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const zoomWrapperRef = useRef<HTMLDivElement | null>(null);
  const isDark = theme === 'dark';

  useEffect(() => {
    if (!zoomMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (zoomWrapperRef.current && !zoomWrapperRef.current.contains(e.target as Node)) {
        setZoomMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomMenuOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [zoomMenuOpen]);

  const cardCls = isDark
    ? 'border-white/[0.09] bg-[#18181f]/88 text-[#e4e4ec] shadow-[0_14px_38px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)]'
    : 'border-slate-200/80 bg-white/86 text-[#18181b] shadow-[0_8px_28px_-6px_rgba(15,23,42,0.12),0_0_0_1px_rgba(15,23,42,0.04)]';

  useEffect(() => {
    if (!showMinimap) return;
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const snapshot = buildMinimapSnapshot(
      elements,
      camera,
      window.innerWidth,
      window.innerHeight,
    );

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    const sx = w / snapshot.worldBox.width;
    const sy = h / snapshot.worldBox.height;

    for (const item of snapshot.elementBoxes) {
      ctx.fillStyle = item.color || '#64748b';
      ctx.fillRect(
        (item.box.x - snapshot.worldBox.x) * sx,
        (item.box.y - snapshot.worldBox.y) * sy,
        Math.max(2, item.box.width * sx),
        Math.max(2, item.box.height * sy),
      );
    }

    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(
      (snapshot.viewportBox.x - snapshot.worldBox.x) * sx,
      (snapshot.viewportBox.y - snapshot.worldBox.y) * sy,
      snapshot.viewportBox.width * sx,
      snapshot.viewportBox.height * sy,
    );
  }, [camera, elements, isDark, showMinimap]);

  const statusDot = !isOnline
    ? 'bg-sky-500'
    : saveStatus === 'saving'
      ? 'bg-indigo-500 animate-pulse'
      : saveStatus === 'saved'
        ? 'bg-emerald-500'
        : saveStatus === 'local'
          ? 'bg-sky-500'
          : saveStatus === 'error'
            ? 'bg-rose-500'
            : 'bg-amber-500';

  const statusLabel = !isOnline
    ? 'Tryb offline (zapis lokalny)'
    : saveStatus === 'saving'
      ? 'Zapisywanie...'
      : saveStatus === 'saved'
        ? 'Zapisano w bazie'
        : saveStatus === 'local'
          ? 'Zapisano lokalnie'
          : saveStatus === 'error'
            ? 'Błąd zapisu'
            : 'Niezapisane zmiany';

  return (
    <>
      {/* Bottom-left: Undo/Redo + Zoom */}
      <div className="absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <div className={`flex items-center gap-0.5 rounded-2xl border p-1 backdrop-blur-xl ${cardCls}`}>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Cofnij (Ctrl+Z)"
            className="rounded-xl px-2.5 py-1 text-xs font-medium transition-colors hover:bg-slate-500/10 disabled:opacity-35"
          >
            ↶ Cofnij
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Ponów (Ctrl+Y)"
            className="rounded-xl px-2.5 py-1 text-xs font-medium transition-colors hover:bg-slate-500/10 disabled:opacity-35"
          >
            ↷ Ponów
          </button>
        </div>

        <div
          ref={zoomWrapperRef}
          className={`relative flex items-center gap-0.5 rounded-2xl border p-1 backdrop-blur-xl ${cardCls}`}
        >
          <button
            type="button"
            onClick={() => onZoomStep(0.9)}
            title="Oddal (Ctrl+-)"
            className="rounded-xl px-2 py-1 text-xs font-bold transition-colors hover:bg-slate-500/10"
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setZoomMenuOpen((p) => !p)}
            title="Poziom powiększenia"
            className="min-w-[50px] rounded-xl px-1.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors hover:bg-slate-500/10"
          >
            {Math.round(camera.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onZoomStep(1.1)}
            title="Przybliż (Ctrl++)"
            className="rounded-xl px-2 py-1 text-xs font-bold transition-colors hover:bg-slate-500/10"
          >
            +
          </button>
          <button
            type="button"
            onClick={onFitToContent}
            title="Dopasuj widok do zawartości (Ctrl+1)"
            className="rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-slate-500/10"
          >
            Dopasuj
          </button>

          {zoomMenuOpen && (
            <div
              className={`animate-studio-pop absolute bottom-11 left-0 z-40 w-44 rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl ${cardCls}`}
            >
              {[0.5, 0.75, 1, 1.5, 2].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onCameraChange(
                      zoomAtPoint(
                        camera,
                        preset,
                        window.innerWidth / 2,
                        window.innerHeight / 2,
                      ),
                    );
                    setZoomMenuOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-500/10 ${
                    Math.abs(camera.zoom - preset) < 0.03 ? 'font-bold text-[#6965db]' : ''
                  }`}
                >
                  <span>{Math.round(preset * 100)}%</span>
                  {preset === 1 && <span className="text-[10px] opacity-55">Domyślne</span>}
                </button>
              ))}
              <div className="my-1 h-px bg-slate-300/30" />
              <button
                type="button"
                onClick={() => {
                  onResetZoom();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-500/10"
              >
                <span>Reset widoku</span>
                <kbd className="text-[10px] opacity-55">Ctrl+0</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  onFitToContent();
                  setZoomMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-slate-500/10"
              >
                <span>Dopasuj do treści</span>
                <kbd className="text-[10px] opacity-55">Ctrl+1</kbd>
              </button>
            </div>
          )}
        </div>

        <div className={`hidden items-center gap-2 rounded-2xl border px-3 py-1.5 text-[11px] backdrop-blur-xl md:flex ${cardCls}`}>
          <span className={`h-2 w-2 rounded-full ${statusDot}`} />
          <span className="font-medium">{statusLabel}</span>
          <span className="opacity-35">·</span>
          <span className="font-mono tabular-nums opacity-75">{elements.length} el.</span>
          <span className="opacity-35">·</span>
          <span className="opacity-75">
            {gridEnabled ? 'Siatka wł.' : 'Siatka wył.'}
          </span>
        </div>
      </div>

      {/* Bottom-right: Minimap & Collaborators */}
      <div className="absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2">
        {collaborators.length > 0 && (
          <div className={`flex items-center gap-1 rounded-xl border px-2 py-1 shadow-sm ${cardCls}`}>
            {collaborators.map((c) => (
              <span
                key={c.id}
                title={c.name}
                style={{ backgroundColor: c.color }}
                className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white"
              >
                {c.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </div>
        )}

        {showMinimap && (
          <canvas
            ref={minimapRef}
            width={176}
            height={110}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const snapshot = buildMinimapSnapshot(
                elements,
                camera,
                window.innerWidth,
                window.innerHeight,
              );
              const nextCam = minimapClickToCamera(
                e.clientX - rect.left,
                e.clientY - rect.top,
                rect.width,
                rect.height,
                snapshot.worldBox,
                window.innerWidth,
                window.innerHeight,
                camera.zoom,
              );
              onCameraChange(nextCam);
            }}
            title="Minimapa (kliknij aby przejść)"
            className={`cursor-pointer rounded-2xl border shadow-lg transition-transform hover:scale-[1.01] ${
              isDark ? 'border-white/[0.1]' : 'border-slate-200/90'
            }`}
          />
        )}

        <button
          type="button"
          onClick={onToggleMinimap}
          className={`rounded-xl border px-2.5 py-1 text-[11px] font-medium backdrop-blur-xl transition-colors ${cardCls}`}
        >
          {showMinimap ? 'Ukryj minimapę' : 'Pokaż minimapę'}
        </button>
      </div>
    </>
  );
}
