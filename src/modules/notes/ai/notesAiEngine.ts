import type { NoteBlock, NoteBlockConfig, NoteDocumentData } from '../../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../../core/objects/WorkspaceObjects';
import { runRealModuleAiCompletion } from '../../../core/ai/realModuleAi';
import { redactSensitiveTextForAi } from '../../../core/permissions/AiPrivacyGuard';
import { createNoteBlock } from '../blocks/noteBlockTypes';

export interface GeneratedNoteResult {
  title: string;
  data: NoteDocumentData;
  usedLlm: boolean;
}

export interface NoteAiEditOperation {
  op: 'update' | 'delete' | 'insert_after' | 'convert' | 'append';
  id?: string;
  index?: number;
  type?: NoteBlock['type'];
  content?: string;
  data?: Record<string, unknown>;
  config?: Partial<NoteBlockConfig>;
}

export interface EditedNoteResult {
  title: string;
  blocks: NoteBlock[];
  usedLlm: boolean;
  editedCount: number;
  addedCount: number;
  deletedCount: number;
  summary: string;
}

export function buildDeterministicNoteFromPrompt(
  prompt: string,
  contextText = '',
): GeneratedNoteResult {
  const clean = prompt.trim() || 'Dokument roboczy projektu';
  const lower = clean.toLowerCase();
  const title = clean.split(/[:.\n]/)[0].trim().slice(0, 72) || 'Nowa notatka AI';

  const blocks: NoteBlock[] = [createNoteBlock('heading1', title)];

  if (/\bswot\b/.test(lower)) {
    blocks.push(createNoteBlock('callout', `Analiza strategiczna wygenerowana dla: ${clean}`, { config: { tone: 'info', icon: '📊' } }));
    blocks.push(createNoteBlock('swot', `SWOT — ${title}`));
  } else if (/\badr\b|decyzj|architektur/.test(lower)) {
    blocks.push(createNoteBlock('decision_adr', `ADR: ${title}`));
    blocks.push(createNoteBlock('mermaid', `flowchart LR\n  Client[Klient] --> API[API Gateway]\n  API --> Core[Serwis]\n  Core --> DB[(SQLite)]`));
  } else if (/\bkanban\b|sprint|zadani/.test(lower)) {
    blocks.push(createNoteBlock('kanban', `Tablica zadań — ${title}`));
    blocks.push(createNoteBlock('todo_list', 'Checklista startowa'));
  } else {
    blocks.push(
      createNoteBlock('callout', `Cel dokumentu: ${clean}`, {
        config: { tone: 'idea', icon: '💡', priority: 'P1' },
      }),
    );
    blocks.push(createNoteBlock('heading2', 'Kluczowe wymagania i kroki'));
    blocks.push(
      createNoteBlock('todo_list', 'Lista działań', {
        data: {
          items: [
            { id: makeLocalId('td'), text: `Zdefiniować zakres: ${title}`, done: false },
            { id: makeLocalId('td'), text: 'Powiązać diagram Canvas i bazę zadań', done: false },
            { id: makeLocalId('td'), text: 'Zweryfikować kryteria akceptacji', done: false },
          ],
        },
      }),
    );
    blocks.push(createNoteBlock('pros_cons', 'Analiza wariantów'));
  }

  if (contextText.trim()) {
    blocks.push(
      createNoteBlock('ai_summary', `Uwzględniono kontekst źródeł Workspace (${contextText.slice(0, 280)}...)`, {
        config: { tone: 'info', icon: '🔗' },
      }),
    );
  }

  return {
    title,
    usedLlm: false,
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

export function parseMarkdownTextToNoteBlocks(rawText: string, fallbackTitle: string): {
  title: string;
  blocks: NoteBlock[];
} {
  const cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const lines = cleaned.split(/\r?\n/);
  const blocks: NoteBlock[] = [];
  let title = fallbackTitle.slice(0, 80);

  let i = 0;
  let paragraphBuf: string[] = [];
  let bulletBuf: string[] = [];
  let todoBuf: Array<{ id: string; text: string; done: boolean }> = [];

  const flushParagraph = () => {
    const txt = paragraphBuf.join('\n').trim();
    if (txt) blocks.push(createNoteBlock('paragraph', txt));
    paragraphBuf = [];
  };
  const flushBullets = () => {
    if (bulletBuf.length > 0) {
      blocks.push(createNoteBlock('bullet_list', bulletBuf.join('\n')));
      bulletBuf = [];
    }
  };
  const flushTodos = () => {
    if (todoBuf.length > 0) {
      blocks.push(createNoteBlock('todo_list', 'Lista zadań', { data: { items: todoBuf } }));
      todoBuf = [];
    }
  };
  const flushAll = () => {
    flushParagraph();
    flushBullets();
    flushTodos();
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      flushAll();
      const lang = trimmed.slice(3).trim().toLowerCase() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      const codeBody = codeLines.join('\n').trimEnd();
      if (lang === 'mermaid') {
        blocks.push(createNoteBlock('mermaid', codeBody));
      } else {
        blocks.push(createNoteBlock('code', codeBody, { config: { language: lang } }));
      }
      i += 1;
      continue;
    }

    if (!trimmed) {
      flushAll();
      i += 1;
      continue;
    }

    const h1 = trimmed.match(/^#\s+(.+)/);
    const h2 = trimmed.match(/^##\s+(.+)/);
    const h3 = trimmed.match(/^###+\s+(.+)/);
    if (h1) {
      flushAll();
      const t = h1[1].trim();
      if (blocks.length === 0) title = t.slice(0, 80);
      blocks.push(createNoteBlock('heading1', t));
      i += 1;
      continue;
    }
    if (h2) {
      flushAll();
      blocks.push(createNoteBlock('heading2', h2[1].trim()));
      i += 1;
      continue;
    }
    if (h3) {
      flushAll();
      blocks.push(createNoteBlock('heading3', h3[1].trim()));
      i += 1;
      continue;
    }

    const todoMatch = trimmed.match(/^[-*]\s+\[(x|X| )\]\s+(.+)/);
    if (todoMatch) {
      flushParagraph();
      flushBullets();
      todoBuf.push({
        id: makeLocalId('td'),
        text: todoMatch[2].trim(),
        done: todoMatch[1].toLowerCase() === 'x',
      });
      i += 1;
      continue;
    }

    const bulletMatch = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.+)/);
    if (bulletMatch) {
      flushParagraph();
      flushTodos();
      bulletBuf.push(bulletMatch[1].trim());
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushAll();
      blocks.push(createNoteBlock('quote', trimmed.replace(/^>\s*/, '').trim()));
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushAll();
      blocks.push(createNoteBlock('divider', ''));
      i += 1;
      continue;
    }

    flushBullets();
    flushTodos();
    paragraphBuf.push(trimmed);
    i += 1;
  }

  flushAll();

  if (blocks.length === 0 && cleaned) {
    blocks.push(createNoteBlock('heading1', title));
    blocks.push(createNoteBlock('paragraph', cleaned));
  } else if (blocks.length > 0 && blocks[0].type !== 'heading1') {
    blocks.unshift(createNoteBlock('heading1', title));
  }

  return { title, blocks };
}

export async function generateNoteDocumentWithAi(options: {
  prompt: string;
  contextText?: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<GeneratedNoteResult> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  const safeContext = redactSensitiveTextForAi(options.contextText ?? '').sanitized;

  if (options.preferOnline) {
    const aiRes = await runRealModuleAiCompletion(
      [
        {
          role: 'system',
          content:
            'Jesteś inteligentnym autorem dokumentów w Excali Studio 3.0. Napisz bogatą, merytoryczną notatkę dokładnie na temat podany przez użytkownika (po polsku lub w języku polecenia).\n' +
            'Preferowany format JSON: {"title":"...","blocks":[{"type":"heading1|heading2|paragraph|callout|bullet_list|todo_list|code|table|pros_cons|mermaid","content":"...","data":{}}]}.\n' +
            'Jeśli wolisz, możesz też odpowiedzieć czystym Markdown (# Nagłówki, akapity, - listy, - [ ] zadania). NIGDY nie zwracaj pustych placeholderów.',
        },
        {
          role: 'user',
          content:
            (safeContext ? `Kontekst źródeł Workspace:\n${safeContext}\n\n` : '') +
            `Utwórz szczegółową notatkę dla polecenia: ${safePrompt}`,
        },
      ],
      { signal: options.signal },
    );

    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }

    const parsed = aiRes.parsedJson as {
      title?: string;
      blocks?: Array<{ type?: string; content?: string; data?: Record<string, unknown> }>;
    } | null;

    if (parsed && Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
      const blocks: NoteBlock[] = parsed.blocks.map((b) =>
        createNoteBlock((b.type as NoteBlock['type']) || 'paragraph', String(b.content ?? ''), {
          data: b.data && typeof b.data === 'object' ? b.data : undefined,
        }),
      );
      return {
        title: String(parsed.title || safePrompt).slice(0, 80),
        usedLlm: true,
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

    // Even if small local model (e.g. Ollama qwen2.5:0.5b) replied in Markdown or plain text instead of strict JSON, convert its real answer!
    const fallbackTitle = safePrompt.split(/[:.\n]/)[0].trim().slice(0, 72) || 'Notatka AI';
    const mdParsed = parseMarkdownTextToNoteBlocks(aiRes.text, fallbackTitle);
    return {
      title: mdParsed.title,
      usedLlm: true,
      data: {
        blocks: mdParsed.blocks,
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

  return buildDeterministicNoteFromPrompt(safePrompt, safeContext);
}

export function applyNoteAiEditPlan(
  currentTitle: string,
  currentBlocks: NoteBlock[],
  plan: {
    mode?: 'patch' | 'replace' | 'append';
    title?: string;
    operations?: NoteAiEditOperation[];
    blocks?: Array<{ type?: string; content?: string; data?: Record<string, unknown>; config?: Partial<NoteBlockConfig> }>;
  },
  selectedBlockId?: string | null,
): EditedNoteResult {
  let nextBlocks: NoteBlock[] = currentBlocks.map((b) => ({
    ...b,
    config: { ...b.config },
    data: b.data ? structuredClone(b.data) : undefined,
  }));
  const nextTitle = typeof plan.title === 'string' && plan.title.trim() ? plan.title.trim().slice(0, 80) : currentTitle;
  let editedCount = 0;
  let addedCount = 0;
  let deletedCount = 0;

  if (plan.mode === 'replace' && Array.isArray(plan.blocks) && plan.blocks.length > 0) {
    const replaced = plan.blocks.map((b) =>
      createNoteBlock((b.type as NoteBlock['type']) || 'paragraph', b.content ?? '', {
        config: b.config,
        data: b.data && typeof b.data === 'object' ? b.data : undefined,
      }),
    );
    return {
      title: nextTitle,
      blocks: replaced,
      usedLlm: true,
      editedCount: currentBlocks.length,
      addedCount: replaced.length,
      deletedCount: 0,
      summary: `Przepisał dokument (${replaced.length} bloków)`,
    };
  }

  if (plan.mode === 'append' && Array.isArray(plan.blocks) && plan.blocks.length > 0) {
    const appended = plan.blocks.map((b) =>
      createNoteBlock((b.type as NoteBlock['type']) || 'paragraph', b.content ?? '', {
        config: b.config,
        data: b.data && typeof b.data === 'object' ? b.data : undefined,
      }),
    );
    return {
      title: nextTitle,
      blocks: [...nextBlocks, ...appended],
      usedLlm: true,
      editedCount: 0,
      addedCount: appended.length,
      deletedCount: 0,
      summary: `Dopisano ${appended.length} bloków`,
    };
  }

  const ops = Array.isArray(plan.operations) ? plan.operations : [];
  for (const op of ops) {
    if (!op || typeof op !== 'object') continue;
    const rawId = typeof op.id === 'string' ? op.id.trim() : '';

    const resolveIndices = (): number[] => {
      if (rawId.toLowerCase() === 'all') return nextBlocks.map((_, i) => i);
      if (rawId.toLowerCase() === 'selected' && selectedBlockId) {
        const sIdx = nextBlocks.findIndex((b) => b.id === selectedBlockId);
        if (sIdx >= 0) return [sIdx];
      }
      if (rawId) {
        const byId = nextBlocks.findIndex((b) => b.id === rawId);
        if (byId >= 0) return [byId];
      }
      if (typeof op.index === 'number' && op.index >= 0 && op.index < nextBlocks.length) {
        return [op.index];
      }
      return [];
    };

    if (op.op === 'delete') {
      const idxs = new Set(resolveIndices());
      if (idxs.size > 0) {
        nextBlocks = nextBlocks.filter((_, i) => !idxs.has(i));
        deletedCount += idxs.size;
      }
      continue;
    }

    if (op.op === 'append') {
      nextBlocks.push(
        createNoteBlock((op.type as NoteBlock['type']) || 'paragraph', op.content ?? '', {
          config: op.config,
          data: op.data,
        }),
      );
      addedCount += 1;
      continue;
    }

    if (op.op === 'insert_after') {
      const idxs = resolveIndices();
      const targetIdx = idxs.length > 0 ? idxs[idxs.length - 1] : nextBlocks.length - 1;
      const inserted = createNoteBlock((op.type as NoteBlock['type']) || 'paragraph', op.content ?? '', {
        config: op.config,
        data: op.data,
      });
      nextBlocks.splice(targetIdx + 1, 0, inserted);
      addedCount += 1;
      continue;
    }

    if (op.op === 'update' || op.op === 'convert') {
      const idxs = resolveIndices();
      for (const idx of idxs) {
        const prev = nextBlocks[idx];
        if (!prev) continue;
        if (op.op === 'convert' || (op.type && op.type !== prev.type)) {
          const fresh = createNoteBlock((op.type as NoteBlock['type']) || prev.type, op.content ?? prev.content, {
            config: { ...prev.config, ...(op.config ?? {}) },
            data: op.data ?? prev.data,
          });
          nextBlocks[idx] = { ...fresh, id: prev.id };
        } else {
          nextBlocks[idx] = {
            ...prev,
            ...(typeof op.content === 'string' ? { content: op.content } : {}),
            config: op.config ? { ...prev.config, ...op.config } : prev.config,
            data: op.data ? { ...(prev.data ?? {}), ...op.data } : prev.data,
          };
        }
        editedCount += 1;
      }
    }
  }

  if (nextBlocks.length === 0) {
    nextBlocks = [createNoteBlock('paragraph', '')];
  }
  const parts: string[] = [];
  if (editedCount > 0) parts.push(`edytowano ${editedCount}`);
  if (addedCount > 0) parts.push(`dodano ${addedCount}`);
  if (deletedCount > 0) parts.push(`usunięto ${deletedCount}`);

  return {
    title: nextTitle,
    blocks: nextBlocks,
    usedLlm: true,
    editedCount,
    addedCount,
    deletedCount,
    summary: parts.length > 0 ? parts.join(' · ') : 'Zaktualizowano dokument',
  };
}

export async function editNoteDocumentWithAi(options: {
  prompt: string;
  currentTitle: string;
  currentBlocks: NoteBlock[];
  selectedBlockId?: string | null;
  contextText?: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<EditedNoteResult> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  const safeContext = redactSensitiveTextForAi(options.contextText ?? '').sanitized;

  if (options.preferOnline) {
    const serializedBlocks = options.currentBlocks.slice(0, 35).map((b, index) => ({
      index,
      id: b.id,
      type: b.type,
      content: b.content.slice(0, 500),
      selected: b.id === options.selectedBlockId,
      ...(b.config.tone ? { tone: b.config.tone } : {}),
      ...(b.data ? { data: b.data } : {}),
    }));

    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'Jesteś edytorem wiedzy w Excali Studio 3.0 i MASZ PEŁNY DOSTĘP DO EDYCJI bloków tej notatki. ' +
          'Preferowany JSON:\n' +
          '1) Edycja bloków: {"mode":"patch","title":"<opcjonalny tytuł>","operations":[{"op":"update|convert|delete|insert_after|append","id":"<block.id|selected|all>","index":0,"type":"heading1|heading2|paragraph|callout|bullet_list|todo_list|code|table|pros_cons|mermaid","content":"...","data":{},"config":{"tone":"info|idea|success|warning|danger"}}]}\n' +
          '2) Przepisanie całego dokumentu: {"mode":"replace","title":"...","blocks":[{"type":"...","content":"...","data":{}}]}\n' +
          '3) Dopisanie na końcu: {"mode":"append","blocks":[{"type":"...","content":"...","data":{}}]}\n' +
          'Jeśli wolisz odpowiedzieć w Markdownie zamiast JSON, również zostanie to poprawnie przetworzone. Nigdy nie odmawiaj edycji.',
      },
      {
        role: 'user',
        content:
          `Aktualny tytuł dokumentu: ${options.currentTitle}\n` +
          `Aktualne bloki (elementy dokumentu):\n${JSON.stringify(serializedBlocks)}\n\n` +
          (safeContext ? `Dodatkowy kontekst Workspace:\n${safeContext}\n\n` : '') +
          `Polecenie użytkownika: ${safePrompt}`,
      },
    ], { signal: options.signal });

    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }

    const parsed = aiRes.parsedJson as {
      mode?: 'patch' | 'replace' | 'append';
      title?: string;
      operations?: NoteAiEditOperation[];
      blocks?: Array<{ type?: string; content?: string; data?: Record<string, unknown>; config?: Partial<NoteBlockConfig> }>;
    } | null;

    if (parsed && (Array.isArray(parsed.operations) || Array.isArray(parsed.blocks))) {
      return applyNoteAiEditPlan(
        options.currentTitle,
        options.currentBlocks,
        parsed,
        options.selectedBlockId,
      );
    }

    // Resilient handling for Markdown/text replies from smaller LLMs
    const mdParsed = parseMarkdownTextToNoteBlocks(aiRes.text, options.currentTitle);
    const wantsReplace = /(przepisz|napisz od nowa|zmień cały|replace|stw[oóu]rz|now[aą] tre)/i.test(safePrompt);
    if (options.selectedBlockId && !wantsReplace) {
      const textOnly = mdParsed.blocks
        .map((b) => b.content)
        .filter(Boolean)
        .join('\n\n')
        .trim();
      if (textOnly) {
        return applyNoteAiEditPlan(
          options.currentTitle,
          options.currentBlocks,
          { mode: 'patch', operations: [{ op: 'update', id: options.selectedBlockId, content: textOnly }] },
          options.selectedBlockId,
        );
      }
    }
    return {
      title: mdParsed.title || options.currentTitle,
      blocks: wantsReplace ? mdParsed.blocks : [...options.currentBlocks, ...mdParsed.blocks],
      usedLlm: true,
      editedCount: wantsReplace ? options.currentBlocks.length : 0,
      addedCount: mdParsed.blocks.length,
      deletedCount: 0,
      summary: wantsReplace
        ? `Zastąpiono treść odpowiedzią AI (${mdParsed.blocks.length} bloków)`
        : `Dopisano odpowiedź AI (${mdParsed.blocks.length} bloków)`,
    };
  }

  // Deterministic local fallback preserving real edit behavior
  const low = safePrompt.toLowerCase();
  if (/^(usu[nń]|skasuj|delete)\b/i.test(low) && options.selectedBlockId) {
    const res = applyNoteAiEditPlan(
      options.currentTitle,
      options.currentBlocks,
      { mode: 'patch', operations: [{ op: 'delete', id: options.selectedBlockId }] },
      options.selectedBlockId,
    );
    return { ...res, usedLlm: false };
  }

  const titleMatch = safePrompt.match(/(?:zmie[nń]\s+tytu[lł]\s+na|tytu[lł]:)\s*(.+)$/i);
  if (titleMatch?.[1]?.trim()) {
    const nextTitle = titleMatch[1].trim().slice(0, 80);
    const blocks = options.currentBlocks.map((b, i) =>
      i === 0 && b.type === 'heading1' ? { ...b, content: nextTitle } : b,
    );
    return {
      title: nextTitle,
      blocks,
      usedLlm: false,
      editedCount: 1,
      addedCount: 0,
      deletedCount: 0,
      summary: `Zmieniono tytuł na "${nextTitle}"`,
    };
  }

  if (/^(przepisz|napisz\s+od\s+nowa|zamie[nń]\s+ca[lł]|replace)/i.test(low)) {
    const rebuilt = buildDeterministicNoteFromPrompt(safePrompt, safeContext);
    return {
      title: rebuilt.title,
      blocks: rebuilt.data.blocks,
      usedLlm: false,
      editedCount: options.currentBlocks.length,
      addedCount: rebuilt.data.blocks.length,
      deletedCount: 0,
      summary: `Przepisał notatkę (${rebuilt.data.blocks.length} bloków)`,
    };
  }

  const extra = buildDeterministicNoteFromPrompt(safePrompt, safeContext);
  return {
    title: options.currentTitle,
    blocks: [...options.currentBlocks, ...extra.data.blocks],
    usedLlm: false,
    editedCount: 0,
    addedCount: extra.data.blocks.length,
    deletedCount: 0,
    summary: `Dopisano ${extra.data.blocks.length} bloków`,
  };
}

export function exportNoteToMarkdown(title: string, data: NoteDocumentData): string {
  const out: string[] = [`# ${title}`, ''];
  for (const b of data.blocks) {
    if (b.type === 'heading1') out.push(`# ${b.content}`);
    else if (b.type === 'heading2') out.push(`## ${b.content}`);
    else if (b.type === 'heading3') out.push(`### ${b.content}`);
    else if (b.type === 'paragraph') out.push(b.content);
    else if (b.type === 'quote') out.push(`> ${b.content}`);
    else if (b.type === 'callout') out.push(`> **${b.config.icon ?? '💡'}** ${b.content}`);
    else if (b.type === 'divider') out.push('---');
    else if (b.type === 'bullet_list') {
      out.push(
        ...b.content
          .split('\n')
          .filter(Boolean)
          .map((l) => `- ${l}`),
      );
    } else if (b.type === 'numbered_list') {
      out.push(
        ...b.content
          .split('\n')
          .filter(Boolean)
          .map((l, idx) => `${idx + 1}. ${l}`),
      );
    } else if (b.type === 'todo_list' && Array.isArray(b.data?.items)) {
      const items = b.data.items as Array<{ text: string; done: boolean }>;
      out.push(...items.map((it) => `- [${it.done ? 'x' : ' '}] ${it.text}`));
    } else if (b.type === 'code') {
      out.push(`\`\`\`${b.config.language ?? 'ts'}\n${b.content}\n\`\`\``);
    } else if (b.type === 'mermaid') {
      out.push(`\`\`\`mermaid\n${b.content}\n\`\`\``);
    } else {
      out.push(`### ${b.content}`);
    }
    out.push('');
  }
  return out.join('\n');
}
