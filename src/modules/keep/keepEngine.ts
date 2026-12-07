import { runRealModuleAiCompletion } from '../../core/ai/realModuleAi';
import { redactSensitiveTextForAi } from '../../core/permissions/AiPrivacyGuard';
import type { BaseElement } from '../../canvas/core/types';
import { createElement } from '../../canvas/elements/ElementFactory';
import type {
  DatabaseDocumentData,
  KeepDocumentData,
  KeepItem,
  KeepItemKind,
  NoteBlock,
  NoteDocumentData,
} from '../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../core/objects/WorkspaceObjects';
import { createNoteBlock } from '../notes/blocks/noteBlockTypes';
import { createDatabaseRecord } from '../database/properties/databasePropertyTypes';

export const KEEP_COLORS = [
  { id: 'amber', hex: '#fef08a', stroke: '#ca8a04', label: 'Żółty' },
  { id: 'sky', hex: '#bfdbfe', stroke: '#2563eb', label: 'Niebieski' },
  { id: 'emerald', hex: '#bbf7d0', stroke: '#059669', label: 'Zielony' },
  { id: 'rose', hex: '#fecdd3', stroke: '#e11d48', label: 'Różowy' },
  { id: 'violet', hex: '#e9d5ff', stroke: '#7c3aed', label: 'Fioletowy' },
  { id: 'orange', hex: '#fed7aa', stroke: '#ea580c', label: 'Pomarańczowy' },
  { id: 'slate', hex: '#e2e8f0', stroke: '#475569', label: 'Szary' },
];

export function createKeepItem(input: {
  title?: string;
  body?: string;
  kind?: KeepItemKind;
  checklist?: Array<{ text: string; done?: boolean }>;
  url?: string;
  color?: string;
  tags?: string[];
  pinned?: boolean;
}): KeepItem {
  const now = new Date().toISOString();
  return {
    id: makeLocalId('keep'),
    kind: input.kind ?? 'note',
    title: (input.title ?? '').trim(),
    body: (input.body ?? '').trim(),
    checklist: (input.checklist ?? []).map((c) => ({
      id: makeLocalId('kchk'),
      text: c.text,
      done: Boolean(c.done),
    })),
    url: input.url,
    color: input.color ?? '#fef08a',
    tags: input.tags ?? [],
    pinned: Boolean(input.pinned),
    archived: false,
    convertedTargets: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultKeepData(initialPrompt?: string): KeepDocumentData {
  const items: KeepItem[] = initialPrompt?.trim()
    ? [
        createKeepItem({
          title: initialPrompt.trim().slice(0, 60),
          body: initialPrompt.trim(),
          kind: 'note',
          color: '#fef08a',
          tags: ['#pomysł'],
          pinned: true,
        }),
      ]
    : [
        createKeepItem({
          title: 'Szybkie pomysły produktu',
          body: 'Zunifikować kontekst między Notatkami, Bazą i IDE.',
          kind: 'checklist',
          checklist: [
            { text: 'Spisać wymagania w Notes', done: true },
            { text: 'Podpiąć źródło planu w IDE', done: false },
          ],
          color: '#bbf7d0',
          tags: ['#mvp'],
          pinned: true,
        }),
        createKeepItem({
          title: 'Endpointy API do weryfikacji',
          body: 'GET /api/workspace/objects\nPOST /api/workspace/relations',
          kind: 'snippet',
          color: '#bfdbfe',
          tags: ['#backend'],
        }),
      ];

  return { items };
}

/**
 * Converts a Keep item into a structured NoteDocumentData (for the Notes Engine).
 */
export function convertKeepItemToNoteData(item: KeepItem): {
  title: string;
  data: NoteDocumentData;
} {
  const title = item.title || 'Notatka z Keep';
  const blocks: NoteBlock[] = [createNoteBlock('heading1', title)];

  if (item.body.trim()) {
    if (item.kind === 'snippet') {
      blocks.push(createNoteBlock('code', item.body, { config: { language: 'typescript' } }));
    } else if (item.kind === 'link') {
      blocks.push(
        createNoteBlock('bookmark', title, {
          data: { url: item.url || item.body, subtitle: item.body },
        }),
      );
    } else {
      blocks.push(createNoteBlock('callout', item.body, { config: { tone: 'idea', tags: item.tags } }));
    }
  }

  if (item.checklist.length > 0) {
    blocks.push(
      createNoteBlock('todo_list', 'Zadania z Keep', {
        data: {
          items: item.checklist.map((c) => ({
            id: makeLocalId('td'),
            text: c.text,
            done: c.done,
          })),
        },
      }),
    );
  }

  return {
    title,
    data: {
      blocks,
      documentConfig: {
        width: 'wide',
        fontStyle: 'sans',
        showOutline: true,
        attachedPlanIds: [],
      },
      linkedCanvasId: null,
    },
  };
}

/**
 * Converts a Keep item into a DatabaseRecord appended to the target database schema.
 */
export function appendKeepItemToDatabase(
  item: KeepItem,
  dbData: DatabaseDocumentData,
): DatabaseDocumentData {
  const titleProp = dbData.properties.find((p) => p.type === 'title') ?? dbData.properties[0];
  const textProp = dbData.properties.find((p) => p.type === 'text');
  const statusProp = dbData.properties.find((p) => p.type === 'status');
  const tagsProp = dbData.properties.find((p) => p.type === 'multi_select');

  const values: Record<string, string | string[] | boolean> = {};
  if (titleProp) values[titleProp.id] = item.title || item.body.slice(0, 60) || 'Zadanie z Keep';
  if (textProp) {
    const chk = item.checklist.map((c) => `${c.done ? '[x]' : '[ ]'} ${c.text}`).join('\n');
    values[textProp.id] = [item.body, chk].filter(Boolean).join('\n');
  }
  if (statusProp) values[statusProp.id] = 'todo';
  if (tagsProp) values[tagsProp.id] = item.tags;

  const newRecord = createDatabaseRecord(dbData.properties, values);
  return {
    ...dbData,
    records: [...dbData.records, newRecord],
  };
}

/**
 * Converts one or more Keep items into Canvas sticky note elements.
 */
export function convertKeepItemsToCanvasElements(items: KeepItem[]): BaseElement[] {
  return items.map((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const metaColor = KEEP_COLORS.find((c) => c.hex === item.color) ?? KEEP_COLORS[0];
    const prefix = item.kind === 'checklist' ? '✅ ZADANIE' : '💡 POMYSŁ';
    const chkLines = item.checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`);
    const bodyLines = [
      `${prefix}: ${item.title || 'Keep'}`,
      ...(item.body ? item.body.split('\n') : []),
      ...chkLines,
      ...(item.tags.length > 0 ? [item.tags.join(' ')] : []),
    ];

    return createElement({
      type: 'note',
      x: 100 + col * 270,
      y: 100 + row * 220,
      width: 240,
      height: 190,
      backgroundColor: metaColor.hex,
      strokeColor: metaColor.stroke,
      text: bodyLines.join('\n'),
    });
  });
}

export interface EditedKeepResult {
  items: KeepItem[];
  usedLlm: boolean;
  summary: string;
}

export async function generateKeepWithAi(options: {
  prompt: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<{ title: string; data: KeepDocumentData; usedLlm: boolean }> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  if (options.preferOnline) {
    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'Jesteś asystentem tablicy kart Keep w Excali Studio 3.0. Zwróć JSON: {"title":"...","items":[{"title":"...","kind":"note|checklist|snippet|link","body":"...","checklist":[{"text":"...","done":false}],"tags":["#tag"],"colorId":"amber|sky|emerald|rose|violet|orange|slate","pinned":false}]} (albo listę wypunktowaną kart po polsku).',
      },
      {
        role: 'user',
        content: `Utwórz przydatny zestaw 2-4 kart Keep dla: ${safePrompt}`,
      },
    ], { signal: options.signal });
    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }
    const parsed = aiRes.parsedJson as {
      title?: string;
      items?: Array<{
        title?: string;
        kind?: KeepItemKind;
        body?: string;
        checklist?: Array<{ text: string; done?: boolean }>;
        tags?: string[];
        colorId?: string;
        pinned?: boolean;
      }>;
    } | null;
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      const items = parsed.items.map((it) => {
        const colHex =
          KEEP_COLORS.find((c) => c.id === it.colorId)?.hex ?? KEEP_COLORS[0].hex;
        return createKeepItem({
          title: it.title || safePrompt.slice(0, 48),
          body: it.body ?? '',
          kind: it.kind ?? 'note',
          checklist: it.checklist ?? [],
          color: colHex,
          tags: Array.isArray(it.tags) ? it.tags : [],
          pinned: Boolean(it.pinned),
        });
      });
      return {
        title: String(parsed.title || safePrompt).slice(0, 64),
        data: { items },
        usedLlm: true,
      };
    }

    // Parse Markdown bullets/paragraphs cleanly when smaller LLMs reply in prose
    const lines = aiRes.text
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const items = lines.slice(0, 6).map((chunk, i) => {
        const firstLine = chunk.split('\n')[0].replace(/^[#*\-\d.)\s]+/, '').trim();
        const rest = chunk.split('\n').slice(1).join('\n').trim();
        return createKeepItem({
          title: firstLine.slice(0, 60) || `Karta ${i + 1}`,
          body: rest || firstLine,
          kind: 'note',
          color: KEEP_COLORS[i % KEEP_COLORS.length].hex,
        });
      });
      return { title: safePrompt.slice(0, 64), data: { items }, usedLlm: true };
    }
  }
  return {
    title: safePrompt.slice(0, 64),
    data: createDefaultKeepData(safePrompt),
    usedLlm: false,
  };
}

export async function editKeepWithAi(options: {
  prompt: string;
  currentItems: KeepItem[];
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<EditedKeepResult> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  if (options.preferOnline) {
    const compactItems = options.currentItems.slice(0, 30).map((it, index) => ({
      index,
      id: it.id,
      title: it.title,
      kind: it.kind,
      body: it.body.slice(0, 260),
      tags: it.tags,
      pinned: it.pinned,
      archived: it.archived,
      checklist: it.checklist,
    }));
    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'MASZ PEŁNY DOSTĘP DO EDYCJI kart w Keep. Zwróć JSON: ' +
          '{"operations":[{"op":"update|add|delete","id":"<item.id|all>","index":0,"title":"...","body":"...","kind":"note|checklist|snippet|link","tags":["#tag"],"colorId":"amber|sky|emerald|rose|violet|orange|slate","pinned":true,"archived":false,"checklist":[{"text":"...","done":false}]}]}',
      },
      {
        role: 'user',
        content: `Aktualne karty Keep:\n${JSON.stringify(compactItems)}\n\nPolecenie: ${safePrompt}`,
      },
    ], { signal: options.signal });
    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }
    const parsed = aiRes.parsedJson as {
      operations?: Array<{
        op: 'update' | 'add' | 'delete';
        id?: string;
        index?: number;
        title?: string;
        body?: string;
        kind?: KeepItemKind;
        tags?: string[];
        colorId?: string;
        pinned?: boolean;
        archived?: boolean;
        checklist?: Array<{ text: string; done?: boolean }>;
      }>;
    } | null;

    if (parsed && Array.isArray(parsed.operations) && parsed.operations.length > 0) {
      let next = [...options.currentItems];
      let edited = 0;
      let added = 0;
      let deleted = 0;

      for (const op of parsed.operations) {
        const resolveTargets = (): number[] => {
          if (op.id?.toLowerCase() === 'all') return next.map((_, i) => i);
          if (op.id) {
            const idx = next.findIndex((x) => x.id === op.id);
            if (idx >= 0) return [idx];
          }
          if (typeof op.index === 'number' && op.index >= 0 && op.index < next.length) {
            return [op.index];
          }
          return [];
        };

        if (op.op === 'add') {
          const hex = KEEP_COLORS.find((c) => c.id === op.colorId)?.hex ?? KEEP_COLORS[0].hex;
          next.unshift(
            createKeepItem({
              title: op.title ?? 'Nowa karta AI',
              body: op.body ?? '',
              kind: op.kind ?? 'note',
              checklist: op.checklist ?? [],
              color: hex,
              tags: Array.isArray(op.tags) ? op.tags : [],
              pinned: Boolean(op.pinned),
            }),
          );
          added += 1;
        } else if (op.op === 'delete') {
          const idxs = new Set(resolveTargets());
          next = next.filter((_, i) => !idxs.has(i));
          deleted += idxs.size;
        } else if (op.op === 'update') {
          const hex = op.colorId
            ? KEEP_COLORS.find((c) => c.id === op.colorId)?.hex
            : undefined;
          for (const idx of resolveTargets()) {
            const prev = next[idx];
            next[idx] = {
              ...prev,
              ...(typeof op.title === 'string' ? { title: op.title } : {}),
              ...(typeof op.body === 'string' ? { body: op.body } : {}),
              ...(op.kind ? { kind: op.kind } : {}),
              ...(Array.isArray(op.tags) ? { tags: op.tags } : {}),
              ...(hex ? { color: hex } : {}),
              ...(typeof op.pinned === 'boolean' ? { pinned: op.pinned } : {}),
              ...(typeof op.archived === 'boolean' ? { archived: op.archived } : {}),
              ...(Array.isArray(op.checklist)
                ? {
                    checklist: op.checklist.map((c) => ({
                      id: makeLocalId('kchk'),
                      text: c.text,
                      done: Boolean(c.done),
                    })),
                  }
                : {}),
              updatedAt: new Date().toISOString(),
            };
            edited += 1;
          }
        }
      }
      const parts: string[] = [];
      if (edited > 0) parts.push(`edytowano ${edited}`);
      if (added > 0) parts.push(`dodano ${added}`);
      if (deleted > 0) parts.push(`usunięto ${deleted}`);
      return {
        items: next,
        usedLlm: true,
        summary: parts.length > 0 ? parts.join(' · ') : 'Zaktualizowano Keep',
      };
    }

    const fallbackText = aiRes.text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    if (fallbackText) {
      const card = createKeepItem({
        title: safePrompt.slice(0, 60),
        body: fallbackText,
        kind: 'note',
        color: '#fef08a',
      });
      return {
        items: [card, ...options.currentItems],
        usedLlm: true,
        summary: 'Dodano odpowiedź AI jako kartę Keep',
      };
    }
  }

  const card = createKeepItem({
    title: safePrompt.slice(0, 60),
    body: safePrompt,
    kind: 'note',
    color: '#fef08a',
  });
  return {
    items: [card, ...options.currentItems],
    usedLlm: false,
    summary: 'Dodano kartę Keep',
  };
}
