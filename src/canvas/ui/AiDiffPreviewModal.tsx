import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ThemeMode } from '../core/types';
import {
  toggleDiffItemAccepted,
  type AiDiffSummary,
} from '../../intelligence/diff/AiDiffPreview';

interface AiDiffPreviewModalProps {
  open: boolean;
  title: string;
  summary: AiDiffSummary | null;
  theme: ThemeMode;
  onAccept: (finalSummary: AiDiffSummary) => void;
  onCancel: () => void;
}

export function AiDiffPreviewModal({
  open,
  title,
  summary: initialSummary,
  theme,
  onAccept,
  onCancel,
}: AiDiffPreviewModalProps) {
  const [summary, setSummary] = useState<AiDiffSummary | null>(initialSummary);
  useEffect(() => {
    setSummary(initialSummary);
  }, [initialSummary]);

  if (!open || !summary) return null;
  const isDark = theme === 'dark';

  const modalNode = (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div
        className={`flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border p-4 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-[#1a1a24] text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-current/10 pb-3">
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            <p className="mt-0.5 text-xs opacity-75">
              +{summary.addedCount} dodanych · ~{summary.modifiedCount} zmodyfikowanych · -{summary.deletedCount} usuniętych
              {summary.conflictCount > 0 ? ` · ⚠ ${summary.conflictCount} konfliktów` : ''}
            </p>
            {(summary.deletedCount > 0 || summary.conflictCount > 0) && (
              <p className="mt-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-400">
                ⚠ Wykryto zmiany destrukcyjne lub konflikty — zatwierdź zaznaczone pozycje przed zapisaniem.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-2 py-1 text-xs opacity-70 hover:bg-slate-500/15 hover:opacity-100"
          >
            ✕
          </button>
        </div>

        <div className="my-3 flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              const allIds = summary.items.filter((i) => !i.lockedBlocked).map((i) => i.id);
              let cur = summary;
              for (const id of allIds) cur = toggleDiffItemAccepted(cur, id, true);
              setSummary(cur);
            }}
            className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-600 dark:text-emerald-400"
          >
            Zaznacz wszystkie
          </button>
          <button
            type="button"
            onClick={() => {
              const allIds = summary.items.map((i) => i.id);
              let cur = summary;
              for (const id of allIds) cur = toggleDiffItemAccepted(cur, id, false);
              setSummary(cur);
            }}
            className="rounded-lg bg-rose-500/15 px-2.5 py-1 font-medium text-rose-600 dark:text-rose-400"
          >
            Odznacz wszystkie
          </button>
          <span className="ml-auto text-[11px] opacity-70">
            Zatwierdzone: {summary.acceptedCount} / {summary.items.length}
          </span>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
          {summary.items.length === 0 ? (
            <div className="rounded-xl border border-current/10 p-4 text-center text-xs opacity-70">
              Brak różnic względem obecnego stanu tablicy.
            </div>
          ) : (
            summary.items.map((item) => {
              const badgeClass =
                item.kind === 'added'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : item.kind === 'deleted'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400';
              return (
                <label
                  key={item.id}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                    item.conflict
                      ? 'border-rose-500/50 bg-rose-500/5'
                      : isDark
                        ? 'border-slate-700/70 bg-slate-900/40'
                        : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={item.lockedBlocked}
                    checked={item.accepted}
                    onChange={() => setSummary(toggleDiffItemAccepted(summary, item.id))}
                    className="accent-[#6965db]"
                  />
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${badgeClass}`}>
                    {item.kind === 'added' ? 'DODANO' : item.kind === 'deleted' ? 'USUNIĘTO' : 'ZMIANA'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">
                      {item.label} <span className="opacity-50">({item.elementType})</span>
                    </div>
                    <div className="truncate text-[11px] opacity-70">
                      Pola: {item.changedFields.join(', ')}
                      {item.lockedBlocked ? ' · 🔒 Element zablokowany (chroniony)' : ''}
                      {item.conflict ? ` · ⚠ Konflikt równoczesnej edycji (${item.conflict.reason})` : ''}
                    </div>
                  </div>
                </label>
              );
            })
          )}
        </div>

        <div className="mt-3 flex items-center justify-end gap-2 border-t border-current/10 pt-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-current/15 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-500/10"
          >
            Odrzuć zmiany AI
          </button>
          <button
            type="button"
            onClick={() => onAccept(summary)}
            className="rounded-xl bg-[#6965db] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#5b56d6]"
          >
            Zastosuj zaznaczone ({summary.acceptedCount})
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
