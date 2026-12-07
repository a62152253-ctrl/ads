import type { FormEvent } from 'react';
import type { PipelineProgressEvent } from '../../canvas/ai/pipeline/types';
import { inferAiTargetFromPrompt } from '../../core/context/inferWorkspaceTarget';
import {
  WORKSPACE_KIND_META,
  type WorkspaceObjectKind,
  type WorkspaceObjectSummary,
} from '../../core/objects/WorkspaceObjects';

export type HomeAiTargetKind = 'auto' | WorkspaceObjectKind;

const TARGET_PILLS: Array<{ id: HomeAiTargetKind; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'note', label: 'Note' },
  { id: 'database', label: 'Database' },
  { id: 'canvas', label: 'Canvas' },
  { id: 'ide', label: 'IDE' },
  { id: 'keep', label: 'Keep' },
  { id: 'project', label: 'Project' },
];

export { inferAiTargetFromPrompt };

function formatDisplayName(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.includes('@')) {
    return trimmed.split('@')[0];
  }
  return trimmed;
}

interface HomeWorkspaceHeroProps {
  greeting: string;
  userName?: string;
  isGuest: boolean;
  homeAiPrompt: string;
  aiTargetKind: HomeAiTargetKind;
  isLaunchingAi: boolean;
  aiProgress: PipelineProgressEvent | null;
  attachedContextIds: string[];
  allDocuments: WorkspaceObjectSummary[];
  contextPickerOpen: boolean;
  onToggleContextPicker: () => void;
  onToggleAttachedContext: (id: string) => void;
  onChangePrompt: (val: string) => void;
  onChangeTargetKind: (kind: HomeAiTargetKind) => void;
  onSubmitAi: (e?: FormEvent) => void;
  onAbortAi: () => void;
}

export function HomeWorkspaceHero({
  greeting,
  userName,
  isGuest,
  homeAiPrompt,
  aiTargetKind,
  isLaunchingAi,
  aiProgress,
  attachedContextIds,
  allDocuments,
  contextPickerOpen,
  onToggleContextPicker,
  onToggleAttachedContext,
  onChangePrompt,
  onChangeTargetKind,
  onSubmitAi,
  onAbortAi,
}: HomeWorkspaceHeroProps) {
  const displayName = !isGuest ? formatDisplayName(userName) : '';
  const detectedKind = homeAiPrompt.trim() ? inferAiTargetFromPrompt(homeAiPrompt) : null;

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col items-center text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
        {greeting}
        {displayName ? `, ${displayName}` : ''} — Stwórz coś nowego
      </h1>

      {/* Clean White AI Input Box */}
      <form onSubmit={onSubmitAi} className="mt-6 w-full space-y-3 text-left">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-[0_8px_30px_rgba(15,23,42,0.06)] transition-colors focus-within:border-slate-400">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={homeAiPrompt}
              onChange={(e) => onChangePrompt(e.target.value)}
              disabled={isLaunchingAi}
              placeholder="Opisz, co chcesz stworzyć z AI (np. notatka, baza, kod, diagram)..."
              className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none disabled:opacity-60"
            />
            {isLaunchingAi ? (
              <button
                type="button"
                onClick={onAbortAi}
                className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                Anuluj
              </button>
            ) : (
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                ✨ Utwórz
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Typ dokumentu docelowego"
                value={aiTargetKind}
                onChange={(e) => onChangeTargetKind(e.target.value as HomeAiTargetKind)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 outline-none hover:border-slate-300"
              >
                {TARGET_PILLS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === 'auto' && detectedKind
                      ? `Auto → ${WORKSPACE_KIND_META[detectedKind].badge}`
                      : `Cel: ${p.label}`}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onToggleContextPicker}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  attachedContextIds.length > 0
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                🔗 Kontekst{attachedContextIds.length > 0 ? ` (${attachedContextIds.length})` : ''}
              </button>
            </div>
            <span className="text-[11px] text-slate-400">
              {aiTargetKind === 'auto' && detectedKind
                ? `Wykryto: ${WORKSPACE_KIND_META[detectedKind].icon} ${WORKSPACE_KIND_META[detectedKind].badge}`
                : 'Enter, aby wygenerować'}
            </span>
          </div>
        </div>

        {/* Attached Workspace Context Picker */}
        {contextPickerOpen && (
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-lg">
            <div className="mb-2 flex items-center justify-between font-semibold text-slate-800">
              <span>Podepnij dokumenty jako kontekst ({attachedContextIds.length})</span>
              <button type="button" onClick={onToggleContextPicker} className="text-slate-400 hover:text-slate-700">
                ✕
              </button>
            </div>
            {allDocuments.length === 0 ? (
              <p className="text-[11px] text-slate-500">Brak zapisanych dokumentów do podpięcia.</p>
            ) : (
              <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {allDocuments.map((doc) => {
                  const selected = attachedContextIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                        selected
                          ? 'border-indigo-300 bg-indigo-50/70 text-slate-900'
                          : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => onToggleAttachedContext(doc.id)}
                        className="accent-indigo-600"
                      />
                      <span className="truncate font-medium">{doc.title}</span>
                      <span className="ml-auto text-[10px] uppercase text-slate-400">{doc.kind}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {isLaunchingAi && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-xs text-slate-700">
              <span className="font-medium">
                {aiProgress
                  ? `Etap ${aiProgress.currentStage}/16 · ${aiProgress.stageTitle}`
                  : 'Generowanie w Excali Studio...'}
              </span>
              <span className="font-mono text-[11px] text-slate-500">{aiProgress?.percent ?? 12}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-slate-900 transition-all duration-200"
                style={{ width: `${Math.max(8, aiProgress?.percent ?? 12)}%` }}
              />
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
