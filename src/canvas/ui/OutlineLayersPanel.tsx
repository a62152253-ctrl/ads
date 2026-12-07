import { useMemo, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import type { ZOrderAction } from '../selection/ZOrderManager';
import { isFrontendCodeEnabled } from '../smart/codeBridge';
import { evaluateSmartBlock } from '../smart/coreRegistry';

interface OutlineLayersPanelProps {
  open: boolean;
  theme: ThemeMode;
  elements: BaseElement[];
  selectedIds: string[];
  onClose: () => void;
  onSelectElement: (id: string, focusCamera?: boolean) => void;
  onToggleLock: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onReorderElement: (id: string, action: ZOrderAction) => void;
  onDeleteElement: (id: string) => void;
}

function getElementDisplayLabel(el: BaseElement): string {
  const smart = evaluateSmartBlock(el);
  if (smart) {
    return String(smart.instance.props.title ?? smart.manifest.title);
  }
  const raw = (el.name || el.text || '').trim().split('\n')[0];
  if (raw) return raw.slice(0, 36);
  return el.type;
}

function getTypeGlyph(el: BaseElement): string {
  if (el.isMask && el.type !== 'frame') return '◑';
  if (evaluateSmartBlock(el)) return '🧩';
  switch (el.type) {
    case 'frame':
      if (el.isComponentMaster) return '❖';
      if (el.componentId) return '◇';
      if (el.autoLayout && el.autoLayout.direction !== 'none') return '⊞';
      return '🖼️';
    case 'note':
      return '📝';
    case 'arrow':
    case 'line':
      return '↗️';
    case 'bezier':
      return '〰️';
    case 'text':
      return 'Aa';
    case 'diamond':
      return '◇';
    case 'ellipse':
      return '○';
    case 'image':
      return '🌄';
    case 'star':
      return '★';
    default:
      return '▢';
  }
}

export function OutlineLayersPanel({
  open,
  theme,
  elements,
  selectedIds,
  onClose,
  onSelectElement,
  onToggleLock,
  onToggleVisibility,
  onReorderElement,
  onDeleteElement,
}: OutlineLayersPanelProps) {
  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<'all' | 'smart' | 'frame' | 'connector' | 'note' | 'hidden'>('all');
  const [collapsedFrames, setCollapsedFrames] = useState<Set<string>>(() => new Set());

  const active = useMemo(() => elements.filter((e) => !e.isDeleted), [elements]);
  const frames = useMemo(() => active.filter((e) => e.type === 'frame'), [active]);
  const frameIds = useMemo(() => new Set(frames.map((f) => f.id)), [frames]);
  const hiddenCount = useMemo(() => active.filter((e) => Boolean(e.layerHidden)).length, [active]);
  const lockedCount = useMemo(() => active.filter((e) => Boolean(e.locked)).length, [active]);
  const smartCount = useMemo(() => active.filter((e) => Boolean(evaluateSmartBlock(e))).length, [active]);
  const connectorCount = useMemo(
    () => active.filter((e) => e.type === 'arrow' || e.type === 'line').length,
    [active],
  );

  const q = query.trim().toLowerCase();
  const matchesFilter = (el: BaseElement) => {
    const isSmart = Boolean(evaluateSmartBlock(el));
    if (filterKind === 'smart' && !isSmart) return false;
    if (filterKind === 'frame' && el.type !== 'frame') return false;
    if (filterKind === 'connector' && el.type !== 'arrow' && el.type !== 'line') return false;
    if (filterKind === 'note' && el.type !== 'note') return false;
    if (filterKind === 'hidden' && !el.layerHidden) return false;
    if (!q) return true;
    const label = getElementDisplayLabel(el).toLowerCase();
    const smart = evaluateSmartBlock(el)?.manifest.id.toLowerCase() ?? '';
    return label.includes(q) || el.type.toLowerCase().includes(q) || smart.includes(q);
  };

  const toggleFrameCollapse = (frameId: string) => {
    setCollapsedFrames((prev) => {
      const next = new Set(prev);
      if (next.has(frameId)) next.delete(frameId);
      else next.add(frameId);
      return next;
    });
  };

  const handleRevealAll = () => {
    for (const el of active) {
      if (el.layerHidden) onToggleVisibility(el.id);
    }
  };

  const handleUnlockAll = () => {
    for (const el of active) {
      if (el.locked) onToggleLock(el.id);
    }
  };

  if (!open) return null;

  const isDark = theme === 'dark';
  const selSet = new Set(selectedIds);
  const topLevel = [...active]
    .filter((e) => e.type === 'frame' || !e.frameId || !frameIds.has(e.frameId))
    .reverse();

  const renderRow = (el: BaseElement, nested = false) => {
    const isSel = selSet.has(el.id);
    const hasCode = isFrontendCodeEnabled(el);
    return (
      <div
        key={el.id}
        className={`group flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] transition-colors ${
          nested ? 'ml-4 border-l border-slate-500/25 pl-2' : ''
        } ${
          isSel
            ? 'bg-[#6965db]/15 text-[#6965db] font-semibold'
            : isDark
              ? 'hover:bg-slate-800/80 text-slate-200'
              : 'hover:bg-slate-100 text-slate-700'
        } ${el.layerHidden ? 'opacity-45' : ''}`}
      >
        <button
          type="button"
          onClick={() => onSelectElement(el.id, true)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          title={`Kliknij, aby zaznaczyć (${Math.round(Math.abs(el.width))}×${Math.round(Math.abs(el.height))} px)`}
        >
          <span className="w-4 shrink-0 text-center text-[11px]">{getTypeGlyph(el)}</span>
          <span className="truncate">{getElementDisplayLabel(el)}</span>
          {el.prototypeLink?.targetFrameId && (
            <span className="shrink-0 rounded bg-sky-500/15 px-1 text-[8px] font-bold text-sky-500" title="Link prototypu">
              ⚡
            </span>
          )}
          {el.isMask && (
            <span className="shrink-0 rounded bg-violet-500/15 px-1 text-[8px] font-bold text-violet-500" title="Maska warstwy">
              Maska
            </span>
          )}
          {el.type === 'frame' && (
            <span
              onClick={(ev) => {
                ev.stopPropagation();
                toggleFrameCollapse(el.id);
              }}
              title="Zwiń/rozwiń dzieci ramki"
              className="shrink-0 rounded bg-indigo-500/15 px-1 text-[8px] font-bold text-[#6965db] hover:bg-indigo-500/30"
            >
              {collapsedFrames.has(el.id) ? '▸' : '▾'}
            </span>
          )}
          {hasCode && (
            <span className="shrink-0 rounded bg-emerald-500/15 px-1 font-mono text-[8px] font-bold text-emerald-500">
              {'</>'}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-0.5 opacity-60 group-hover:opacity-100">
          <button
            type="button"
            onClick={() => onReorderElement(el.id, 'front')}
            title="Na samą górę"
            className="rounded px-0.5 py-0.5 text-[9px] hover:bg-slate-500/20"
          >
            ⤒
          </button>
          <button
            type="button"
            onClick={() => onReorderElement(el.id, 'forward')}
            title="Przesuń warstwę wyżej"
            className="rounded px-0.5 py-0.5 text-[10px] hover:bg-slate-500/20"
          >
            ↑
          </button>
          <button
            type="button"
            onClick={() => onReorderElement(el.id, 'backward')}
            title="Przesuń warstwę niżej"
            className="rounded px-0.5 py-0.5 text-[10px] hover:bg-slate-500/20"
          >
            ↓
          </button>
          <button
            type="button"
            onClick={() => onReorderElement(el.id, 'back')}
            title="Na sam spód"
            className="rounded px-0.5 py-0.5 text-[9px] hover:bg-slate-500/20"
          >
            ⤓
          </button>
          <button
            type="button"
            onClick={() => onToggleVisibility(el.id)}
            title={el.layerHidden ? 'Pokaż element' : 'Ukryj element'}
            className="rounded px-1 py-0.5 text-[10px] hover:bg-slate-500/20"
          >
            {el.layerHidden ? '🙈' : '👁'}
          </button>
          <button
            type="button"
            onClick={() => onToggleLock(el.id)}
            title={el.locked ? 'Odblokuj' : 'Zablokuj'}
            className="rounded px-1 py-0.5 text-[10px] hover:bg-slate-500/20"
          >
            {el.locked ? '🔒' : '🔓'}
          </button>
          <button
            type="button"
            onClick={() => onDeleteElement(el.id)}
            title="Usuń warstwę"
            className="rounded px-1 py-0.5 text-[10px] text-rose-500 hover:bg-rose-500/15"
          >
            ✕
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      className={`animate-studio-pop absolute top-28 right-3 z-30 flex max-h-[calc(100vh-12rem)] w-64 flex-col rounded-2xl border p-3.5 shadow-2xl backdrop-blur-xl 2xl:top-16 ${
        isDark
          ? 'border-white/[0.09] bg-[#18181f]/90 text-[#e4e4ec]'
          : 'border-slate-200/80 bg-white/88 text-[#18181b]'
      }`}
    >
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="text-xs font-bold">Warstwy i Struktura</h2>
          <p className="text-[10px] opacity-60">
            {active.length} elementów · {frames.length} ramek
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-0.5 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
        >
          ✕
        </button>
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Filtruj warstwy..."
        className="mb-1.5 w-full rounded-lg border border-slate-400/35 bg-transparent px-2.5 py-1 text-[11px] outline-none focus:border-[#6965db]"
      />

      <div className="mb-1.5 flex flex-wrap gap-1">
        {(
          [
            { id: 'all', label: `All (${active.length})` },
            { id: 'smart', label: `Smart (${smartCount})` },
            { id: 'frame', label: `Ramki (${frames.length})` },
            { id: 'connector', label: `Łącza (${connectorCount})` },
            { id: 'hidden', label: `Ukryte (${hiddenCount})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterKind(tab.id)}
            className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
              filterKind === tab.id
                ? 'bg-[#6965db] text-white'
                : isDark
                  ? 'bg-slate-800/70 text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {(hiddenCount > 0 || lockedCount > 0) && (
        <div className="mb-2 flex items-center justify-between gap-1 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[9.5px]">
          <span className="truncate opacity-80">
            🙈 {hiddenCount} · 🔒 {lockedCount}
          </span>
          <div className="flex shrink-0 gap-1">
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={handleRevealAll}
                className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-500 hover:bg-amber-500/30"
              >
                Pokaż
              </button>
            )}
            {lockedCount > 0 && (
              <button
                type="button"
                onClick={handleUnlockAll}
                className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-500 hover:bg-amber-500/30"
              >
                Odblokuj
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
        {topLevel.map((el) => {
          if (el.type === 'frame') {
            const children = active
              .filter((ch) => ch.frameId === el.id && ch.id !== el.id)
              .reverse();
            const showFrame = matchesFilter(el) || children.some(matchesFilter);
            if (!showFrame) return null;
            const isCollapsed = collapsedFrames.has(el.id);
            return (
              <div key={el.id} className="space-y-0.5 pb-1">
                {renderRow(el, false)}
                {!isCollapsed && children.filter(matchesFilter).map((ch) => renderRow(ch, true))}
              </div>
            );
          }
          if (!matchesFilter(el)) return null;
          return renderRow(el, false);
        })}

        {active.length === 0 && (
          <p className="py-6 text-center text-[11px] opacity-55">Brak elementów na tablicy.</p>
        )}
      </div>
    </aside>
  );
}
