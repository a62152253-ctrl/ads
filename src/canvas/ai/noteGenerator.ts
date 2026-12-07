import type { BaseElement, ThemeMode } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { boundsCenter, getElementBounds } from '../geometry/Bounds';
import { buildConnectedArrow } from '../connectors/ArrowEngine';
import {
  createSmartElement,
  getAllSmartManifests,
  instantiateSmartTemplate,
} from '../smart/coreRegistry';
import type { ShapeManifest } from '../smart/types';
import type { PuterAiMessage } from './puterAiClient';
import { extractJsonBlock, repairAndParseJsonObject } from './jsonRepair';
import {
  assignNotesToBoardSections,
  buildRichNoteHtmlWidget,
  inferNotesBoardLayout,
  measureRichNoteSize,
  type NotesBoardLayoutMode,
} from './richNotesEngine';

export type AiAssistantMode = 'topic' | 'summarize' | 'brainstorm' | 'diagram';
export type AiNoteKind = 'idea' | 'task' | 'risk' | 'summary' | 'question';

export interface AiNoteItem {
  kind: AiNoteKind;
  title: string;
  body: string;
  priority?: 'P0' | 'P1' | 'P2';
  tags?: string[];
}

export interface AiNotesLayoutOptions {
  originX: number;
  originY: number;
  wrapInFrame: boolean;
  connectArrows: boolean;
  anchorElement?: BaseElement | null;
  layoutMode?: 'auto' | NotesBoardLayoutMode;
  asCustomHtmlCards?: boolean;
  theme?: ThemeMode;
}

const NOTE_PALETTE: Record<
  AiNoteKind,
  { bg: string; stroke: string; prefix: string }
> = {
  idea: { bg: '#fef08a', stroke: '#ca8a04', prefix: '💡 POMYSŁ' },
  task: { bg: '#bbf7d0', stroke: '#059669', prefix: '✅ ZADANIE' },
  risk: { bg: '#fecdd3', stroke: '#e11d48', prefix: '⚠ RYZYKO' },
  summary: { bg: '#bfdbfe', stroke: '#2563eb', prefix: '📌 WNIOSEK' },
  question: { bg: '#e9d5ff', stroke: '#7c3aed', prefix: '❓ PYTANIE' },
};

const VALID_NOTE_KINDS: AiNoteKind[] = [
  'idea',
  'task',
  'risk',
  'summary',
  'question',
];

function normalizeNoteKind(raw: unknown, fallbackIndex = 0): AiNoteKind {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s.includes('risk') || s.includes('warn') || s.includes('ryzy') || s.includes('alert')) {
    return 'risk';
  }
  if (s.includes('task') || s.includes('todo') || s.includes('zad') || s.includes('akcj')) {
    return 'task';
  }
  if (s.includes('sum') || s.includes('wnio') || s.includes('tldr') || s.includes('done')) {
    return 'summary';
  }
  if (s.includes('quest') || s.includes('pyt')) {
    return 'question';
  }
  if (s.includes('idea') || s.includes('pom')) {
    return 'idea';
  }
  return VALID_NOTE_KINDS[fallbackIndex % VALID_NOTE_KINDS.length];
}

function rankSmartManifestsForQuery(query: string, limit = 55): ShapeManifest[] {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
  const scored = getAllSmartManifests().map((m) => {
    let score = 0;
    const hay = `${m.id} ${m.title} ${m.description} ${m.tags.join(' ')}`.toLowerCase();
    for (const t of tokens) {
      if (m.id.includes(t)) score += 4;
      if (m.title.toLowerCase().includes(t)) score += 2.5;
      if (hay.includes(t)) score += 1;
    }
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.m);
}

export function buildAiPromptMessages(
  mode: AiAssistantMode,
  userPrompt: string,
  canvasSummary: string,
  noteCount = 6,
): PuterAiMessage[] {
  if (mode === 'diagram') {
    const allowedIds = rankSmartManifestsForQuery(userPrompt, 55)
      .map((m) => m.id)
      .join(', ');
    return [
      {
        role: 'system',
        content:
          'Jesteś architektem systemów. Odpowiadaj WYŁĄCZNIE poprawnym JSON-em bez komentarza przed ani po.\n' +
          'Format: {"title":"Nazwa","nodes":[{"id":"n1","shapeId":"...","title":"...","subtitle":"..."}],"edges":[{"from":"n1","to":"n2","label":"..."}]}.\n' +
          `Dostępne shapeId: ${allowedIds}. Używaj tylko podanych shapeId.`,
      },
      {
        role: 'user',
        content: `Zaprojektuj diagram dla opisu:\n${userPrompt.trim() || 'Aplikacja SaaS z API Gateway, bazą PostgreSQL i kolejką Redis'}\nMaksymalnie 7 węzłów.`,
      },
    ];
  }

  const modeInstruction =
    mode === 'summarize'
      ? `Przeanalizuj poniższą zawartość tablicy i stwórz ${noteCount} zwięzłych karteczek notatek (główny wniosek TL;DR, kluczowe zadania, ryzyka i pytania otwarte):\n${canvasSummary || userPrompt}`
      : mode === 'brainstorm'
        ? `Rozwiń wybrany temat/element w ${noteCount} powiązanych notatkach (argumenty ZA, ryzyka, pytania otwarte, konkretne kroki): "${userPrompt || canvasSummary}".`
        : `Zamień poniższy temat lub surowy tekst w ${noteCount} uporządkowanych, konkretnych karteczek notatek po polsku:\n"${userPrompt}".`;

  return [
    {
      role: 'system',
      content:
        'Tworzysz zwięzłe, praktyczne karteczki notatek na tablicę wizualną. Odpowiadaj WYŁĄCZNIE czystym JSON-em w formacie:\n' +
        '{"boardTitle":"Krótki tytuł grupy","notes":[{"kind":"idea|task|risk|summary|question","title":"Krótki nagłówek","priority":"P0|P1|P2","tags":["#mvp"],"body":"- [ ] Punkt 1\\n- [ ] Punkt 2"}]}\n' +
        'Używaj checklist (`- [ ] ...`) przy zadaniach i krótkich konkretów po polsku. Bez markdownowego wstępu poza opcjonalnym blokiem JSON.',
    },
    {
      role: 'user',
      content:
        canvasSummary && mode === 'topic'
          ? `${modeInstruction}\n\nDodatkowy kontekst tablicy:\n${canvasSummary}`
          : modeInstruction,
    },
  ];
}

export function buildNotesElements(
  boardTitle: string,
  notes: AiNoteItem[],
  options: AiNotesLayoutOptions,
): BaseElement[] {
  const cleanNotes = notes.slice(0, 12);
  if (cleanNotes.length === 0) return [];

  const anchor = options.anchorElement && !options.anchorElement.isDeleted
    ? options.anchorElement
    : null;
  const anchorBox = anchor ? getElementBounds(anchor) : null;
  const startX = anchorBox ? anchorBox.x + anchorBox.width + 96 : options.originX;
  const startY = anchorBox ? anchorBox.y : options.originY;

  const formattedItems = cleanNotes.map((note) => {
    const pal = NOTE_PALETTE[note.kind] ?? NOTE_PALETTE.idea;
    const prioSuffix = note.priority ? ` ${note.priority}` : '';
    const tagsSuffix =
      Array.isArray(note.tags) && note.tags.length > 0
        ? `\n${note.tags.slice(0, 3).map((t) => (t.startsWith('#') ? t : `#${t}`)).join(' ')}`
        : '';
    const text = `${pal.prefix}: ${note.title}${prioSuffix}\n${note.body.trim()}${tagsSuffix}`.trim();
    const htmlCard = options.asCustomHtmlCards
      ? buildRichNoteHtmlWidget(
          { kind: pal.prefix, title: note.title, body: note.body, priority: note.priority, tags: note.tags },
          options.theme ?? 'light',
        )
      : null;
    const measured = htmlCard ? htmlCard.size : measureRichNoteSize(text, 256);
    return { note, pal, text, htmlCard, measured };
  });

  const inferredMode: NotesBoardLayoutMode =
    options.layoutMode && options.layoutMode !== 'auto'
      ? options.layoutMode
      : !anchor && cleanNotes.length >= 4
        ? inferNotesBoardLayout(boardTitle, cleanNotes)
        : 'grid';

  const result: BaseElement[] = [];
  const createdNotes: BaseElement[] = [];

  if (inferredMode !== 'grid' && !anchor) {
    const sections = assignNotesToBoardSections(inferredMode, cleanNotes, boardTitle);
    const framePad = 24;
    const headerSpace = 40;
    const laneGap = 40;
    const noteGap = 20;

    if (inferredMode === 'swot' && sections.length >= 2) {
      const colWidths = [0, 0];
      const rowHeights = [0, 0];
      const sectionPlans = sections.slice(0, 4).map((sec, sIdx) => {
        const innerW = Math.max(268, ...sec.noteIndices.map((idx) => formattedItems[idx].measured.width));
        let innerH = 0;
        sec.noteIndices.forEach((idx, j) => {
          innerH += formattedItems[idx].measured.height + (j > 0 ? noteGap : 0);
        });
        const boxW = innerW + framePad * 2;
        const boxH = innerH + framePad + headerSpace;
        const col = sIdx % 2;
        const row = Math.floor(sIdx / 2);
        colWidths[col] = Math.max(colWidths[col], boxW);
        rowHeights[row] = Math.max(rowHeights[row], boxH);
        return { sec, col, row, innerW };
      });

      for (const sp of sectionPlans) {
        const fx = startX + (sp.col === 1 ? colWidths[0] + laneGap : 0);
        const fy = startY + (sp.row === 1 ? rowHeights[0] + laneGap : 0);
        const fw = colWidths[sp.col];
        const fh = rowHeights[sp.row];
        let frameEl: BaseElement | null = null;
        if (options.wrapInFrame) {
          frameEl = createElement({
            type: 'frame',
            x: fx,
            y: fy,
            width: fw,
            height: fh,
            name: sp.sec.title,
            strokeColor: sp.sec.strokeColor,
            backgroundColor: sp.sec.backgroundColor,
          });
          result.push(frameEl);
        }
        let cy = fy + headerSpace;
        for (const nIdx of sp.sec.noteIndices) {
          const item = formattedItems[nIdx];
          const nx = fx + framePad;
          const noteEl = item.htmlCard
            ? createElement({
                type: 'rectangle',
                x: nx,
                y: cy,
                width: sp.innerW,
                height: item.measured.height,
                backgroundColor: 'transparent',
                strokeColor: item.pal.stroke,
                roundness: true,
                text: item.note.title,
                frameId: frameEl?.id ?? null,
                customData: {
                  frontendCode: { enabled: true, html: item.htmlCard.html, css: item.htmlCard.css },
                },
              })
            : createElement({
                type: 'note',
                x: nx,
                y: cy,
                width: sp.innerW,
                height: item.measured.height,
                backgroundColor: item.pal.bg,
                strokeColor: item.pal.stroke,
                fillStyle: 'solid',
                fontFamily: 'helvetica',
                fontSize: 16,
                text: item.text,
                frameId: frameEl?.id ?? null,
              });
          createdNotes.push(noteEl);
          result.push(noteEl);
          cy += item.measured.height + noteGap;
        }
      }
      return result;
    }

    // Kanban / Retro multi-column vertical lanes
    let curFrameX = startX;
    for (const sec of sections) {
      const innerW = Math.max(268, ...sec.noteIndices.map((idx) => formattedItems[idx].measured.width));
      let innerH = 0;
      sec.noteIndices.forEach((idx, j) => {
        innerH += formattedItems[idx].measured.height + (j > 0 ? noteGap : 0);
      });
      const fw = innerW + framePad * 2;
      const fh = innerH + framePad + headerSpace;
      let frameEl: BaseElement | null = null;
      if (options.wrapInFrame) {
        frameEl = createElement({
          type: 'frame',
          x: curFrameX,
          y: startY,
          width: fw,
          height: fh,
          name: sec.title,
          strokeColor: sec.strokeColor,
          backgroundColor: sec.backgroundColor,
        });
        result.push(frameEl);
      }
      let cy = startY + headerSpace;
      for (const nIdx of sec.noteIndices) {
        const item = formattedItems[nIdx];
        const nx = curFrameX + framePad;
        const noteEl = item.htmlCard
          ? createElement({
              type: 'rectangle',
              x: nx,
              y: cy,
              width: innerW,
              height: item.measured.height,
              backgroundColor: 'transparent',
              strokeColor: item.pal.stroke,
              roundness: true,
              text: item.note.title,
              frameId: frameEl?.id ?? null,
              customData: {
                frontendCode: { enabled: true, html: item.htmlCard.html, css: item.htmlCard.css },
              },
            })
          : createElement({
              type: 'note',
              x: nx,
              y: cy,
              width: innerW,
              height: item.measured.height,
              backgroundColor: item.pal.bg,
              strokeColor: item.pal.stroke,
              fillStyle: 'solid',
              fontFamily: 'helvetica',
              fontSize: 16,
              text: item.text,
              frameId: frameEl?.id ?? null,
            });
        createdNotes.push(noteEl);
        result.push(noteEl);
        cy += item.measured.height + noteGap;
      }
      curFrameX += fw + laneGap;
    }
    return result;
  }

  // Measured balanced Grid layout with uniform column widths & equalized row heights
  const cols = cleanNotes.length <= 2 ? cleanNotes.length : cleanNotes.length === 4 ? 2 : 3;
  const gapX = 28;
  const gapY = 26;
  const pad = 28;
  const headerReserve = 42;
  const rows = Math.ceil(cleanNotes.length / cols);
  const colW = Math.max(256, ...formattedItems.map((it) => it.measured.width));
  const rowHeights: number[] = Array.from({ length: rows }, () => 182);
  formattedItems.forEach((it, idx) => {
    const r = Math.floor(idx / cols);
    rowHeights[r] = Math.max(rowHeights[r], it.measured.height);
  });

  const rowYOffsets: number[] = [];
  let accY = startY;
  for (let r = 0; r < rows; r++) {
    rowYOffsets.push(accY);
    accY += rowHeights[r] + gapY;
  }
  const gridW = cols * colW + (cols - 1) * gapX;
  const gridH = rowHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows - 1) * gapY;

  let frameEl: BaseElement | null = null;
  if (options.wrapInFrame) {
    frameEl = createElement({
      type: 'frame',
      x: startX - pad,
      y: startY - headerReserve,
      width: gridW + pad * 2,
      height: gridH + pad + headerReserve,
      name: boardTitle || 'Notatki AI',
      strokeColor: '#6965db',
      backgroundColor: 'rgba(105, 101, 219, 0.04)',
    });
    result.push(frameEl);
  }

  formattedItems.forEach((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (colW + gapX);
    const y = rowYOffsets[row];
    const noteEl = item.htmlCard
      ? createElement({
          type: 'rectangle',
          x,
          y,
          width: colW,
          height: rowHeights[row],
          backgroundColor: 'transparent',
          strokeColor: item.pal.stroke,
          roundness: true,
          text: item.note.title,
          frameId: frameEl?.id ?? null,
          customData: {
            frontendCode: { enabled: true, html: item.htmlCard.html, css: item.htmlCard.css },
          },
        })
      : createElement({
          type: 'note',
          x,
          y,
          width: colW,
          height: rowHeights[row],
          backgroundColor: item.pal.bg,
          strokeColor: item.pal.stroke,
          fillStyle: 'solid',
          fontFamily: 'helvetica',
          fontSize: 16,
          text: item.text,
          frameId: frameEl?.id ?? null,
        });
    createdNotes.push(noteEl);
    result.push(noteEl);
  });

  if (options.connectArrows && anchor && anchorBox) {
    const count = createdNotes.length;
    createdNotes.forEach((targetNote, idx) => {
      const tCenter = boundsCenter(getElementBounds(targetNote));
      const frac = count === 1 ? 0.5 : 0.22 + (idx / Math.max(1, count - 1)) * 0.56;
      const p0 = { x: anchorBox.x + anchorBox.width + 4, y: anchorBox.y + anchorBox.height * frac };
      const p1 = { x: targetNote.x - 4, y: tCenter.y };
      const midX = Math.round(p0.x + (p1.x - p0.x) * (0.4 + (idx % 3) * 0.12));
      const pts =
        Math.abs(p1.y - p0.y) <= 8
          ? [{ x: 0, y: 0 }, { x: p1.x - p0.x, y: p1.y - p0.y }]
          : [
              { x: 0, y: 0 },
              { x: midX - p0.x, y: 0 },
              { x: midX - p0.x, y: p1.y - p0.y },
              { x: p1.x - p0.x, y: p1.y - p0.y },
            ];
      result.push(
        createElement({
          type: 'arrow',
          x: p0.x,
          y: p0.y,
          width: p1.x - p0.x,
          height: p1.y - p0.y,
          points: pts,
          strokeColor: '#6965db',
          strokeStyle: 'dashed',
          endArrowhead: 'arrow',
          roundness: true,
          startBinding: { elementId: anchor.id, focus: (frac - 0.5) * 1.4, gap: 4 },
          endBinding: { elementId: targetNote.id, focus: 0, gap: 4 },
        }),
      );
    });
  } else if (options.connectArrows && createdNotes.length > 1) {
    for (let i = 0; i < createdNotes.length - 1; i++) {
      const a = createdNotes[i];
      const b = createdNotes[i + 1];
      if (Math.floor(i / cols) === Math.floor((i + 1) / cols)) {
        const p0 = { x: a.x + a.width + 4, y: a.y + a.height / 2 };
        const p1 = { x: b.x - 4, y: b.y + b.height / 2 };
        result.push(
          createElement({
            type: 'arrow',
            x: p0.x,
            y: p0.y,
            width: p1.x - p0.x,
            height: p1.y - p0.y,
            points: [
              { x: 0, y: 0 },
              { x: p1.x - p0.x, y: p1.y - p0.y },
            ],
            strokeColor: '#475569',
            endArrowhead: 'arrow',
            roundness: true,
            startBinding: { elementId: a.id, focus: 0, gap: 4 },
            endBinding: { elementId: b.id, focus: 0, gap: 4 },
          }),
        );
      }
    }
  }

  return result;
}

export function parseNotesFromAiText(
  rawText: string,
  fallbackTitle: string,
  options: AiNotesLayoutOptions,
): { boardTitle: string; notes: AiNoteItem[]; elements: BaseElement[] } {
  const parsed = extractJsonBlock(rawText);
  let boardTitle = fallbackTitle || 'Notatki AI';
  const notes: AiNoteItem[] = [];

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as { boardTitle?: unknown; title?: unknown; notes?: unknown[] };
    if (typeof rec.boardTitle === 'string' && rec.boardTitle.trim()) {
      boardTitle = rec.boardTitle.trim();
    } else if (typeof rec.title === 'string' && rec.title.trim()) {
      boardTitle = rec.title.trim();
    }
    if (Array.isArray(rec.notes)) {
      rec.notes.forEach((n, idx) => {
        if (!n || typeof n !== 'object') return;
        const item = n as Record<string, unknown>;
        const title = String(item.title ?? `Notatka #${idx + 1}`).trim();
        const body = String(item.body ?? item.content ?? item.text ?? '').trim();
        const prioRaw = typeof item.priority === 'string' ? item.priority.toUpperCase() : undefined;
        const priority = prioRaw === 'P0' || prioRaw === 'P1' || prioRaw === 'P2' ? prioRaw : undefined;
        const tags = Array.isArray(item.tags)
          ? item.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 3)
          : undefined;
        notes.push({
          kind: normalizeNoteKind(item.kind ?? item.type ?? item.category, idx),
          title,
          body: body || title,
          priority,
          tags,
        });
      });
    }
  } else if (Array.isArray(parsed)) {
    parsed.forEach((n, idx) => {
      if (typeof n === 'string') {
        notes.push({
          kind: VALID_NOTE_KINDS[idx % VALID_NOTE_KINDS.length],
          title: `Punkt #${idx + 1}`,
          body: n,
        });
      } else if (n && typeof n === 'object') {
        const item = n as Record<string, unknown>;
        notes.push({
          kind: normalizeNoteKind(item.kind ?? item.type, idx),
          title: String(item.title ?? `Punkt #${idx + 1}`),
          body: String(item.body ?? item.text ?? ''),
        });
      }
    });
  }

  // Fallback: parse plain bullet lines if model ignored JSON format
  if (notes.length === 0) {
    const bullets = rawText
      .split('\n')
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter((l) => l.length >= 4)
      .slice(0, 9);
    bullets.forEach((line, idx) => {
      const [firstPart, ...rest] = line.split(/[:–—-]\s+/);
      notes.push({
        kind: normalizeNoteKind(line, idx),
        title: rest.length > 0 ? firstPart.slice(0, 42) : `Notatka #${idx + 1}`,
        body: rest.length > 0 ? rest.join(': ') : line,
      });
    });
  }

  return {
    boardTitle,
    notes,
    elements: buildNotesElements(boardTitle, notes, options),
  };
}

export function generateLocalStructuredNotes(
  rawInput: string,
  mode: AiAssistantMode,
  canvasSummary: string,
  count: number,
  options: AiNotesLayoutOptions,
): { boardTitle: string; notes: AiNoteItem[]; elements: BaseElement[] } {
  const explicitLines = rawInput
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((l) => l.length > 2);

  const notes: AiNoteItem[] = [];
  const topic = rawInput.trim() || 'Temat tablicy';

  if (mode === 'summarize') {
    const contextLines = canvasSummary
      .split('\n')
      .map((l) => l.replace(/^-\s*/, '').trim())
      .filter(Boolean);
    notes.push({
      kind: 'summary',
      title: 'Główny wniosek (TL;DR)',
      priority: 'P0',
      tags: ['#podsumowanie'],
      body:
        contextLines.length > 0
          ? `- [x] Przeanalizowano ${contextLines.length} elementów\n- [ ] Klucz: ${contextLines.slice(0, 2).join('; ')}`
          : '- [ ] Pusta tablica — dodaj bloki lub notatki do streszczenia.',
    });
    notes.push({
      kind: 'task',
      title: 'Kolejne kroki wdrożenia',
      priority: 'P0',
      tags: ['#mvp', '#akcja'],
      body: '- [ ] Uporządkuj bloki i warstwy\n- [ ] Zweryfikuj powiązania strzałek\n- [ ] Nadaj priorytety zadań',
    });
    notes.push({
      kind: 'risk',
      title: 'Ryzyka i wąskie gardła',
      priority: 'P1',
      tags: ['#ryzyko', '#qa'],
      body: '- Sprawdź obsługę błędów i retry\n- Zweryfikuj limity Rate Limit i spójność nazw encji',
    });
    if (count >= 4) {
      notes.push({
        kind: 'question',
        title: 'Pytania otwarte do decyzji',
        tags: ['#decyzja'],
        body: '- Które moduły wymagają oddzielnych testów?\n- Czy wszystkie integracje mają fallback offline?',
      });
    }
  } else if (/\bswot\b/i.test(topic)) {
    notes.push(
      {
        kind: 'summary',
        title: 'Mocne strony (Strengths)',
        priority: 'P0',
        tags: ['#swot', '#atuty'],
        body: '- Szybki czas iteracji na wspólnym płótnie\n- Spójna wizualizacja architektury i kodu',
      },
      {
        kind: 'task',
        title: 'Słabe strony (Weaknesses)',
        priority: 'P1',
        tags: ['#swot', '#ulepszenia'],
        body: '- [ ] Ogranicz ręczne poprawki stylu\n- [ ] Ujednolić dokumentację API',
      },
      {
        kind: 'idea',
        title: 'Szanse (Opportunities)',
        tags: ['#swot', '#wzrost'],
        body: '- Automatyzacja generowania ekranów UI\n- Eksport do React/HTML z jednego miejsca',
      },
      {
        kind: 'risk',
        title: 'Zagrożenia (Threats)',
        priority: 'P0',
        tags: ['#swot', '#ryzyko'],
        body: '- Niespójność danych bez walidacji schematu\n- Limity wywołań zewnętrznych LLM',
      },
    );
  } else if (explicitLines.length >= 2) {
    explicitLines.slice(0, count).forEach((line, idx) => {
      const parts = line.split(/:\s+/);
      notes.push({
        kind: normalizeNoteKind(line, idx),
        title: parts.length > 1 ? parts[0].slice(0, 42) : `Punkt ${idx + 1}`,
        body: parts.length > 1 ? parts.slice(1).join(': ') : line,
      });
    });
  } else {
    const shortTopic = topic.slice(0, 48);
    const blueprint: AiNoteItem[] = [
      {
        kind: 'summary',
        title: `Cel: ${shortTopic}`,
        priority: 'P0',
        tags: ['#cel', '#mvp'],
        body: `- [ ] Zdefiniuj główny rezultat i metrykę sukcesu\n- [ ] Uzgodnij zakres pierwszej iteracji`,
      },
      {
        kind: 'idea',
        title: 'Kluczowe założenia UI & UX',
        tags: ['#produkt'],
        body: '- Które ekrany lub usługi są krytyczne na start?\n- Uprość główną ścieżkę użytkownika do 3 kroków',
      },
      {
        kind: 'task',
        title: 'Checklista realizacji',
        priority: 'P0',
        tags: ['#zadania', '#sprint'],
        body: '- [x] Zbierz wymagania domenowe\n- [ ] Rozpisz API i model bazy\n- [ ] Przetestuj ścieżki krytyczne',
      },
      {
        kind: 'risk',
        title: 'Potencjalne ryzyka techniczne',
        priority: 'P1',
        tags: ['#ryzyko', '#bezpieczeństwo'],
        body: '- Wąskie gardła zapytań i brak walidacji danych\n- Brak retry / timeoutów na połączeniach zewnętrznych',
      },
      {
        kind: 'question',
        title: 'Otwarte pytania',
        tags: ['#decyzja'],
        body: '- Jakie integracje zostawiamy na kolejny etap?\n- Jakie limity budżetu i latencji obowiązują?',
      },
      {
        kind: 'task',
        title: 'Walidacja i obserwowalność',
        tags: ['#qa', '#monitoring'],
        body: '- [ ] Dodaj testy E2E i alerty opóźnień\n- [ ] Przygotuj checklistę przed wdrożeniem',
      },
    ];
    notes.push(...blueprint.slice(0, Math.max(3, count)));
  }

  const title =
    mode === 'summarize'
      ? 'Podsumowanie tablicy'
      : mode === 'brainstorm'
        ? `Burza mózgów: ${topic.slice(0, 32)}`
        : `Notatki: ${topic.slice(0, 34)}`;

  return {
    boardTitle: title,
    notes,
    elements: buildNotesElements(title, notes, options),
  };
}

export function parseSmartDiagramFromAiText(
  rawText: string,
  centerX: number,
  centerY: number,
): BaseElement[] {
  const parsed = extractJsonBlock(rawText) ?? repairAndParseJsonObject(rawText);
  const validShapeIds = new Set(getAllSmartManifests().map((m) => m.id));

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as {
      title?: unknown;
      nodes?: Array<{ id?: unknown; shapeId?: unknown; title?: unknown; subtitle?: unknown }>;
      edges?: Array<{ from?: unknown; to?: unknown; label?: unknown }>;
    };
    if (Array.isArray(rec.nodes) && rec.nodes.length > 0) {
      const cols = Math.min(3, rec.nodes.length);
      const specNodes = rec.nodes.slice(0, 9).map((n, idx) => {
        const rawShape = String(n.shapeId ?? 'flow.process');
        const shapeId = validShapeIds.has(rawShape) ? rawShape : 'flow.process';
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        return {
          ref: String(n.id ?? `n${idx + 1}`),
          shapeId,
          x: col * 270,
          y: row * 155,
          props: {
            title: String(n.title ?? `Węzeł ${idx + 1}`),
            ...(n.subtitle ? { subtitle: String(n.subtitle) } : {}),
          },
        };
      });
      const edges = Array.isArray(rec.edges)
        ? rec.edges
          .filter((e) => e && e.from && e.to)
          .map((e) => ({
            from: String(e.from),
            to: String(e.to),
            label: e.label ? String(e.label) : undefined,
          }))
        : [];
      return instantiateSmartTemplate(
        {
          id: 'ai_generated',
          title: String(rec.title ?? 'Diagram AI'),
          description: 'Wygenerowano przez Puter AI',
          category: 'architecture',
          tags: ['ai'],
          nodes: specNodes,
          edges,
        },
        centerX,
        centerY,
      );
    }
  }

  return [
    createSmartElement('ann.sticky_note', centerX - 100, centerY - 70, {
      props: { title: 'Odpowiedź AI', subtitle: rawText.slice(0, 220) },
    }),
  ];
}

export interface AiChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  modelLabel?: string;
  createdCount?: number;
  createdSummary?: string;
  toolsUsed?: string[];
  pipelineMetrics?: {
    runId: string;
    overallScore: number;
    visualScore: number;
    structuralScore: number;
    durationMs: number;
    stagesCompleted: number;
    singleUndoStep: boolean;
  };
}

export function buildConversationalAiMessages(
  history: AiChatTurn[],
  userMessage: string,
  canvasSummary: string,
  includeCanvasContext: boolean,
  autoCreateNotes: boolean,
  extraAgentContext?: {
    spatialContext?: string;
    catalogSummary?: string;
    toolsEnabled?: boolean;
  },
): PuterAiMessage[] {
  const sampleIds = rankSmartManifestsForQuery(`${userMessage} ${canvasSummary}`, 48)
    .map((m) => m.id)
    .join(', ');

  const toolsEnabled = extraAgentContext?.toolsEnabled ?? false;

  const systemPrompt = toolsEnabled
    ? 'Jesteś zaawansowanym agentem tablicy wizualnej ExcaliCanvas z pełnym dostępem do wszystkich 41 narzędzi płótna ORAZ bezpośrednią edycją istniejących elementów na tablicy. Rozmawiaj konkretnie i zwięźle po polsku.\n' +
    'ZASADY UMIESZCZANIA I EDYCJI NA TABLICY:\n' +
    '- MASZ PEŁNY DOSTĘP DO EDYCJI ELEMENTÓW TABLICY: gdy użytkownik prosi o zmianę tekstu, koloru, rozmiaru, pozycji, stylu, kodu HTML+CSS, kształtu lub usunięcie istniejących elementów (zaznaczonych lub nie), NIE odmawiaj edycji i NIE mów że nie masz dostępu — ZAWSZE edytuj istniejące elementy bezpośrednio przez `update_elements` (podając dokładne ID, `"selected"` albo `"all"`), `set_element_frontend_code`, `morph_element`, `style_bucket_and_painter`, `arrange_elements` lub `delete_elements`!\n' +
    '- Zawsze analizuj dostarczony głęboki kontekst sceny (współrzędne, połączenia, ramki, kolizje, aktywne narzędzie, wolne kotwice) i dokładne ID elementów.\n' +
    '- Pełna lista narzędzi do dyspozycji:\n' +
    '  * `draw_svg_illustration` — GŁÓWNE narzędzie do rysowania zwierząt (np. kot, pies), postaci, domków, krajobrazów, obiektów i tła: zamienia `<svg viewBox="0 0 260 260">...</svg>` (z obsługą `<linearGradient>`, `<radialGradient>`, `<filter><feDropShadow>`, cieni kontaktowych i półprzezroczystego cieniowania 3D!) w edytowalne warstwy. Dla tła za istniejącymi elementami używaj `layerPlacement: "back"` (np. `viewBox="0 0 600 400"`, `width: 720, height: 460`). NIGDY nie rysuj obiektu jako chmurki z napisem w środku!\n' +
    '  * `create_shape` — wszystkie kształty (`rectangle`, `diamond`, `ellipse`, `triangle`, `polygon`, `star`, `arc`, `callout`, `custom` z `heart|cloud|bolt|shield|hexagon|database|gear`, `note`, `text`, `image`, `embeddable` z `url`, `step` z przypięciem do `targetId`, `tape` Spoiler, `redact` Cenzura `solid|blur|pixelate`, `frame`),\n' +
    '  * `draw_freehand_or_bezier` — pędzle (`type: "freedraw|pencil|pen|brush|marker|calligraphy|spray|bezier"`), także jako adnotacja wokół `annotateTargetId` (`circle|underline|strike|bracket_right`),\n' +
    '  * `style_bucket_and_painter` — Wiadro (`fill`), Malarz + Pipeta (`copy_style`, `sample_palette`),\n' +
    '  * `knife_split_element` — Nożyczki (cięcie kształtów, wielokątów, linii i krzywych),\n' +
    '  * `eraser_tool` — Gumka (wymazywanie po ID, obszarze lub filtrze typów),\n' +
    '  * `measure_distance` — Miarka (pomiar dystansu, kąta i kolizji + opcjonalna adnotacja wymiaru),\n' +
    '  * `boolean_or_transform` — operacje logiczne (`boolean_union|boolean_subtract|boolean_intersect`), obrót `rotate`, odbicie `flip_horizontal|flip_vertical`, kadrowanie `set_crop_shape`, przełączanie Spoilera/Cenzury `toggle_reveal`,\n' +
    '  * `figma_design_ops` — funkcje 1:1 Figma: Auto-Layout na ramkach (`set_auto_layout`, `wrap_auto_layout`), responsywne `set_constraints` i `resize_frame_with_constraints`, komponenty `create_component`/`instantiate_component`/`sync_components`, maski `set_mask`, efekty/gradienty/cienie/cornerRadius/blendMode (`apply_effects`), klikalne linki prototypu (`set_prototype_link`) oraz inspekcja CSS/SVG (`inspect_dev_code`),\n' +
    '  * `create_smart_block`, `insert_smart_template`, `create_sticky_notes`, `connect_elements`, `update_elements`, `morph_element`, `delete_elements`, `set_element_frontend_code`, `arrange_elements`, `auto_layout_elements`, `apply_design_theme`, `convert_notes_to_diagram`, `import_mermaid`, `import_chart`, `find_free_space`, `get_canvas_state`, `list_smart_blocks`,\n' +
    '  * `control_viewport` — przełączanie dowolnego z 41 narzędzi (`activeTool`), zaznaczanie filtrem/lassem (`selectByFilter`), kamera/zoom i motyw.\n' +
    '  * Narzędzia Workspace & IDE (dostępne zawsze gdy użytkownik prosi o plik kodu, notatkę, bazę, Keep lub projekt — NIE ma ich jako zbędnych przycisków w UI, są w rękach AI!):\n' +
    '    - `workspace_list_objects` / `workspace_read_object` — przeglądanie i odczyt istniejących plików IDE, notatek, baz danych, kart Keep i projektów w bazie SQLite/workspace.\n' +
    '    - `workspace_create_ide_file` / `workspace_edit_ide_file` — tworzenie i edycja plików kodu IDE (React/TSX/CSS/HTML/TS/SQL) oraz automatyczne wstawienie na Canvas klikalnego linku `workspace://ide/<id>`.\n' +
    '    - `workspace_create_note` / `workspace_edit_note`, `workspace_create_database` / `workspace_edit_database`, `workspace_create_keep` / `workspace_edit_keep`, `workspace_create_project` / `workspace_edit_project` — tworzenie I bezpośrednia edycja trwałych obiektów Workspace oraz ich kart-linków `workspace://<kind>/<id>` na Canvas.\n' +
    '    - `workspace_attach_link_to_canvas` — podpięcie istniejącego obiektu Workspace jako klikalnej karty na Canvas.\n' +
    '- Gdy użytkownik prosi o dodanie/stworzenie pliku, skryptu, komponentu, notatki, bazy danych, Keep lub projektu (zamiast tylko szkicu na tablicy), ZAWSZE użyj odpowiedniego narzędzia `workspace_*`, aby utworzyć prawdziwy obiekt w Workspace i przypiąć jego link na Canvas.\n' +
    '- Nie nakładaj niezamierzenie nowych kart na zajęte obszary (chyba że nakładasz zakreślacz, krok, spoiler lub cenzurę na cel) — używaj `placement` lub obliczonych współrzędnych.\n' +
    '- ZASADA TWORZENIA OD 0 W CODE EDIT: Gotowe Smart Bloki (`list_smart_blocks`) nie pokrywają wszystkiego. Jeśli coś NIE PASUJE dokładnie do gotowca (np. ekran rejestracji vs `ui.login_form` mający na sztywno „Zaloguj się”, reset hasła, checkout, ustawienia, własny formularz lub niestandardowy panel UI), NIE wciskaj błędnego gotowca! Utwórz własny element od 0 przez `create_shape(type:"rectangle", width:292, height:280, text:"...", html:"<div class=\\"root\\">...</div>", css:"...", saveAsCustomBlock:"Nazwa")` albo wejdź w Code Edit istniejącego elementu przez `set_element_frontend_code(...)` — użytkownik od razu otrzyma spersonalizowany custom element edytowalny w Code Edit!\n' +
    '- Przy tworzeniu kilku połączonych bloków nadawaj im krótkie aliasy `ref`, a następnie łącz przez `connect_elements(fromId, toId)`.\n' +
    '- Jeśli model nie ma aktywnego natywnego tool-callingu, możesz w razie potrzeby na końcu zwrócić blok ```json {"tool_calls":[{"name":"...","args":{...}}]} ```.\n' +
    '- Jeśli użytkownik tylko pyta o tablicę lub dyskutuje bez polecenia edycji, odpowiadaj samym tekstem.'
    : 'Jesteś inteligentnym asystentem na tablicy wizualnej ExcaliCanvas. Rozmawiaj naturalnie, zwięźle i konkretnie po polsku.\n' +
    'Pomagasz w burzy mózgów, architekturze systemów, bazach danych, UI/UX i tworzeniu notatek.\n' +
    (autoCreateNotes
      ? 'Jeśli użytkownik prosi o utworzenie/streszczenie/rozpisanie notatek, planu lub diagramu na tablicy, napisz najpierw krótką odpowiedź dla użytkownika, a NA KOŃCU dodaj blok ```json ... ``` w jednym z dwóch formatów:\n' +
      '1) Notatki: ```json\n{"action":"notes","boardTitle":"Tytuł","notes":[{"kind":"idea|task|risk|summary|question","title":"Nagłówek","body":"Treść"}]}\n```\n' +
      `2) Diagram Smart: \`\`\`json\n{"action":"diagram","title":"Tytuł","nodes":[{"id":"n1","shapeId":"...","title":"...","subtitle":"..."}],"edges":[{"from":"n1","to":"n2","label":"..."}]}\n\`\`\`\n(shapeId wybieraj z: ${sampleIds}).\n` +
      'Jeśli użytkownik tylko o coś pyta lub dyskutuje, odpowiadaj samym tekstem bez JSON-a.'
      : 'Odpowiadaj naturalnie w rozmowie.');

  const messages: PuterAiMessage[] = [{ role: 'system', content: systemPrompt }];

  if (toolsEnabled && extraAgentContext?.catalogSummary) {
    messages.push({
      role: 'system',
      content: `Katalog dostępnych bloków i szablonów:\n${extraAgentContext.catalogSummary}`,
    });
  }

  const contextBlock =
    extraAgentContext?.spatialContext && extraAgentContext.spatialContext.trim()
      ? extraAgentContext.spatialContext
      : canvasSummary;

  if (includeCanvasContext && contextBlock.trim()) {
    messages.push({
      role: 'system',
      content: `Aktualna zawartość i geometria tablicy użytkownika:\n${contextBlock}`,
    });
  }

  for (const turn of history.slice(-10)) {
    messages.push({ role: turn.role, content: turn.text });
  }

  messages.push({ role: 'user', content: userMessage });
  return messages;
}

export function parseConversationalAiReply(
  rawReply: string,
  layoutOptions: AiNotesLayoutOptions,
  centerX: number,
  centerY: number,
): {
  chatText: string;
  createdElements: BaseElement[];
  createdSummary?: string;
} {
  const cleanText = rawReply
    .replace(/```(?:json)?\s*[\s\S]*?```/gi, '')
    .trim();
  const parsed = extractJsonBlock(rawReply);

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rec = parsed as {
      action?: unknown;
      boardTitle?: unknown;
      title?: unknown;
      notes?: unknown[];
      nodes?: unknown[];
    };

    if (Array.isArray(rec.notes) && rec.notes.length > 0) {
      const notesRes = parseNotesFromAiText(
        rawReply,
        String(rec.boardTitle ?? rec.title ?? 'Notatki AI'),
        layoutOptions,
      );
      if (notesRes.elements.length > 0) {
        return {
          chatText:
            cleanText ||
            `Utworzyłem ${notesRes.notes.length} kolorowych notatek („${notesRes.boardTitle}”) na płótnie.`,
          createdElements: notesRes.elements,
          createdSummary: `Dodano ${notesRes.notes.length} notatek (${notesRes.boardTitle})`,
        };
      }
    }

    if (Array.isArray(rec.nodes) && rec.nodes.length > 0) {
      const diagramEls = parseSmartDiagramFromAiText(rawReply, centerX, centerY);
      return {
        chatText:
          cleanText ||
          `Utworzyłem diagram (${diagramEls.length} elementów) na płótnie.`,
        createdElements: diagramEls,
        createdSummary: `Dodano diagram (${diagramEls.length} el.)`,
      };
    }
  }

  return {
    chatText: cleanText || rawReply.trim(),
    createdElements: [],
  };
}

export function createQuickNoteFromChatText(
  text: string,
  x: number,
  y: number,
  kind: AiNoteKind = 'summary',
): BaseElement {
  const pal = NOTE_PALETTE[kind] ?? NOTE_PALETTE.summary;
  const trimmed = text.trim().slice(0, 360);
  const firstBreak = trimmed.indexOf('\n');
  const titleLine =
    firstBreak > 0 && firstBreak <= 52
      ? trimmed.slice(0, firstBreak).trim()
      : 'Notatka z rozmowy AI';
  const bodyPart =
    firstBreak > 0 && firstBreak <= 52 ? trimmed.slice(firstBreak + 1).trim() : trimmed;
  const fullText = `${pal.prefix}: ${titleLine}\n${bodyPart}`.trim();
  const size = measureRichNoteSize(fullText, 260);
  return createElement({
    type: 'note',
    x,
    y,
    width: size.width,
    height: size.height,
    backgroundColor: pal.bg,
    strokeColor: pal.stroke,
    fillStyle: 'solid',
    fontFamily: 'helvetica',
    fontSize: 16,
    text: fullText,
  });
}

export function generateLocalChatReply(
  userMessage: string,
  canvasSummary: string,
  layoutOptions: AiNotesLayoutOptions,
): {
  chatText: string;
  createdElements: BaseElement[];
  createdSummary?: string;
} {
  const lower = userMessage.toLowerCase();
  const wantsNotes =
    /notatk|karteczk|wypisz|rozpisz|podsumuj|streść|plan|checklist|zadani|burza|rozwiń|pomysł/i.test(
      lower,
    );

  if (wantsNotes) {
    const mode: AiAssistantMode = /podsumuj|streść/i.test(lower)
      ? 'summarize'
      : /rozwiń|burza/i.test(lower)
        ? 'brainstorm'
        : 'topic';
    const local = generateLocalStructuredNotes(
      userMessage,
      mode,
      canvasSummary,
      4,
      layoutOptions,
    );
    return {
      chatText: `Przygotowałem lokalnie ${local.notes.length} notatek („${local.boardTitle}”) i wrzuciłem je na tablicę. Możesz połączyć Puter AI u góry, żeby prowadzić pełną rozmowę z LLM.`,
      createdElements: local.elements,
      createdSummary: `Dodano ${local.notes.length} notatek (tryb lokalny)`,
    };
  }

  const linesCount = canvasSummary
    ? canvasSummary.split('\n').filter(Boolean).length
    : 0;

  if (/architekt|system|diagram|baza|erd|flow|schemat|mikroserwis|api|rag|ai|kubernetes|kafka/i.test(lower)) {
    const suggestedNodes = /erd|baza|sql|tabel/i.test(lower)
      ? [
        { ref: 'n1', shapeId: 'arch.relational_db', title: 'users', x: layoutOptions.originX - 260, y: layoutOptions.originY - 80 },
        { ref: 'n2', shapeId: 'arch.relational_db', title: 'workspaces', x: layoutOptions.originX + 40, y: layoutOptions.originY - 80 },
        { ref: 'n3', shapeId: 'arch.relational_db', title: 'documents', x: layoutOptions.originX + 340, y: layoutOptions.originY - 80 },
      ]
      : /rag|ai|llm|mcp|agent/i.test(lower)
        ? [
          { ref: 'n1', shapeId: 'ui.ai_chat', title: 'AI Workspace', x: layoutOptions.originX - 320, y: layoutOptions.originY - 50 },
          { ref: 'n2', shapeId: 'ai.guardrails', title: 'Guardrails', x: layoutOptions.originX - 40, y: layoutOptions.originY - 50 },
          { ref: 'n3', shapeId: 'ai.orchestrator', title: 'LLM Orchestrator', x: layoutOptions.originX + 240, y: layoutOptions.originY - 110 },
          { ref: 'n4', shapeId: 'ai.bm25_hybrid', title: 'Hybrid Vector RAG', x: layoutOptions.originX + 240, y: layoutOptions.originY + 30 },
        ]
        : [
          { ref: 'n1', shapeId: 'arch.cdn', title: 'Edge & CDN', x: layoutOptions.originX - 320, y: layoutOptions.originY - 50 },
          { ref: 'n2', shapeId: 'arch.api_gateway', title: 'API Gateway', x: layoutOptions.originX - 40, y: layoutOptions.originY - 50 },
          { ref: 'n3', shapeId: 'arch.microservice', title: 'Core Service', x: layoutOptions.originX + 240, y: layoutOptions.originY - 110 },
          { ref: 'n4', shapeId: 'arch.relational_db', title: 'Primary DB', x: layoutOptions.originX + 240, y: layoutOptions.originY + 30 },
        ];
    const smartNodes = suggestedNodes.map((n) =>
      createSmartElement(n.shapeId, n.x, n.y, { props: { title: n.title } }),
    );
    const edges = smartNodes.slice(0, -1).map((src, i) =>
      buildConnectedArrow(src, smartNodes[i + 1], { label: i === 0 ? 'HTTPS' : 'Data' }),
    );
    const createdAll = [...smartNodes, ...edges];
    return {
      chatText: `Wygenerowałem lokalny szkic architektury (${smartNodes.length} bloków Smart + ${edges.length} połączeń) dla zapytania „${userMessage.slice(0, 60)}”. Możesz użyć 16-etapowego agenta autonomicznego, aby otrzymać pełną kompozycję z walidacją offscreen.`,
      createdElements: createdAll,
      createdSummary: `Dodano ${smartNodes.length} bloków Smart`,
    };
  }


  if (/architekt|system|diagram|baza|erd|flow|schemat|mikroserwis|api|rag|ai|kubernetes|kafka/i.test(lower)) {
    const suggestedNodes = /erd|baza|sql|tabel/i.test(lower)
      ? [
        { ref: 'n1', shapeId: 'erd.table', title: 'users', x: layoutOptions.originX - 260, y: layoutOptions.originY - 80 },
        { ref: 'n2', shapeId: 'erd.table', title: 'workspaces', x: layoutOptions.originX + 40, y: layoutOptions.originY - 80 },
        { ref: 'n3', shapeId: 'erd.table', title: 'documents', x: layoutOptions.originX + 340, y: layoutOptions.originY - 80 },
      ]
      : [
        { ref: 'n1', shapeId: 'arch.cdn', title: 'Edge & CDN', x: layoutOptions.originX - 320, y: layoutOptions.originY - 50 },
        { ref: 'n2', shapeId: 'arch.api_gateway', title: 'API Gateway', x: layoutOptions.originX - 40, y: layoutOptions.originY - 50 },
        { ref: 'n3', shapeId: 'arch.microservice', title: 'Core Service', x: layoutOptions.originX + 240, y: layoutOptions.originY - 110 },
        { ref: 'n4', shapeId: 'arch.relational_db', title: 'Primary DB', x: layoutOptions.originX + 240, y: layoutOptions.originY + 30 },
      ];
    const smartNodes = suggestedNodes.map((n) =>
      createSmartElement(n.shapeId, n.x, n.y, { props: { title: n.title } }),
    );
    return {
      chatText: `Wygenerowałem lokalny szkic architektury (${smartNodes.length} bloków Smart) dla zapytania „${userMessage.slice(0, 60)}”. Możesz użyć 16-etapowego agenta autonomicznego, aby otrzymać pełną kompozycję z walidacją offscreen.`,
      createdElements: smartNodes,
      createdSummary: `Dodano ${smartNodes.length} bloków Smart`,
    };
  }

  return {
    chatText:
      linesCount > 0
        ? `Widzę na tablicy ${linesCount} opisanych elementów. Możesz napisać np. „podsumuj tablicę jako notatki”, „zaprojektuj architekturę RAG z bazą wektorową”, albo połączyć Puter AI u góry.`
        : `Tablica jest jeszcze pusta. Napisz dowolny temat (np. „architektura płatności Fintech”, „schemat ERD SaaS” albo „stwórz notatki wdrożenia API”), a uruchomię 16-etapowy pipeline na niewidocznej tablicy roboczej.`,
    createdElements: [],
  };
}

export function clusterNotesIntoGroupFrames(
  notes: BaseElement[],
  clusterTitlePrefix = 'Grupa',
): BaseElement[] {
  const activeNotes = notes.filter((n) => !n.isDeleted && n.type === 'note');
  if (activeNotes.length === 0) return [];
  const buckets = new Map<string, BaseElement[]>();
  for (const note of activeNotes) {
    const colorKey = note.backgroundColor || '#fef08a';
    const arr = buckets.get(colorKey) ?? [];
    arr.push(note);
    buckets.set(colorKey, arr);
  }
  const frames: BaseElement[] = [];
  let idx = 1;
  for (const [, group] of buckets.entries()) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const item of group) {
      const b = getElementBounds(item);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }
    const pad = 28;
    const frame = createElement({
      type: 'frame',
      x: Math.round(minX - pad),
      y: Math.round(minY - 46),
      width: Math.round(maxX - minX + pad * 2),
      height: Math.round(maxY - minY + pad + 46),
      name: `${clusterTitlePrefix} ${idx++}`,
      strokeColor: group[0].strokeColor || '#6965db',
      backgroundColor: 'rgba(105, 101, 219, 0.04)',
    });
    frames.push(frame);
  }
  return frames;
}
