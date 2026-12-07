import { useEffect, useMemo, useState } from 'react';
import type { BaseElement } from '../../canvas/core/types';
import { useToastState } from '../../utils/useWorkspaceModuleUX';
import type {
  DatabaseDocumentData,
  KeepDocumentData,
  KeepItem,
  KeepItemKind,
  NoteDocumentData,
  WorkspaceObject,
  WorkspaceObjectSummary,
} from '../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../core/objects/WorkspaceObjects';
import { workspaceService } from '../../services/workspaceService';
import {
  KEEP_COLORS,
  appendKeepItemToDatabase,
  convertKeepItemToNoteData,
  convertKeepItemsToCanvasElements,
  createDefaultKeepData,
  createKeepItem,
  editKeepWithAi,
} from './keepEngine';

interface KeepWorkspaceViewProps {
  keepObject: WorkspaceObject<KeepDocumentData>;
  allWorkspaceObjects: WorkspaceObjectSummary[];
  isGuest: boolean;
  onBack: () => void;
  onSavedObject: (updated: WorkspaceObject<KeepDocumentData>) => void;
  onCreatedObjectAndOpen: (obj: WorkspaceObject) => void;
  onOpenOnCanvas: (title: string, elements: BaseElement[], sourceId: string) => void;
}

const KIND_TABS: Array<{ id: KeepItemKind; label: string }> = [
  { id: 'note', label: 'Notatka' },
  { id: 'checklist', label: 'Checklista' },
  { id: 'snippet', label: 'Snippet' },
  { id: 'link', label: 'Link' },
];

export function KeepWorkspaceView({
  keepObject,
  allWorkspaceObjects,
  isGuest,
  onBack,
  onSavedObject,
  onCreatedObjectAndOpen,
  onOpenOnCanvas,
}: KeepWorkspaceViewProps) {
  const [title, setTitle] = useState(keepObject.title);
  const [data, setData] = useState<KeepDocumentData>(() =>
    keepObject.data?.items ? keepObject.data : createDefaultKeepData(),
  );
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newKind, setNewKind] = useState<KeepItemKind>('note');
  const [newColor, setNewColor] = useState(KEEP_COLORS[0].hex);
  const [newTags, setNewTags] = useState('');
  const [search, setSearch] = useState('');
  const [selectedKindFilter, setSelectedKindFilter] = useState<'all' | KeepItemKind>('all');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editColor, setEditColor] = useState(KEEP_COLORS[0].hex);
  const [editTags, setEditTags] = useState('');
  const [editNewCheckItem, setEditNewCheckItem] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const { toast, showToast } = useToastState(2400);

  const handleAiEditKeep = async () => {
    const prompt = aiPrompt.trim();
    if (!prompt) return;
    setAiBusy(true);
    try {
      const res = await editKeepWithAi({
        prompt,
        currentItems: data.items,
        preferOnline: true,
      });
      await persist({ items: res.items });
      setAiPrompt('');
      showToast(`AI: ${res.summary}`);
    } catch (err) {
      showToast(err instanceof Error ? `AI: ${err.message}` : 'Błąd połączenia z AI');
    } finally {
      setAiBusy(false);
    }
  };

  useEffect(() => {
    setTitle(keepObject.title);
    setData(keepObject.data?.items ? keepObject.data : createDefaultKeepData());
  }, [keepObject.id]);

  const persist = async (nextData: KeepDocumentData, nextTitle = title) => {
    setData(nextData);
    try {
      const updated = (await workspaceService.updateObject(
        keepObject.id,
        { title: nextTitle, data: nextData },
        isGuest,
      )) as WorkspaceObject<KeepDocumentData>;
      onSavedObject(updated);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Błąd zapisu Keep');
    }
  };

  const handleAddKeep = () => {
    if (!newTitle.trim() && !newBody.trim()) return;
    const checklist =
      newKind === 'checklist'
        ? newBody
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .map((text) => ({ text, done: false }))
        : [];
    const item = createKeepItem({
      title: newTitle.trim(),
      body: newKind === 'checklist' ? '' : newBody.trim(),
      kind: newKind,
      checklist,
      url: newKind === 'link' ? newBody.trim() : undefined,
      color: newColor,
      tags: newTags
        .split(/[,\s]+/)
        .map((t) => (t && !t.startsWith('#') ? `#${t}` : t))
        .filter(Boolean),
    });
    const nextData: KeepDocumentData = { items: [item, ...data.items] };
    void persist(nextData);
    setNewTitle('');
    setNewBody('');
    setNewTags('');
    showToast('Dodano notatkę Keep');
  };

  const handleConvertToNote = async (item: KeepItem) => {
    const noteSpec = convertKeepItemToNoteData(item);
    const created = (await workspaceService.createObject(
      {
        kind: 'note',
        title: noteSpec.title,
        tags: item.tags,
        data: noteSpec.data as NoteDocumentData,
      },
      isGuest,
    )) as WorkspaceObject<NoteDocumentData>;
    await workspaceService.createRelation(
      { sourceId: created.id, targetId: keepObject.id, relationType: 'derived_from' },
      isGuest,
    );
    onCreatedObjectAndOpen(created);
  };

  const handleConvertToDatabase = async (item: KeepItem) => {
    const existingDb = allWorkspaceObjects.find((o) => o.kind === 'database');
    if (existingDb) {
      const full = (await workspaceService.getObject(
        existingDb.id,
        isGuest,
      )) as WorkspaceObject<DatabaseDocumentData>;
      const nextDbData = appendKeepItemToDatabase(item, full.data);
      const updated = await workspaceService.updateObject(
        full.id,
        {
          data: nextDbData,
          saveVersion: true,
          versionSummary: `Dodano rekord z Keep: ${item.title || 'Keep'}`,
        },
        isGuest,
      );
      showToast(`Dodano rekord do bazy "${updated.title}"`);
      return;
    }
    const { createDefaultDatabaseData } = await import('../database/properties/databasePropertyTypes');
    const baseDb = appendKeepItemToDatabase(item, createDefaultDatabaseData());
    const created = await workspaceService.createObject(
      {
        kind: 'database',
        title: `Baza: ${item.title || 'Keep'}`,
        data: baseDb,
      },
      isGuest,
    );
    onCreatedObjectAndOpen(created);
  };

  const activeCount = useMemo(() => data.items.filter((i) => !i.archived).length, [data.items]);
  const archivedCount = useMemo(() => data.items.filter((i) => i.archived).length, [data.items]);

  const availableTags = useMemo(() => {
    const tagSet = new Set<string>();
    data.items
      .filter((it) => (showArchived ? it.archived : !it.archived))
      .forEach((it) => it.tags.forEach((t) => tagSet.add(t)));
    return Array.from(tagSet).sort();
  }, [data.items, showArchived]);

  const beginEditItem = (item: KeepItem) => {
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditBody(item.kind === 'link' ? item.url || item.body : item.body);
    setEditColor(item.color);
    setEditTags(item.tags.join(' '));
    setEditNewCheckItem('');
  };

  const saveEditItem = (item: KeepItem) => {
    const parsedTags = editTags
      .split(/[,\s]+/)
      .map((t) => (t && !t.startsWith('#') ? `#${t}` : t))
      .filter(Boolean);
    const next = data.items.map((x) =>
      x.id === item.id
        ? {
            ...x,
            title: editTitle.trim(),
            body: item.kind === 'checklist' ? x.body : editBody.trim(),
            url: item.kind === 'link' ? editBody.trim() : x.url,
            color: editColor,
            tags: parsedTags,
          }
        : x,
    );
    setEditingId(null);
    void persist({ items: next });
    showToast('Zapisano zmiany karty');
  };

  const duplicateItem = (item: KeepItem) => {
    const clone: KeepItem = {
      ...createKeepItem({
        title: item.title ? `${item.title} (Kopia)` : 'Kopia karty',
        body: item.body,
        kind: item.kind,
        checklist: item.checklist.map((c) => ({ text: c.text, done: c.done })),
        url: item.url,
        color: item.color,
        tags: [...item.tags],
        pinned: false,
      }),
      archived: item.archived,
    };
    void persist({ items: [clone, ...data.items] });
    showToast('Zduplikowano kartę');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items
      .filter((it) => (showArchived ? it.archived : !it.archived))
      .filter((it) => (selectedKindFilter === 'all' ? true : it.kind === selectedKindFilter))
      .filter((it) => (selectedTagFilter ? it.tags.includes(selectedTagFilter) : true))
      .filter((it) => {
        if (!q) return true;
        return (
          it.title.toLowerCase().includes(q) ||
          it.body.toLowerCase().includes(q) ||
          it.tags.some((t) => t.toLowerCase().includes(q)) ||
          it.checklist.some((c) => c.text.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [data.items, search, selectedKindFilter, selectedTagFilter, showArchived]);

  const pinnedItems = useMemo(() => filtered.filter((i) => i.pinned), [filtered]);
  const unpinnedItems = useMemo(() => filtered.filter((i) => !i.pinned), [filtered]);

  const renderKeepCard = (item: KeepItem) => {
    const colorMeta = KEEP_COLORS.find((c) => c.hex === item.color) ?? KEEP_COLORS[0];
    const doneTasks = item.checklist.filter((c) => c.done).length;
    const totalTasks = item.checklist.length;
    const isEditing = editingId === item.id;

    if (isEditing) {
      return (
        <article
          key={item.id}
          style={{
            backgroundColor: `${editColor}42`,
            borderColor: `${(KEEP_COLORS.find((c) => c.hex === editColor) ?? KEEP_COLORS[0]).stroke}77`,
          }}
          className="flex break-inside-avoid flex-col gap-2.5 rounded-2xl border bg-white p-4 text-xs text-slate-900 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Edycja · {KIND_TABS.find((k) => k.id === item.kind)?.label ?? item.kind}
            </span>
            <div className="flex items-center gap-1">
              {KEEP_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() => setEditColor(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`h-4 w-4 rounded-full border ${
                    editColor === c.hex ? 'border-slate-900 ring-1 ring-slate-300' : 'border-slate-300'
                  }`}
                />
              ))}
            </div>
          </div>

          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder="Tytuł karty..."
            className="w-full rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-slate-400"
          />

          {item.kind !== 'checklist' ? (
            <textarea
              rows={item.kind === 'snippet' ? 4 : 3}
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              placeholder={item.kind === 'link' ? 'https://...' : 'Treść notatki...'}
              className={`w-full resize-y rounded-lg border border-slate-200 bg-white/90 p-2 text-xs text-slate-800 outline-none focus:border-slate-400 ${
                item.kind === 'snippet' ? 'font-mono text-[11px]' : ''
              }`}
            />
          ) : (
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white/85 p-2">
              {item.checklist.map((c) => (
                <div key={c.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={c.done}
                    onChange={() => {
                      const next = data.items.map((x) =>
                        x.id === item.id
                          ? {
                              ...x,
                              checklist: x.checklist.map((k) =>
                                k.id === c.id ? { ...k, done: !k.done } : k,
                              ),
                            }
                          : x,
                      );
                      void persist({ items: next });
                    }}
                    className="h-3.5 w-3.5 rounded accent-slate-900"
                  />
                  <span className={`flex-1 ${c.done ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                    {c.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = data.items.map((x) =>
                        x.id === item.id
                          ? { ...x, checklist: x.checklist.filter((k) => k.id !== c.id) }
                          : x,
                      );
                      void persist({ items: next });
                    }}
                    className="px-1 text-rose-500 hover:text-rose-700"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <div className="flex gap-1 pt-1">
                <input
                  type="text"
                  value={editNewCheckItem}
                  onChange={(e) => setEditNewCheckItem(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && editNewCheckItem.trim()) {
                      e.preventDefault();
                      const next = data.items.map((x) =>
                        x.id === item.id
                          ? {
                              ...x,
                              checklist: [
                                ...x.checklist,
                                { id: makeLocalId('chk'), text: editNewCheckItem.trim(), done: false },
                              ],
                            }
                          : x,
                      );
                      setEditNewCheckItem('');
                      void persist({ items: next });
                    }
                  }}
                  placeholder="+ Dodaj pozycję (Enter)"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!editNewCheckItem.trim()) return;
                    const next = data.items.map((x) =>
                      x.id === item.id
                        ? {
                            ...x,
                            checklist: [
                              ...x.checklist,
                              { id: makeLocalId('chk'), text: editNewCheckItem.trim(), done: false },
                            ],
                          }
                        : x,
                    );
                    setEditNewCheckItem('');
                    void persist({ items: next });
                  }}
                  className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white"
                >
                  +
                </button>
              </div>
            </div>
          )}

          <input
            type="text"
            value={editTags}
            onChange={(e) => setEditTags(e.target.value)}
            placeholder="#tag1 #tag2"
            className="w-full rounded-lg border border-slate-200 bg-white/90 px-2.5 py-1 text-[11px] text-slate-700 outline-none"
          />

          <div className="flex items-center justify-end gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              Anuluj
            </button>
            <button
              type="button"
              onClick={() => saveEditItem(item)}
              className="rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              Zapisz
            </button>
          </div>
        </article>
      );
    }

    return (
      <article
        key={item.id}
        style={{
          backgroundColor: `${colorMeta.hex}42`,
          borderColor: `${colorMeta.stroke}55`,
        }}
        className="group flex break-inside-avoid flex-col justify-between rounded-2xl border bg-white p-4 text-xs text-slate-900 shadow-xs transition hover:shadow-md"
      >
        <div>
          <div className="mb-2 flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">{item.title || 'Bez tytułu'}</h3>
            <button
              type="button"
              title={item.pinned ? 'Odepnij' : 'Przypnij'}
              onClick={() => {
                const next = data.items.map((x) => (x.id === item.id ? { ...x, pinned: !x.pinned } : x));
                void persist({ items: next });
              }}
              className={`rounded-lg px-1.5 py-0.5 text-sm transition ${
                item.pinned
                  ? 'text-amber-500'
                  : 'text-slate-300 opacity-0 group-hover:opacity-100 hover:text-amber-500'
              }`}
            >
              {item.pinned ? '★' : '☆'}
            </button>
          </div>

          {item.body && item.kind === 'snippet' ? (
            <pre className="mb-2.5 max-h-40 overflow-auto rounded-xl border border-slate-200 bg-white/85 p-2.5 font-mono text-[11px] leading-relaxed text-slate-800">
              {item.body}
            </pre>
          ) : item.body && item.kind === 'link' ? (
            <div className="mb-2.5 truncate rounded-xl border border-slate-200 bg-white/80 px-2.5 py-1.5 font-medium text-indigo-600">
              {item.url || item.body}
            </div>
          ) : item.body ? (
            <p className="mb-2.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{item.body}</p>
          ) : null}

          {totalTasks > 0 && (
            <div className="mb-2.5 space-y-1 rounded-xl border border-slate-200/80 bg-white/75 p-2.5">
              <div className="mb-1 text-[10.5px] font-medium text-slate-500">
                Ukończono {doneTasks}/{totalTasks}
              </div>
              {item.checklist.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2 py-0.5">
                  <input
                    type="checkbox"
                    checked={c.done}
                    onChange={() => {
                      const next = data.items.map((x) =>
                        x.id === item.id
                          ? {
                              ...x,
                              checklist: x.checklist.map((k) =>
                                k.id === c.id ? { ...k, done: !k.done } : k,
                              ),
                            }
                          : x,
                      );
                      void persist({ items: next });
                    }}
                    className="h-3.5 w-3.5 rounded accent-slate-900"
                  />
                  <span className={c.done ? 'line-through text-slate-400' : 'text-slate-800'}>{c.text}</span>
                </label>
              ))}
            </div>
          )}

          {item.tags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1">
              {item.tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedTagFilter((prev) => (prev === t ? null : t))}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                    selectedTagFilter === t
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200/80 bg-white/80 text-slate-600 hover:bg-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-slate-900/10 pt-2 text-[11px] opacity-80 transition group-hover:opacity-100">
          <button
            type="button"
            onClick={() => void handleConvertToNote(item)}
            className="rounded-lg bg-white/85 px-2 py-1 font-medium text-slate-700 border border-slate-200 hover:bg-white"
          >
            → Note
          </button>
          <button
            type="button"
            onClick={() => void handleConvertToDatabase(item)}
            className="rounded-lg bg-white/85 px-2 py-1 font-medium text-slate-700 border border-slate-200 hover:bg-white"
          >
            → Baza
          </button>
          <button
            type="button"
            onClick={() => {
              const els = convertKeepItemsToCanvasElements([item]);
              onOpenOnCanvas(item.title || 'Keep -> Canvas', els, keepObject.id);
            }}
            className="rounded-lg bg-white/85 px-2 py-1 font-medium text-slate-700 border border-slate-200 hover:bg-white"
          >
            → Canvas
          </button>
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => beginEditItem(item)}
              title="Edytuj kartę"
              className="rounded-lg px-2 py-1 text-slate-600 hover:bg-white/80 hover:text-slate-900"
            >
              ✎
            </button>
            <button
              type="button"
              onClick={() => duplicateItem(item)}
              title="Duplikuj kartę"
              className="rounded-lg px-2 py-1 text-slate-600 hover:bg-white/80 hover:text-slate-900"
            >
              ❐
            </button>
            <button
              type="button"
              onClick={() => {
                const next = data.items.map((x) =>
                  x.id === item.id ? { ...x, archived: !x.archived } : x,
                );
                void persist({ items: next });
              }}
              className="rounded-lg px-2 py-1 text-slate-500 hover:bg-white/70 hover:text-slate-900"
            >
              {item.archived ? 'Przywróć' : 'Archiwum'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = data.items.filter((x) => x.id !== item.id);
                void persist({ items: next });
              }}
              className="rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50"
            >
              Usuń
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f8fafc] text-slate-900">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-5 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Wróć
          </button>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            📌 Keep
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void persist(data, title)}
            className="min-w-[160px] rounded-lg bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none focus:bg-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Szukaj..."
            className="w-48 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
          />
          <div className="flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`rounded-lg px-2.5 py-1 ${!showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
            >
              Aktywne ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`rounded-lg px-2.5 py-1 ${showArchived ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'}`}
            >
              Archiwum ({archivedCount})
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const els = convertKeepItemsToCanvasElements(filtered);
              onOpenOnCanvas(`Keep: ${title}`, els, keepObject.id);
            }}
            className="rounded-xl bg-slate-900 px-3.5 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            Eksportuj na Canvas
          </button>
        </div>
      </header>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 p-5 sm:p-6">
        {/* Clean AI Bar with Edit Access */}
        <section className="mx-auto flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleAiEditKeep();
            }}
            placeholder="Poproś AI o dodanie, edycję koloru/treści, otagowanie lub usunięcie kart..."
            className="flex-1 bg-transparent px-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none"
          />
          <button
            type="button"
            disabled={aiBusy}
            onClick={() => void handleAiEditKeep()}
            className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {aiBusy ? 'Przetwarzanie...' : '✨ Edytuj / Dodaj AI'}
          </button>
        </section>

        {/* Clean White Keep Composer */}
        <section className="mx-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs">
              {KIND_TABS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setNewKind(k.id)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    newKind === k.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {KEEP_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  title={c.label}
                  onClick={() => setNewColor(c.hex)}
                  style={{ backgroundColor: c.hex }}
                  className={`h-5 w-5 rounded-full border transition ${
                    newColor === c.hex ? 'scale-110 border-slate-900 ring-2 ring-slate-200' : 'border-slate-300'
                  }`}
                />
              ))}
            </div>
          </div>

          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Tytuł notatki..."
            className="mb-1.5 w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none"
          />
          <textarea
            rows={newKind === 'checklist' || newKind === 'snippet' ? 3 : 2}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder={
              newKind === 'checklist'
                ? 'Każda linia utworzy punkt checklisty...'
                : newKind === 'link'
                  ? 'https://...'
                  : 'Zanotuj szybki pomysł lub snippet...'
            }
            className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="#tagi np. #mvp"
              className="w-52 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 outline-none"
            />
            <button
              type="button"
              onClick={handleAddKeep}
              className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              + Zapisz
            </button>
          </div>
        </section>

        {/* Clean White Filter & Tag Bar */}
        <section className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedKindFilter('all')}
              className={`rounded-full border px-3 py-1 font-medium transition ${
                selectedKindFilter === 'all'
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Wszystkie
            </button>
            {KIND_TABS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setSelectedKindFilter(k.id)}
                className={`rounded-full border px-3 py-1 font-medium transition ${
                  selectedKindFilter === k.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
          {availableTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-400">Tagi:</span>
              {selectedTagFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedTagFilter(null)}
                  className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-slate-500 hover:text-slate-900"
                >
                  Wyczyść ✕
                </button>
              )}
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTagFilter((prev) => (prev === tag ? null : tag))}
                  className={`rounded-full border px-2.5 py-0.5 font-medium transition ${
                    selectedTagFilter === tag
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </section>

        {filtered.length === 0 ? (
          <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">Brak kart Keep</p>
            <p className="mt-1 text-xs text-slate-500">
              Dodaj notatkę powyżej, a potem jednym kliknięciem zamień ją w Note, rekord Bazy lub Canvas.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {pinnedItems.length > 0 && (
              <section className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Przypięte ({pinnedItems.length})
                </div>
                <div className="columns-1 gap-4 space-y-4 sm:columns-2 lg:columns-3">
                  {pinnedItems.map(renderKeepCard)}
                </div>
              </section>
            )}
            {unpinnedItems.length > 0 && (
              <section className="space-y-2.5">
                {pinnedItems.length > 0 && (
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Pozostałe ({unpinnedItems.length})
                  </div>
                )}
                <div className="columns-1 gap-4 space-y-4 sm:columns-2 lg:columns-3">
                  {unpinnedItems.map(renderKeepCard)}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
