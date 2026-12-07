import { useState } from 'react';
import type { BaseElement, Collaborator, ThemeMode } from '../core/types';
import { extractMentionedCollaborators } from '../collaboration/CollaborationEngine';
import {
  appendReplyToThread,
  createCommentThread,
  type CanvasCommentThread,
} from '../collaboration/HistoryAndCommentEngine';
import {
  exportReviewSummaryToMarkdown,
  filterCommentThreads,
  toggleThreadResolution,
} from '../collaboration/ReviewThreadsAndAuditEngine';

interface CommentThreadsDrawerProps {
  open: boolean;
  theme: ThemeMode;
  userName: string;
  boardTitle: string;
  threads: CanvasCommentThread[];
  selectedElements: BaseElement[];
  collaborators?: Collaborator[];
  originX: number;
  originY: number;
  onClose: () => void;
  onThreadsChange: (next: CanvasCommentThread[]) => void;
  onFocusCoordinates: (x: number, y: number, boundId?: string | null) => void;
  onPingCollaborator?: (payload: {
    targetName: string;
    message: string;
    elementId?: string | null;
    x?: number;
    y?: number;
  }) => void;
}

export function CommentThreadsDrawer({
  open,
  theme,
  userName,
  boardTitle,
  threads,
  selectedElements,
  collaborators = [],
  originX,
  originY,
  onClose,
  onThreadsChange,
  onFocusCoordinates,
  onPingCollaborator,
}: CommentThreadsDrawerProps) {
  const [newComment, setNewComment] = useState('');
  const [filterOpenOnly, setFilterOpenOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [copiedMd, setCopiedMd] = useState(false);

  if (!open) return null;

  const isDark = theme === 'dark';
  const filtered = filterCommentThreads(threads, {
    onlyOpen: filterOpenOnly,
    query: searchQuery,
  });

  const handleAddThread = () => {
    const clean = newComment.trim();
    if (!clean) return;
    const anchorEl = selectedElements[0];
    const ax = anchorEl ? anchorEl.x + anchorEl.width / 2 : originX;
    const ay = anchorEl ? anchorEl.y : originY;
    const created = createCommentThread(ax, ay, userName, clean, anchorEl?.id ?? null);
    onThreadsChange([created, ...threads]);
    const mentions = extractMentionedCollaborators(clean, collaborators);
    for (const targetName of mentions) {
      onPingCollaborator?.({
        targetName,
        message: clean,
        elementId: anchorEl?.id ?? null,
        x: ax,
        y: ay,
      });
    }
    setNewComment('');
  };

  const handleReply = (threadId: string) => {
    const text = (replyDrafts[threadId] ?? '').trim();
    if (!text) return;
    const targetThread = threads.find((t) => t.id === threadId);
    onThreadsChange(
      threads.map((t) => (t.id === threadId ? appendReplyToThread(t, userName, text) : t)),
    );
    const mentions = extractMentionedCollaborators(text, collaborators);
    for (const targetName of mentions) {
      onPingCollaborator?.({
        targetName,
        message: text,
        elementId: targetThread?.boundElementId ?? null,
        x: targetThread?.anchorX,
        y: targetThread?.anchorY,
      });
    }
    setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
  };

  const handleCopyMarkdown = async () => {
    const md = exportReviewSummaryToMarkdown(boardTitle, threads);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // Ignore clipboard denials
    }
  };

  return (
    <aside
      className={`fixed right-3 top-16 bottom-16 z-40 flex w-[360px] max-w-[94vw] flex-col rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
        isDark
          ? 'border-slate-700 bg-slate-900/95 text-slate-100'
          : 'border-slate-200 bg-white/95 text-slate-800'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
        <div>
          <h3 className="text-sm font-bold">Komentarze & Review</h3>
          <p className="text-[11px] opacity-65">
            Otwarte: {threads.filter((t) => !t.resolved).length} · Wszystkie: {threads.length}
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

      {/* Add Thread */}
      <div className="mb-3 space-y-1.5">
        {collaborators.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 text-[10px]">
            <span className="opacity-65">Pinguj @:</span>
            {collaborators.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setNewComment((prev) => `${prev ? `${prev.trimEnd()} ` : ''}@${c.name} `)}
                className="rounded-full border border-indigo-400/40 bg-indigo-500/15 px-2 py-0.5 font-semibold text-indigo-300 hover:bg-indigo-500/30"
              >
                🔔 @{c.name}
              </button>
            ))}
          </div>
        )}
        <textarea
          rows={2}
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          placeholder={
            selectedElements[0]
              ? `Dodaj komentarz lub @ping do obiektu (${selectedElements[0].type})...`
              : 'Dodaj nowy wątek komentarza (użyj @Imię aby pingnąć)...'
          }
          className="w-full resize-none rounded-xl border border-slate-400/35 bg-transparent p-2 text-xs outline-none focus:border-[#6965db]"
        />
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="rounded-lg border border-slate-400/30 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-500/10"
          >
            {copiedMd ? '✓ Skopiowano .md' : 'Eksport .md'}
          </button>
          <button
            type="button"
            disabled={!newComment.trim()}
            onClick={handleAddThread}
            className="rounded-lg bg-[#6965db] px-3 py-1 text-xs font-semibold text-white hover:bg-[#5753d0] disabled:opacity-45"
          >
            + Dodaj wątek
          </button>
        </div>
      </div>

      {/* Filter */}
      <div className="mb-2.5 flex items-center gap-2 text-xs">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Szukaj komentarzy..."
          className="min-w-0 flex-1 rounded-lg border border-slate-400/30 bg-transparent px-2 py-1 text-[11px] outline-none focus:border-[#6965db]"
        />
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px]">
          <input
            type="checkbox"
            checked={filterOpenOnly}
            onChange={(e) => setFilterOpenOnly(e.target.checked)}
            className="accent-[#6965db]"
          />
          <span>Otwarte</span>
        </label>
      </div>

      {/* Thread List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1 text-xs">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs opacity-60">Brak wątków komentarzy.</p>
        ) : (
          filtered.map((th) => (
            <div
              key={th.id}
              className={`rounded-xl border p-2.5 ${
                th.resolved ? 'opacity-65' : ''
              } ${isDark ? 'border-slate-700 bg-slate-800/70' : 'border-slate-200 bg-slate-50'}`}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onFocusCoordinates(th.anchorX, th.anchorY, th.boundElementId)}
                  className="font-bold text-indigo-400 hover:underline"
                >
                  📍 {th.author} ({th.anchorX}, {th.anchorY})
                </button>
                <button
                  type="button"
                  onClick={() => onThreadsChange(toggleThreadResolution(threads, th.id))}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    th.resolved
                      ? 'bg-emerald-500/20 text-emerald-500'
                      : 'bg-slate-500/15 opacity-75 hover:opacity-100'
                  }`}
                >
                  {th.resolved ? '✓ Rozwiązany' : 'Oznacz OK'}
                </button>
              </div>

              <div className="space-y-1.5">
                {th.messages.map((m) => (
                  <div key={m.id} className="rounded-lg bg-slate-500/10 px-2 py-1.5">
                    <span className="font-semibold">{m.author}: </span>
                    <span>{m.body}</span>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={replyDrafts[th.id] ?? ''}
                  onChange={(e) => setReplyDrafts((p) => ({ ...p, [th.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleReply(th.id);
                    }
                  }}
                  placeholder="Odpowiedz..."
                  className="min-w-0 flex-1 rounded-lg border border-slate-400/30 bg-transparent px-2 py-1 text-[11px] outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleReply(th.id)}
                  className="rounded-lg bg-slate-500/20 px-2 py-1 text-[10px] font-semibold hover:bg-[#6965db] hover:text-white"
                >
                  Wyślij
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
