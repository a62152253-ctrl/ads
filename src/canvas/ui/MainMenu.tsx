import { useEffect, useState } from 'react';
import type { GridStyle, ThemeMode } from '../core/types';

interface MainMenuProps {
  theme: ThemeMode;
  gridEnabled: boolean;
  gridStyle?: GridStyle;
  snapToObjects: boolean;
  penMode: boolean;
  outlineOpen?: boolean;
  onOpenFile: () => void;
  onSaveDb: () => void;
  onExportExcalidraw: () => void;
  onOpenExportImage: () => void;
  onOpenMermaid: () => void;
  onOpenChart: () => void;
  onOpenCollab: () => void;
  onOpenSearch: () => void;
  onOpenHelp: () => void;
  onOpenSnapshots?: () => void;
  onToggleOutline?: () => void;
  onStartPresentation?: () => void;
  onCycleGridStyle?: () => void;
  onToggleTheme: () => void;
  onToggleGrid: () => void;
  onToggleSnapObjects: () => void;
  onTogglePenMode: () => void;
  onResetCanvas: () => void;
}

export function MainMenu(props: MainMenuProps) {
  const [open, setOpen] = useState(false);
  const isDark = props.theme === 'dark';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const itemCls = `flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
    isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
  }`;

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((p) => !p)}
        aria-expanded={open}
        aria-label="Menu główne"
        className={`flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors ${
          isDark ? 'text-slate-200 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        ☰ Menu
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
          />
          <div
            className={`absolute top-10 left-0 z-40 w-60 rounded-xl border p-1.5 shadow-xl backdrop-blur ${
              isDark
                ? 'border-slate-700 bg-slate-900/95'
                : 'border-slate-200 bg-white/95'
            }`}
          >
            <button type="button" onClick={() => run(props.onSaveDb)} className={itemCls}>
              <span>Zapisz w bazie</span>
              <kbd className="text-[10px] opacity-55">Ctrl+S</kbd>
            </button>
            <button type="button" onClick={() => run(props.onOpenFile)} className={itemCls}>
              <span>Otwórz (.excalidraw / .png / .svg)</span>
            </button>
            <button type="button" onClick={() => run(props.onExportExcalidraw)} className={itemCls}>
              <span>Pobierz jako .excalidraw</span>
            </button>
            <button type="button" onClick={() => run(props.onOpenExportImage)} className={itemCls}>
              <span>Eksportuj obraz (PNG / SVG)</span>
            </button>

            <div className="my-1 h-px bg-slate-200/30" />

            <button type="button" onClick={() => run(props.onOpenMermaid)} className={itemCls}>
              <span>Import Mermaid (bez AI)</span>
            </button>
            <button type="button" onClick={() => run(props.onOpenChart)} className={itemCls}>
              <span>Wykres z danych CSV (bez AI)</span>
            </button>
            <button type="button" onClick={() => run(props.onOpenCollab)} className={itemCls}>
              <span>Współpraca na żywo (E2EE)</span>
            </button>
            <button type="button" onClick={() => run(props.onOpenSearch)} className={itemCls}>
              <span>Szukaj / Polecenia</span>
              <kbd className="text-[10px] opacity-55">Ctrl+K</kbd>
            </button>
            {props.onToggleOutline && (
              <button type="button" onClick={() => run(props.onToggleOutline!)} className={itemCls}>
                <span>Warstwy i Struktura</span>
                <span>{props.outlineOpen ? '✓' : ''}</span>
              </button>
            )}
            {props.onStartPresentation && (
              <button type="button" onClick={() => run(props.onStartPresentation!)} className={itemCls}>
                <span>Tryb Prezentacji (Slajdy)</span>
              </button>
            )}
            {props.onOpenSnapshots && (
              <button type="button" onClick={() => run(props.onOpenSnapshots!)} className={itemCls}>
                <span>Historia wersji / Migawki</span>
              </button>
            )}

            <div className="my-1 h-px bg-slate-200/30" />

            <button type="button" onClick={() => run(props.onToggleGrid)} className={itemCls}>
              <span>Siatka i przyciąganie</span>
              <span>{props.gridEnabled ? '✓' : ''}</span>
            </button>
            {props.onCycleGridStyle && (
              <button type="button" onClick={() => run(props.onCycleGridStyle!)} className={itemCls}>
                <span>Styl siatki</span>
                <span className="text-[10px] opacity-75">
                  {props.gridStyle === 'lines' ? 'Kratka' : props.gridStyle === 'isometric' ? 'Izo' : 'Kropki'}
                </span>
              </button>
            )}
            <button type="button" onClick={() => run(props.onToggleSnapObjects)} className={itemCls}>
              <span>Przyciąganie do obiektów</span>
              <span>{props.snapToObjects ? '✓' : ''}</span>
            </button>
            <button type="button" onClick={() => run(props.onTogglePenMode)} className={itemCls}>
              <span>Tryb pióra (Pen Mode)</span>
              <span>{props.penMode ? '✓' : ''}</span>
            </button>
            <button type="button" onClick={() => run(props.onToggleTheme)} className={itemCls}>
              <span>Motyw tablicy</span>
              <span>{isDark ? 'Ciemny' : 'Jasny'}</span>
            </button>

            <div className="my-1 h-px bg-slate-200/30" />

            <button type="button" onClick={() => run(props.onOpenHelp)} className={itemCls}>
              <span>Skróty klawiszowe i pomoc</span>
            </button>
            <button
              type="button"
              onClick={() => run(props.onResetCanvas)}
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs text-rose-500 hover:bg-rose-500/10"
            >
              Wyczyść tablicę
            </button>
          </div>
        </>
      )}
    </div>
  );
}
