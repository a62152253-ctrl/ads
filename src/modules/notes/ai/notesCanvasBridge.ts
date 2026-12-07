import type { BaseElement } from '../../../canvas/core/types';
import { createElement } from '../../../canvas/elements/ElementFactory';
import { importMermaidToElements } from '../../../canvas/connectors/MermaidImporter';
import { parseRichNoteVisual } from '../../../canvas/ai/richNotesEngine';
import { makeLocalId, type NoteBlock, type NoteDocumentData } from '../../../core/objects/WorkspaceObjects';
import { createNoteBlock } from '../blocks/noteBlockTypes';

/**
 * Converts a structured Notes Engine document (25 block types) into visual Canvas elements,
 * preserving Kanban columns, SWOT 2x2 matrices, Mermaid diagrams, checklists, and ADR cards
 * via the existing Rich Notes & Mermaid engines.
 */
export function convertNoteDocumentToCanvasElements(
  title: string,
  noteData: NoteDocumentData,
  options?: { originX?: number; originY?: number },
): BaseElement[] {
  const originX = options?.originX ?? 100;
  const originY = options?.originY ?? 100;
  const blocks = noteData?.blocks ?? [];
  const out: BaseElement[] = [];

  const titleFrame = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: 960,
    height: 180,
    name: `📝 ${title}`,
    text: `📝 ${title}`,
    strokeColor: '#6366f1',
  });
  out.push(titleFrame);

  let cursorX = originX + 30;
  let cursorY = originY + 56;
  let maxRowBottom = cursorY;

  const advanceSlot = (w: number, h: number) => {
    const pos = { x: cursorX, y: cursorY };
    maxRowBottom = Math.max(maxRowBottom, cursorY + h);
    cursorX += w + 28;
    if (cursorX > originX + 860) {
      cursorX = originX + 30;
      cursorY = maxRowBottom + 28;
    }
    return pos;
  };

  for (const blk of blocks) {
    if (blk.type === 'divider') continue;

    if (blk.type === 'swot' && blk.data) {
      cursorX = originX + 30;
      cursorY = Math.max(cursorY, maxRowBottom + 24);
      const quadrants: Array<{ title: string; key: string; bg: string; stroke: string; dx: number; dy: number }> = [
        { title: '💪 Mocne strony', key: 'strengths', bg: '#bbf7d0', stroke: '#059669', dx: 0, dy: 0 },
        { title: '⚠ Słabe strony', key: 'weaknesses', bg: '#fecdd3', stroke: '#e11d48', dx: 450, dy: 0 },
        { title: '🚀 Szanse', key: 'opportunities', bg: '#bfdbfe', stroke: '#2563eb', dx: 0, dy: 240 },
        { title: '🔥 Zagrożenia', key: 'threats', bg: '#fed7aa', stroke: '#ea580c', dx: 450, dy: 240 },
      ];
      for (const q of quadrants) {
        const items = Array.isArray(blk.data[q.key]) ? (blk.data[q.key] as string[]) : [];
        const qFrame = createElement({
          type: 'frame',
          x: originX + 30 + q.dx,
          y: cursorY + q.dy,
          width: 420,
          height: 210,
          name: q.title,
          text: q.title,
          strokeColor: q.stroke,
        });
        const note = createElement({
          type: 'note',
          x: qFrame.x + 20,
          y: qFrame.y + 44,
          width: 380,
          height: 146,
          backgroundColor: q.bg,
          strokeColor: q.stroke,
          frameId: qFrame.id,
          text: `${q.title}\n${items.map((it) => `• ${it}`).join('\n')}`,
        });
        out.push(qFrame, note);
      }
      cursorY += 480;
      maxRowBottom = cursorY;
      continue;
    }

    if (blk.type === 'kanban' && Array.isArray(blk.data?.columns)) {
      cursorX = originX + 30;
      cursorY = Math.max(cursorY, maxRowBottom + 24);
      const cols = blk.data.columns as Array<{ id: string; title: string; cards: string[] }>;
      cols.forEach((col, ci) => {
        const colFrame = createElement({
          type: 'frame',
          x: originX + 30 + ci * 290,
          y: cursorY,
          width: 270,
          height: Math.max(220, 80 + col.cards.length * 100),
          name: col.title,
          text: col.title,
          strokeColor: '#4f46e5',
        });
        out.push(colFrame);
        col.cards.forEach((card, cardIdx) => {
          out.push(
            createElement({
              type: 'note',
              x: colFrame.x + 18,
              y: colFrame.y + 48 + cardIdx * 96,
              width: 234,
              height: 82,
              frameId: colFrame.id,
              backgroundColor: '#fef08a',
              strokeColor: '#ca8a04',
              text: `✅ ZADANIE: ${card}`,
            }),
          );
        });
      });
      cursorY += 320;
      maxRowBottom = cursorY;
      continue;
    }

    if (blk.type === 'mermaid' && blk.content.trim()) {
      cursorX = originX + 30;
      cursorY = Math.max(cursorY, maxRowBottom + 24);
      try {
        const mmd = importMermaidToElements(blk.content, cursorX, cursorY);
        if (mmd.elements.length > 0) {
          out.push(...mmd.elements);
          const maxB = Math.max(...mmd.elements.map((e) => e.y + e.height));
          cursorY = maxB + 32;
          maxRowBottom = cursorY;
          continue;
        }
      } catch {
        // Fallback to note block
      }
    }

    let noteText = blk.content;
    let bg = '#fef08a';
    let stroke = '#ca8a04';

    if (blk.type === 'todo_list' && Array.isArray(blk.data?.items)) {
      const items = blk.data.items as Array<{ text: string; done: boolean }>;
      noteText = `✅ ZADANIE: ${blk.content}\n` + items.map((i) => `- [${i.done ? 'x' : ' '}] ${i.text}`).join('\n');
      bg = '#bbf7d0';
      stroke = '#059669';
    } else if (blk.type === 'decision_adr') {
      const d = blk.data ?? {};
      noteText = `📋 ADR: ${blk.content}\n• Kontekst: ${String(d.context ?? '')}\n• Decyzja: ${String(d.decision ?? '')}`;
      bg = '#e0e7ff';
      stroke = '#4f46e5';
    } else if (blk.type === 'callout') {
      const tone = blk.config?.tone ?? 'info';
      const prefix = tone === 'danger' ? '⚠ RYZYKO' : tone === 'success' ? '✅ ZADANIE' : '💡 POMYSŁ';
      noteText = `${prefix}: ${blk.content}`;
      bg = tone === 'danger' ? '#fecdd3' : tone === 'success' ? '#bbf7d0' : '#bfdbfe';
      stroke = tone === 'danger' ? '#e11d48' : tone === 'success' ? '#059669' : '#2563eb';
    } else if (blk.type === 'metric_kpi') {
      noteText = `🎯 CEL: ${blk.content}\n${String(blk.data?.value ?? '0')}${blk.config?.metricUnit ?? ''} (cel: ${String(blk.data?.target ?? '-')})`;
      bg = '#fed7aa';
      stroke = '#ea580c';
    }

    const pos = advanceSlot(250, 165);
    out.push(
      createElement({
        type: 'note',
        x: pos.x,
        y: pos.y,
        width: 250,
        height: 165,
        backgroundColor: bg,
        strokeColor: stroke,
        text: noteText,
      }),
    );
  }

  // Expand master frame to cover generated content
  if (out.length > 1) {
    const minX = Math.min(...out.slice(1).map((e) => e.x)) - 24;
    const minY = Math.min(...out.slice(1).map((e) => e.y)) - 44;
    const maxX = Math.max(...out.slice(1).map((e) => e.x + e.width)) + 24;
    const maxY = Math.max(...out.slice(1).map((e) => e.y + e.height)) + 24;
    titleFrame.x = Math.min(originX, minX);
    titleFrame.y = Math.min(originY, minY);
    titleFrame.width = Math.max(420, maxX - titleFrame.x);
    titleFrame.height = Math.max(200, maxY - titleFrame.y);
  }

  return out;
}

/**
 * Converts Canvas elements (sticky notes parsed via RichNotesEngine, text blocks, frames)
 * back into structured Note Engine blocks.
 */
export function convertCanvasElementsToNoteBlocks(
  elements: BaseElement[],
  documentTitle = 'Notatka z tablicy Canvas',
): NoteBlock[] {
  const active = elements.filter((e) => !e.isDeleted && e.type !== 'arrow' && e.type !== 'line');
  const blocks: NoteBlock[] = [createNoteBlock('heading1', documentTitle)];

  for (const el of active) {
    if (el.type === 'frame') {
      if (el.name?.trim()) {
        blocks.push(createNoteBlock('heading2', el.name.trim()));
      }
      continue;
    }

    if (el.type === 'note') {
      const parsed = parseRichNoteVisual(el.text ?? '', el.strokeColor, el.backgroundColor);
      const todoItems = parsed.items.filter(
        (it) => it.kind === 'checkbox_open' || it.kind === 'checkbox_done',
      );
      if (todoItems.length > 0) {
        blocks.push(
          createNoteBlock('todo_list', parsed.title, {
            config: { priority: parsed.priority ?? 'P1', tags: parsed.tags },
            data: {
              items: todoItems.map((it) => ({
                id: makeLocalId('td'),
                text: it.text,
                done: it.kind === 'checkbox_done',
              })),
            },
          }),
        );
      } else {
        const tone =
          parsed.category === 'ryzyko' || parsed.category === 'priorytet'
            ? 'danger'
            : parsed.category === 'zadanie'
              ? 'success'
              : parsed.category === 'pomysl'
                ? 'idea'
                : 'info';
        const body = parsed.items.map((it) => it.text).join('\n');
        blocks.push(
          createNoteBlock('callout', body ? `${parsed.title}\n${body}` : parsed.title, {
            config: {
              tone,
              priority: parsed.priority,
              tags: parsed.tags,
            },
          }),
        );
      }
      continue;
    }

    const txt = (el.text ?? el.name ?? '').trim();
    if (txt) {
      blocks.push(createNoteBlock('paragraph', txt));
    }
  }

  return blocks;
}
