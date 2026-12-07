import { useEffect, useMemo, useRef, useState } from 'react';
import { SMART_TEMPLATES, subscribeSmartCatalog } from '../canvas/smart/coreRegistry';
import { ensureSmartAssetsReady } from '../canvas/smart/lazyCatalog';
import type { SmartTemplateManifest } from '../canvas/smart/types';
import {
  WORKSPACE_KIND_META,
  type WorkspaceObjectKind,
  type WorkspaceObjectSummary,
} from '../core/objects/WorkspaceObjects';
import type { CanvasSummary } from '../services/canvasService';

interface HomeCommandPaletteProps {
  open: boolean;
  canvases: CanvasSummary[];
  workspaceDocs?: WorkspaceObjectSummary[];
  isAuthenticated: boolean;
  onClose: () => void;
  onCreateBlank: () => void;
  onCreateModule?: (kind: WorkspaceObjectKind) => void;
  onOpenCanvas: (id: string) => void;
  onOpenWorkspaceDoc?: (doc: WorkspaceObjectSummary) => void;
  onSelectTemplate: (tpl: SmartTemplateManifest) => void;
  onOpenImport: () => void;
  onOpenAiSettings: () => void;
  onOpenAccount: () => void;
}

export function HomeCommandPalette({
  open,
  canvases,
  workspaceDocs = [],
  isAuthenticated,
  onClose,
  onCreateBlank,
  onCreateModule,
  onOpenCanvas,
  onOpenWorkspaceDoc,
  onSelectTemplate,
  onOpenImport,
  onOpenAiSettings,
  onOpenAccount,
}: HomeCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [catalogVersion, setCatalogVersion] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const unsub = subscribeSmartCatalog(() => setCatalogVersion((v) => v + 1));
    void ensureSmartAssetsReady();
    setQuery('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unsub();
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const matchingWorkspaceDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? workspaceDocs.filter((d) => d.kind !== 'canvas' && d.title.toLowerCase().includes(q))
      : workspaceDocs.filter((d) => d.kind !== 'canvas');
    return list.slice(0, 6);
  }, [workspaceDocs, query]);

  const matchingCanvases = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? canvases.filter((c) => c.title.toLowerCase().includes(q))
      : canvases;
    return list.slice(0, 6);
  }, [canvases, query]);

  const matchingTemplates = useMemo(() => {
    void catalogVersion;
    const q = query.trim().toLowerCase();
    if (!q) return SMART_TEMPLATES.slice(0, 5);
    return SMART_TEMPLATES.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tg) => tg.toLowerCase().includes(q)),
    ).slice(0, 6);
  }, [query, catalogVersion]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Szybka paleta komend Studio"
        onClick={(e) => e.stopPropagation()}
        className="animate-studio-pop w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-[#10121e] shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <span className="text-slate-400">⌘</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj tablic, szablonów Smart lub akcji..."
            className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-slate-400 hover:text-white"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[26rem] space-y-4 overflow-y-auto p-3 text-xs">
          {/* Quick Actions */}
          <div>
            <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Szybkie akcje
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCreateBlank();
                }}
                className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
              >
                <span>✦</span>
                <span>Nowa tablica Canvas</span>
              </button>
              {onCreateModule && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateModule('note');
                    }}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
                  >
                    <span>📝</span>
                    <span>Nowa Notatka (25 bloków)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateModule('database');
                    }}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
                  >
                    <span>🗄</span>
                    <span>Nowa Baza danych</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateModule('ide');
                    }}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
                  >
                    <span>💻</span>
                    <span>Nowy projekt Studio IDE</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenImport();
                }}
                className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
              >
                <span>📥</span>
                <span>Importuj plik</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiSettings();
                }}
                className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
              >
                <span>🧠</span>
                <span>Konfiguracja silnika AI</span>
              </button>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAccount();
                  }}
                  className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left text-slate-200 transition hover:border-indigo-400/40 hover:bg-indigo-500/15"
                >
                  <span>👤</span>
                  <span>Ustawienia konta i sesje</span>
                </button>
              )}
            </div>
          </div>

          {/* Matching Workspace Docs */}
          {matchingWorkspaceDocs.length > 0 && onOpenWorkspaceDoc && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Dokumenty Workspace ({matchingWorkspaceDocs.length})
              </div>
              <div className="space-y-1">
                {matchingWorkspaceDocs.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWorkspaceDoc(d);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-slate-200 transition hover:bg-indigo-500/15"
                  >
                    <span className="flex items-center gap-2 truncate font-semibold">
                      <span>{WORKSPACE_KIND_META[d.kind].icon}</span>
                      <span className="truncate">{d.title}</span>
                    </span>
                    <span className="shrink-0 text-[10px] uppercase text-slate-400">
                      {WORKSPACE_KIND_META[d.kind].badge}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matching Canvases */}
          {matchingCanvases.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Twoje tablice ({matchingCanvases.length})
              </div>
              <div className="space-y-1">
                {matchingCanvases.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCanvas(c.id);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-slate-200 transition hover:bg-indigo-500/15"
                  >
                    <span className="flex items-center gap-2 truncate font-semibold">
                      {c.isPinned && <span className="text-amber-400">★</span>}
                      <span className="truncate">{c.title}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {c.elementCount} el. · {c.boardTheme === 'dark' ? '🌙' : '☀️'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matching Smart Templates */}
          {matchingTemplates.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Szablony Smart ({matchingTemplates.length})
              </div>
              <div className="space-y-1">
                {matchingTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectTemplate(tpl);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-slate-200 transition hover:bg-indigo-500/15"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">
                        {tpl.title}
                      </div>
                      <div className="truncate text-[10.5px] text-slate-400">
                        {tpl.description}
                      </div>
                    </div>
                    <span className="shrink-0 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                      {tpl.category}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
