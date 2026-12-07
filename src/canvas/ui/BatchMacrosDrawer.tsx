import { useState } from 'react';
import type { BaseElement, CameraState, ThemeMode } from '../core/types';
import {
  batchAutoNumberNodes,
  batchNormalizeFontSizes,
  batchReplaceSceneColor,
  batchReverseConnectors,
  batchScaleElementsAroundCenter,
  batchSwapTwoPositions,
  batchToggleDashedConnectors,
} from '../editing/CommandMacrosAndBatchOps';
import {
  distributeElementsInCircle,
  matchSelectedElementDimensions,
  tidyElementsIntoUniformGrid,
} from '../editing/EditingEnhancements';
import {
  invertSelection,
  selectConnectedSubgraph,
  selectElementsByCriterion,
  type SelectionFilterCriterion,
} from '../selection/SmartSelectionEngine';
import {
  colorizeMindmapBranches,
  clusterStickyNotesSemantically,
} from '../tools/SmartMindmapController';
import {
  createRadialDuplicatePattern,
  createStaircaseDuplicatePattern,
  normalizeCornersRoundness,
  styleConnectorsRoutingMode,
} from '../tools/GestureAndShortcutMacroEngine';
import type { SavedViewportBookmark } from '../viewport/CameraNavigationEngine';

interface BatchMacrosDrawerProps {
  open: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  camera: CameraState;
  bookmarks: SavedViewportBookmark[];
  onClose: () => void;
  onReplaceElements: (next: BaseElement[], toast: string) => void;
  onSetSelection: (ids: string[], toast?: string) => void;
  onAddBookmark: (label: string) => void;
  onRemoveBookmark: (id: string) => void;
  onJumpToCamera: (cam: CameraState) => void;
}

export function BatchMacrosDrawer({
  open,
  theme,
  elements,
  selectedIds,
  bookmarks,
  onClose,
  onReplaceElements,
  onSetSelection,
  onAddBookmark,
  onRemoveBookmark,
  onJumpToCamera,
}: BatchMacrosDrawerProps) {
  const [fromColor, setFromColor] = useState('#e0e7ff');
  const [toColor, setToColor] = useState('#dcfce7');
  const [colorChannel, setColorChannel] = useState<'fill' | 'stroke' | 'both'>('fill');
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [fontTarget, setFontTarget] = useState(14);

  if (!open) return null;

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'border-slate-700 bg-slate-800/70'
    : 'border-slate-200 bg-slate-50';
  const activeTargetIds =
    selectedIds.length > 0
      ? selectedIds
      : elements.filter((e) => !e.isDeleted && e.type !== 'frame').map((e) => e.id);

  const runSelectionFilter = (criterion: SelectionFilterCriterion, label: string) => {
    const nextIds = selectElementsByCriterion(elements, selectedIds, criterion);
    onSetSelection(nextIds, `Zaznaczono (${label}): ${nextIds.length} el.`);
  };

  return (
    <aside
      className={`fixed left-3 top-16 bottom-16 z-40 flex w-[360px] max-w-[92vw] flex-col rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
        <div>
          <h3 className="text-sm font-bold">Makra, Selekcja & Widoki</h3>
          <p className="text-[11px] opacity-65">
            Zaznaczono: {selectedIds.length} · Aktywna pula: {activeTargetIds.length}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1 text-xs">
        {/* Inteligentna Selekcja */}
        <section className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Inteligentne Zaznaczanie
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => runSelectionFilter('same_type', 'ten sam typ')}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Ten sam typ
            </button>
            <button
              type="button"
              onClick={() => runSelectionFilter('same_fill', 'kolor tła')}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Ten sam kolor tła
            </button>
            <button
              type="button"
              onClick={() => runSelectionFilter('same_smart_shape', 'Smart Block')}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Ten sam Smart Block
            </button>
            <button
              type="button"
              onClick={() => runSelectionFilter('all_connectors', 'strzałki i linie')}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Wszystkie połączenia
            </button>
            <button
              type="button"
              onClick={() => {
                const sub = selectConnectedSubgraph(elements, selectedIds, 'downstream');
                onSetSelection(sub, `Podgraf downstream: ${sub.length} el.`);
              }}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Podgraf Downstream →
            </button>
            <button
              type="button"
              onClick={() => {
                const inv = invertSelection(elements, selectedIds);
                onSetSelection(inv, `Odwrócono zaznaczenie (${inv.length})`);
              }}
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 text-left font-medium hover:border-indigo-500"
            >
              Odwróć zaznaczenie
            </button>
          </div>
        </section>

        {/* Geometria i Układ Wsadowy */}
        <section className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Makra Układu i Numeracji
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  tidyElementsIntoUniformGrid(elements, activeTargetIds, { columns: 3, matchCellSize: true }),
                  'Uporządkowano w równej siatce',
                )
              }
              className="rounded-lg bg-indigo-500/15 px-2 py-1.5 font-semibold text-indigo-400 hover:bg-indigo-500 hover:text-white"
            >
              Siatka Tidy Grid (3×N)
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  matchSelectedElementDimensions(elements, activeTargetIds, 'both'),
                  'Wyrównano wymiary (W×H)',
                )
              }
              className="rounded-lg bg-indigo-500/15 px-2 py-1.5 font-semibold text-indigo-400 hover:bg-indigo-500 hover:text-white"
            >
              Zrównaj W×H
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  distributeElementsInCircle(elements, activeTargetIds),
                  'Rozłożono na okręgu',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500"
            >
              Rozłóż na okręgu
            </button>
            <button
              type="button"
              disabled={selectedIds.length !== 2}
              onClick={() =>
                onReplaceElements(
                  batchSwapTwoPositions(elements, selectedIds[0], selectedIds[1]),
                  'Zamieniono miejscami 2 obiekty',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500 disabled:opacity-40"
            >
              Zamień pozycje (2 el.)
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchAutoNumberNodes(elements, activeTargetIds, 'LR'),
                  'Ponumerowano kroki sekwencji',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500"
            >
              Ponumeruj kroki (1, 2…)
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchReverseConnectors(elements, activeTargetIds),
                  'Odwrócono kierunek strzałek',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500"
            >
              Odwróć strzałki ↔
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchToggleDashedConnectors(elements, activeTargetIds),
                  'Przełączono styl linii przerywanej',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500"
            >
              Przerywana / Ciągła
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  clusterStickyNotesSemantically(elements),
                  'Pogrupowano karteczki tematycznie',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1.5 font-medium hover:border-indigo-500"
            >
              Klastry Notatek AI
            </button>
          </div>

          <div className="mt-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchScaleElementsAroundCenter(elements, activeTargetIds, 0.85),
                  'Przeskalowano 0.85×',
                )
              }
              className="flex-1 rounded-lg border border-slate-400/30 py-1 font-semibold hover:border-indigo-500"
            >
              Skala 0.85×
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchScaleElementsAroundCenter(elements, activeTargetIds, 1.15),
                  'Przeskalowano 1.15×',
                )
              }
              className="flex-1 rounded-lg border border-slate-400/30 py-1 font-semibold hover:border-indigo-500"
            >
              Skala 1.15×
            </button>
            {selectedIds.length === 1 && (
              <button
                type="button"
                onClick={() =>
                  onReplaceElements(
                    colorizeMindmapBranches(elements, selectedIds[0]),
                    'Pokolorowano gałęzie Mindmapy',
                  )
                }
                className="flex-1 rounded-lg bg-emerald-500/15 py-1 font-semibold text-emerald-500 hover:bg-emerald-500 hover:text-white"
              >
                Koloruj gałęzie
              </button>
            )}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const res = createRadialDuplicatePattern(elements, activeTargetIds, 6, 220);
                onReplaceElements(res.elements, `Utworzono wzorzec radialny (+${res.createdIds.length} el.)`);
              }}
              className="rounded-lg border border-slate-400/30 px-2 py-1 text-[11px] font-medium hover:border-indigo-500"
            >
              Powiel Radialnie (6×)
            </button>
            <button
              type="button"
              onClick={() => {
                const res = createStaircaseDuplicatePattern(elements, activeTargetIds, 4, 60, 52);
                onReplaceElements(res.elements, `Utworzono schodki (+${res.createdIds.length} el.)`);
              }}
              className="rounded-lg border border-slate-400/30 px-2 py-1 text-[11px] font-medium hover:border-indigo-500"
            >
              Powiel Schodkowo (4×)
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  styleConnectorsRoutingMode(elements, activeTargetIds, 'elbowed'),
                  'Przełączono strzałki na łamane (ortogonalne)',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1 text-[11px] font-medium hover:border-indigo-500"
            >
              Łącza Ortogonalne
            </button>
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  normalizeCornersRoundness(elements, activeTargetIds, true),
                  'Zaokrąglono rogi kształtów',
                )
              }
              className="rounded-lg border border-slate-400/30 px-2 py-1 text-[11px] font-medium hover:border-indigo-500"
            >
              Zaokrąglij rogi
            </button>
          </div>
        </section>

        {/* Zamiana Kolorów i Typografia */}
        <section className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Batch Zamiana Koloru & Czcionki
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="color"
              value={fromColor}
              onChange={(e) => setFromColor(e.target.value)}
              className="h-7 w-9 cursor-pointer rounded border border-slate-400/30 bg-transparent"
            />
            <span>→</span>
            <input
              type="color"
              value={toColor}
              onChange={(e) => setToColor(e.target.value)}
              className="h-7 w-9 cursor-pointer rounded border border-slate-400/30 bg-transparent"
            />
            <select
              value={colorChannel}
              onChange={(e) => setColorChannel(e.target.value as 'fill' | 'stroke' | 'both')}
              className="rounded-lg border border-slate-400/30 bg-transparent px-1.5 py-1 text-[11px]"
            >
              <option value="fill" className="text-slate-900">Tło</option>
              <option value="stroke" className="text-slate-900">Ramka</option>
              <option value="both" className="text-slate-900">Oba</option>
            </select>
            <button
              type="button"
              onClick={() => {
                const res = batchReplaceSceneColor(elements, fromColor, toColor, colorChannel);
                onReplaceElements(res.elements, `Zamieniono kolor na ${res.replacedCount} obiektach`);
              }}
              className="ml-auto rounded-lg bg-[#6965db] px-2.5 py-1 font-semibold text-white hover:bg-[#5753d0]"
            >
              Zamień
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <span className="text-[11px] opacity-75">Rozmiar fontu:</span>
            <input
              type="number"
              min={10}
              max={48}
              value={fontTarget}
              onChange={(e) => setFontTarget(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-400/30 bg-transparent px-2 py-0.5 font-mono"
            />
            <button
              type="button"
              onClick={() =>
                onReplaceElements(
                  batchNormalizeFontSizes(elements, activeTargetIds, fontTarget),
                  `Ujednolicono rozmiar fontu (${fontTarget}px)`,
                )
              }
              className="ml-auto rounded-lg border border-slate-400/30 px-2.5 py-1 font-semibold hover:border-indigo-500"
            >
              Ujednolić
            </button>
          </div>
        </section>

        {/* Zakładki Kamery */}
        <section className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Zakładki Kamery ({bookmarks.length})
          </div>
          <div className="mb-2 flex gap-1.5">
            <input
              type="text"
              value={bookmarkLabel}
              onChange={(e) => setBookmarkLabel(e.target.value)}
              placeholder="Nazwa widoku np. Backend..."
              className="min-w-0 flex-1 rounded-lg border border-slate-400/30 bg-transparent px-2 py-1 text-[11px] outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={() => {
                onAddBookmark(bookmarkLabel);
                setBookmarkLabel('');
              }}
              className="rounded-lg bg-[#6965db] px-2.5 py-1 font-semibold text-white"
            >
              + Zapisz
            </button>
          </div>
          {bookmarks.length > 0 && (
            <div className="space-y-1">
              {bookmarks.map((bm) => (
                <div key={bm.id} className="flex items-center justify-between rounded-lg bg-slate-500/10 px-2 py-1">
                  <button
                    type="button"
                    onClick={() => onJumpToCamera(bm.camera)}
                    className="flex-1 text-left font-medium hover:text-indigo-400"
                  >
                    📍 {bm.label} ({Math.round(bm.camera.zoom * 100)}%)
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveBookmark(bm.id)}
                    className="ml-2 text-[10px] opacity-60 hover:text-rose-500 hover:opacity-100"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
