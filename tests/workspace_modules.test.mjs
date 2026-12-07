import test from 'node:test';
import assert from 'node:assert/strict';

import {
  NOTE_BLOCK_CATALOG,
  createDefaultNoteData,
  createNoteBlock,
} from '../src/modules/notes/blocks/noteBlockTypes.ts';
import {
  convertCanvasElementsToNoteBlocks,
  convertNoteDocumentToCanvasElements,
} from '../src/modules/notes/ai/notesCanvasBridge.ts';
import {
  DATABASE_PROPERTY_CATALOG,
  createDatabaseProperty,
  createDatabaseRecord,
  createDefaultDatabaseData,
} from '../src/modules/database/properties/databasePropertyTypes.ts';
import {
  convertDatabaseToCanvasElements,
  evaluateFormulaCell,
  evaluateRollupCell,
  exportDatabaseToCsv,
  filterAndSortRecords,
} from '../src/modules/database/records/databaseEngine.ts';
import {
  appendKeepItemToDatabase,
  convertKeepItemToNoteData,
  convertKeepItemsToCanvasElements,
  createKeepItem,
} from '../src/modules/keep/keepEngine.ts';
import { parseTsxAst } from '../src/code/TsxAstParser.ts';
import { parseCodeToAstSummary } from '../src/code/CodeAstEngine.ts';
import { buildWorkspaceContextPacket } from '../src/core/context/ContextEngine.ts';
import {
  redactSensitiveTextForAi,
  requiresDestructiveConfirmation,
} from '../src/core/permissions/AiPrivacyGuard.ts';
import { SemanticGraphEngine } from '../src/semantic/SemanticGraphEngine.ts';
import {
  buildProjectChildElements,
  buildWorkspaceLinkElement,
  buildWorkspaceUri,
  getElementWorkspaceLink,
  parseWorkspaceUri,
  refreshWorkspaceElementFromObject,
} from '../src/canvas/workspace/WorkspaceCanvasBridge.ts';
import { extractMentionedCollaborators } from '../src/canvas/collaboration/CollaborationEngine.ts';
import { resolveWorkTier } from '../src/canvas/ai/pipeline/AutonomousAgent.ts';
import { inferAiTargetFromPrompt } from '../src/core/context/inferWorkspaceTarget.ts';
import { PUTER_CANVAS_TOOLS } from '../src/canvas/ai/canvasToolDefinitions.ts';
import { WORKSPACE_AI_TOOLS, executeWorkspaceAiToolCall } from '../src/canvas/ai/workspaceAiTools.ts';
import { selectRelevantCanvasTools } from '../src/canvas/ai/dynamicToolSelector.ts';
import { applyNoteAiEditPlan, parseMarkdownTextToNoteBlocks } from '../src/modules/notes/ai/notesAiEngine.ts';
import { runStage01IntentAnalysis } from '../src/canvas/ai/pipeline/stage01IntentAnalysis.ts';

function makeObj(partial) {
  return {
    id: partial.id || 'obj_1',
    projectId: partial.projectId ?? null,
    kind: partial.kind || 'note',
    title: partial.title || 'Test Object',
    description: partial.description || '',
    icon: partial.icon || '📄',
    color: partial.color || '#6366f1',
    tags: partial.tags || [],
    linkedCanvasId: null,
    isPinned: false,
    isArchived: false,
    version: 1,
    data: partial.data,
    updatedAt: '2026-12-06T00:00:00Z',
    createdAt: '2026-12-06T00:00:00Z',
  };
}

test('Notes Engine exposes 25 block types and syncs bidirectionally with Canvas', () => {
  assert.equal(NOTE_BLOCK_CATALOG.length, 25);
  const uniqueTypes = new Set(NOTE_BLOCK_CATALOG.map((b) => b.type));
  assert.equal(uniqueTypes.size, 25);

  const noteData = createDefaultNoteData('Specyfikacja API');
  noteData.blocks.push(
    createNoteBlock('checklist', 'Wdrożyć endpointy REST', { checked: true }),
    createNoteBlock('callout', 'Uwaga na limit rozmiaru payloadu', { tone: 'warning' }),
    createNoteBlock('code', 'export const ok = true;', { language: 'typescript' }),
  );

  const canvasEls = convertNoteDocumentToCanvasElements('Specyfikacja API', noteData, {
    startX: 100,
    startY: 100,
    wrapInFrame: true,
  });
  assert.ok(canvasEls.length >= 4);
  assert.equal(canvasEls[0].type, 'frame');

  const roundTripped = convertCanvasElementsToNoteBlocks(canvasEls.filter((e) => e.type !== 'frame'));
  assert.ok(roundTripped.length >= 2);
});

test('Database Engine supports 25 property types, SafeExpression formulas, rollups, CSV and Canvas sync', () => {
  assert.equal(DATABASE_PROPERTY_CATALOG.length, 25);
  const uniqueProps = new Set(DATABASE_PROPERTY_CATALOG.map((p) => p.type));
  assert.equal(uniqueProps.size, 25);

  const db = createDefaultDatabaseData();
  const priceProp = createDatabaseProperty('number', 'Cena');
  const qtyProp = createDatabaseProperty('number', 'Ilość');
  const formulaProp = createDatabaseProperty('formula', 'Suma', {
    formulaExpression: 'cena * ilosc',
  });
  db.properties.push(priceProp, qtyProp, formulaProp);

  const r1 = createDatabaseRecord(db.properties, {
    [db.properties[0].id]: 'Moduł Notes',
    [priceProp.id]: 120,
    [qtyProp.id]: 3,
  });
  const r2 = createDatabaseRecord(db.properties, {
    [db.properties[0].id]: 'Moduł IDE',
    [priceProp.id]: 80,
    [qtyProp.id]: 2,
  });
  db.records = [r1, r2];

  assert.equal(evaluateFormulaCell(formulaProp, r1, db.properties), 360);
  assert.equal(evaluateFormulaCell(formulaProp, r2, db.properties), 160);

  // Rollup across child database
  const childDoneProp = createDatabaseProperty('checkbox', 'Ukończono');
  const childDb = {
    ...createDefaultDatabaseData(),
    properties: [createDatabaseProperty('title', 'Zadanie'), childDoneProp],
    records: [],
  };
  const c1 = createDatabaseRecord(childDb.properties, { [childDoneProp.id]: true });
  const c2 = createDatabaseRecord(childDb.properties, { [childDoneProp.id]: false });
  childDb.records = [c1, c2];

  const childDbObj1 = makeObj({
    id: 'db_c1',
    kind: 'database',
    title: 'Sub 1',
    data: { ...childDb, records: [c1] },
  });
  const childDbObj2 = makeObj({
    id: 'db_c2',
    kind: 'database',
    title: 'Sub 2',
    data: { ...childDb, records: [c1, c2] },
  });

  const relProp = createDatabaseProperty('relation', 'Podzadania', {
    relationTargetDbId: 'db_child',
  });
  r1.values[relProp.id] = [childDbObj1.id, childDbObj2.id];
  const rollupProp = createDatabaseProperty('rollup', 'Suma powiązanych rekordów', {
    rollupRelationPropertyId: relProp.id,
    rollupAggregation: 'sum',
  });

  const rollupSum = evaluateRollupCell(rollupProp, r1, [relProp], [childDbObj1, childDbObj2]);
  assert.equal(rollupSum, 3);

  const filtered = filterAndSortRecords(db.records, db.views[0], db.properties, 'IDE');
  assert.equal(filtered.length, 1);
  assert.ok(exportDatabaseToCsv(db).includes('Moduł Notes'));

  const canvasEls = convertDatabaseToCanvasElements('Zadania', db, { startX: 40, startY: 40 });
  assert.ok(canvasEls.some((e) => e.type === 'frame'));
});

test('Keep Engine converts quick captures to Note, Database and Canvas', () => {
  const item = createKeepItem({
    title: 'Pomysł IDE + Canvas',
    body: 'Pliki TSX przypięte jako link na tablicy',
    kind: 'checklist',
    checklist: [
      { id: '1', text: 'Dodać real file link', done: true },
      { id: '2', text: 'Dodać collab ping', done: false },
    ],
    tags: ['canvas', 'ide'],
  });

  const noteConverted = convertKeepItemToNoteData(item);
  assert.equal(noteConverted.title, 'Pomysł IDE + Canvas');
  assert.ok(noteConverted.data.blocks.some((b) => b.type === 'todo_list'));

  const db = appendKeepItemToDatabase(item, createDefaultDatabaseData());
  assert.ok(db.records.some((r) => String(Object.values(r.values)).includes('Pomysł IDE + Canvas')));

  const els = convertKeepItemsToCanvasElements([item], 50, 50);
  assert.equal(els.length, 1);
  assert.equal(els[0].type, 'note');
});

test('TsxAstParser handles TypeScript generics, imports/exports, functions and syntax diagnostics', () => {
  const validSource = [
    "import { useState } from 'react';",
    'export function Widget<T extends { id: string }>(items: Array<Record<string, T>>) {',
    '  return <section className="card"><span>{items.length > 0 ? "ok" : "empty"}</span></section>;',
    '}',
  ].join('\n');

  const parsed = parseTsxAst(validSource, 'tsx');
  assert.equal(parsed.diagnostics.length, 0);
  assert.deepEqual(parsed.imports.map((i) => i.source), ['react']);
  assert.ok(parsed.exports.includes('Widget'));
  assert.ok(parsed.functions.includes('Widget'));
  assert.equal(parsed.nodes[0].tagName, 'section');

  const summary = parseCodeToAstSummary(validSource);
  assert.equal(summary.nodes.length > 0, true);
  assert.equal(summary.componentName, 'Widget');

  const broken = parseTsxAst('<div><span>brak zamknięcia</div>', 'tsx');
  assert.ok(broken.diagnostics.length > 0);
  assert.equal(broken.diagnostics[0].line, 1);
});

test('AiPrivacyGuard redacts secrets and requires destructive confirmation', () => {
  const raw = 'Connect using sk-abc12345678901234567890123456 and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaaa.bbbb token';
  const redacted = redactSensitiveTextForAi(raw);
  assert.equal(redacted.redactedCount >= 2, true);
  assert.ok(!redacted.sanitized.includes('sk-abc123456789'));
  assert.ok(!redacted.sanitized.includes('eyJhbGciOiJIUzI1NiI'));

  const destructiveCheck = requiresDestructiveConfirmation({
    items: [{ kind: 'removed', id: 'el_1', elementType: 'rectangle', label: 'Box' }],
    addedCount: 0,
    modifiedCount: 0,
    deletedCount: 2,
    conflictCount: 0,
  });
  assert.equal(destructiveCheck.required, true);

  const noteObj = makeObj({
    id: 'n_sec',
    kind: 'note',
    title: 'Tajne notatki',
    data: {
      blocks: [createNoteBlock('paragraph', 'Klucz: gsk_secretKey123456789012345678')],
      documentConfig: { font: 'sans', pageWidth: 'normal', showCover: false, showOutline: false, attachedPlanIds: [] },
    },
  });
  const packet = buildWorkspaceContextPacket({ sourceObjects: [noteObj] });
  assert.equal(packet.items.length, 1);
  assert.ok(!packet.promptText.includes('gsk_secretKey123456789'));
  assert.ok(packet.redactedSecretsCount >= 1);
});

test('WorkspaceCanvasBridge links Real IDE files, Databases and Project nested Note/Text on Canvas', () => {
  const ideUri = buildWorkspaceUri('ide', 'ide_1', 'src/App.tsx');
  assert.equal(ideUri, 'workspace://ide/ide_1?file=src%2FApp.tsx');
  const parsedUri = parseWorkspaceUri(ideUri);
  assert.deepEqual(parsedUri, { kind: 'ide', objectId: 'ide_1', filePath: 'src/App.tsx' });

  const ideData = {
    activeFilePath: 'src/App.tsx',
    files: {
      'src/App.tsx': {
        path: 'src/App.tsx',
        language: 'tsx',
        content: 'export function App() { return <h1>Hello Real File</h1>; }',
        updatedAt: Date.now(),
      },
    },
    attachedPlanIds: [],
    snapshots: [],
    terminalLogs: [],
  };
  const ideObj = makeObj({ id: 'ide_1', kind: 'ide', title: 'Moja Aplikacja', data: ideData });
  const fileEl = buildWorkspaceLinkElement(ideObj, { x: 100, y: 100, filePath: 'src/App.tsx' });
  assert.equal(fileEl.link, ideUri);
  assert.ok(String(fileEl.customData?.frontendCode?.html ?? '').includes('src/App.tsx'));
  assert.deepEqual(getElementWorkspaceLink(fileEl)?.filePath, 'src/App.tsx');

  // Mutate real file and refresh Canvas element in place
  ideData.files['src/App.tsx'].content = 'export function App() { return <h1>Updated Real File</h1>; }';
  const refreshed = refreshWorkspaceElementFromObject(fileEl, ideObj);
  assert.ok(String(refreshed.customData?.frontendCode?.html ?? '').includes('Updated Real File'));

  // Database link element renders HTML table preview
  const dbObj = makeObj({ id: 'db_1', kind: 'database', title: 'Sprint Backlog', data: createDefaultDatabaseData() });
  const dbEl = buildWorkspaceLinkElement(dbObj, { x: 460, y: 100 });
  assert.equal(dbEl.link, 'workspace://database/db_1');
  assert.ok(String(dbEl.customData?.frontendCode?.html ?? '').includes('<table'));

  // Project container frame allows nesting child Note and Text directly inside
  const projObj = makeObj({
    id: 'proj_1',
    kind: 'project',
    title: 'Launch Q1',
    data: { status: 'active', goal: 'Deliver v3', attachedPlanIds: [], checklist: [] },
  });
  const projFrame = buildWorkspaceLinkElement(projObj, { x: 50, y: 400 });
  assert.equal(projFrame.type, 'frame');

  const linkedNoteObj = makeObj({
    id: 'note_child',
    kind: 'note',
    title: 'Checklist Wdrożenia',
    data: createDefaultNoteData('Checklist Wdrożenia'),
  });
  const child1 = buildProjectChildElements({
    projectElement: projFrame,
    allElements: [projFrame],
    kind: 'note',
    text: '',
    linkedNoteObj,
  });
  assert.equal(child1.createdElement.frameId, projFrame.id);
  assert.equal(child1.createdElement.link, 'workspace://note/note_child');

  const child2 = buildProjectChildElements({
    projectElement: child1.updatedProject ?? projFrame,
    allElements: [projFrame, child1.createdElement],
    kind: 'text',
    text: 'Krótki opis zadania pod projektem',
  });
  assert.equal(child2.createdElement.type, 'text');
  assert.equal(child2.createdElement.frameId, projFrame.id);
});

test('SemanticGraphEngine ingests workspace objects + relations and CollaborationEngine extracts @mentions', () => {
  const graph = new SemanticGraphEngine();
  const noteObj = makeObj({ id: 'n1', kind: 'note', title: 'Wymagania', data: createDefaultNoteData('Wymagania') });
  const dbObj = makeObj({ id: 'd1', kind: 'database', title: 'Zadania', data: createDefaultDatabaseData() });
  const syncRes = graph.syncFromWorkspaceObjects(
    [noteObj, dbObj],
    [{ id: 'r1', sourceId: 'n1', targetId: 'd1', relationType: 'plan_for', metadata: {}, createdAt: '' }],
  );
  assert.equal(syncRes.nodeCount >= 2, true);
  assert.equal(syncRes.edgeCount >= 1, true);

  const collabs = [
    { id: 'c1', name: 'Anna Kowalska', color: '#6366f1', lastSeen: Date.now() },
    { id: 'c2', name: 'Marek_Dev', color: '#10b981', lastSeen: Date.now() },
  ];
  const mentioned = extractMentionedCollaborators('Hej @Anna oraz @Marek_Dev spójrzcie na #IDE', collabs);
  assert.deepEqual(mentioned, ['Anna Kowalska', 'Marek_Dev']);
});

test('AutonomousAgent resolveWorkTier routes Instant, Smart, Advanced and Autonomous tiers', () => {
  const emptyVisible = {
    elements: [],
    files: {},
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'dark',
  };
  assert.equal(resolveWorkTier('cokolwiek', emptyVisible, 'instant'), 'instant');
  assert.equal(resolveWorkTier('cokolwiek', emptyVisible, 'smart'), 'smart');
  assert.equal(resolveWorkTier('cokolwiek', emptyVisible, 'advanced'), 'advanced');
  assert.equal(resolveWorkTier('cokolwiek', emptyVisible, 'autonomous'), 'autonomous');
});

test('Home inferAiTargetFromPrompt classifies Polish inflections and disambiguates diagram vs database', () => {
  assert.equal(inferAiTargetFromPrompt('diagram bazy danych sklepu'), 'canvas');
  assert.equal(inferAiTargetFromPrompt('utwórz bazę danych klientów CRM'), 'database');
  assert.equal(inferAiTargetFromPrompt('zrób notatkę z wymaganiami MVP'), 'note');
  assert.equal(inferAiTargetFromPrompt('napisz komponent logowania w React TSX'), 'ide');
  assert.equal(inferAiTargetFromPrompt('szybka karteczka keep przypomnienie'), 'keep');
  assert.equal(inferAiTargetFromPrompt('utwórz nowy projekt uruchomienia MVP'), 'project');
});

test('WORKSPACE_AI_TOOLS keep 36 default Canvas tools intact and execute IDE/Note/DB/Keep/Project creation and editing with Canvas links', async () => {
  assert.equal(PUTER_CANVAS_TOOLS.length, 36);
  assert.equal(WORKSPACE_AI_TOOLS.length, 13);

  const editScopeIntent = runStage01IntentAnalysis({
    prompt: 'zmień kolor na niebieski',
    hasExistingElements: true,
    hasSelection: false,
  });
  assert.equal(editScopeIntent.editScope, 'modify_selected');

  const mdParsed = parseMarkdownTextToNoteBlocks('# Psy\n\nPsy to wierne zwierzęta.\n- Codzienny spacer\n- [ ] Karma i woda', 'Psy');
  assert.equal(mdParsed.title, 'Psy');
  assert.ok(mdParsed.blocks.some((b) => b.type === 'todo_list'));

  const editTools = selectRelevantCanvasTools('zmień tekst', { elementCount: 3, mode: 'smart' });
  assert.ok(editTools.selectedNames.includes('update_elements'));
  assert.ok(editTools.selectedNames.includes('delete_elements'));
  assert.ok(editTools.selectedNames.includes('set_element_frontend_code'));

  const baseBlocks = [
    createNoteBlock('heading1', 'Stary tytuł'),
    createNoteBlock('paragraph', 'Akapit do edycji'),
    createNoteBlock('paragraph', 'Akapit do usunięcia'),
  ];
  const noteEdited = applyNoteAiEditPlan(
    'Stary tytuł',
    baseBlocks,
    {
      mode: 'patch',
      title: 'Psy i opieka',
      operations: [
        { op: 'update', index: 1, content: 'Psy wymagają codziennego spaceru.' },
        { op: 'delete', index: 2 },
        { op: 'append', type: 'callout', content: 'Karma bogata w białko' },
      ],
    },
    null,
  );
  assert.equal(noteEdited.title, 'Psy i opieka');
  assert.equal(noteEdited.blocks.length, 3);
  assert.equal(noteEdited.blocks[1].content, 'Psy wymagają codziennego spaceru.');

  const defaultSel = selectRelevantCanvasTools('dodaj plik src/LoginForm.tsx w IDE', { mode: 'deep' });
  assert.equal(defaultSel.totalAvailable, 36);
  assert.ok(!defaultSel.selectedNames.includes('workspace_create_ide_file'));

  const wsSel = selectRelevantCanvasTools('dodaj plik src/LoginForm.tsx w IDE', {
    includeWorkspaceTools: true,
    mode: 'smart',
  });
  assert.ok(wsSel.selectedNames.includes('workspace_create_ide_file'));
  assert.ok(wsSel.selectedNames.includes('workspace_list_objects'));

  const prevStorage = globalThis.localStorage;
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    clear: () => mem.clear(),
  };

  try {
    const ctx = {
      state: {
        elements: [],
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      refMap: new Map(),
      lastCreatedIds: [],
      logs: [],
      changedElements: false,
      changedCamera: false,
      changedTheme: false,
      changedTool: false,
      changedSelection: false,
    };

    const ideRes = await executeWorkspaceAiToolCall(
      'workspace_create_ide_file',
      {
        filePath: 'src/LoginForm.tsx',
        content: 'export function LoginForm() { return <form>Logowanie</form>; }',
        projectTitle: 'Panel Klienta',
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(ideRes.ok, true);
    assert.ok(String(ideRes.link).startsWith('workspace://ide/'));
    assert.equal(ctx.state.elements.length, 1);

    const editRes = await executeWorkspaceAiToolCall(
      'workspace_edit_ide_file',
      {
        objectId: ideRes.objectId,
        filePath: 'src/LoginForm.tsx',
        content: 'export function LoginForm() { return <form>Zaloguj się v2</form>; }',
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editRes.ok, true);
    assert.ok(
      String(ctx.state.elements[0]?.customData?.frontendCode?.html ?? '').includes('Zaloguj'),
    );

    const noteRes = await executeWorkspaceAiToolCall(
      'workspace_create_note',
      { title: 'Specyfikacja', paragraphs: ['Cel: Logowanie OAuth2'], todoItems: ['Token JWT'] },
      ctx,
      { isGuest: true },
    );
    assert.equal(noteRes.ok, true);
    assert.ok(String(noteRes.link).startsWith('workspace://note/'));

    const dbRes = await executeWorkspaceAiToolCall(
      'workspace_create_database',
      {
        title: 'Sprint CRM',
        columns: ['Opis', 'Priorytet'],
        records: ['Auth flow'],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(dbRes.ok, true);
    assert.ok(String(dbRes.link).startsWith('workspace://database/'));

    const keepRes = await executeWorkspaceAiToolCall(
      'workspace_create_keep',
      {
        title: 'Pomysły Keep',
        items: ['Token HTTP-only', 'Refresh endpoint'],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(keepRes.ok, true);
    assert.ok(String(keepRes.link).startsWith('workspace://keep/'));

    const projRes = await executeWorkspaceAiToolCall(
      'workspace_create_project',
      { title: 'Launch v3', goal: 'Wdrożenie', initialNoteText: 'Checklist deployu', initialText: 'Notatka robocza' },
      ctx,
      { isGuest: true },
    );
    assert.equal(projRes.ok, true);
    assert.ok(ctx.state.elements.some((el) => el.type === 'frame' && el.link === projRes.link));

    const listRes = await executeWorkspaceAiToolCall('workspace_list_objects', { kind: 'all' }, ctx, {
      isGuest: true,
    });
    assert.equal(listRes.ok, true);
    assert.ok(Array.isArray(listRes.objects) && listRes.objects.length >= 5);

    const readRes = await executeWorkspaceAiToolCall(
      'workspace_read_object',
      { objectId: ideRes.objectId, filePath: 'src/LoginForm.tsx' },
      ctx,
      { isGuest: true },
    );
    assert.equal(readRes.ok, true);
    assert.ok(String(readRes.content).includes('Zaloguj'));

    const editNoteRes = await executeWorkspaceAiToolCall(
      'workspace_edit_note',
      {
        objectId: noteRes.objectId,
        title: 'Specyfikacja OAuth2 v2',
        operations: [{ op: 'update', index: 0, content: 'Specyfikacja OAuth2 v2' }],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editNoteRes.ok, true);

    const editDbRes = await executeWorkspaceAiToolCall(
      'workspace_edit_database',
      {
        objectId: dbRes.objectId,
        addColumns: ['Właściciel'],
        updateRecords: [{ id: 'all', values: { Priorytet: 'P0' } }],
        addRecords: [{ Opis: 'Refresh token' }],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editDbRes.ok, true);

    const editKeepRes = await executeWorkspaceAiToolCall(
      'workspace_edit_keep',
      {
        objectId: keepRes.objectId,
        operations: [{ op: 'update', index: 0, title: 'Token HTTP-only zaktualizowany', colorId: 'emerald' }],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editKeepRes.ok, true);

    const editProjRes = await executeWorkspaceAiToolCall(
      'workspace_edit_project',
      {
        objectId: projRes.objectId,
        status: 'review',
        addMilestones: ['Audyt bezpieczeństwa'],
        toggleMilestones: [{ index: 0, done: true }],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editProjRes.ok, true);
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});
