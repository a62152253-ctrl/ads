import { useEffect, useMemo, useState } from 'react';
import type { BaseElement } from '../../../canvas/core/types';
import { buildWorkspaceContextPacket } from '../../../core/context/ContextEngine';
import { useSaveShortcutAndUnloadGuard, useToastState } from '../../../utils/useWorkspaceModuleUX';
import type {
  NoteBlock,
  NoteBlockConfig,
  NoteBlockType,
  NoteDocumentData,
  WorkspaceObject,
  WorkspaceObjectSummary,
  WorkspaceObjectVersion,
} from '../../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../../core/objects/WorkspaceObjects';
import { workspaceService } from '../../../services/workspaceService';
import { NOTE_BLOCK_CATALOG, NOTE_BLOCK_CATALOG_MAP, createNoteBlock } from '../blocks/noteBlockTypes';
import { convertNoteDocumentToCanvasElements } from '../ai/notesCanvasBridge';
import { exportNoteToMarkdown, editNoteDocumentWithAi } from '../ai/notesAiEngine';
import { BlockConfigPanel } from '../config/BlockConfigPanel';

interface NotesEditorViewProps {
  noteObject: WorkspaceObject<NoteDocumentData>;
  allWorkspaceObjects: WorkspaceObjectSummary[];
  isGuest: boolean;
  onBack: () => void;
  onSavedObject: (updated: WorkspaceObject<NoteDocumentData>) => void;
  onOpenOnCanvas: (title: string, elements: BaseElement[], sourceNoteId: string) => void;
  onOpenWorkspaceObject: (summary: WorkspaceObjectSummary) => void;
}

export function NotesEditorView({
  noteObject,
  allWorkspaceObjects,
  isGuest,
  onBack,
  onSavedObject,
  onOpenOnCanvas,
  onOpenWorkspaceObject,
}: NotesEditorViewProps) {
  const [title, setTitle] = useState(noteObject.title);
  const [data, setData] = useState<NoteDocumentData>(() => ({
    blocks: noteObject.data?.blocks?.length ? noteObject.data.blocks : [createNoteBlock('paragraph', '')],
    documentConfig: {
      width: noteObject.data?.documentConfig?.width ?? 'wide',
      fontStyle: noteObject.data?.documentConfig?.fontStyle ?? 'sans',
      showOutline: noteObject.data?.documentConfig?.showOutline ?? true,
      attachedPlanIds: noteObject.data?.documentConfig?.attachedPlanIds ?? [],
    },
    linkedCanvasId: noteObject.data?.linkedCanvasId ?? null,
  }));

  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(data.blocks[0]?.id ?? null);
  const [showConfigPanel, setShowConfigPanel] = useState(true);
  const [showBlockMenu, setShowBlockMenu] = useState(false);
  const [blockSearch, setBlockSearch] = useState('');
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<WorkspaceObjectVersion[]>([]);
  const [attachPickerOpen, setAttachPickerOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving'>('saved');
  const { toast, showToast } = useToastState(2500);

  useSaveShortcutAndUnloadGuard({
    isDirty: saveState === 'dirty',
    onSave: () => {
      void persist();
    },
  });

  useEffect(() => {
    setTitle(noteObject.title);
    setData({
      blocks: noteObject.data?.blocks?.length ? noteObject.data.blocks : [createNoteBlock('paragraph', '')],
      documentConfig: {
        width: noteObject.data?.documentConfig?.width ?? 'wide',
        fontStyle: noteObject.data?.documentConfig?.fontStyle ?? 'sans',
        showOutline: noteObject.data?.documentConfig?.showOutline ?? true,
        attachedPlanIds: noteObject.data?.documentConfig?.attachedPlanIds ?? [],
      },
      linkedCanvasId: noteObject.data?.linkedCanvasId ?? null,
    });
    setSaveState('saved');
  }, [noteObject.id]);

  const persist = async (nextTitle = title, nextData = data, saveVersion = false, versionSummary?: string) => {
    setSaveState('saving');
    try {
      const updated = (await workspaceService.updateObject(
        noteObject.id,
        {
          title: nextTitle,
          data: nextData,
          saveVersion,
          versionSummary,
        },
        isGuest,
      )) as WorkspaceObject<NoteDocumentData>;
      setSaveState('saved');
      onSavedObject(updated);
      if (saveVersion) {
        showToast(`Zapisano migawkę v${updated.version}`);
      }
    } catch (err) {
      setSaveState('dirty');
      showToast(err instanceof Error ? err.message : 'Błąd zapisu dokumentu');
    }
  };

  const updateData = (updater: (prev: NoteDocumentData) => NoteDocumentData) => {
    setData((prev) => {
      const next = updater(prev);
      setSaveState('dirty');
      return next;
    });
  };

  const updateBlock = (blockId: string, patch: Partial<NoteBlock>) => {
    updateData((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => (b.id === blockId ? { ...b, ...patch, updatedAt: Date.now() } : b)),
    }));
  };

  const updateBlockConfig = (blockId: string, patch: Partial<NoteBlockConfig>) => {
    updateData((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === blockId ? { ...b, config: { ...b.config, ...patch }, updatedAt: Date.now() } : b,
      ),
    }));
  };

  const addBlock = (type: NoteBlockType, afterBlockId?: string) => {
    const newBlk = createNoteBlock(type);
    updateData((prev) => {
      if (!afterBlockId) return { ...prev, blocks: [...prev.blocks, newBlk] };
      const idx = prev.blocks.findIndex((b) => b.id === afterBlockId);
      const copy = [...prev.blocks];
      copy.splice(idx < 0 ? copy.length : idx + 1, 0, newBlk);
      return { ...prev, blocks: copy };
    });
    setSelectedBlockId(newBlk.id);
    setShowBlockMenu(false);
    setBlockSearch('');
  };

  const moveBlock = (blockId: string, dir: -1 | 1) => {
    updateData((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.blocks.length) return prev;
      const copy = [...prev.blocks];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return { ...prev, blocks: copy };
    });
  };

  const deleteBlock = (blockId: string) => {
    updateData((prev) => {
      const next = prev.blocks.filter((b) => b.id !== blockId);
      return { ...prev, blocks: next.length > 0 ? next : [createNoteBlock('paragraph', '')] };
    });
  };

  const duplicateBlock = (blockId: string) => {
    updateData((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return prev;
      const src = prev.blocks[idx];
      const clone: NoteBlock = {
        ...src,
        id: makeLocalId('blk'),
        config: { ...src.config, tags: src.config.tags ? [...src.config.tags] : undefined },
        data: src.data ? structuredClone(src.data) : undefined,
      };
      const copy = [...prev.blocks];
      copy.splice(idx + 1, 0, clone);
      setSelectedBlockId(clone.id);
      return { ...prev, blocks: copy };
    });
  };

  const convertBlockType = (blockId: string, nextType: NoteBlockType) => {
    updateData((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) => {
        if (b.id !== blockId || b.type === nextType) return b;
        const fresh = createNoteBlock(nextType, b.content);
        return {
          ...fresh,
          id: b.id,
          config: { ...fresh.config, ...b.config },
        };
      }),
    }));
  };

  const handleExportHtml = () => {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const bodyHtml = data.blocks
      .map((b) => {
        if (b.type === 'heading1') return `<h1>${esc(b.content)}</h1>`;
        if (b.type === 'heading2') return `<h2>${esc(b.content)}</h2>`;
        if (b.type === 'heading3') return `<h3>${esc(b.content)}</h3>`;
        if (b.type === 'divider') return `<hr />`;
        if (b.type === 'quote') return `<blockquote>${esc(b.content)}</blockquote>`;
        if (b.type === 'callout' || b.type === 'ai_summary') {
          return `<div class="callout tone-${esc(b.config.tone || 'info')}">${esc(b.content)}</div>`;
        }
        if (b.type === 'code' || b.type === 'mermaid') {
          return `<pre><code>${esc(b.content)}</code></pre>`;
        }
        if (b.type === 'todo_list') {
          const rawItems = Array.isArray(b.data?.items)
            ? (b.data.items as Array<{ text?: string; checked?: boolean }>)
            : [];
          const items = rawItems
            .map((it) => `<li>${it.checked ? '☑' : '☐'} ${esc(String(it.text ?? ''))}</li>`)
            .join('');
          return `<div><strong>${esc(b.content)}</strong><ul>${items}</ul></div>`;
        }
        if (b.type === 'table') {
          const rawRows = Array.isArray(b.data?.rows) ? (b.data.rows as string[][]) : [];
          const rows = rawRows
            .map(
              (r, ri) =>
                `<tr>${(Array.isArray(r) ? r : []).map((c) => (ri === 0 ? `<th>${esc(String(c ?? ''))}</th>` : `<td>${esc(String(c ?? ''))}</td>`)).join('')}</tr>`,
            )
            .join('');
          return `<table>${rows}</table>`;
        }
        return `<p>${esc(b.content)}</p>`;
      })
      .join('\n');
    const htmlDoc = `<!doctype html><html lang="pl"><head><meta charset="utf-8"/><title>${esc(title)}</title><style>body{font-family:Inter,system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 24px;color:#0f172a;line-height:1.6}h1,h2,h3{margin-top:1.4em}blockquote{border-left:3px solid #94a3b8;padding-left:14px;color:#475569;font-style:italic}.callout{padding:12px 14px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;margin:10px 0}.callout.tone-warning{background:#fffbeb;border-color:#fde68a}.callout.tone-danger{background:#fff1f2;border-color:#fecdd3}.callout.tone-success{background:#ecfdf5;border-color:#a7f3d0}.callout.tone-idea{background:#f5f3ff;border-color:#ddd6fe}pre{background:#f8fafc;border:1px solid #e2e8f0;padding:12px;border-radius:10px;overflow:auto}table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #e2e8f0;padding:6px 10px;text-align:left}th{background:#f8fafc}</style></head><body><h1>${esc(title)}</h1>${bodyHtml}</body></html>`;
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'note'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const loadVersions = async () => {
    setVersionsOpen((v) => !v);
    try {
      const list = await workspaceService.listVersions(noteObject.id, isGuest);
      setVersions(list);
    } catch {
      setVersions([]);
    }
  };

  const handleAiGenerateBlocks = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    setAiBusy(true);
    try {
      const attachedIds = data.documentConfig.attachedPlanIds ?? [];
      let contextText = '';
      if (attachedIds.length > 0) {
        const ctxData = await workspaceService.loadFullContextObjects(attachedIds, isGuest);
        contextText = buildWorkspaceContextPacket({
          sourceObjects: ctxData.objects,
          canvases: ctxData.canvases,
        }).promptText;
      }
      const res = await editNoteDocumentWithAi({
        prompt,
        currentTitle: title,
        currentBlocks: data.blocks,
        selectedBlockId,
        contextText,
        preferOnline: true,
      });
      if (res.title && res.title !== title) {
        setTitle(res.title);
      }
      const nextData: NoteDocumentData = {
        ...data,
        blocks: res.blocks,
      };
      setData(nextData);
      void persist(res.title || title, nextData, false);
      setAiPrompt('');
      showToast(`AI: ${res.summary}`);
    } catch (err) {
      showToast(err instanceof Error ? `AI: ${err.message}` : 'Błąd połączenia z AI');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSyncToCanvas = () => {
    const elements = convertNoteDocumentToCanvasElements(title, data);
    onOpenOnCanvas(`Notatka: ${title}`, elements, noteObject.id);
  };

  const selectedBlock = useMemo(
    () => data.blocks.find((b) => b.id === selectedBlockId) ?? null,
    [data.blocks, selectedBlockId],
  );

  const outlineBlocks = useMemo(
    () => data.blocks.filter((b) => b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3' || b.type === 'decision_adr'),
    [data.blocks],
  );

  const filteredCatalog = useMemo(() => {
    const q = blockSearch.trim().toLowerCase();
    if (!q) return NOTE_BLOCK_CATALOG;
    return NOTE_BLOCK_CATALOG.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.slashCommands.some((s) => s.includes(q)),
    );
  }, [blockSearch]);

  const attachedIds = data.documentConfig.attachedPlanIds ?? [];
  const attachedDocs = allWorkspaceObjects.filter((o) => attachedIds.includes(o.id));
  const otherCanvases = allWorkspaceObjects.filter((o) => o.kind === 'canvas');
  const otherDatabases = allWorkspaceObjects.filter((o) => o.kind === 'database');

  const sheetWidthClass =
    data.documentConfig.width === 'narrow'
      ? 'max-w-3xl mx-auto'
      : data.documentConfig.width === 'full'
        ? 'max-w-none'
        : 'max-w-5xl mx-auto';

  const sheetFontClass =
    data.documentConfig.fontStyle === 'serif'
      ? 'font-serif'
      : data.documentConfig.fontStyle === 'mono'
        ? 'font-mono'
        : 'font-sans';

  const totalWords = useMemo(
    () =>
      data.blocks
        .map((b) => b.content.trim())
        .filter(Boolean)
        .join(' ')
        .split(/\s+/)
        .filter(Boolean).length,
    [data.blocks],
  );

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#f8fafc] text-slate-900">
      {/* Top Toolbar */}
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-5 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Wróć
          </button>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            📝 Notatka
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaveState('dirty');
            }}
            onBlur={() => void persist(title, data, false)}
            className="min-w-[160px] rounded-lg bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none focus:bg-slate-100"
          />
          <span
            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
              saveState === 'dirty'
                ? 'bg-amber-50 text-amber-700'
                : saveState === 'saving'
                  ? 'bg-slate-100 text-slate-600'
                  : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {saveState === 'saving' ? 'Zapisywanie...' : saveState === 'dirty' ? '● Niezapisane' : `✓ v${noteObject.version}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setAttachPickerOpen((p) => !p)}
            className={`rounded-xl border px-2.5 py-1.5 font-medium ${
              attachPickerOpen
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            🔗 Kontekst ({attachedIds.length})
          </button>
          <button
            type="button"
            onClick={() => void loadVersions()}
            className={`rounded-xl border px-2.5 py-1.5 font-medium ${
              versionsOpen
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            🕒 Historia
          </button>
          <button
            type="button"
            onClick={() => {
              const md = exportNoteToMarkdown(title, data);
              const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'note'}.md`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            ⬇ .md
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            ⬇ .html
          </button>
          <button
            type="button"
            onClick={handleSyncToCanvas}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-50"
          >
            🎨 Konwertuj na Canvas
          </button>
          <button
            type="button"
            onClick={() => setShowConfigPanel((p) => !p)}
            className={`rounded-xl border px-2.5 py-1.5 font-medium ${
              showConfigPanel ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            ⚙ Opcje
          </button>
          <button
            type="button"
            onClick={() => void persist(title, data, true, 'Ręczny zapis migawki')}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Zapisz wersję
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1400px] flex-1 items-start gap-5 p-4 sm:p-6">
        {/* Left Outline & Context Sources */}
        {data.documentConfig.showOutline && (
          <aside className="sticky top-16 hidden w-56 shrink-0 flex-col gap-3 lg:flex">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs">
              <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>Spis treści</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] text-slate-600">{outlineBlocks.length}</span>
              </div>
              <div className="space-y-1">
                {outlineBlocks.length === 0 ? (
                  <p className="text-[11px] text-slate-400">Dodaj nagłówki H1–H3</p>
                ) : (
                  outlineBlocks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBlockId(b.id)}
                      className={`block w-full truncate rounded-lg px-2 py-1 text-left text-[11px] transition ${
                        selectedBlockId === b.id
                          ? 'bg-slate-900 font-semibold text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {b.type === 'heading2' ? '  ↳ ' : b.type === 'heading3' ? '    • ' : ''}
                      {b.content || b.type}
                    </button>
                  ))
                )}
              </div>
            </div>

            {attachedDocs.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-xs">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Podpięte źródła ({attachedDocs.length})
                </div>
                <div className="space-y-1">
                  {attachedDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onOpenWorkspaceObject(doc)}
                      className="flex w-full items-center gap-1.5 truncate rounded-lg px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      <span>{doc.icon || '📄'}</span>
                      <span className="truncate">{doc.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Main Document Canvas */}
        <main className="min-w-0 flex-1 space-y-4">
          <div className={`w-full space-y-4 ${sheetWidthClass}`}>
            {/* AI Note Composer Bar */}
            <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAiGenerateBlocks();
                  }}
                  placeholder="Poproś AI o edycję, usunięcie, przepisanie lub dopisanie bloków..."
                  className="min-w-[220px] flex-1 bg-transparent px-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
                />
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() => void handleAiGenerateBlocks()}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  {aiBusy ? 'Przetwarzanie...' : '✨ Edytuj / Dopisz z AI'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowBlockMenu((p) => !p)}
                  className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  + Dodaj blok (25)
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pl-2 text-[10.5px]">
                <span className="text-slate-400">Szybkie bloki:</span>
                {[
                  { type: 'swot' as NoteBlockType, label: '+ SWOT' },
                  { type: 'decision_adr' as NoteBlockType, label: '+ ADR' },
                  { type: 'kanban' as NoteBlockType, label: '+ Kanban' },
                  { type: 'metric_kpi' as NoteBlockType, label: '+ KPI' },
                  { type: 'mermaid' as NoteBlockType, label: '+ Mermaid' },
                ].map((quick) => (
                  <button
                    key={quick.type}
                    type="button"
                    onClick={() => addBlock(quick.type, selectedBlockId ?? undefined)}
                    className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-slate-600 hover:border-slate-300 hover:text-slate-900"
                  >
                    {quick.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 25-Block Picker Menu */}
            {showBlockMenu && (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-lg">
                <div className="mb-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    value={blockSearch}
                    onChange={(e) => setBlockSearch(e.target.value)}
                    placeholder="Szukaj spośród 25 bloków..."
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowBlockMenu(false)}
                    className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:text-slate-800"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid max-h-64 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
                  {filteredCatalog.map((entry) => (
                    <button
                      key={entry.type}
                      type="button"
                      onClick={() => addBlock(entry.type, selectedBlockId ?? undefined)}
                      className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2 text-left transition hover:border-slate-300 hover:bg-slate-100"
                    >
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-xs font-bold">
                        {entry.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold text-slate-900">{entry.label}</div>
                        <div className="truncate text-[10px] text-slate-500">{entry.description}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Context Picker */}
            {attachPickerOpen && (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-lg">
                <div className="mb-2 flex items-center justify-between font-bold text-slate-900">
                  <span>Podepnij źródła Workspace jako kontekst AI</span>
                  <button type="button" onClick={() => setAttachPickerOpen(false)} className="text-slate-400">
                    ✕
                  </button>
                </div>
                <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {allWorkspaceObjects
                    .filter((o) => o.id !== noteObject.id)
                    .map((o) => {
                      const active = attachedIds.includes(o.id);
                      return (
                        <label
                          key={o.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-1.5 ${
                            active ? 'border-slate-900 bg-slate-50' : 'border-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => {
                              const nextIds = active
                                ? attachedIds.filter((x) => x !== o.id)
                                : [...attachedIds, o.id];
                              updateData((prev) => ({
                                ...prev,
                                documentConfig: { ...prev.documentConfig, attachedPlanIds: nextIds },
                              }));
                            }}
                            className="accent-slate-900"
                          />
                          <span className="truncate font-semibold text-slate-800">{o.title}</span>
                          <span className="ml-auto text-[10px] uppercase text-slate-400">{o.kind}</span>
                        </label>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Version History Drawer */}
            {versionsOpen && (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs shadow-lg">
                <div className="mb-2 flex items-center justify-between font-bold text-slate-900">
                  <span>Historia wersji dokumentu ({versions.length})</span>
                  <button type="button" onClick={() => setVersionsOpen(false)} className="text-slate-400">
                    ✕
                  </button>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          v{v.version} · {v.summary || v.title}
                        </div>
                        <div className="text-[10px] text-slate-500">{v.createdAt}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void workspaceService
                            .restoreVersion(noteObject.id, v.id, isGuest)
                            .then((restored) => {
                              const typed = restored as WorkspaceObject<NoteDocumentData>;
                              setTitle(typed.title);
                              setData(typed.data);
                              onSavedObject(typed);
                              setVersionsOpen(false);
                              showToast(`Przywrócono wersję v${v.version}`);
                            });
                        }}
                        className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        Przywróć
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pure White Notion Document Sheet */}
            <article className={`overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs ${sheetFontClass}`}>
              {/* Document Title & Metadata */}
              <div className="border-b border-slate-100 px-6 pt-7 pb-5 sm:px-9">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setSaveState('dirty');
                  }}
                  onBlur={() => void persist(title, data, false)}
                  placeholder="Bez tytułu..."
                  className="w-full bg-transparent text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 placeholder:text-slate-300 outline-none"
                />
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span>{data.blocks.length} bloków</span>
                  <span>·</span>
                  <span>~{totalWords} słów</span>
                  <span>·</span>
                  <span>v{noteObject.version}</span>
                  {attachedDocs.length > 0 && (
                    <>
                      <span>·</span>
                      <span>🔗 {attachedDocs.length} podpiętych źródeł</span>
                    </>
                  )}
                </div>
              </div>

              {/* Blocks List */}
              <div className="space-y-2 p-4 sm:p-6">
            {data.blocks.map((block, idx) => {
              const isSelected = selectedBlockId === block.id;
              const meta = NOTE_BLOCK_CATALOG_MAP.get(block.type);
              const alignCls =
                block.config.align === 'center'
                  ? 'text-center'
                  : block.config.align === 'right'
                    ? 'text-right'
                    : 'text-left';

              return (
                <div
                  key={block.id}
                  onClick={() => setSelectedBlockId(block.id)}
                  className={`group relative rounded-2xl border p-3 transition-all ${
                    isSelected
                      ? 'border-slate-300 bg-slate-50/80'
                      : 'border-transparent bg-transparent hover:border-slate-200'
                  }`}
                >
                  {/* Block Toolbar */}
                  <div className={`mb-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-400 transition-opacity ${isSelected ? 'opacity-100' : 'opacity-40 group-hover:opacity-100'}`}>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={block.type}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => convertBlockType(block.id, e.target.value as NoteBlockType)}
                        title={meta?.label ?? 'Zmień typ bloku'}
                        className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 outline-none hover:bg-slate-200"
                      >
                        {NOTE_BLOCK_CATALOG.map((item) => (
                          <option key={item.type} value={item.type}>
                            {item.shortLabel} · {item.label}
                          </option>
                        ))}
                      </select>
                      {block.config.priority && (
                        <span className="rounded bg-rose-50 px-1.5 py-0.5 font-bold text-rose-700">
                          {block.config.priority}
                        </span>
                      )}
                      {(block.config.tags ?? []).map((t) => (
                        <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                          {t}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(block.id, -1);
                        }}
                        disabled={idx === 0}
                        className="rounded px-1.5 py-0.5 hover:bg-slate-200 disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveBlock(block.id, 1);
                        }}
                        disabled={idx === data.blocks.length - 1}
                        className="rounded px-1.5 py-0.5 hover:bg-slate-200 disabled:opacity-30"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateBlock(block.id);
                        }}
                        title="Duplikuj blok"
                        className="rounded px-1.5 py-0.5 hover:bg-slate-200"
                      >
                        ❐
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          addBlock(block.type, block.id);
                        }}
                        title="Dodaj blok poniżej"
                        className="rounded px-1.5 py-0.5 hover:bg-slate-200"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBlock(block.id);
                        }}
                        className="rounded px-1.5 py-0.5 text-rose-600 hover:bg-rose-50"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Block Body Renderer */}
                  {block.type === 'divider' ? (
                    <div
                      className={`my-2 h-0.5 w-full ${
                        block.config.dividerStyle === 'gradient'
                          ? 'bg-gradient-to-r from-transparent via-slate-400 to-transparent'
                          : block.config.dividerStyle === 'dashed'
                            ? 'border-t border-dashed border-slate-300 bg-transparent'
                            : 'bg-slate-200'
                      }`}
                    />
                  ) : block.type === 'todo_list' ? (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none"
                      />
                      {((block.data?.items as Array<{ id: string; text: string; done: boolean }>) ?? [])
                        .filter((it) => !(block.config.hideCompleted && it.done))
                        .map((it) => (
                          <div key={it.id} className="flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={it.done}
                              onChange={() => {
                                const cur = (block.data?.items as Array<{ id: string; text: string; done: boolean }>) ?? [];
                                updateBlock(block.id, {
                                  data: {
                                    ...block.data,
                                    items: cur.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)),
                                  },
                                });
                              }}
                              className="accent-slate-900"
                            />
                            <input
                              type="text"
                              value={it.text}
                              onChange={(e) => {
                                const cur = (block.data?.items as Array<{ id: string; text: string; done: boolean }>) ?? [];
                                updateBlock(block.id, {
                                  data: {
                                    ...block.data,
                                    items: cur.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)),
                                  },
                                });
                              }}
                              className={`flex-1 bg-transparent outline-none ${it.done ? 'line-through text-slate-400' : 'text-slate-900'}`}
                            />
                          </div>
                        ))}
                      <button
                        type="button"
                        onClick={() => {
                          const cur = (block.data?.items as Array<{ id: string; text: string; done: boolean }>) ?? [];
                          updateBlock(block.id, {
                            data: {
                              ...block.data,
                              items: [...cur, { id: makeLocalId('td'), text: 'Nowe zadanie', done: false }],
                            },
                          });
                        }}
                        className="text-[11px] font-semibold text-slate-600 hover:underline"
                      >
                        + Dodaj pozycję
                      </button>
                    </div>
                  ) : block.type === 'table' ? (
                    <div className="space-y-2 overflow-x-auto">
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none"
                      />
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr>
                            {((block.data?.headers as string[]) ?? []).map((h, hi) => (
                              <th key={hi} className="border border-slate-200 bg-slate-50 px-2 py-1 text-left">
                                <input
                                  type="text"
                                  value={h}
                                  onChange={(e) => {
                                    const headers = [...((block.data?.headers as string[]) ?? [])];
                                    headers[hi] = e.target.value;
                                    updateBlock(block.id, { data: { ...block.data, headers } });
                                  }}
                                  className="w-full bg-transparent font-semibold text-slate-900 outline-none"
                                />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {((block.data?.rows as string[][]) ?? []).map((row, ri) => (
                            <tr
                              key={ri}
                              className={block.config.striped !== false && ri % 2 === 1 ? 'bg-slate-50/70' : ''}
                            >
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className={`border border-slate-200 ${block.config.compact ? 'px-2 py-1' : 'px-2.5 py-1.5'}`}
                                >
                                  <input
                                    type="text"
                                    value={cell}
                                    onChange={(e) => {
                                      const rows = ((block.data?.rows as string[][]) ?? []).map((r) => [...r]);
                                      rows[ri][ci] = e.target.value;
                                      updateBlock(block.id, { data: { ...block.data, rows } });
                                    }}
                                    className="w-full bg-transparent text-slate-800 outline-none"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <button
                        type="button"
                        onClick={() => {
                          const headers = (block.data?.headers as string[]) ?? ['Kolumna'];
                          const rows = ((block.data?.rows as string[][]) ?? []).map((r) => [...r]);
                          rows.push(headers.map(() => ''));
                          updateBlock(block.id, { data: { ...block.data, rows } });
                        }}
                        className="text-[11px] font-semibold text-slate-600 hover:underline"
                      >
                        + Dodaj wiersz
                      </button>
                    </div>
                  ) : block.type === 'swot' ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none"
                      />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {[
                          { key: 'strengths', label: '💪 Mocne strony', cls: 'border-emerald-200 bg-emerald-50/70' },
                          { key: 'weaknesses', label: '⚠ Słabe strony', cls: 'border-rose-200 bg-rose-50/70' },
                          { key: 'opportunities', label: '🚀 Szanse', cls: 'border-sky-200 bg-sky-50/70' },
                          { key: 'threats', label: '🔥 Zagrożenia', cls: 'border-amber-200 bg-amber-50/70' },
                        ].map((q) => {
                          const list = ((block.data?.[q.key] as string[]) ?? []).join('\n');
                          return (
                            <div key={q.key} className={`rounded-xl border p-2.5 ${q.cls}`}>
                              <div className="mb-1 text-[11px] font-bold text-slate-900">{q.label}</div>
                              <textarea
                                rows={3}
                                value={list}
                                onChange={(e) =>
                                  updateBlock(block.id, {
                                    data: {
                                      ...block.data,
                                      [q.key]: e.target.value.split('\n'),
                                    },
                                  })
                                }
                                className="w-full resize-none bg-transparent text-xs text-slate-700 outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : block.type === 'kanban' ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full bg-transparent text-xs font-bold text-slate-900 outline-none"
                      />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {((block.data?.columns as Array<{ id: string; title: string; cards: string[] }>) ?? []).map((col, ci) => (
                          <div key={col.id} className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                            <div className="mb-1.5 text-[11px] font-bold text-slate-900">{col.title}</div>
                            <textarea
                              rows={3}
                              value={col.cards.join('\n')}
                              onChange={(e) => {
                                const cols = ((block.data?.columns as Array<{ id: string; title: string; cards: string[] }>) ?? []).map(
                                  (c, idxC) => (idxC === ci ? { ...c, cards: e.target.value.split('\n') } : c),
                                );
                                updateBlock(block.id, { data: { ...block.data, columns: cols } });
                              }}
                              className="w-full resize-none bg-transparent text-xs text-slate-700 outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : block.type === 'decision_adr' ? (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          className="flex-1 bg-transparent text-xs font-bold text-slate-900 outline-none"
                        />
                        <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          {block.config.adrStatus ?? 'proposed'}
                        </span>
                      </div>
                      {(['context', 'decision', 'consequences'] as const).map((field) => (
                        <div key={field} className="text-xs">
                          <span className="text-[10px] font-bold uppercase text-slate-500">{field}:</span>
                          <textarea
                            rows={2}
                            value={String(block.data?.[field] ?? '')}
                            onChange={(e) =>
                              updateBlock(block.id, { data: { ...block.data, [field]: e.target.value } })
                            }
                            className="mt-0.5 w-full resize-none rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  ) : block.type === 'metric_kpi' ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <input
                        type="text"
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="min-w-[180px] flex-1 bg-transparent text-xs font-bold text-slate-900 outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={String(block.data?.value ?? '')}
                          onChange={(e) => updateBlock(block.id, { data: { ...block.data, value: e.target.value } })}
                          className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-base font-bold text-slate-900 outline-none"
                        />
                        <span className="text-xs text-slate-600">{block.config.metricUnit}</span>
                        <span className="text-xs text-slate-400">Cel:</span>
                        <input
                          type="text"
                          value={String(block.data?.target ?? '')}
                          onChange={(e) => updateBlock(block.id, { data: { ...block.data, target: e.target.value } })}
                          className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center text-xs text-slate-700 outline-none"
                        />
                      </div>
                    </div>
                  ) : block.type === 'mermaid' ? (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-800 outline-none"
                      />
                      <MermaidInlinePreview syntax={block.content} />
                    </div>
                  ) : block.type === 'embed_canvas' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <select
                        value={block.config.canvasId ?? ''}
                        onChange={(e) => updateBlockConfig(block.id, { canvasId: e.target.value })}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        <option value="">-- Wybierz tablicę Canvas --</option>
                        {otherCanvases.map((c) => (
                          <option key={c.id} value={c.id}>
                            🎨 {c.title}
                          </option>
                        ))}
                      </select>
                      {block.config.canvasId && (
                        <button
                          type="button"
                          onClick={() => {
                            const found = otherCanvases.find((c) => c.id === block.config.canvasId);
                            if (found) onOpenWorkspaceObject(found);
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800"
                        >
                          Otwórz tablicę →
                        </button>
                      )}
                    </div>
                  ) : block.type === 'embed_database' ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                      <select
                        value={block.config.databaseId ?? ''}
                        onChange={(e) => updateBlockConfig(block.id, { databaseId: e.target.value })}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        <option value="">-- Wybierz Bazę danych --</option>
                        {otherDatabases.map((d) => (
                          <option key={d.id} value={d.id}>
                            🗄 {d.title}
                          </option>
                        ))}
                      </select>
                      {block.config.databaseId && (
                        <button
                          type="button"
                          onClick={() => {
                            const found = otherDatabases.find((d) => d.id === block.config.databaseId);
                            if (found) onOpenWorkspaceObject(found);
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800"
                        >
                          Otwórz Bazę →
                        </button>
                      )}
                    </div>
                  ) : block.type === 'pros_cons' ? (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                        <div className="mb-1 text-[11px] font-bold text-emerald-800">👍 Za</div>
                        <textarea
                          rows={3}
                          value={((block.data?.pros as string[]) ?? []).join('\n')}
                          onChange={(e) =>
                            updateBlock(block.id, { data: { ...block.data, pros: e.target.value.split('\n') } })
                          }
                          className="w-full resize-none bg-transparent text-xs text-slate-700 outline-none"
                        />
                      </div>
                      <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-2.5">
                        <div className="mb-1 text-[11px] font-bold text-rose-800">👎 Przeciw</div>
                        <textarea
                          rows={3}
                          value={((block.data?.cons as string[]) ?? []).join('\n')}
                          onChange={(e) =>
                            updateBlock(block.id, { data: { ...block.data, cons: e.target.value.split('\n') } })
                          }
                          className="w-full resize-none bg-transparent text-xs text-slate-700 outline-none"
                        />
                      </div>
                    </div>
                  ) : block.type === 'toggle' ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateBlockConfig(block.id, { collapsed: !block.config.collapsed })}
                          className="rounded px-1.5 py-0.5 text-xs text-slate-600 hover:bg-slate-100"
                        >
                          {block.config.collapsed ? '▸' : '▾'}
                        </button>
                        <input
                          type="text"
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          className="flex-1 bg-transparent text-xs font-bold text-slate-900 outline-none"
                        />
                      </div>
                      {!block.config.collapsed && (
                        <textarea
                          rows={2}
                          value={String(block.data?.body ?? '')}
                          onChange={(e) =>
                            updateBlock(block.id, { data: { ...block.data, body: e.target.value } })
                          }
                          className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800 outline-none"
                        />
                      )}
                    </div>
                  ) : block.type === 'code' ? (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[10px] text-slate-500">
                        <span className="font-mono text-slate-700">
                          {block.config.filename || 'snippet'} · {block.config.language || 'ts'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void navigator.clipboard?.writeText(block.content);
                            showToast('Skopiowano kod bloku');
                          }}
                          className="font-semibold text-slate-700 hover:text-slate-900"
                        >
                          Kopiuj
                        </button>
                      </div>
                      <textarea
                        rows={5}
                        value={block.content}
                        onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                        className="w-full bg-transparent p-3 font-mono text-[11px] leading-relaxed text-slate-800 outline-none"
                      />
                    </div>
                  ) : (
                    <textarea
                      rows={block.type.startsWith('heading') ? 1 : 2}
                      value={block.content}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '/') setShowBlockMenu(true);
                        updateBlock(block.id, { content: val });
                      }}
                      className={`w-full resize-none bg-transparent outline-none ${alignCls} ${
                        block.type === 'heading1'
                          ? 'text-xl font-bold text-slate-900'
                          : block.type === 'heading2'
                            ? 'text-lg font-bold text-slate-900'
                            : block.type === 'heading3'
                              ? 'text-base font-semibold text-slate-800'
                              : block.type === 'quote'
                                ? 'border-l-2 border-slate-400 pl-3 italic text-slate-600'
                                : block.type === 'callout' || block.type === 'ai_summary'
                                  ? `rounded-xl border p-2.5 text-xs ${
                                      block.config.tone === 'warning'
                                        ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                                        : block.config.tone === 'danger'
                                          ? 'border-rose-200 bg-rose-50/80 text-rose-950'
                                          : block.config.tone === 'success'
                                            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                                            : block.config.tone === 'idea'
                                              ? 'border-violet-200 bg-violet-50/80 text-violet-950'
                                              : block.type === 'ai_summary'
                                                ? 'border-slate-300 bg-slate-50 text-slate-900'
                                                : 'border-sky-200 bg-sky-50/75 text-slate-900'
                                    }`
                                  : 'text-xs leading-relaxed text-slate-800'
                      }`}
                    />
                  )}
                </div>
              );
            })}
              </div>
            </article>
          </div>
        </main>

        {/* Right Block Configurator */}
        {showConfigPanel && (
          <BlockConfigPanel
            block={selectedBlock}
            onChangeConfig={updateBlockConfig}
            onClose={() => setShowConfigPanel(false)}
          />
        )}
      </div>
    </div>
  );
}

function MermaidInlinePreview({ syntax }: { syntax: string }) {
  const [uri, setUri] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!syntax.trim()) {
      setUri('');
      return;
    }
    void Promise.all([
      import('../../../canvas/connectors/MermaidImporter'),
      import('../../../canvas/persistence/ImageExportEngine'),
    ])
      .then(([{ importMermaidToElements }, { exportSceneToSvgString }]) => {
        if (cancelled) return;
        const res = importMermaidToElements(syntax, 40, 40);
        if (res.elements.length === 0) {
          setUri('');
          return;
        }
        const svg = exportSceneToSvgString(res.elements, [], {}, {
          area: 'entire',
          scale: 1,
          includeBackground: true,
          embedSceneData: false,
          theme: 'light',
        });
        setUri(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (!cancelled) setUri('');
      });
    return () => {
      cancelled = true;
    };
  }, [syntax]);

  if (!uri) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
      <img src={uri} alt="Podgląd Mermaid" className="max-h-48 w-full object-contain" />
    </div>
  );
}
