import { useMemo, useState } from 'react';
import type { ThemeMode } from '../../canvas/core/types';
import type { AiWorkTier } from '../../canvas/ai/pipeline/types';
import type { RecoveryDraftSummary } from '../../canvas/persistence/LocalSceneStorage';
import {
  WORKSPACE_KIND_META,
  type WorkspaceObjectKind,
  type WorkspaceObjectSummary,
} from '../../core/objects/WorkspaceObjects';
import type { HomeAiTargetKind } from './HomeWorkspaceHero';

export type HomeSidebarTab = 'projects' | 'ai' | 'settings';

interface HomeRightSidebarProps {
  open: boolean;
  activeTab: HomeSidebarTab;
  onChangeTab: (tab: HomeSidebarTab) => void;
  onToggleOpen: () => void;
  // Projects / Documents
  documents: WorkspaceObjectSummary[];
  isLoading: boolean;
  error: string | null;
  recoveryDrafts: RecoveryDraftSummary[];
  onOpenDocument: (doc: WorkspaceObjectSummary) => void;
  onTogglePin: (doc: WorkspaceObjectSummary) => void;
  onRename: (doc: WorkspaceObjectSummary, nextTitle: string) => void;
  onDelete: (doc: WorkspaceObjectSummary) => void;
  onCreateModule: (kind: WorkspaceObjectKind) => void;
  onRestoreDraft: (draft: RecoveryDraftSummary) => void;
  onDiscardDraft: (key: string) => void;
  // AI
  activeAiLabel: string;
  aiTargetKind: HomeAiTargetKind;
  aiWorkTier: AiWorkTier | 'auto';
  aiExecutionMode: 'offline' | 'live';
  attachedContextIds: string[];
  onChangeTargetKind: (kind: HomeAiTargetKind) => void;
  onChangeWorkTier: (tier: AiWorkTier | 'auto') => void;
  onChangeExecutionMode: (mode: 'offline' | 'live') => void;
  onToggleAttachedContext: (id: string) => void;
  onOpenAiSettings: () => void;
  // Settings & Account
  preferredBoardTheme: ThemeMode;
  isGuest: boolean;
  isAuthenticated: boolean;
  userName?: string;
  userEmail?: string;
  isLoggingOut: boolean;
  onTogglePreferredTheme: (next: ThemeMode) => void;
  onOpenImport: () => void;
  onOpenCommandPalette: () => void;
  onOpenProfile: () => void;
  onExitGuest: () => void;
  onLogout: () => void;
}

function formatDocSubline(doc: WorkspaceObjectSummary): string {
  if (doc.kind === 'canvas') return `${doc.stats?.elementCount ?? 0} el.`;
  if (doc.kind === 'note') return `${doc.stats?.blockCount ?? 0} bloków`;
  if (doc.kind === 'database') return `${doc.stats?.recordCount ?? 0} rek.`;
  if (doc.kind === 'ide') return `${doc.stats?.fileCount ?? 0} plików`;
  if (doc.kind === 'keep') return `${doc.stats?.itemCount ?? 0} kart`;
  return `v${doc.version}`;
}

export function HomeRightSidebar({
  open,
  activeTab,
  onChangeTab,
  onToggleOpen,
  documents,
  isLoading,
  error,
  recoveryDrafts,
  onOpenDocument,
  onTogglePin,
  onRename,
  onDelete,
  onCreateModule,
  onRestoreDraft,
  onDiscardDraft,
  activeAiLabel,
  aiTargetKind,
  aiWorkTier,
  aiExecutionMode,
  attachedContextIds,
  onChangeTargetKind,
  onChangeWorkTier,
  onChangeExecutionMode,
  onToggleAttachedContext,
  onOpenAiSettings,
  preferredBoardTheme,
  isGuest,
  isAuthenticated,
  userName,
  userEmail,
  isLoggingOut,
  onTogglePreferredTheme,
  onOpenImport,
  onOpenCommandPalette,
  onOpenProfile,
  onExitGuest,
  onLogout,
}: HomeRightSidebarProps) {
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | WorkspaceObjectKind>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (kindFilter !== 'all' && d.kind !== kindFilter) return false;
      if (q && !`${d.title} ${d.description} ${d.tags.join(' ')}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [documents, kindFilter, search]);

  if (!open) return null;

  return (
    <aside className="relative z-20 flex w-full shrink-0 flex-col border-t border-slate-200 bg-[#f9fafb] text-slate-900 lg:sticky lg:top-0 lg:h-screen lg:w-[340px] xl:w-[360px] lg:border-t-0 lg:border-l">
      {/* Clean White Segmented Header */}
      <div className="flex items-center gap-2 border-b border-slate-200/80 bg-white px-3.5 py-3">
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => onChangeTab('projects')}
            className={`rounded-lg py-1.5 transition ${activeTab === 'projects'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            Projekty
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('ai')}
            className={`rounded-lg py-1.5 transition ${activeTab === 'ai'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            AI
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('settings')}
            className={`rounded-lg py-1.5 transition ${activeTab === 'settings'
              ? 'bg-white text-slate-900 shadow-xs font-semibold'
              : 'text-slate-500 hover:text-slate-900'
              }`}
          >
            Settings
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleOpen}
          title="Zwiń panel"
          className="hidden h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-sm text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 lg:flex"
        >
          ›
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 text-xs">
        {activeTab === 'projects' && (
          <div className="flex min-h-full flex-col gap-3">
            <div className="flex items-center gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj dokumentów..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
              />
              <button
                type="button"
                onClick={() => onCreateModule('project')}
                className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                + Nowy
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: 'Wszystkie' },
                  { id: 'project', label: 'Projekty' },
                  { id: 'note', label: 'Note' },
                  { id: 'database', label: 'Bazy' },
                  { id: 'canvas', label: 'Canvas' },
                  { id: 'ide', label: 'IDE' },
                  { id: 'keep', label: 'Keep' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setKindFilter(f.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${kindFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
                {error}
              </div>
            )}

            {recoveryDrafts.length > 0 && (
              <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
                <div className="text-[11px] font-semibold text-amber-900">
                  Szkice lokalne ({recoveryDrafts.length})
                </div>
                {recoveryDrafts.slice(0, 2).map((d) => (
                  <div key={d.key} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate text-amber-800">
                      {d.key === 'canvas_unsaved_draft' ? 'Niezapisany szkic' : d.key}
                    </span>
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRestoreDraft(d)}
                        className="font-semibold text-amber-900 underline"
                      >
                        Otwórz
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiscardDraft(d.key)}
                        className="text-amber-700 hover:text-rose-700"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 animate-pulse rounded-xl bg-slate-200/70" />
                ))}
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-[11px] text-slate-500">
                Brak dokumentów. Wpisz polecenie AI obok albo kliknij <strong>+ Nowy</strong>.
              </div>
            ) : (
              <div className="space-y-1.5">
                {filteredDocs.map((doc) => {
                  const meta = WORKSPACE_KIND_META[doc.kind];
                  const isRenaming = renamingId === doc.id;
                  const isConfirmDel = confirmDeleteId === doc.id;

                  return (
                    <div
                      key={doc.id}
                      className="group flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white p-2.5 transition hover:border-slate-300 hover:shadow-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-sm"
                      >
                        {doc.icon || meta.icon}
                      </button>

                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => {
                              if (renameDraft.trim() && renameDraft.trim() !== doc.title) {
                                onRename(doc, renameDraft.trim());
                              }
                              setRenamingId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                if (renameDraft.trim() && renameDraft.trim() !== doc.title) {
                                  onRename(doc, renameDraft.trim());
                                }
                                setRenamingId(null);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                            className="w-full rounded border border-slate-400 bg-white px-1.5 py-0.5 text-xs font-medium text-slate-900 outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenDocument(doc)}
                            className="block w-full truncate text-left text-xs font-semibold text-slate-900 hover:text-indigo-600"
                          >
                            {doc.title}
                          </button>
                        )}
                        <div className="mt-0.5 text-[10.5px] text-slate-500">
                          {meta.badge} · {formatDocSubline(doc)}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onTogglePin(doc)}
                          title={doc.isPinned ? 'Odepnij' : 'Przypnij'}
                          className={`rounded p-1 text-xs ${doc.isPinned
                            ? 'text-amber-500'
                            : 'text-slate-300 opacity-0 group-hover:opacity-100 hover:text-amber-500'
                            }`}
                        >
                          {doc.isPinned ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(doc.id);
                            setRenameDraft(doc.title);
                          }}
                          title="Zmień nazwę"
                          className="rounded p-1 text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-slate-100 hover:text-slate-700"
                        >
                          ✎
                        </button>
                        {isConfirmDel ? (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onDelete(doc);
                            }}
                            className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white"
                          >
                            Usuń
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(doc.id)}
                            title="Usuń"
                            className="rounded p-1 text-[11px] text-slate-400 opacity-0 group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-600"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'ai' && (
          <div className="space-y-3">
            {/* Simple White Settings List */}
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-500">Model AI</div>
                  <div className="truncate font-semibold text-slate-900">{activeAiLabel}</div>
                </div>
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Zmień
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 p-3">
                <span className="font-medium text-slate-700">Tryb</span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => onChangeExecutionMode('offline')}
                    className={`rounded-md px-2.5 py-1 transition ${aiExecutionMode === 'offline'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                      }`}
                  >
                    Lokalny
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeExecutionMode('live')}
                    className={`rounded-md px-2.5 py-1 transition ${aiExecutionMode === 'live'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                      }`}
                  >
                    Live LLM
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 p-3">
                <span className="font-medium text-slate-700">Domyślny cel</span>
                <select
                  aria-label="Domyślny cel AI"
                  value={aiTargetKind}
                  onChange={(e) => onChangeTargetKind(e.target.value as HomeAiTargetKind)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 outline-none"
                >
                  <option value="auto">Auto</option>
                  <option value="note">Note</option>
                  <option value="database">Database</option>
                  <option value="canvas">Canvas</option>
                  <option value="ide">IDE</option>
                  <option value="keep">Keep</option>
                  <option value="project">Project</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 p-3">
                <span className="font-medium text-slate-700">Poziom pracy</span>
                <select
                  aria-label="Poziom pracy AI"
                  value={aiWorkTier}
                  onChange={(e) => onChangeWorkTier(e.target.value as AiWorkTier | 'auto')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 outline-none"
                >
                  <option value="auto">Auto</option>
                  <option value="instant">Instant</option>
                  <option value="smart">Smart</option>
                  <option value="advanced">Advanced</option>
                  <option value="autonomous">Autonomous</option>
                </select>
              </div>
            </div>

            {/* Clean Context List */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                <span>Kontekst Workspace</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">
                  {attachedContextIds.length}
                </span>
              </div>
              {documents.length === 0 ? (
                <p className="text-[11px] text-slate-400">Brak dokumentów do podpięcia.</p>
              ) : (
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {documents.slice(0, 12).map((doc) => {
                    const active = attachedContextIds.includes(doc.id);
                    return (
                      <label
                        key={doc.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => onToggleAttachedContext(doc.id)}
                          className="accent-slate-900"
                        />
                        <span className="truncate text-slate-800">{doc.title}</span>
                        <span className="ml-auto text-[10px] uppercase text-slate-400">{doc.kind}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-3">
            {/* User Account */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {(userName || 'G').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-slate-900">
                    {isAuthenticated && userName ? userName : 'Gość'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {isAuthenticated ? userEmail : isGuest ? 'Tryb lokalny' : 'Offline'}
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                {isAuthenticated ? (
                  <>
                    <button
                      type="button"
                      onClick={onOpenProfile}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Profil
                    </button>
                    <button
                      type="button"
                      disabled={isLoggingOut}
                      onClick={onLogout}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      {isLoggingOut ? '...' : 'Wyloguj'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onExitGuest}
                    className="w-full rounded-xl bg-slate-900 py-2 font-medium text-white hover:bg-slate-800"
                  >
                    Zaloguj się
                  </button>
                )}
              </div>
            </div>

            {/* Canvas Theme + Tools */}
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-2 p-3">
                <span className="font-medium text-slate-700">Motyw tablic Canvas</span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
                  <button
                    type="button"
                    onClick={() => onTogglePreferredTheme('light')}
                    className={`rounded-md px-2.5 py-1 transition ${preferredBoardTheme === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                      }`}
                  >
                    Jasny
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePreferredTheme('dark')}
                    className={`rounded-md px-2.5 py-1 transition ${preferredBoardTheme === 'dark'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500'
                      }`}
                  >
                    Ciemny
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenImport}
                className="flex w-full items-center justify-between p-3 text-left font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Importuj plik (.excalidraw / .svg / .mmd)</span>
                <span className="text-slate-400">›</span>
              </button>

              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="flex w-full items-center justify-between p-3 text-left font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Paleta poleceń</span>
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">⌘K</kbd>
              </button>

              <button
                type="button"
                onClick={onOpenAiSettings}
                className="flex w-full items-center justify-between p-3 text-left font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Klucze API i modele AI</span>
                <span className="text-slate-400">›</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
