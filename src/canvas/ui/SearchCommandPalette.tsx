import { useEffect, useMemo, useRef, useState } from 'react';
import type { BaseElement, ThemeMode } from '../core/types';
import type { CanvasActionDefinition } from '../editing/ActionRegistry';

interface SearchCommandPaletteProps {
  open: boolean;
  theme: ThemeMode;
  actions: CanvasActionDefinition[];
  elements: BaseElement[];
  onClose: () => void;
  onSelectElement: (id: string) => void;
}

export function SearchCommandPalette({
  open,
  theme,
  actions,
  elements,
  onClose,
  onSelectElement,
}: SearchCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const q = query.trim().toLowerCase();
  const matchedActions = useMemo(
    () =>
      actions
        .filter(
          (a) =>
            !q ||
            a.label.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q),
        )
        .slice(0, 28),
    [actions, q],
  );

  const matchedTextElements = useMemo(
    () =>
      elements
        .filter(
          (el) =>
            !el.isDeleted &&
            el.text &&
            (!q || el.text.toLowerCase().includes(q)),
        )
        .slice(0, 10),
    [elements, q],
  );

  const entries = useMemo(
    () => [
      ...matchedActions.map((act) => ({ kind: 'action' as const, act })),
      ...matchedTextElements.map((el) => ({ kind: 'element' as const, el })),
    ],
    [matchedActions, matchedTextElements],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [q]);

  if (!open) return null;

  const safeIndex = Math.min(activeIndex, Math.max(0, entries.length - 1));
  const runEntry = (idx: number) => {
    const entry = entries[idx];
    if (!entry) return;
    onClose();
    if (entry.kind === 'action') {
      entry.act.perform();
    } else {
      onSelectElement(entry.el.id);
    }
  };

  const isDark = theme === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-2xl border p-3 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              onClose();
            } else if (e.key === 'ArrowDown' && entries.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % entries.length);
            } else if (e.key === 'ArrowUp' && entries.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev - 1 + entries.length) % entries.length);
            } else if (e.key === 'Enter' && entries.length > 0) {
              e.preventDefault();
              runEntry(safeIndex);
            }
          }}
          placeholder="Szukaj polecenia lub tekstu na tablicy (↑/↓, Enter)..."
          className="mb-2 w-full rounded-xl border border-slate-300/60 bg-transparent px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />

        <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
          {entries.length === 0 && (
            <p className="py-6 text-center text-xs opacity-60">
              Brak pasujących poleceń lub elementów.
            </p>
          )}

          {matchedActions.length > 0 && (
            <div>
              <p className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider opacity-55">
                Polecenia
              </p>
              {matchedActions.map((act, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runEntry(idx)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      isSelected ? 'bg-indigo-500/20 text-indigo-400' : 'hover:bg-indigo-500/15'
                    }`}
                  >
                    <span>
                      <span className="mr-2 opacity-50">[{act.category}]</span>
                      {act.label}
                    </span>
                    {act.shortcut && (
                      <kbd className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px]">
                        {act.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {matchedTextElements.length > 0 && (
            <div>
              <p className="mb-1 px-2 text-[10px] font-bold uppercase tracking-wider opacity-55">
                Elementy tekstowe ({matchedTextElements.length})
              </p>
              {matchedTextElements.map((el, idx) => {
                const entryIdx = matchedActions.length + idx;
                const isSelected = entryIdx === safeIndex;
                return (
                  <button
                    key={el.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(entryIdx)}
                    onClick={() => runEntry(entryIdx)}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs ${
                      isSelected ? 'bg-indigo-500/20 text-indigo-400' : 'hover:bg-indigo-500/15'
                    }`}
                  >
                    <span className="truncate">{el.text}</span>
                    <span className="ml-2 text-[10px] opacity-55">{el.type}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
