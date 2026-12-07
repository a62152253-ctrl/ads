import type { ThemeMode } from '../core/types';
import { escapeHtml } from '../smart/codeBridge';

export type RichNoteCategoryId =
  | 'pomysl'
  | 'zadanie'
  | 'ryzyko'
  | 'wniosek'
  | 'pytanie'
  | 'cel'
  | 'priorytet'
  | 'adr'
  | 'note';

export interface RichNoteLineItem {
  kind: 'checkbox_open' | 'checkbox_done' | 'bullet' | 'numbered' | 'paragraph';
  text: string;
  numLabel?: string;
}

export interface ParsedRichNoteVisual {
  category: RichNoteCategoryId;
  badgeLabel: string;
  hasStructuredHeader: boolean;
  title: string;
  items: RichNoteLineItem[];
  tags: string[];
  priority?: 'P0' | 'P1' | 'P2';
  accent: string;
  pillBg: string;
  pillFg: string;
  inkColor: string;
  mutedInkColor: string;
  dividerColor: string;
}

export type NotesBoardLayoutMode = 'swot' | 'kanban' | 'retro' | 'grid';

interface CategoryStyle {
  category: RichNoteCategoryId;
  badgeLabel: string;
  accent: string;
  pillBg: string;
  pillFg: string;
  defaultBg: string;
}

const CATEGORY_STYLES: Record<RichNoteCategoryId, CategoryStyle> = {
  pomysl: {
    category: 'pomysl',
    badgeLabel: '💡 POMYSŁ',
    accent: '#ca8a04',
    pillBg: 'rgba(202, 138, 4, 0.16)',
    pillFg: '#713f12',
    defaultBg: '#fef08a',
  },
  zadanie: {
    category: 'zadanie',
    badgeLabel: '✅ ZADANIE',
    accent: '#059669',
    pillBg: 'rgba(5, 150, 105, 0.15)',
    pillFg: '#065f46',
    defaultBg: '#bbf7d0',
  },
  ryzyko: {
    category: 'ryzyko',
    badgeLabel: '⚠ RYZYKO',
    accent: '#e11d48',
    pillBg: 'rgba(225, 29, 72, 0.15)',
    pillFg: '#9f1239',
    defaultBg: '#fecdd3',
  },
  wniosek: {
    category: 'wniosek',
    badgeLabel: '📌 WNIOSEK',
    accent: '#2563eb',
    pillBg: 'rgba(37, 99, 235, 0.15)',
    pillFg: '#1e40af',
    defaultBg: '#bfdbfe',
  },
  pytanie: {
    category: 'pytanie',
    badgeLabel: '❓ PYTANIE',
    accent: '#7c3aed',
    pillBg: 'rgba(124, 58, 237, 0.15)',
    pillFg: '#5b21b6',
    defaultBg: '#e9d5ff',
  },
  cel: {
    category: 'cel',
    badgeLabel: '🎯 CEL',
    accent: '#ea580c',
    pillBg: 'rgba(234, 88, 12, 0.15)',
    pillFg: '#9a3412',
    defaultBg: '#fed7aa',
  },
  priorytet: {
    category: 'priorytet',
    badgeLabel: '🔥 PRIORYTET',
    accent: '#e11d48',
    pillBg: 'rgba(225, 29, 72, 0.16)',
    pillFg: '#881337',
    defaultBg: '#fecdd3',
  },
  adr: {
    category: 'adr',
    badgeLabel: '📋 ADR',
    accent: '#4f46e5',
    pillBg: 'rgba(79, 70, 229, 0.15)',
    pillFg: '#3730a3',
    defaultBg: '#e0e7ff',
  },
  note: {
    category: 'note',
    badgeLabel: '📝 NOTATKA',
    accent: '#ca8a04',
    pillBg: 'rgba(15, 23, 42, 0.08)',
    pillFg: '#334155',
    defaultBg: '#fef08a',
  },
};

function isDarkSurfaceHex(hex?: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const clean = hex.slice(1);
  if (clean.length !== 3 && clean.length !== 6) return false;
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum < 0.45;
}

function detectCategoryFromPrefix(line: string): {
  category?: RichNoteCategoryId;
  remainder: string;
  explicit: boolean;
} {
  const trimmed = line.trim();
  const patterns: Array<{ regex: RegExp; cat: RichNoteCategoryId }> = [
    { regex: /^(?:💡|\[?POMYSŁ\]?|\[?POMYSL\]?|IDEA)\s*[:\-–]?\s*(.*)$/i, cat: 'pomysl' },
    { regex: /^(?:✅|\[?ZADANIE\]?|TASK|TODO|ACTION)\s*[:\-–]?\s*(.*)$/i, cat: 'zadanie' },
    { regex: /^(?:⚠|⚠️|\[?RYZYKO\]?|RISK|BLOCKER|UWAGA)\s*[:\-–]?\s*(.*)$/i, cat: 'ryzyko' },
    { regex: /^(?:📌|\[?WNIOSEK\]?|INSIGHT|TAKEAWAY|DECISION)\s*[:\-–]?\s*(.*)$/i, cat: 'wniosek' },
    { regex: /^(?:❓|\[?PYTANIE\]?|QUESTION|OPEN QUESTION)\s*[:\-–]?\s*(.*)$/i, cat: 'pytanie' },
    { regex: /^(?:🎯|\[?CEL\]?|GOAL|OKR|KPI)\s*[:\-–]?\s*(.*)$/i, cat: 'cel' },
    { regex: /^(?:🔥|\[?PRIORYTET\]?|PRIORITY|MUST HAVE)\s*[:\-–]?\s*(.*)$/i, cat: 'priorytet' },
    { regex: /^(?:📋|\[?ADR\]?|ARCH DECISION)\s*[:\-–]?\s*(.*)$/i, cat: 'adr' },
  ];

  for (const { regex, cat } of patterns) {
    const m = trimmed.match(regex);
    if (m) {
      return {
        category: cat,
        remainder: (m[1] ?? '').trim(),
        explicit: true,
      };
    }
  }
  return { remainder: trimmed, explicit: false };
}

function inferCategoryFromColor(backgroundColor?: string): RichNoteCategoryId {
  const bg = (backgroundColor ?? '').toLowerCase();
  if (bg === '#bbf7d0' || bg === '#dcfce7') return 'zadanie';
  if (bg === '#fecdd3' || bg === '#ffe4e6') return 'ryzyko';
  if (bg === '#bfdbfe' || bg === '#dbeafe') return 'wniosek';
  if (bg === '#e9d5ff' || bg === '#f3e8ff') return 'pytanie';
  if (bg === '#fed7aa' || bg === '#ffedd5') return 'cel';
  if (bg === '#e0e7ff') return 'adr';
  return 'note';
}

function parseBodyLine(rawLine: string): RichNoteLineItem | null {
  const line = rawLine.trim();
  if (!line) return null;

  const doneMatch = line.match(/^(?:[-*•]?\s*\[[xX✓]\]|[☑✅✓])\s*(.+)$/);
  if (doneMatch) {
    return { kind: 'checkbox_done', text: doneMatch[1].trim() };
  }

  const openMatch = line.match(/^(?:[-*•]?\s*\[\s?\]|☐)\s*(.+)$/);
  if (openMatch) {
    return { kind: 'checkbox_open', text: openMatch[1].trim() };
  }

  const bulletMatch = line.match(/^(?:[-*•▪▸→])\s+(.+)$/);
  if (bulletMatch) {
    return { kind: 'bullet', text: bulletMatch[1].trim() };
  }

  const numMatch = line.match(/^(\d{1,2}[.)])\s+(.+)$/);
  if (numMatch) {
    return { kind: 'numbered', numLabel: numMatch[1], text: numMatch[2].trim() };
  }

  return { kind: 'paragraph', text: line };
}

export function getCategoryStyle(category: RichNoteCategoryId): CategoryStyle {
  return CATEGORY_STYLES[category] ?? CATEGORY_STYLES.note;
}

export function parseRichNoteVisual(
  text: string,
  strokeColor?: string,
  backgroundColor?: string,
): ParsedRichNoteVisual {
  const rawLines = (text || 'Notatka')
    .split('\n')
    .map((l) => l.trimEnd());

  let detectedCategory: RichNoteCategoryId | undefined;
  let explicitHeader = false;
  let priority: 'P0' | 'P1' | 'P2' | undefined;
  const tags: string[] = [];
  const filteredLines: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i].trim();
    if (!line) continue;

    if (i === 0) {
      const prefix = detectCategoryFromPrefix(line);
      if (prefix.explicit && prefix.category) {
        detectedCategory = prefix.category;
        explicitHeader = true;
        line = prefix.remainder;
      }
    }

    const pMatch = line.match(/\b(P0|P1|P2)\b/i);
    if (pMatch && !priority) {
      priority = pMatch[1].toUpperCase() as 'P0' | 'P1' | 'P2';
    }

    const foundTags = line.match(/#[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ_-]{2,20}/g);
    if (foundTags) {
      for (const t of foundTags) {
        if (!tags.includes(t) && tags.length < 3) tags.push(t);
      }
      // If the line consists ONLY of hashtags (or tags + Priority), keep them cleanly in footer pills instead of body
      const withoutTags = line
        .replace(/#[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ_-]{2,20}/g, '')
        .replace(/^(?:tagi?|tags?)\s*:\s*/i, '')
        .trim();
      if (!withoutTags) continue;
    }

    if (line) filteredLines.push(line);
  }

  const category = detectedCategory ?? inferCategoryFromColor(backgroundColor);
  const style = getCategoryStyle(category);
  const isDarkSurface = isDarkSurfaceHex(backgroundColor);
  const hasMultipleLines = filteredLines.length >= 2 || explicitHeader;

  let title = '';
  let bodySourceLines: string[] = [];
  if (filteredLines.length === 0) {
    title = style.category === 'note' ? 'Notatka' : style.badgeLabel.replace(/^[^\w\s]+\s*/, '');
  } else if (hasMultipleLines) {
    title = filteredLines[0].replace(/^\*\*(.+)\*\*$/, '$1');
    bodySourceLines = filteredLines.slice(1);
  } else {
    title = filteredLines[0];
  }

  const items: RichNoteLineItem[] = [];
  for (const bl of bodySourceLines) {
    const parsed = parseBodyLine(bl);
    if (parsed) items.push(parsed);
  }

  const useCustomAccent =
    strokeColor &&
    strokeColor !== '#1e293b' &&
    strokeColor !== '#ca8a04' &&
    strokeColor !== '#000000' &&
    strokeColor !== 'transparent';

  const accent = useCustomAccent ? strokeColor! : style.accent;
  const inkColor = isDarkSurface ? '#f8fafc' : '#1e293b';
  const mutedInkColor = isDarkSurface ? '#cbd5e1' : '#334155';
  const dividerColor = isDarkSurface ? 'rgba(248, 250, 252, 0.16)' : 'rgba(15, 23, 42, 0.11)';

  return {
    category,
    badgeLabel: style.badgeLabel,
    hasStructuredHeader: explicitHeader || items.length > 0 || tags.length > 0,
    title,
    items,
    tags,
    priority,
    accent,
    pillBg: isDarkSurface ? 'rgba(255,255,255,0.14)' : style.pillBg,
    pillFg: isDarkSurface ? '#f8fafc' : style.pillFg,
    inkColor,
    mutedInkColor,
    dividerColor,
  };
}

export function measureRichNoteSize(text: string, minWidth = 256): { width: number; height: number } {
  const parsed = parseRichNoteVisual(text);
  const maxItemChars = Math.max(
    parsed.title.length,
    ...parsed.items.map((it) => it.text.length + 4),
    18,
  );
  const width = Math.min(316, Math.max(minWidth, maxItemChars > 34 ? 296 : maxItemChars > 24 ? 276 : 256));
  const charsPerLine = Math.max(22, Math.floor((width - 34) / 7.4));

  const titleLines = Math.max(1, Math.min(3, Math.ceil(parsed.title.length / charsPerLine)));
  let height = 22; // top bar + padding
  if (parsed.hasStructuredHeader) height += 24; // badge pill row
  height += titleLines * 20 + 6;
  if (parsed.items.length > 0) height += 10; // divider spacing

  for (const item of parsed.items.slice(0, 7)) {
    const wrapped = Math.max(1, Math.ceil(item.text.length / charsPerLine));
    height += wrapped * 18 + 5;
  }

  if (parsed.tags.length > 0) height += 26;
  height += 16; // bottom margin

  return {
    width,
    height: Math.min(372, Math.max(182, Math.round(height))),
  };
}

export function buildRichNoteHtmlWidget(
  item: {
    kind?: string;
    title: string;
    body: string;
    priority?: string;
    tags?: string[];
  },
  theme: ThemeMode = 'light',
): { html: string; css: string; size: { width: number; height: number } } {
  const fullText = `${item.kind ? `[${item.kind.toUpperCase()}] ` : ''}${item.title}\n${item.body}`;
  const parsed = parseRichNoteVisual(fullText);
  const isDark = theme === 'dark';

  const notePalettes: Record<RichNoteCategoryId, { bg: string; border: string; tape: string }> = isDark
    ? {
        pomysl: { bg: '#292512', border: '#eab308', tape: 'rgba(250, 204, 21, 0.32)' },
        zadanie: { bg: '#0f291e', border: '#10b981', tape: 'rgba(16, 185, 129, 0.3)' },
        ryzyko: { bg: '#2b1218', border: '#f43f5e', tape: 'rgba(244, 63, 94, 0.32)' },
        wniosek: { bg: '#112138', border: '#3b82f6', tape: 'rgba(59, 130, 246, 0.32)' },
        pytanie: { bg: '#231636', border: '#8b5cf6', tape: 'rgba(139, 92, 246, 0.32)' },
        cel: { bg: '#2c1910', border: '#f97316', tape: 'rgba(249, 115, 22, 0.32)' },
        priorytet: { bg: '#2e101c', border: '#e11d48', tape: 'rgba(225, 29, 72, 0.35)' },
        adr: { bg: '#181a38', border: '#6366f1', tape: 'rgba(99, 102, 241, 0.32)' },
        note: { bg: '#292512', border: '#ca8a04', tape: 'rgba(234, 179, 8, 0.3)' },
      }
    : {
        pomysl: { bg: '#fef9c3', border: '#eab308', tape: 'rgba(250, 204, 21, 0.52)' },
        zadanie: { bg: '#ecfdf5', border: '#10b981', tape: 'rgba(52, 211, 153, 0.45)' },
        ryzyko: { bg: '#fff1f2', border: '#f43f5e', tape: 'rgba(251, 113, 133, 0.45)' },
        wniosek: { bg: '#eff6ff', border: '#3b82f6', tape: 'rgba(96, 165, 250, 0.45)' },
        pytanie: { bg: '#f5f3ff', border: '#8b5cf6', tape: 'rgba(167, 139, 250, 0.45)' },
        cel: { bg: '#fff7ed', border: '#f97316', tape: 'rgba(251, 146, 60, 0.45)' },
        priorytet: { bg: '#ffe4e6', border: '#e11d48', tape: 'rgba(244, 63, 94, 0.48)' },
        adr: { bg: '#eef2ff', border: '#6366f1', tape: 'rgba(129, 140, 248, 0.45)' },
        note: { bg: '#fef9c3', border: '#ca8a04', tape: 'rgba(250, 204, 21, 0.5)' },
      };

  const palette = notePalettes[parsed.category];
  const fg = isDark ? '#f8fafc' : '#0f172a';
  const muted = isDark ? '#cbd5e1' : '#334155';
  const pillBg = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.07)';
  const priorityLabel = item.priority || parsed.priority;

  const mergedTags = [
    ...parsed.tags,
    ...(item.tags ?? []).map((t) => (t.startsWith('#') ? t : `#${t}`)),
  ]
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .slice(0, 3);

  const itemsHtml =
    parsed.items.length > 0
      ? parsed.items
          .slice(0, 6)
          .map((it) => {
            if (it.kind === 'checkbox_done') {
              return `<div class="it done"><span class="chk ok">✓</span><span>${escapeHtml(it.text)}</span></div>`;
            }
            if (it.kind === 'checkbox_open') {
              return `<div class="it"><span class="chk"></span><span>${escapeHtml(it.text)}</span></div>`;
            }
            if (it.kind === 'numbered') {
              return `<div class="it"><span class="num">${escapeHtml(it.numLabel ?? '•')}</span><span>${escapeHtml(it.text)}</span></div>`;
            }
            if (it.kind === 'bullet') {
              return `<div class="it"><span class="dot"></span><span>${escapeHtml(it.text)}</span></div>`;
            }
            return `<p class="p">${escapeHtml(it.text)}</p>`;
          })
          .join('')
      : `<p class="p">${escapeHtml(item.body || 'Szczegóły decyzji projektowej.')}</p>`;

  const size = measureRichNoteSize(fullText, 268);
  const finalSize = { width: Math.max(272, size.width), height: Math.max(198, size.height + 16) };

  return {
    size: finalSize,
    html: `<div class="note-card">
  <div class="tape"></div>
  <div class="hdr">
    <span class="cat">${escapeHtml(parsed.badgeLabel)}</span>
    ${priorityLabel ? `<span class="prio">${escapeHtml(priorityLabel)}</span>` : ''}
  </div>
  <div class="title">${escapeHtml(parsed.title || item.title)}</div>
  <div class="list">${itemsHtml}</div>
  ${
    mergedTags.length > 0
      ? `<div class="tags">${mergedTags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>`
      : ''
  }
</div>`,
    css: `* { box-sizing: border-box; margin: 0; padding: 0; }
.note-card { position: relative; width: 100%; height: 100%; padding: 15px 15px 12px; border-radius: 12px; background: ${palette.bg}; color: ${fg}; border: 1.5px solid ${palette.border}; border-top-width: 4px; font-family: Inter, system-ui, sans-serif; display: flex; flex-direction: column; gap: 7px; overflow: hidden; }
.tape { position: absolute; top: 3px; left: 50%; transform: translateX(-50%); width: 54px; height: 8px; border-radius: 3px; background: ${palette.tape}; }
.hdr { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 2px; }
.cat { font-size: 9.5px; font-weight: 800; padding: 2px 7px; border-radius: 99px; background: ${pillBg}; color: ${fg}; letter-spacing: 0.03em; }
.prio { font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 6px; background: #e11d48; color: #ffffff; }
.title { font-size: 13.5px; font-weight: 800; line-height: 1.28; color: ${fg}; border-bottom: 1px solid ${pillBg}; padding-bottom: 5px; }
.list { flex: 1; display: flex; flex-direction: column; gap: 4.5px; font-size: 11px; line-height: 1.35; color: ${muted}; overflow: hidden; }
.it { display: flex; align-items: flex-start; gap: 6px; }
.it.done span:last-child { text-decoration: line-through; opacity: 0.72; }
.chk { width: 12px; height: 12px; min-width: 12px; margin-top: 1px; border-radius: 3px; border: 1.5px solid ${palette.border}; display: inline-flex; align-items: center; justify-content: center; font-size: 8.5px; font-weight: 900; }
.chk.ok { background: #10b981; border-color: #10b981; color: #fff; }
.dot { width: 5px; height: 5px; min-width: 5px; margin-top: 5px; border-radius: 99px; background: ${palette.border}; }
.num { font-weight: 700; color: ${palette.border}; font-size: 10.5px; }
.p { font-size: 11px; line-height: 1.38; color: ${muted}; }
.tags { display: flex; flex-wrap: wrap; gap: 4px; padding-top: 4px; border-top: 1px solid ${pillBg}; }
.tag { font-size: 9.5px; font-weight: 700; padding: 1.5px 6px; border-radius: 5px; background: ${pillBg}; color: ${fg}; }`,
  };
}

export function inferNotesBoardLayout(
  promptOrTitle: string,
  notes: Array<{ kind?: string; title?: string; body?: string }>,
): NotesBoardLayoutMode {
  const text = `${promptOrTitle} ${notes.map((n) => `${n.kind ?? ''} ${n.title ?? ''}`).join(' ')}`.toLowerCase();
  if (/\bswot\b|mocne strony|słabe strony|slabe strony|szanse|zagrożenia|zagrozenia|strengths|weaknesses/i.test(text)) {
    return 'swot';
  }
  if (/\bretro\b|retrospektyw|co poszło|what went well|to improve|do poprawy/i.test(text)) {
    return 'retro';
  }
  if (
    /\bkanban\b|sprint|backlog|roadmap|plan wdro|to-do|todo|zadania/i.test(text) ||
    (notes.length >= 4 &&
      notes.some((n) => n.kind === 'pomysl' || n.kind === 'idea' || n.kind === 'cel') &&
      notes.some((n) => n.kind === 'zadanie' || n.kind === 'task') &&
      notes.some((n) => n.kind === 'ryzyko' || n.kind === 'risk' || n.kind === 'wniosek' || n.kind === 'summary'))
  ) {
    return 'kanban';
  }
  return 'grid';
}

export interface BoardSectionSpec {
  id: string;
  title: string;
  strokeColor: string;
  backgroundColor: string;
  noteIndices: number[];
}

export function assignNotesToBoardSections(
  layoutMode: NotesBoardLayoutMode,
  notes: Array<{ kind?: string; title?: string; body?: string }>,
  mainTitle: string,
): BoardSectionSpec[] {
  if (layoutMode === 'swot') {
    const defs = [
      { id: 'swot_s', title: '💪 Mocne strony (Strengths)', strokeColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.06)', indices: [] as number[] },
      { id: 'swot_w', title: '⚡ Słabe strony (Weaknesses)', strokeColor: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.06)', indices: [] as number[] },
      { id: 'swot_o', title: '🚀 Szanse (Opportunities)', strokeColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.06)', indices: [] as number[] },
      { id: 'swot_t', title: '🛡 Zagrożenia (Threats)', strokeColor: '#e11d48', backgroundColor: 'rgba(225, 29, 72, 0.06)', indices: [] as number[] },
    ];
    notes.forEach((n, i) => {
      const titleLow = (n.title ?? '').toLowerCase();
      const hay = `${titleLow} ${n.body ?? ''}`.toLowerCase();
      if (/słab|slab|weak/.test(titleLow)) defs[1].indices.push(i);
      else if (/szans|opportun/.test(titleLow)) defs[2].indices.push(i);
      else if (/zagro|threat/.test(titleLow)) defs[3].indices.push(i);
      else if (/mocn|strength/.test(titleLow)) defs[0].indices.push(i);
      else if (/słab|slab|weak|brak|dług|dlug|limit/i.test(hay)) defs[1].indices.push(i);
      else if (/szans|opportun|wzrost|trend|ekspansj/i.test(hay)) defs[2].indices.push(i);
      else if (/zagro|threat|ryzyk|konkurenc|awari/i.test(hay) || n.kind === 'ryzyko' || n.kind === 'risk') defs[3].indices.push(i);
      else if (/mocn|strength|atut|przewag|szybk/i.test(hay) || n.kind === 'cel' || n.kind === 'summary') defs[0].indices.push(i);
      else defs[i % 4].indices.push(i);
    });
    return defs.filter((d) => d.indices.length > 0).map((d) => ({
      id: d.id,
      title: d.title,
      strokeColor: d.strokeColor,
      backgroundColor: d.backgroundColor,
      noteIndices: d.indices,
    }));
  }

  if (layoutMode === 'kanban' || layoutMode === 'retro') {
    const isRetro = layoutMode === 'retro';
    const cols = isRetro
      ? [
          { id: 'ret_well', title: '✨ Co zadziałało dobrze', strokeColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.06)', indices: [] as number[] },
          { id: 'ret_imp', title: '⚠ Wyzwania i ryzyka', strokeColor: '#f43f5e', backgroundColor: 'rgba(244, 63, 94, 0.06)', indices: [] as number[] },
          { id: 'ret_act', title: '✅ Kolejne kroki (Action)', strokeColor: '#6366f1', backgroundColor: 'rgba(99, 102, 241, 0.06)', indices: [] as number[] },
        ]
      : [
          { id: 'kan_idea', title: '💡 Pomysły & Cele', strokeColor: '#eab308', backgroundColor: 'rgba(234, 179, 8, 0.06)', indices: [] as number[] },
          { id: 'kan_task', title: '✅ Zadania (Checklist)', strokeColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.06)', indices: [] as number[] },
          { id: 'kan_risk', title: '📌 Wnioski & Ryzyka', strokeColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.06)', indices: [] as number[] },
        ];
    notes.forEach((n, i) => {
      const k = (n.kind ?? '').toLowerCase();
      if (isRetro) {
        if (k === 'ryzyko' || k === 'risk' || k === 'pytanie' || k === 'question') cols[1].indices.push(i);
        else if (k === 'zadanie' || k === 'task' || k === 'cel') cols[2].indices.push(i);
        else cols[0].indices.push(i);
      } else {
        if (k === 'zadanie' || k === 'task' || k === 'priorytet') cols[1].indices.push(i);
        else if (k === 'ryzyko' || k === 'risk' || k === 'wniosek' || k === 'summary' || k === 'pytanie' || k === 'question' || k === 'adr') cols[2].indices.push(i);
        else cols[0].indices.push(i);
      }
    });
    return cols.filter((c) => c.indices.length > 0).map((c) => ({
      id: c.id,
      title: c.title,
      strokeColor: c.strokeColor,
      backgroundColor: c.backgroundColor,
      noteIndices: c.indices,
    }));
  }

  return [
    {
      id: 'grid_all',
      title: mainTitle || 'Tablica Notatek AI',
      strokeColor: '#6965db',
      backgroundColor: 'rgba(105, 101, 219, 0.04)',
      noteIndices: notes.map((_, idx) => idx),
    },
  ];
}
