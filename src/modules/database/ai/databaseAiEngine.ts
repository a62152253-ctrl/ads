import type {
  DatabaseCellValue,
  DatabaseDocumentData,
  DatabasePropertySchema,
  DatabasePropertyType,
} from '../../../core/objects/WorkspaceObjects';
import { runRealModuleAiCompletion } from '../../../core/ai/realModuleAi';
import { redactSensitiveTextForAi } from '../../../core/permissions/AiPrivacyGuard';
import { createDatabaseProperty, createDatabaseRecord, createDefaultDatabaseData } from '../properties/databasePropertyTypes';

export interface GeneratedDatabaseResult {
  title: string;
  data: DatabaseDocumentData;
  usedLlm: boolean;
}

export function buildDeterministicDatabaseFromPrompt(prompt: string): GeneratedDatabaseResult {
  const clean = prompt.trim() || 'Baza zadań Workspace';
  const lower = clean.toLowerCase();
  const title = clean.split(/[:.\n]/)[0].trim().slice(0, 72) || 'Nowa baza danych';

  if (/\bcrm\b|lead|klient|sprzeda/i.test(lower)) {
    const pName = createDatabaseProperty('title', 'Klient / Firma', { id: 'p_name' });
    const pEmail = createDatabaseProperty('email', 'E-mail', { id: 'p_email' });
    const pStatus = createDatabaseProperty('status', 'Etap', { id: 'p_status' });
    const pValue = createDatabaseProperty('currency', 'Wartość kontraktu', { id: 'p_value', currencyCode: 'PLN' });
    const pRating = createDatabaseProperty('rating', 'Potencjał', { id: 'p_rating' });
    const pNext = createDatabaseProperty('date', 'Kontakt', { id: 'p_next' });
    const props = [pName, pEmail, pStatus, pValue, pRating, pNext];
    const today = new Date().toISOString().slice(0, 10);
    return {
      title,
      usedLlm: false,
      data: {
        properties: props,
        records: [
          createDatabaseRecord(props, { p_name: 'NovaTech Sp. z o.o.', p_email: 'cto@novatech.pl', p_status: 'in_progress', p_value: 28000, p_rating: 5, p_next: today }),
          createDatabaseRecord(props, { p_name: 'CloudFlow SA', p_email: 'pm@cloudflow.io', p_status: 'review', p_value: 14500, p_rating: 4, p_next: today }),
          createDatabaseRecord(props, { p_name: 'DataForge Studio', p_email: 'hello@dataforge.dev', p_status: 'todo', p_value: 9200, p_rating: 3, p_next: today }),
        ],
        views: [
          { id: 'v_table', name: 'Tabela', type: 'table', filters: [], sortBy: null },
          { id: 'v_kanban', name: 'Pipeline CRM', type: 'kanban', groupByPropertyId: 'p_status', filters: [], sortBy: null },
          { id: 'v_gallery', name: 'Karty klientów', type: 'gallery', filters: [], sortBy: null },
        ],
        activeViewId: 'v_table',
        attachedPlanIds: [],
        linkedCanvasId: null,
      },
    };
  }

  const base = createDefaultDatabaseData();
  return { title, usedLlm: false, data: base };
}

function parseTextFallbackDatabase(rawText: string, promptTitle: string): GeneratedDatabaseResult | null {
  const lines = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Try Markdown table: | Col1 | Col2 | ...
  const pipeLines = lines.filter((l) => l.includes('|') && !/^\|?[-:\s|]+\|?$/.test(l));
  if (pipeLines.length >= 2) {
    const parseCells = (row: string) =>
      row
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    const headers = parseCells(pipeLines[0]).filter(Boolean);
    if (headers.length > 0) {
      const props = headers.map((h, idx) => createDatabaseProperty(idx === 0 ? 'title' : 'text', h));
      const records = pipeLines.slice(1, 25).map((r) => {
        const vals = parseCells(r);
        const mapped: Record<string, DatabaseCellValue> = {};
        props.forEach((p, idx) => {
          mapped[p.id] = vals[idx] ?? '';
        });
        return createDatabaseRecord(props, mapped);
      });
      return {
        title: promptTitle,
        usedLlm: true,
        data: {
          properties: props,
          records,
          views: [
            { id: 'v_table', name: 'Tabela', type: 'table', filters: [], sortBy: null },
            { id: 'v_gallery', name: 'Galeria', type: 'gallery', filters: [], sortBy: null },
          ],
          activeViewId: 'v_table',
          attachedPlanIds: [],
          linkedCanvasId: null,
        },
      };
    }
  }

  // Otherwise turn bullet/numbered lines into Name + Notes rows
  const items = lines
    .filter((l) => /^(?:[-*•]|\d+[.)])\s+/.test(l))
    .map((l) => l.replace(/^(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean);
  if (items.length > 0) {
    const pName = createDatabaseProperty('title', 'Pozycja');
    const pDesc = createDatabaseProperty('text', 'Szczegóły');
    const props = [pName, pDesc];
    const records = items.slice(0, 25).map((it) => {
      const [head, ...rest] = it.split(/:\s+/);
      return createDatabaseRecord(props, {
        [pName.id]: head.slice(0, 90),
        [pDesc.id]: rest.join(': ').trim(),
      });
    });
    return {
      title: promptTitle,
      usedLlm: true,
      data: {
        properties: props,
        records,
        views: [{ id: 'v_table', name: 'Tabela', type: 'table', filters: [], sortBy: null }],
        activeViewId: 'v_table',
        attachedPlanIds: [],
        linkedCanvasId: null,
      },
    };
  }
  return null;
}

export async function generateDatabaseWithAi(options: {
  prompt: string;
  contextText?: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<GeneratedDatabaseResult> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  const safeContext = redactSensitiveTextForAi(options.contextText ?? '').sanitized;

  if (options.preferOnline) {
    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'Jesteś architektem baz danych w Excali Studio 3.0. Zwróć JSON: {"title":"...","properties":[{"name":"...","type":"title|text|number|currency|percent|select|multi_select|status|priority|checkbox|date|url|email|person|rating"}],"records":[{"Nazwa pola":"wartość"}]} (albo tabelę Markdown | Col1 | Col2 | z konkretnymi danymi o temacie użytkownika). Użyj języka polskiego.',
      },
      {
        role: 'user',
        content:
          (safeContext ? `Kontekst źródeł:\n${safeContext}\n\n` : '') +
          `Zaprojektuj bazę danych wraz z 4-6 konkretnymi rekordami dla: ${safePrompt}`,
      },
    ], { signal: options.signal });

    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }

    const parsed = aiRes.parsedJson as {
      title?: string;
      properties?: Array<{ name?: string; type?: string }>;
      records?: Array<Record<string, unknown>>;
    } | null;

    if (parsed && Array.isArray(parsed.properties) && parsed.properties.length > 0) {
      const props: DatabasePropertySchema[] = parsed.properties.map((p, idx) =>
        createDatabaseProperty(
          (p.type as DatabasePropertyType) || (idx === 0 ? 'title' : 'text'),
          p.name || `Pole ${idx + 1}`,
        ),
      );
      const records = (parsed.records ?? []).slice(0, 25).map((row) => {
        const mapped: Record<string, DatabaseCellValue> = {};
        for (const pr of props) {
          const raw = row[pr.name];
          if (raw !== undefined) {
            mapped[pr.id] = raw as DatabaseCellValue;
          }
        }
        return createDatabaseRecord(props, mapped);
      });

      const statusOrSelect = props.find((p) => p.type === 'status' || p.type === 'select');
      const dateProp = props.find((p) => p.type === 'date');
      return {
        title: String(parsed.title || safePrompt).slice(0, 80),
        usedLlm: true,
        data: {
          properties: props,
          records: records.length > 0 ? records : [createDatabaseRecord(props)],
          views: [
            { id: 'v_table', name: 'Tabela', type: 'table', filters: [], sortBy: null },
            {
              id: 'v_kanban',
              name: 'Kanban',
              type: 'kanban',
              groupByPropertyId: statusOrSelect?.id,
              filters: [],
              sortBy: null,
            },
            { id: 'v_gallery', name: 'Galeria', type: 'gallery', filters: [], sortBy: null },
            {
              id: 'v_calendar',
              name: 'Kalendarz',
              type: 'calendar',
              datePropertyId: dateProp?.id,
              filters: [],
              sortBy: null,
            },
            {
              id: 'v_timeline',
              name: 'Oś czasu',
              type: 'timeline',
              datePropertyId: dateProp?.id,
              filters: [],
              sortBy: null,
            },
          ],
          activeViewId: 'v_table',
          attachedPlanIds: [],
          linkedCanvasId: null,
        },
      };
    }

    const mdDb = parseTextFallbackDatabase(aiRes.text, safePrompt.split(/[:.\n]/)[0].trim().slice(0, 72) || 'Baza AI');
    if (mdDb) return mdDb;
  }

  return buildDeterministicDatabaseFromPrompt(safePrompt);
}

export interface EditedDatabaseResult {
  title: string;
  data: DatabaseDocumentData;
  usedLlm: boolean;
  summary: string;
}

export async function editDatabaseWithAi(options: {
  prompt: string;
  currentTitle: string;
  currentData: DatabaseDocumentData;
  contextText?: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<EditedDatabaseResult> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  const safeContext = redactSensitiveTextForAi(options.contextText ?? '').sanitized;

  if (options.preferOnline) {
    const schemaSummary = options.currentData.properties.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.type,
    }));
    const recordsSummary = options.currentData.records.slice(0, 30).map((r, index) => ({
      index,
      id: r.id,
      values: r.values,
    }));

    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'Jesteś architektem baz danych w Excali Studio 3.0 i MASZ PEŁNY DOSTĘP DO EDYCJI kolumn i rekordów tej bazy. ' +
          'Zwróć JSON w jednym z formatów:\n' +
          '1) Edycja/dodanie/usunięcie kolumn i rekordów na obecnej tabeli:\n' +
          '{"mode":"patch","title":"<opcjonalny tytuł>","addProperties":[{"name":"...","type":"title|text|number|currency|percent|select|status|priority|checkbox|date|url|email|rating"}],"addRecords":[{"Nazwa pola":"wartość"}],"updateRecords":[{"id":"<record.id|all>","index":0,"values":{"<propId lub Nazwa pola>":"wartość"}}],"deleteRecordIds":["<record.id>"]}\n' +
          '2) Przebudowanie tabeli: {"mode":"replace","title":"...","properties":[{"name":"...","type":"..."}],"records":[{"Nazwa pola":"wartość"}]}',
      },
      {
        role: 'user',
        content:
          `Aktualny tytuł bazy: ${options.currentTitle}\n` +
          `Kolumny: ${JSON.stringify(schemaSummary)}\n` +
          `Rekordy: ${JSON.stringify(recordsSummary)}\n\n` +
          (safeContext ? `Kontekst źródeł:\n${safeContext}\n\n` : '') +
          `Polecenie użytkownika: ${safePrompt}`,
      },
    ], { signal: options.signal });

    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }

    const parsed = aiRes.parsedJson as {
      mode?: 'patch' | 'replace';
      title?: string;
      properties?: Array<{ name?: string; type?: string }>;
      records?: Array<Record<string, unknown>>;
      addProperties?: Array<{ name?: string; type?: string }>;
      addRecords?: Array<Record<string, unknown>>;
      updateRecords?: Array<{ id?: string; index?: number; values?: Record<string, unknown> }>;
      deleteRecordIds?: string[];
    } | null;

    if (parsed && (Array.isArray(parsed.properties) || Array.isArray(parsed.addRecords) || Array.isArray(parsed.updateRecords) || Array.isArray(parsed.addProperties) || Array.isArray(parsed.deleteRecordIds))) {
      if (parsed.mode === 'replace' && Array.isArray(parsed.properties) && parsed.properties.length > 0) {
        const props: DatabasePropertySchema[] = parsed.properties.map((p, idx) =>
          createDatabaseProperty(
            (p.type as DatabasePropertyType) || (idx === 0 ? 'title' : 'text'),
            p.name || `Pole ${idx + 1}`,
          ),
        );
        const records = (parsed.records ?? []).slice(0, 30).map((row) => {
          const mapped: Record<string, DatabaseCellValue> = {};
          for (const pr of props) {
            const raw = row[pr.name];
            if (raw !== undefined) mapped[pr.id] = raw as DatabaseCellValue;
          }
          return createDatabaseRecord(props, mapped);
        });
        const statusOrSelect = props.find((p) => p.type === 'status' || p.type === 'select');
        const dateProp = props.find((p) => p.type === 'date');
        return {
          title: String(parsed.title || options.currentTitle).slice(0, 80),
          usedLlm: true,
          summary: `Przebudowano tabelę (${props.length} pól, ${records.length} rekordów)`,
          data: {
            ...options.currentData,
            properties: props,
            records: records.length > 0 ? records : [createDatabaseRecord(props)],
            views: options.currentData.views.map((v) =>
              v.type === 'kanban'
                ? { ...v, groupByPropertyId: statusOrSelect?.id ?? v.groupByPropertyId }
                : v.type === 'calendar' || v.type === 'timeline'
                  ? { ...v, datePropertyId: dateProp?.id ?? v.datePropertyId }
                  : v,
            ),
          },
        };
      }

      const nextProps = [...options.currentData.properties];
      let addedCols = 0;
      for (const p of parsed.addProperties ?? []) {
        if (!p?.name?.trim()) continue;
        if (!nextProps.some((ex) => ex.name.toLowerCase() === p.name!.trim().toLowerCase())) {
          nextProps.push(
            createDatabaseProperty((p.type as DatabasePropertyType) || 'text', p.name.trim()),
          );
          addedCols += 1;
        }
      }

      const resolvePropId = (key: string): string | null => {
        const byId = nextProps.find((p) => p.id === key);
        if (byId) return byId.id;
        const byName = nextProps.find((p) => p.name.toLowerCase() === key.toLowerCase());
        return byName ? byName.id : null;
      };

      const delSet = new Set(parsed.deleteRecordIds ?? []);
      const nextRecords = options.currentData.records.filter((r) => !delSet.has(r.id));
      const deletedRows = options.currentData.records.length - nextRecords.length;

      let editedRows = 0;
      for (const upd of parsed.updateRecords ?? []) {
        if (!upd?.values || typeof upd.values !== 'object') continue;
        const resolvedPatch: Record<string, DatabaseCellValue> = {};
        for (const [k, v] of Object.entries(upd.values)) {
          const pid = resolvePropId(k);
          if (pid) resolvedPatch[pid] = v as DatabaseCellValue;
        }
        if (Object.keys(resolvedPatch).length === 0) continue;

        const targets =
          typeof upd.id === 'string' && upd.id.toLowerCase() === 'all'
            ? nextRecords.map((_, i) => i)
            : typeof upd.id === 'string'
              ? [nextRecords.findIndex((r) => r.id === upd.id)].filter((i) => i >= 0)
              : typeof upd.index === 'number' && upd.index >= 0 && upd.index < nextRecords.length
                ? [upd.index]
                : [];

        for (const idx of targets) {
          nextRecords[idx] = {
            ...nextRecords[idx],
            values: { ...nextRecords[idx].values, ...resolvedPatch },
            updatedAt: new Date().toISOString(),
          };
          editedRows += 1;
        }
      }

      let addedRows = 0;
      for (const rawRow of parsed.addRecords ?? []) {
        if (!rawRow || typeof rawRow !== 'object') continue;
        const mapped: Record<string, DatabaseCellValue> = {};
        for (const [k, v] of Object.entries(rawRow)) {
          const pid = resolvePropId(k);
          if (pid) mapped[pid] = v as DatabaseCellValue;
        }
        nextRecords.push(createDatabaseRecord(nextProps, mapped));
        addedRows += 1;
      }

      const nextTitle =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim().slice(0, 80)
          : options.currentTitle;

      const parts: string[] = [];
      if (editedRows > 0) parts.push(`edytowano ${editedRows} rek.`);
      if (addedRows > 0) parts.push(`dodano ${addedRows} rek.`);
      if (deletedRows > 0) parts.push(`usunięto ${deletedRows} rek.`);
      if (addedCols > 0) parts.push(`+${addedCols} kolumn`);

      return {
        title: nextTitle,
        usedLlm: true,
        summary: parts.length > 0 ? parts.join(' · ') : 'Zaktualizowano bazę AI',
        data: {
          ...options.currentData,
          properties: nextProps,
          records: nextRecords,
        },
      };
    }

    const mdDb = parseTextFallbackDatabase(aiRes.text, options.currentTitle);
    if (mdDb) {
      return {
        title: mdDb.title,
        data: mdDb.data,
        usedLlm: true,
        summary: `Wygenerowano ${mdDb.data.records.length} rekordów z odpowiedzi AI`,
      };
    }
  }

  // Deterministic local edit / replace fallback
  const addColMatch = safePrompt.match(/dodaj\s+kolumn[eę]\s+([^\n,.]+)/i);
  if (addColMatch?.[1]?.trim()) {
    const colName = addColMatch[1].trim().slice(0, 48);
    const prop = createDatabaseProperty('text', colName);
    return {
      title: options.currentTitle,
      usedLlm: false,
      summary: `Dodano kolumnę "${colName}"`,
      data: {
        ...options.currentData,
        properties: [...options.currentData.properties, prop],
      },
    };
  }

  if (options.currentData.records.length === 0 || /utw[oó]rz|now[aą]\s+tabel|przebuduj|crm/i.test(safePrompt)) {
    const generated = await generateDatabaseWithAi({
      prompt: safePrompt,
      contextText: safeContext,
      preferOnline: options.preferOnline,
    });
    return {
      title: generated.title,
      data: generated.data,
      usedLlm: generated.usedLlm,
      summary: `Wygenerowano schemat (${generated.data.properties.length} pól, ${generated.data.records.length} rekordów)`,
    };
  }

  const titleProp = options.currentData.properties[0];
  const newRec = createDatabaseRecord(
    options.currentData.properties,
    titleProp ? { [titleProp.id]: safePrompt.slice(0, 80) } : {},
  );
  return {
    title: options.currentTitle,
    usedLlm: false,
    summary: 'Dodano nowy rekord do bazy',
    data: {
      ...options.currentData,
      records: [...options.currentData.records, newRec],
    },
  };
}
