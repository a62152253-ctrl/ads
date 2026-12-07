import type { CanvasCommentThread } from './HistoryAndCommentEngine';

export interface ReviewDecisionRecord {
  id: string;
  reviewer: string;
  verdict: 'approved' | 'changes_requested';
  summary: string;
  timestamp: number;
}

export function extractMentionsFromComment(body: string): string[] {
  const mentions: string[] = [];
  const re = /@([A-Za-z0-9_.-]{2,32})/g;
  let m: RegExpExecArray | null = null;
  while ((m = re.exec(body)) !== null) {
    if (!mentions.includes(m[1])) mentions.push(m[1]);
  }
  return mentions;
}

export function filterCommentThreads(
  threads: CanvasCommentThread[],
  options: { onlyOpen?: boolean; boundElementId?: string | null; query?: string },
): CanvasCommentThread[] {
  const q = (options.query ?? '').trim().toLowerCase();
  return threads.filter((t) => {
    if (options.onlyOpen && t.resolved) return false;
    if (options.boundElementId !== undefined && t.boundElementId !== options.boundElementId) {
      return false;
    }
    if (!q) return true;
    return (
      t.author.toLowerCase().includes(q) ||
      t.messages.some((m) => m.body.toLowerCase().includes(q))
    );
  });
}

export function toggleThreadResolution(
  threads: CanvasCommentThread[],
  threadId: string,
  resolved?: boolean,
): CanvasCommentThread[] {
  return threads.map((t) =>
    t.id === threadId ? { ...t, resolved: resolved ?? !t.resolved } : t,
  );
}

export function exportReviewSummaryToMarkdown(
  boardTitle: string,
  threads: CanvasCommentThread[],
  decisions: ReviewDecisionRecord[] = [],
): string {
  const openCount = threads.filter((t) => !t.resolved).length;
  const resolvedCount = threads.length - openCount;
  const lines: string[] = [
    `# Review & Komentarze: ${boardTitle}`,
    '',
    `- **Otwarte wątki**: ${openCount}`,
    `- **Zamknięte wątki**: ${resolvedCount}`,
    '',
  ];

  if (decisions.length > 0) {
    lines.push('## Decyzje Review', '');
    for (const d of decisions) {
      const icon = d.verdict === 'approved' ? '✅ APPROVED' : '🔁 CHANGES REQUESTED';
      lines.push(`- **${d.reviewer}** (${icon}): ${d.summary}`);
    }
    lines.push('');
  }

  if (threads.length > 0) {
    lines.push('## Wątki Komentarzy', '');
    threads.forEach((t, idx) => {
      const status = t.resolved ? '[RESOLVED]' : '[OPEN]';
      lines.push(`### #${idx + 1} ${status} (${t.anchorX}, ${t.anchorY})`);
      for (const m of t.messages) {
        lines.push(`- **${m.author}**: ${m.body}`);
      }
      lines.push('');
    });
  }

  return lines.join('\n');
}
