import { useMemo, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import {
  computeCriticalPathAndBottlenecks,
  computeMinimalTopologyArrows,
  findShortestNodePath,
} from '../connectors/GraphAlgorithmsPro';
import { getSmartBlockPayload } from '../smart/types';

interface GraphInspectorDrawerProps {
  open: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  onClose: () => void;
  onHighlightIds: (ids: string[], label: string) => void;
}

export function GraphInspectorDrawer({
  open,
  theme,
  elements,
  selectedIds,
  onClose,
  onHighlightIds,
}: GraphInspectorDrawerProps) {
  const [sourceNodeId, setSourceNodeId] = useState<string>('');
  const [targetNodeId, setTargetNodeId] = useState<string>('');

  const nodes = useMemo(
    () =>
      elements.filter(
        (e) =>
          !e.isDeleted &&
          e.type !== 'frame' &&
          e.type !== 'arrow' &&
          e.type !== 'line' &&
          e.type !== 'bezier',
      ),
    [elements],
  );

  const labelOf = (el: BaseElement): string => {
    const smart = getSmartBlockPayload(el);
    return String(smart?.props?.title ?? el.text ?? el.name ?? el.id.slice(0, 6)).slice(0, 32);
  };

  const critical = useMemo(() => computeCriticalPathAndBottlenecks(elements), [elements]);
  const spanning = useMemo(() => computeMinimalTopologyArrows(elements), [elements]);

  const effectiveSource = sourceNodeId || (selectedIds[0] ?? nodes[0]?.id ?? '');
  const effectiveTarget = targetNodeId || (selectedIds[1] ?? nodes[nodes.length - 1]?.id ?? '');

  const shortestPath = useMemo(() => {
    if (!effectiveSource || !effectiveTarget) return null;
    return findShortestNodePath(elements, effectiveSource, effectiveTarget);
  }, [elements, effectiveSource, effectiveTarget]);

  if (!open) return null;

  const isDark = theme === 'dark';
  const cardCls = isDark
    ? 'border-slate-700 bg-slate-800/70'
    : 'border-slate-200 bg-slate-50';

  return (
    <aside
      className={`fixed left-3 top-16 bottom-16 z-40 flex w-[360px] max-w-[94vw] flex-col rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
        <div>
          <h3 className="text-sm font-bold">Analizator Topologii Grafu</h3>
          <p className="text-[11px] opacity-65">
            Ścieżka krytyczna · Wąskie gardła · Najkrótsza droga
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
        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Ścieżka Krytyczna DAG (CPM)
          </div>
          <p className="mb-2 text-[11px] opacity-80">
            Głębokość łańcucha: <strong>{critical.depth}</strong> · Huby (wąskie gardła):{' '}
            <strong>{critical.bottleneckNodeIds.length}</strong>
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={critical.longestChainNodeIds.length === 0}
              onClick={() =>
                onHighlightIds(
                  [...critical.longestChainNodeIds, ...critical.longestChainArrowIds],
                  `Ścieżka krytyczna (${critical.longestChainNodeIds.length} węzłów)`,
                )
              }
              className="rounded-lg bg-[#6965db] px-2.5 py-1 font-semibold text-white hover:bg-[#5753d0] disabled:opacity-40"
            >
              Podświetl ścieżkę krytyczną
            </button>
            <button
              type="button"
              disabled={critical.bottleneckNodeIds.length === 0}
              onClick={() =>
                onHighlightIds(
                  critical.bottleneckNodeIds,
                  `Wąskie gardła / Huby (${critical.bottleneckNodeIds.length})`,
                )
              }
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-500 hover:bg-amber-500 hover:text-white disabled:opacity-40"
            >
              Pokaż huby ({critical.bottleneckNodeIds.length})
            </button>
          </div>
        </div>

        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Najkrótsza Droga Między Węzłami (BFS)
          </div>
          <div className="space-y-2">
            <select
              value={effectiveSource}
              onChange={(e) => setSourceNodeId(e.target.value)}
              className="w-full rounded-lg border border-slate-400/35 bg-transparent px-2 py-1 text-xs"
            >
              {nodes.map((n) => (
                <option key={`src_${n.id}`} value={n.id} className="text-slate-900">
                  Start: {labelOf(n)}
                </option>
              ))}
            </select>
            <select
              value={effectiveTarget}
              onChange={(e) => setTargetNodeId(e.target.value)}
              className="w-full rounded-lg border border-slate-400/35 bg-transparent px-2 py-1 text-xs"
            >
              {nodes.map((n) => (
                <option key={`dst_${n.id}`} value={n.id} className="text-slate-900">
                  Cel: {labelOf(n)}
                </option>
              ))}
            </select>

            {shortestPath && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px]">
                  {shortestPath.found
                    ? `Długość ścieżki: ${shortestPath.hopCount} skoków`
                    : 'Brak bezpośredniej ścieżki skierowanej'}
                </span>
                {shortestPath.found && (
                  <button
                    type="button"
                    onClick={() =>
                      onHighlightIds(
                        [...shortestPath.nodeIds, ...shortestPath.arrowIds],
                        `Ścieżka (${shortestPath.hopCount} skoków)`,
                      )
                    }
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                  >
                    Zaznacz drogę
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={`rounded-xl border p-3 ${cardCls}`}>
          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider opacity-70">
            Minimalne Drzewo Rozpinające (Kruskal)
          </div>
          <p className="mb-2 text-[11px] opacity-80">
            Niezbędne połączenia: <strong>{spanning.essentialArrowIds.length}</strong> · Redundantne/cykle:{' '}
            <strong>{spanning.redundantArrowIds.length}</strong>
          </p>
          {spanning.redundantArrowIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onHighlightIds(
                  spanning.redundantArrowIds,
                  `Nadmiarowe krawędzie cykliczne (${spanning.redundantArrowIds.length})`,
                )
              }
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-500 hover:bg-rose-500 hover:text-white"
            >
              Zaznacz redundantne łącza
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
