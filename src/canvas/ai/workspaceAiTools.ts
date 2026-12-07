import type { PuterToolDefinition } from './canvasToolDefinitions';
import {
  findFreeSpace,
  resolveElementId,
  type AgentExecutionContext,
} from './canvasTools';
import { checkAiToolPermission, validateToolCallArgs } from './toolSchemas';
import {
  buildProjectChildElements,
  buildWorkspaceLinkElement,
  getElementWorkspaceLink,
  parseWorkspaceUri,
  refreshWorkspaceElementFromObject,
} from '../workspace/WorkspaceCanvasBridge';
import type {
  DatabaseDocumentData,
  IdeProjectData,
  IdeProjectFile,
  KeepDocumentData,
  NoteBlock,
  NoteDocumentData,
  ProjectDocumentData,
  WorkspaceObject,
  WorkspaceObjectKind,
} from '../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../core/objects/WorkspaceObjects';
import { applyNoteAiEditPlan, type NoteAiEditOperation } from '../../modules/notes/ai/notesAiEngine';
import {
  createDatabaseProperty,
  createDatabaseRecord,
  createDefaultDatabaseData,
} from '../../modules/database/properties/databasePropertyTypes';
import { createDefaultIdeProjectData } from '../../modules/ide/ideEngine';
import { KEEP_COLORS, createDefaultKeepData, createKeepItem } from '../../modules/keep/keepEngine';
import { createDefaultNoteData, createNoteBlock } from '../../modules/notes/blocks/noteBlockTypes';
import { workspaceService } from '../../services/workspaceService';

export const WORKSPACE_AI_TOOLS: PuterToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'workspace_list_objects',
      description:
        'Listuje zapisane dokumenty Workspace użytkownika (projekty IDE z plikami, notatki Note, bazy Database, karty Keep, projekty Project) z ich ID.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['all', 'ide', 'note', 'database', 'keep', 'project'],
            description: 'Filtruj typ obiektów (domyślnie all).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_read_object',
      description:
        'Odczytuje pełną zawartość dokumentu Workspace lub konkretnego realnego pliku IDE (np. src/App.tsx). Używaj przed edycją istniejących plików.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID dokumentu Workspace.' },
          filePath: { type: 'string', description: 'Opcjonalna ścieżka pliku wewnątrz projektu IDE (np. src/App.tsx).' },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_create_ide_file',
      description:
        'Tworzy lub aktualizuje PRAWDZIWY plik kodu w projekcie Studio IDE (np. src/LoginForm.tsx) i osadza go na tablicy Canvas jako klikalny link workspace://ide/... z podglądem kodu.',
      parameters: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Ścieżka pliku, np. src/components/LoginForm.tsx lub index.html' },
          content: { type: 'string', description: 'Pełny kod źródłowy pliku.' },
          language: { type: 'string', enum: ['tsx', 'ts', 'css', 'html', 'json', 'md'] },
          objectId: { type: 'string', description: 'Opcjonalne ID istniejącego projektu IDE; bez podania utworzy lub użyje aktywnego projektu IDE.' },
          projectTitle: { type: 'string', description: 'Nazwa projektu IDE jeśli tworzony od nowa.' },
          placeOnCanvas: { type: 'boolean', description: 'Czy wrzucić klikalną kartę-link na Canvas (domyślnie true).' },
        },
        required: ['filePath', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_edit_ide_file',
      description:
        'Edytuje treść istniejącego realnego pliku IDE i odświeża powiązaną z nim kartę-link na tablicy Canvas.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID projektu IDE.' },
          filePath: { type: 'string', description: 'Ścieżka pliku do zmiany, np. src/App.tsx' },
          content: { type: 'string', description: 'Nowa, kompletna treść pliku.' },
        },
        required: ['objectId', 'filePath', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_create_note',
      description:
        'Tworzy nową pełnoprawną Notatkę Workspace (z nagłówkami, zadaniami, kodem lub analizą) i dodaje jej klikalny link workspace://note/... na tablicę Canvas (opcjonalnie pod wskazaną ramką Projektu).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Tytuł notatki.' },
          paragraphs: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista akapitów / sekcji notatki.',
          },
          todoItems: {
            type: 'array',
            items: { type: 'string' },
            description: 'Opcjonalna checklista zadań w notatce.',
          },
          projectElementId: {
            type: 'string',
            description: 'Opcjonalne ID ramki Projektu na Canvas, pod którą zagnieździć tę notatkę.',
          },
          placeOnCanvas: { type: 'boolean', description: 'Domyślnie true.' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_create_database',
      description:
        'Tworzy nową Bazę Danych Workspace z kolumnami i rekordami oraz wrzuca jej klikalną kartę tabeli (workspace://database/...) na Canvas.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Nazwa bazy danych.' },
          columns: {
            type: 'array',
            items: { type: 'string' },
            description: 'Dodatkowe nazwy kolumn tekstowych/liczbowych poza tytułem i statusem.',
          },
          records: {
            type: 'array',
            items: { type: 'string' },
            description: 'Nazwy/tytuły początkowych rekordów.',
          },
          placeOnCanvas: { type: 'boolean', description: 'Domyślnie true.' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_create_keep',
      description:
        'Tworzy tablicę szybkich notatek Keep i osadza ją jako klikalny link workspace://keep/... na Canvas.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Nazwa zestawu Keep.' },
          items: {
            type: 'array',
            items: { type: 'string' },
            description: 'Lista szybkich wpisów / pomysłów.',
          },
          placeOnCanvas: { type: 'boolean', description: 'Domyślnie true.' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_create_project',
      description:
        'Tworzy nowy Projekt Workspace i dodaje na Canvas jego kontener (ramkę) z linkiem workspace://project/..., opcjonalnie z zagnieżdżoną notatką i opisem tekstowym.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Nazwa projektu.' },
          goal: { type: 'string', description: 'Główny cel projektu.' },
          initialNoteText: { type: 'string', description: 'Opcjonalny tekst pierwszej notatki wewnątrz projektu na Canvas.' },
          initialText: { type: 'string', description: 'Opcjonalny blok tekstu opisowego wewnątrz projektu na Canvas.' },
          placeOnCanvas: { type: 'boolean', description: 'Domyślnie true.' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_attach_link_to_canvas',
      description:
        'Osadza istniejący obiekt Workspace (Note, Database, plik IDE, Keep lub Project) na tablicy Canvas jako aktywny element z linkiem workspace://.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID istniejącego obiektu Workspace.' },
          filePath: { type: 'string', description: 'Opcjonalna ścieżka pliku dla projektów IDE.' },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_edit_note',
      description:
        'Edytuje istniejącą Notatkę Workspace (aktualizuje tytuł, modyfikuje/usuwa/konwertuje/dopisuje wybrane bloki/elementy) i odświeża jej kartę na Canvas.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID notatki Workspace.' },
          title: { type: 'string', description: 'Opcjonalny nowy tytuł notatki.' },
          mode: { type: 'string', enum: ['patch', 'replace', 'append'] },
          operations: {
            type: 'array',
            items: { type: 'object' },
            description: 'Lista operacji {op:"update|delete|insert_after|convert|append", id?, index?, type?, content?, data?, config?}.',
          },
          blocks: {
            type: 'array',
            items: { type: 'object' },
            description: 'Pełna lista bloków dla mode="replace" lub "append".',
          },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_edit_database',
      description:
        'Edytuje istniejącą Bazę Danych Workspace: dodaje/modyfikuje/usuwa rekordy oraz dodaje kolumny i odświeża podgląd tabeli na Canvas.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID bazy danych Workspace.' },
          title: { type: 'string' },
          addColumns: { type: 'array', items: { type: 'string' } },
          addRecords: { type: 'array', items: { type: 'object' } },
          updateRecords: {
            type: 'array',
            items: { type: 'object' },
            description: 'Obiekty {id?:"<record.id|all>", index?, values:{"Nazwa kolumny":"wartość"}}.',
          },
          deleteRecordIds: { type: 'array', items: { type: 'string' } },
        },
        required: ['objectId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_edit_keep',
      description:
        'Edytuje istniejące karty Keep (aktualizuje treść/tytuł/kolor/tagi, przypina, dodaje lub usuwa wpisy) i odświeża kartę na Canvas.',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID tablicy Keep.' },
          operations: {
            type: 'array',
            items: { type: 'object' },
            description: 'Lista {op:"update|add|delete", id?:"<item.id|all>", index?, title?, body?, kind?, colorId?, tags?, pinned?}.',
          },
        },
        required: ['objectId', 'operations'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'workspace_edit_project',
      description:
        'Edytuje istniejący Projekt Workspace (tytuł, cel, status, właściciela oraz listę kamieni milowych).',
      parameters: {
        type: 'object',
        properties: {
          objectId: { type: 'string', description: 'ID projektu Workspace.' },
          title: { type: 'string' },
          goal: { type: 'string' },
          status: { type: 'string', enum: ['planning', 'active', 'review', 'done'] },
          owner: { type: 'string' },
          addMilestones: { type: 'array', items: { type: 'string' } },
          toggleMilestones: { type: 'array', items: { type: 'object' } },
        },
        required: ['objectId'],
      },
    },
  },
];

export function isWorkspaceAiTool(name: string): boolean {
  return name.startsWith('workspace_');
}

function detectFileLanguage(filePath: string, hint?: string): IdeProjectFile['language'] {
  if (hint === 'tsx' || hint === 'ts' || hint === 'css' || hint === 'html' || hint === 'json' || hint === 'md') {
    return hint;
  }
  const ext = filePath.split('.').pop()?.toLowerCase();
  if (ext === 'css') return 'css';
  if (ext === 'html') return 'html';
  if (ext === 'json') return 'json';
  if (ext === 'md') return 'md';
  if (ext === 'ts') return 'ts';
  return 'tsx';
}

function upsertLinkedElementOnCanvas(
  ctx: AgentExecutionContext,
  obj: WorkspaceObject,
  filePath?: string,
): string {
  const existingIdx = ctx.state.elements.findIndex((el) => {
    if (el.isDeleted) return false;
    const link = getElementWorkspaceLink(el);
    return (
      link &&
      link.objectId === obj.id &&
      (obj.kind !== 'ide' || !filePath || link.filePath === filePath)
    );
  });

  if (existingIdx >= 0) {
    const updated = refreshWorkspaceElementFromObject(ctx.state.elements[existingIdx], obj);
    ctx.state.elements[existingIdx] = updated;
    ctx.changedElements = true;
    ctx.lastCreatedIds.push(updated.id);
    return updated.id;
  }

  const slot = findFreeSpace(ctx.state, obj.kind === 'project' ? 520 : 420, 280, {
    relation: 'viewport',
    padding: 36,
  });
  const created = buildWorkspaceLinkElement(obj, {
    x: slot.x,
    y: slot.y,
    filePath,
  });
  ctx.state.elements.push(created);
  ctx.lastCreatedIds.push(created.id);
  ctx.changedElements = true;
  return created.id;
}

async function resolveWorkspaceObjectOrNull<T = WorkspaceObject>(
  rawIdOrTitle: string,
  ctx: AgentExecutionContext,
  isGuest: boolean,
  expectedKind?: WorkspaceObjectKind,
): Promise<T | null> {
  const token = rawIdOrTitle.trim();
  if (!token) return null;

  // 1. Check workspace:// URI
  const parsedUri = parseWorkspaceUri(token);
  if (parsedUri?.objectId) {
    try {
      return (await workspaceService.getObject(parsedUri.objectId, isGuest)) as T;
    } catch {
      // fall through
    }
  }

  // 2. Check selected/canvas element ID linked to a Workspace object
  const canvasElId = resolveElementId(token, ctx);
  if (canvasElId) {
    const el = ctx.state.elements.find((e) => e.id === canvasElId && !e.isDeleted);
    const link = el ? getElementWorkspaceLink(el) : null;
    if (link?.objectId) {
      try {
        return (await workspaceService.getObject(link.objectId, isGuest)) as T;
      } catch {
        // fall through
      }
    }
  }

  // 3. Try direct Workspace object ID lookup
  try {
    return (await workspaceService.getObject(token, isGuest)) as T;
  } catch {
    // fall through
  }

  // 4. Fuzzy match by title
  const list = await workspaceService.listObjects({ isGuest, kind: expectedKind });
  const lower = token.toLowerCase();
  const match =
    list.find((o) => o.title.toLowerCase() === lower) ??
    list.find((o) => o.title.toLowerCase().includes(lower));
  if (match) {
    try {
      return (await workspaceService.getObject(match.id, isGuest)) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export async function executeWorkspaceAiToolCall(
  name: string,
  inputArgs: Record<string, unknown>,
  ctx: AgentExecutionContext,
  options?: { isGuest?: boolean },
): Promise<Record<string, unknown>> {
  const isGuest = options?.isGuest ?? false;

  const log = (ok: boolean, summary: string, data?: Record<string, unknown>) => {
    ctx.logs.push({ tool: name, ok, summary });
    return { ok, summary, ...(data ?? {}) };
  };

  const permCheck = checkAiToolPermission(
    name,
    inputArgs ?? {},
    ctx.state.elements,
    ctx.refMap,
    ctx.state.selectedIds,
    ctx.lastCreatedIds,
    { allowLocked: ctx.allowLocked, allowedTools: ctx.allowedTools },
  );
  if (!permCheck.allowed) {
    return log(false, permCheck.reason ?? `Brak uprawnień do narzędzia ${name}.`);
  }

  const schemaCheck = validateToolCallArgs(name, inputArgs);
  if (!schemaCheck.ok) {
    return log(false, schemaCheck.error ?? `Niepoprawne argumenty narzędzia ${name}.`, {
      repairHint: schemaCheck.repairHint,
    });
  }
  const rawArgs = schemaCheck.data;

  try {
    if (name === 'workspace_list_objects') {
      const kindArg = typeof rawArgs.kind === 'string' ? rawArgs.kind : 'all';
      const all = await workspaceService.listObjects({ isGuest });
      const filtered =
        kindArg === 'all' ? all : all.filter((o) => o.kind === (kindArg as WorkspaceObjectKind));
      return log(true, `Znaleziono ${filtered.length} obiektów Workspace.`, {
        objects: filtered.slice(0, 30).map((o) => ({
          id: o.id,
          kind: o.kind,
          title: o.title,
          stats: o.stats,
        })),
      });
    }

    if (name === 'workspace_read_object') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull(objectId, ctx, isGuest);
      if (!obj) return log(false, `Nie znaleziono dokumentu Workspace "${objectId}".`);
      const filePath = typeof rawArgs.filePath === 'string' ? rawArgs.filePath.trim() : undefined;
      if (obj.kind === 'ide' && filePath) {
        const ide = obj.data as IdeProjectData;
        const file = ide.files?.[filePath];
        return log(true, `Odczytano plik ${filePath}`, {
          objectId: obj.id,
          filePath,
          content: file?.content ?? null,
          availableFiles: Object.keys(ide.files ?? {}),
        });
      }
      return log(true, `Odczytano ${obj.kind} "${obj.title}"`, {
        object: {
          id: obj.id,
          kind: obj.kind,
          title: obj.title,
          data: obj.data,
        },
      });
    }

    if (name === 'workspace_create_ide_file') {
      const filePath = String(rawArgs.filePath ?? 'src/Component.tsx').trim() || 'src/Component.tsx';
      const content = String(rawArgs.content ?? '');
      const language = detectFileLanguage(filePath, typeof rawArgs.language === 'string' ? rawArgs.language : undefined);
      const placeOnCanvas = rawArgs.placeOnCanvas !== false;
      const requestedObjId = typeof rawArgs.objectId === 'string' ? rawArgs.objectId.trim() : '';

      let targetObj: WorkspaceObject<IdeProjectData> | null = null;
      if (requestedObjId) {
        try {
          targetObj = (await workspaceService.getObject(requestedObjId, isGuest)) as WorkspaceObject<IdeProjectData>;
        } catch {
          targetObj = null;
        }
      } else {
        const docs = await workspaceService.listObjects({ isGuest, kind: 'ide' });
        const firstIde = docs.find((d) => d.kind === 'ide');
        if (firstIde) {
          targetObj = (await workspaceService.getObject(firstIde.id, isGuest)) as WorkspaceObject<IdeProjectData>;
        }
      }

      const nowFile: IdeProjectFile = {
        path: filePath,
        language,
        content,
        updatedAt: Date.now(),
      };

      let savedObj: WorkspaceObject<IdeProjectData>;
      if (targetObj) {
        const nextData: IdeProjectData = {
          ...(targetObj.data ?? createDefaultIdeProjectData(targetObj.title)),
          files: {
            ...(targetObj.data?.files ?? {}),
            [filePath]: nowFile,
          },
          activeFilePath: filePath,
        };
        savedObj = (await workspaceService.updateObject(
          targetObj.id,
          { data: nextData, saveVersion: true, versionSummary: `AI utworzyło ${filePath}` },
          isGuest,
        )) as WorkspaceObject<IdeProjectData>;
      } else {
        const title = String(rawArgs.projectTitle ?? `IDE: ${filePath}`).trim();
        const base = createDefaultIdeProjectData(title);
        base.files[filePath] = nowFile;
        base.activeFilePath = filePath;
        savedObj = (await workspaceService.createObject(
          { kind: 'ide', title, data: base },
          isGuest,
        )) as WorkspaceObject<IdeProjectData>;
      }

      let canvasElementId: string | undefined;
      if (placeOnCanvas) {
        canvasElementId = upsertLinkedElementOnCanvas(ctx, savedObj, filePath);
      }
      return log(true, `Utworzono prawdziwy plik ${filePath} w IDE i dodano link na Canvas.`, {
        objectId: savedObj.id,
        filePath,
        link: `workspace://ide/${encodeURIComponent(savedObj.id)}?file=${encodeURIComponent(filePath)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_edit_ide_file') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const filePath = String(rawArgs.filePath ?? '').trim();
      const content = String(rawArgs.content ?? '');
      const obj = await resolveWorkspaceObjectOrNull<WorkspaceObject<IdeProjectData>>(
        objectId,
        ctx,
        isGuest,
        'ide',
      );
      if (!obj) return log(false, `Nie znaleziono projektu IDE "${objectId}".`);
      const prevFile = obj.data?.files?.[filePath];
      const nextFile: IdeProjectFile = {
        path: filePath,
        language: prevFile?.language ?? detectFileLanguage(filePath),
        content,
        updatedAt: Date.now(),
      };
      const nextData: IdeProjectData = {
        ...obj.data,
        files: {
          ...(obj.data?.files ?? {}),
          [filePath]: nextFile,
        },
        activeFilePath: filePath,
      };
      const updated = (await workspaceService.updateObject(
        obj.id,
        { data: nextData, saveVersion: true, versionSummary: `AI edytowało ${filePath}` },
        isGuest,
      )) as WorkspaceObject<IdeProjectData>;
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, updated, filePath);
      return log(true, `Zapisano zmiany w realnym pliku ${filePath} i odświeżono kartę Canvas.`, {
        objectId: updated.id,
        filePath,
        canvasElementId,
      });
    }

    if (name === 'workspace_create_note') {
      const title = String(rawArgs.title ?? 'Nowa notatka AI').trim() || 'Nowa notatka AI';
      const noteData: NoteDocumentData = createDefaultNoteData(title);
      const paragraphs = Array.isArray(rawArgs.paragraphs)
        ? rawArgs.paragraphs.map(String).filter(Boolean)
        : [];
      const todoItems = Array.isArray(rawArgs.todoItems)
        ? rawArgs.todoItems.map(String).filter(Boolean)
        : [];
      const extraBlocks: NoteBlock[] = paragraphs.map((p) => createNoteBlock('paragraph', p));
      if (todoItems.length > 0) {
        extraBlocks.push(
          createNoteBlock('todo_list', 'Lista zadań', {
            data: {
              items: todoItems.map((text, idx) => ({
                id: `td_${Date.now()}_${idx}`,
                text,
                done: false,
              })),
            },
          }),
        );
      }
      if (extraBlocks.length > 0) {
        noteData.blocks = [noteData.blocks[0], ...extraBlocks];
      }

      const saved = await workspaceService.createObject(
        { kind: 'note', title, data: noteData },
        isGuest,
      );

      let canvasElementId: string | undefined;
      if (rawArgs.placeOnCanvas !== false) {
        const rawProjectId =
          typeof rawArgs.projectElementId === 'string'
            ? resolveElementId(rawArgs.projectElementId, ctx)
            : null;
        const projectEl = rawProjectId
          ? ctx.state.elements.find((e) => e.id === rawProjectId && !e.isDeleted)
          : null;
        if (projectEl) {
          const built = buildProjectChildElements({
            projectElement: projectEl,
            allElements: ctx.state.elements,
            kind: 'note',
            text: title,
            linkedNoteObj: saved,
          });
          if (built.updatedProject) {
            const pIdx = ctx.state.elements.findIndex((e) => e.id === built.updatedProject!.id);
            if (pIdx >= 0) ctx.state.elements[pIdx] = built.updatedProject;
          }
          ctx.state.elements.push(built.createdElement);
          ctx.lastCreatedIds.push(built.createdElement.id);
          ctx.changedElements = true;
          canvasElementId = built.createdElement.id;
        } else {
          canvasElementId = upsertLinkedElementOnCanvas(ctx, saved);
        }
      }

      return log(true, `Utworzono notatkę "${title}" i dodano link na Canvas.`, {
        objectId: saved.id,
        link: `workspace://note/${encodeURIComponent(saved.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_create_database') {
      const title = String(rawArgs.title ?? 'Nowa baza danych').trim() || 'Nowa baza danych';
      const dbData: DatabaseDocumentData = createDefaultDatabaseData();
      const extraCols = Array.isArray(rawArgs.columns) ? rawArgs.columns.map(String).filter(Boolean) : [];
      for (const colName of extraCols.slice(0, 6)) {
        dbData.properties.push(createDatabaseProperty('text', colName));
      }
      const recordTitles = Array.isArray(rawArgs.records) ? rawArgs.records.map(String).filter(Boolean) : [];
      if (recordTitles.length > 0 && dbData.properties[0]) {
        const titlePropId = dbData.properties[0].id;
        dbData.records = recordTitles.map((t) =>
          createDatabaseRecord(dbData.properties, { [titlePropId]: t }),
        );
      }

      const saved = await workspaceService.createObject(
        { kind: 'database', title, data: dbData },
        isGuest,
      );
      const canvasElementId =
        rawArgs.placeOnCanvas !== false ? upsertLinkedElementOnCanvas(ctx, saved) : undefined;
      return log(true, `Utworzono bazę "${title}" (${dbData.records.length} rek.) i dodano na Canvas.`, {
        objectId: saved.id,
        link: `workspace://database/${encodeURIComponent(saved.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_create_keep') {
      const title = String(rawArgs.title ?? 'Szybkie notatki Keep').trim() || 'Szybkie notatki Keep';
      const itemsList = Array.isArray(rawArgs.items) ? rawArgs.items.map(String).filter(Boolean) : [];
      const keepData: KeepDocumentData =
        itemsList.length > 0
          ? {
              items: itemsList.map((text, idx) =>
                createKeepItem({ title: `Wpis ${idx + 1}`, body: text, kind: 'note' }),
              ),
            }
          : createDefaultKeepData(title);
      const saved = await workspaceService.createObject(
        { kind: 'keep', title, data: keepData },
        isGuest,
      );
      const canvasElementId =
        rawArgs.placeOnCanvas !== false ? upsertLinkedElementOnCanvas(ctx, saved) : undefined;
      return log(true, `Utworzono Keep "${title}" i dodano na Canvas.`, {
        objectId: saved.id,
        link: `workspace://keep/${encodeURIComponent(saved.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_create_project') {
      const title = String(rawArgs.title ?? 'Nowy projekt').trim() || 'Nowy projekt';
      const goal = String(rawArgs.goal ?? title).trim();
      const projData: ProjectDocumentData = {
        status: 'active',
        goal,
        attachedPlanIds: [],
        checklist: [
          { id: `p_${Date.now()}_1`, text: 'Specyfikacja', done: false },
          { id: `p_${Date.now()}_2`, text: 'Implementacja', done: false },
        ],
      };
      const saved = await workspaceService.createObject(
        { kind: 'project', title, data: projData },
        isGuest,
      );
      let canvasElementId: string | undefined;
      if (rawArgs.placeOnCanvas !== false) {
        canvasElementId = upsertLinkedElementOnCanvas(ctx, saved);
        const projectEl = ctx.state.elements.find((e) => e.id === canvasElementId);
        if (projectEl && typeof rawArgs.initialNoteText === 'string' && rawArgs.initialNoteText.trim()) {
          const noteRes = buildProjectChildElements({
            projectElement: projectEl,
            allElements: ctx.state.elements,
            kind: 'note',
            text: rawArgs.initialNoteText.trim(),
          });
          if (noteRes.updatedProject) {
            const pIdx = ctx.state.elements.findIndex((e) => e.id === noteRes.updatedProject!.id);
            if (pIdx >= 0) ctx.state.elements[pIdx] = noteRes.updatedProject;
          }
          ctx.state.elements.push(noteRes.createdElement);
          ctx.changedElements = true;
        }
        const updatedProjEl = ctx.state.elements.find((e) => e.id === canvasElementId);
        if (updatedProjEl && typeof rawArgs.initialText === 'string' && rawArgs.initialText.trim()) {
          const textRes = buildProjectChildElements({
            projectElement: updatedProjEl,
            allElements: ctx.state.elements,
            kind: 'text',
            text: rawArgs.initialText.trim(),
          });
          if (textRes.updatedProject) {
            const pIdx = ctx.state.elements.findIndex((e) => e.id === textRes.updatedProject!.id);
            if (pIdx >= 0) ctx.state.elements[pIdx] = textRes.updatedProject;
          }
          ctx.state.elements.push(textRes.createdElement);
          ctx.changedElements = true;
        }
      }
      return log(true, `Utworzono projekt "${title}" z ramką na Canvas.`, {
        objectId: saved.id,
        link: `workspace://project/${encodeURIComponent(saved.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_attach_link_to_canvas') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull(objectId, ctx, isGuest);
      if (!obj) return log(false, `Nie znaleziono obiektu Workspace "${objectId}".`);
      const filePath = typeof rawArgs.filePath === 'string' ? rawArgs.filePath.trim() : undefined;
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, obj, filePath);
      return log(true, `Dodano link "${obj.title}" na Canvas.`, {
        objectId: obj.id,
        canvasElementId,
      });
    }

    if (name === 'workspace_edit_note') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull<WorkspaceObject<NoteDocumentData>>(
        objectId,
        ctx,
        isGuest,
        'note',
      );
      if (!obj) return log(false, `Nie znaleziono notatki "${objectId}".`);
      const curData = obj.data ?? createDefaultNoteData(obj.title);
      const edited = applyNoteAiEditPlan(obj.title, curData.blocks ?? [], {
        mode: (rawArgs.mode as 'patch' | 'replace' | 'append') ?? 'patch',
        title: typeof rawArgs.title === 'string' ? rawArgs.title : undefined,
        operations: Array.isArray(rawArgs.operations)
          ? (rawArgs.operations as NoteAiEditOperation[])
          : undefined,
        blocks: Array.isArray(rawArgs.blocks)
          ? (rawArgs.blocks as Array<{ type?: string; content?: string; data?: Record<string, unknown> }>)
          : undefined,
      });
      const updated = await workspaceService.updateObject(
        obj.id,
        {
          title: edited.title,
          data: { ...curData, blocks: edited.blocks },
          saveVersion: true,
          versionSummary: `AI: ${edited.summary}`,
        },
        isGuest,
      );
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, updated);
      return log(true, `Edytowano notatkę "${updated.title}" (${edited.summary}).`, {
        objectId: updated.id,
        link: `workspace://note/${encodeURIComponent(updated.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_edit_database') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull<WorkspaceObject<DatabaseDocumentData>>(
        objectId,
        ctx,
        isGuest,
        'database',
      );
      if (!obj) return log(false, `Nie znaleziono bazy danych "${objectId}".`);
      const dbData: DatabaseDocumentData = { ...(obj.data ?? createDefaultDatabaseData()) };
      const nextProps = [...(dbData.properties ?? [])];
      for (const colName of Array.isArray(rawArgs.addColumns) ? rawArgs.addColumns.map(String) : []) {
        if (colName.trim() && !nextProps.some((p) => p.name.toLowerCase() === colName.trim().toLowerCase())) {
          nextProps.push(createDatabaseProperty('text', colName.trim()));
        }
      }
      const resolveProp = (k: string) =>
        nextProps.find((p) => p.id === k || p.name.toLowerCase() === k.toLowerCase())?.id ?? null;

      const delSet = new Set(Array.isArray(rawArgs.deleteRecordIds) ? rawArgs.deleteRecordIds.map(String) : []);
      const nextRecords = [...(dbData.records ?? [])].filter((r) => !delSet.has(r.id));

      for (const upd of Array.isArray(rawArgs.updateRecords)
        ? (rawArgs.updateRecords as Array<{ id?: string; index?: number; values?: Record<string, unknown> }>)
        : []) {
        if (!upd?.values || typeof upd.values !== 'object') continue;
        const patchVals: Record<string, string | number | boolean> = {};
        for (const [k, v] of Object.entries(upd.values)) {
          const pid = resolveProp(k);
          if (pid && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
            patchVals[pid] = v;
          }
        }
        const idxs =
          upd.id?.toLowerCase() === 'all'
            ? nextRecords.map((_, i) => i)
            : typeof upd.id === 'string'
              ? [nextRecords.findIndex((r) => r.id === upd.id)].filter((i) => i >= 0)
              : typeof upd.index === 'number' && upd.index >= 0 && upd.index < nextRecords.length
                ? [upd.index]
                : [];
        for (const i of idxs) {
          nextRecords[i] = {
            ...nextRecords[i],
            values: { ...nextRecords[i].values, ...patchVals },
            updatedAt: new Date().toISOString(),
          };
        }
      }

      for (const rawRow of Array.isArray(rawArgs.addRecords)
        ? (rawArgs.addRecords as Array<Record<string, unknown>>)
        : []) {
        if (!rawRow || typeof rawRow !== 'object') continue;
        const vals: Record<string, string | number | boolean> = {};
        for (const [k, v] of Object.entries(rawRow)) {
          const pid = resolveProp(k);
          if (pid && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) {
            vals[pid] = v;
          }
        }
        nextRecords.push(createDatabaseRecord(nextProps, vals));
      }

      const nextTitle = typeof rawArgs.title === 'string' && rawArgs.title.trim() ? rawArgs.title.trim() : obj.title;
      const updated = await workspaceService.updateObject(
        obj.id,
        {
          title: nextTitle,
          data: { ...dbData, properties: nextProps, records: nextRecords },
          saveVersion: true,
          versionSummary: 'AI edytowało rekordy/kolumny bazy',
        },
        isGuest,
      );
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, updated);
      return log(true, `Edytowano bazę "${updated.title}" (${nextRecords.length} rekordów).`, {
        objectId: updated.id,
        link: `workspace://database/${encodeURIComponent(updated.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_edit_keep') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull<WorkspaceObject<KeepDocumentData>>(
        objectId,
        ctx,
        isGuest,
        'keep',
      );
      if (!obj) return log(false, `Nie znaleziono tablicy Keep "${objectId}".`);
      let items = [...(obj.data?.items ?? [])];
      const ops = Array.isArray(rawArgs.operations)
        ? (rawArgs.operations as Array<Record<string, unknown>>)
        : [];
      for (const op of ops) {
        const opName = String(op.op ?? 'update');
        if (opName === 'add') {
          const hex = KEEP_COLORS.find((c) => c.id === op.colorId)?.hex ?? KEEP_COLORS[0].hex;
          items.unshift(
            createKeepItem({
              title: typeof op.title === 'string' ? op.title : 'Karta Keep AI',
              body: typeof op.body === 'string' ? op.body : '',
              kind: (op.kind as 'note' | 'checklist' | 'snippet' | 'link') ?? 'note',
              color: hex,
              tags: Array.isArray(op.tags) ? op.tags.map(String) : [],
              pinned: Boolean(op.pinned),
            }),
          );
          continue;
        }
        const rawId = typeof op.id === 'string' ? op.id : '';
        const targetIdxs =
          rawId.toLowerCase() === 'all'
            ? items.map((_, i) => i)
            : rawId
              ? [items.findIndex((it) => it.id === rawId)].filter((i) => i >= 0)
              : typeof op.index === 'number' && op.index >= 0 && op.index < items.length
                ? [op.index]
                : [];
        if (opName === 'delete') {
          const delSet = new Set(targetIdxs);
          items = items.filter((_, i) => !delSet.has(i));
        } else {
          const hex = typeof op.colorId === 'string' ? KEEP_COLORS.find((c) => c.id === op.colorId)?.hex : undefined;
          for (const i of targetIdxs) {
            items[i] = {
              ...items[i],
              ...(typeof op.title === 'string' ? { title: op.title } : {}),
              ...(typeof op.body === 'string' ? { body: op.body } : {}),
              ...(hex ? { color: hex } : {}),
              ...(Array.isArray(op.tags) ? { tags: op.tags.map(String) } : {}),
              ...(typeof op.pinned === 'boolean' ? { pinned: op.pinned } : {}),
              updatedAt: new Date().toISOString(),
            };
          }
        }
      }
      const updated = await workspaceService.updateObject(
        obj.id,
        { data: { items }, saveVersion: true, versionSummary: 'AI edytowało karty Keep' },
        isGuest,
      );
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, updated);
      return log(true, `Zaktualizowano Keep "${updated.title}" (${items.length} kart).`, {
        objectId: updated.id,
        link: `workspace://keep/${encodeURIComponent(updated.id)}`,
        canvasElementId,
      });
    }

    if (name === 'workspace_edit_project') {
      const objectId = String(rawArgs.objectId ?? '').trim();
      const obj = await resolveWorkspaceObjectOrNull<WorkspaceObject<ProjectDocumentData>>(
        objectId,
        ctx,
        isGuest,
        'project',
      );
      if (!obj) return log(false, `Nie znaleziono projektu "${objectId}".`);
      const prev = obj.data ?? { status: 'active' as const, goal: '', attachedPlanIds: [], checklist: [] };
      const checklist = [...(prev.checklist ?? [])];
      for (const m of Array.isArray(rawArgs.addMilestones) ? rawArgs.addMilestones.map(String) : []) {
        if (m.trim()) checklist.push({ id: makeLocalId('pchk'), text: m.trim(), done: false });
      }
      for (const t of Array.isArray(rawArgs.toggleMilestones)
        ? (rawArgs.toggleMilestones as Array<{ index?: number; done?: boolean }>)
        : []) {
        if (typeof t.index === 'number' && checklist[t.index]) {
          checklist[t.index] = { ...checklist[t.index], done: Boolean(t.done) };
        }
      }
      const nextTitle = typeof rawArgs.title === 'string' && rawArgs.title.trim() ? rawArgs.title.trim() : obj.title;
      const nextData: ProjectDocumentData = {
        ...prev,
        goal: typeof rawArgs.goal === 'string' ? rawArgs.goal : prev.goal,
        status: (rawArgs.status as ProjectDocumentData['status']) ?? prev.status,
        owner: typeof rawArgs.owner === 'string' ? rawArgs.owner : prev.owner,
        checklist,
      };
      const updated = await workspaceService.updateObject(
        obj.id,
        { title: nextTitle, data: nextData, saveVersion: true, versionSummary: 'AI edytowało projekt' },
        isGuest,
      );
      const canvasElementId = upsertLinkedElementOnCanvas(ctx, updated);
      return log(true, `Zaktualizowano projekt "${updated.title}".`, {
        objectId: updated.id,
        link: `workspace://project/${encodeURIComponent(updated.id)}`,
        canvasElementId,
      });
    }

    return log(false, `Nieznane narzędzie Workspace: ${name}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Błąd wykonania narzędzia Workspace';
    return log(false, msg);
  }
}
