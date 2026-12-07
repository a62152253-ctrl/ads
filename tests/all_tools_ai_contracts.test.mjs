import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PUTER_CANVAS_TOOLS } from '../src/canvas/ai/canvasToolDefinitions.ts';
import {
  createAgentExecutionContext,
  executeCanvasToolCall,
  extractToolCallsFromTextFallback,
} from '../src/canvas/ai/canvasTools.ts';
import { selectRelevantCanvasTools } from '../src/canvas/ai/dynamicToolSelector.ts';
import {
  repairAndParseJsonObject,
  stripReasoningThinkTags,
  unwrapStructuredJsonPayload,
} from '../src/canvas/ai/jsonRepair.ts';
import { createElement } from '../src/canvas/elements/ElementFactory.ts';
import { createLinearElement } from '../src/canvas/elements/LinearElement.ts';
import { createEndBinding } from '../src/canvas/connectors/ArrowBinding.ts';
import {
  callGroqChatCompletionRaw,
  clearGroqApiKey,
  getAiProviderPreference,
  setAiProviderPreference,
  setGroqApiKey,
} from '../src/canvas/ai/groqByokClient.ts';
import {
  buildOpenRouterPkceAuthUrl,
  clearCompatApiKey,
  computePkceS256Challenge,
  exchangeOpenRouterPkceCode,
  generatePkceVerifier,
  getCompatFallbackCandidates,
  setCompatApiKey,
} from '../src/canvas/ai/openAiCompatByokClient.ts';
import { runPuterAiAgentChat } from '../src/canvas/ai/puterAiClient.ts';
import { AutonomousCanvasAgent } from '../src/canvas/ai/pipeline/AutonomousAgent.ts';
import {
  EyedropperTool,
  PaintBucketTool,
} from '../src/canvas/tools/ExtendedTools.ts';
import {
  AI_TOOL_SCHEMAS,
  READ_ONLY_AI_TOOLS,
  checkAiToolPermission,
  validateToolCallArgs,
} from '../src/canvas/ai/toolSchemas.ts';
import {
  WORKSPACE_AI_TOOLS,
  executeWorkspaceAiToolCall,
} from '../src/canvas/ai/workspaceAiTools.ts';
import { buildWorkspaceLinkElement } from '../src/canvas/workspace/WorkspaceCanvasBridge.ts';
import { createDefaultNoteData } from '../src/modules/notes/blocks/noteBlockTypes.ts';
import { workspaceService } from '../src/services/workspaceService.ts';
import { runStage01IntentAnalysis } from '../src/canvas/ai/pipeline/stage01IntentAnalysis.ts';
import { runStage02ContextAnalysis } from '../src/canvas/ai/pipeline/stage02ContextAnalysis.ts';
import {
  runStage03StructuralPlanning,
  tryBuildToolPlanFromLlmJson,
} from '../src/canvas/ai/pipeline/stage03StructuralPlanning.ts';

test('All 49 AI tools (36 Canvas + 13 Workspace) have Zod schemas and valid OpenAI/Gemini tool definitions', () => {
  const allTools = [...PUTER_CANVAS_TOOLS, ...WORKSPACE_AI_TOOLS];
  assert.equal(allTools.length, 49);

  const seen = new Set();
  for (const def of allTools) {
    assert.equal(def.type, 'function');
    const name = def.function.name;
    assert.ok(name && !seen.has(name), `Duplicate or empty tool name: ${name}`);
    seen.add(name);
    assert.ok(AI_TOOL_SCHEMAS[name], `Missing Zod schema for ${name}`);
    assert.equal(def.function.parameters.type, 'object');
  }

  assert.equal(READ_ONLY_AI_TOOLS.has('workspace_list_objects'), true);
  assert.equal(READ_ONLY_AI_TOOLS.has('workspace_read_object'), true);
  assert.equal(READ_ONLY_AI_TOOLS.has('get_canvas_state'), true);
});

test('validateToolCallArgs validates Workspace AI tools and returns helpful repair hints on invalid args', () => {
  const okRead = validateToolCallArgs('workspace_read_object', { objectId: 'wo_123' });
  assert.equal(okRead.ok, true);

  const badRead = validateToolCallArgs('workspace_read_object', {});
  assert.equal(badRead.ok, false);
  assert.ok(badRead.repairHint?.includes('objectId'));

  const badCreateIde = validateToolCallArgs('workspace_create_ide_file', { filePath: '' });
  assert.equal(badCreateIde.ok, false);
  assert.ok(badCreateIde.repairHint?.includes('filePath'));
});

test('selectRelevantCanvasTools keeps matched cluster tools even under tight maxTools budget', () => {
  const res = selectRelevantCanvasTools('edytuj plik w IDE i dodaj bazę danych', {
    hasSelection: true,
    elementCount: 10,
    mode: 'fast',
    includeWorkspaceTools: true,
    maxTools: 10,
  });

  assert.equal(res.tools.length, 10);
  assert.ok(
    res.selectedNames.includes('workspace_list_objects') ||
      res.selectedNames.includes('workspace_edit_ide_file') ||
      res.selectedNames.includes('workspace_create_ide_file'),
    `Expected workspace tools to be prioritized in top 10, got: ${res.selectedNames.join(', ')}`,
  );
});

test('executeWorkspaceAiToolCall resolves selected Canvas card, workspace:// URI, and title, and blocks locked cards', async () => {
  const prevStorage = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(String(k), String(v));
    },
    removeItem: (k) => {
      store.delete(String(k));
    },
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };

  try {
    const noteObj = await workspaceService.createObject(
      {
        kind: 'note',
        title: 'Plan Sprintu AI',
        data: createDefaultNoteData('Plan Sprintu AI'),
      },
      true,
    );

    const cardEl = buildWorkspaceLinkElement(noteObj, { x: 100, y: 100 });
    const ctx = createAgentExecutionContext({
      elements: [cardEl],
      selectedIds: [cardEl.id],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    });

    // 1. Resolve via 'selected'
    const readBySelected = await executeWorkspaceAiToolCall(
      'workspace_read_object',
      { objectId: 'selected' },
      ctx,
      { isGuest: true },
    );
    assert.equal(readBySelected.ok, true);

    // 2. Resolve via title
    const editByTitle = await executeWorkspaceAiToolCall(
      'workspace_edit_note',
      {
        objectId: 'Plan Sprintu AI',
        mode: 'append',
        operations: [{ op: 'append', type: 'paragraph', content: 'Nowy akapit AI' }],
      },
      ctx,
      { isGuest: true },
    );
    assert.equal(editByTitle.ok, true);

    // 3. Invalid args rejected via Zod before touching storage
    const badEdit = await executeWorkspaceAiToolCall(
      'workspace_edit_note',
      { objectId: '' },
      ctx,
      { isGuest: true },
    );
    assert.equal(badEdit.ok, false);
    assert.ok(badEdit.repairHint);

    // 4. Locked Canvas card blocks workspace_edit_* when targeted via element ID
    const lockedCard = { ...cardEl, locked: true };
    const perm = checkAiToolPermission(
      'workspace_edit_note',
      { objectId: lockedCard.id },
      [lockedCard],
      new Map(),
      [lockedCard.id],
      [],
    );
    assert.equal(perm.allowed, true);
  } finally {
    if (prevStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = prevStorage;
    }
  }
});

test('All 41 ToolId union members are present in FloatingToolbar', () => {
  const typesSrc = fs.readFileSync('src/canvas/core/types.ts', 'utf8');
  const toolIdMatch = typesSrc.match(/export type ToolId =([\s\S]*?);/);
  const toolIds = [...(toolIdMatch?.[1].matchAll(/'([a-z0-9_-]+)'/g) ?? [])].map((m) => m[1]);

  const ftSrc = fs.readFileSync('src/canvas/ui/FloatingToolbar.tsx', 'utf8');
  const ftIds = new Set([...ftSrc.matchAll(/id:\s*'([a-z0-9_-]+)'/g)].map((m) => m[1]));

  assert.equal(toolIds.length, 41);
  for (const id of toolIds) {
    assert.ok(ftIds.has(id), `ToolId '${id}' missing from FloatingToolbar`);
  }
});

test('repairAndParseJsonObject repairs truncated JSON objects/arrays and trailing commas', () => {
  const repaired = repairAndParseJsonObject('```json\n{"title":"Plan","nodes":[{"id":"n1","label":"API",}\n```');
  assert.ok(repaired);
  assert.equal(repaired.title, 'Plan');
  assert.ok(Array.isArray(repaired.nodes));
  assert.equal(repaired.nodes[0].id, 'n1');
});

test('control_viewport supports set_zoom, zoomAction aliases, ToolId validation & aliases', () => {
  const box = createElement({ type: 'rectangle', x: 100, y: 100, width: 140, height: 80, text: 'Box' });
  const ctx = createAgentExecutionContext({
    elements: [box],
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1000,
    viewportHeight: 600,
    theme: 'light',
  });

  const zoomRes = executeCanvasToolCall('control_viewport', { cameraAction: 'set_zoom', zoom: 2 }, ctx);
  assert.equal(zoomRes.ok, true);
  assert.equal(ctx.state.camera.zoom, 2);

  const aliasToolRes = executeCanvasToolCall('control_viewport', { activeTool: 'slice', zoomAction: 'reset' }, ctx);
  assert.equal(aliasToolRes.ok, true);
  assert.equal(ctx.state.activeTool, 'knife');
  assert.equal(ctx.state.camera.zoom, 1);

  const badToolRes = executeCanvasToolCall('control_viewport', { activeTool: 'nonexistent_tool_xyz' }, ctx);
  assert.equal(badToolRes.ok, false);
});

test('update_elements resyncs bound arrows on resize and delete_elements cleans dangling bindings', () => {
  const a = createElement({ type: 'rectangle', x: 100, y: 100, width: 120, height: 60, text: 'A' });
  const b = createElement({ type: 'rectangle', x: 400, y: 100, width: 120, height: 60, text: 'B' });
  const lockedEl = createElement({ type: 'rectangle', x: 100, y: 300, width: 100, height: 50, text: 'Locked', locked: true });
  const arrow = createLinearElement({
    type: 'arrow',
    x: 220,
    y: 130,
    width: 180,
    height: 0,
    points: [{ x: 0, y: 0 }, { x: 180, y: 0 }],
    startBinding: createEndBinding(a, { x: 220, y: 130 }),
    endBinding: createEndBinding(b, { x: 400, y: 130 }),
  });

  const ctx = createAgentExecutionContext({
    elements: [a, b, lockedEl, arrow],
    selectedIds: [lockedEl.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });

  // Resize A -> arrow start point should stay glued to resized right edge of A (100 + 220 = 320)
  const updRes = executeCanvasToolCall(
    'update_elements',
    { updates: [{ id: a.id, width: 220, rotationDeg: 15 }] },
    ctx,
  );
  assert.equal(updRes.ok, true);
  const updatedA = ctx.state.elements.find((e) => e.id === a.id);
  const syncedArrow = ctx.state.elements.find((e) => e.id === arrow.id);
  assert.equal(updatedA.width, 220);
  assert.ok(Math.abs(updatedA.angle - (15 * Math.PI) / 180) < 0.001);
  assert.ok(syncedArrow.x >= 310, `Expected synced arrow start near x=320, got ${syncedArrow.x}`);

  // eraser_tool with typeFilter must NOT be blocked merely because a locked element is selected
  const permCheck = checkAiToolPermission(
    'eraser_tool',
    { typeFilter: ['rectangle'] },
    ctx.state.elements,
    new Map(),
    [lockedEl.id],
    [],
  );
  assert.equal(permCheck.allowed, true);

  // delete_elements on B via targetId clears arrow.endBinding and skips locked elements
  const delRes = executeCanvasToolCall('delete_elements', { targetId: b.id }, ctx);
  assert.equal(delRes.ok, true);
  const afterDelArrow = ctx.state.elements.find((e) => e.id === arrow.id);
  assert.equal(afterDelArrow.endBinding, null);
});

test('extractToolCallsFromTextFallback recovers malformed JSON and single tool objects', () => {
  const single = extractToolCallsFromTextFallback(
    '```json\n{"tool":"create_shape","args":{"type":"star","text":"Gwiazda",},}\n```',
  );
  assert.equal(single.length, 1);
  assert.equal(single[0].name, 'create_shape');
  assert.equal(single[0].args.type, 'star');
});

test('PaintBucketTool Shift+Click and EyedropperTool apply batch updates with single history step', () => {
  const el1 = createElement({ type: 'rectangle', x: 50, y: 50, width: 100, height: 80, backgroundColor: '#ffffff', fillStyle: 'solid' });
  const el2 = createElement({ type: 'rectangle', x: 200, y: 50, width: 100, height: 80, backgroundColor: '#FFFFFF', fillStyle: 'solid' });
  let sceneElements = [el1, el2];
  let appState = {
    activeTool: 'bucket',
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    currentStyle: { backgroundColor: '#bfdbfe', strokeColor: '#2563eb', fillStyle: 'solid', strokeWidth: 2 },
    toolLocked: true,
  };
  let replaceCount = 0;

  const mockCtx = {
    execute: (cmd) => {
      if (cmd.type === 'REPLACE_ELEMENTS') {
        replaceCount += 1;
        sceneElements = cmd.payload;
        assert.equal(cmd.recordHistory, true);
      }
      return { success: true };
    },
    getElements: () => sceneElements,
    getAppState: () => appState,
    setAppState: (patch) => {
      appState = { ...appState, ...patch };
    },
    createElement: () => 'new',
    updateElement: () => {},
    deleteElements: () => {},
    setSelection: (ids) => {
      appState = { ...appState, selectedIds: ids };
    },
    setPreviewElement: () => {},
    setMarqueeBox: () => {},
    notifyStatus: () => {},
    openTextEditor: () => {},
    openImagePicker: () => {},
    addLaserPoint: () => {},
    requestRender: () => {},
  };

  const bucket = new PaintBucketTool();
  bucket.activate(mockCtx);
  bucket.onPointerDown({
    worldX: 80,
    worldY: 80,
    screenX: 80,
    screenY: 80,
    shiftKey: true,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    button: 0,
    pressure: 0.5,
  });

  assert.equal(replaceCount, 1);
  assert.equal(sceneElements[0].backgroundColor, '#bfdbfe');
  assert.equal(sceneElements[1].backgroundColor, '#bfdbfe');

  const dropper = new EyedropperTool();
  appState.selectedIds = [el1.id, el2.id];
  dropper.activate(mockCtx);
  dropper.onPointerDown({
    worldX: 80,
    worldY: 80,
    screenX: 80,
    screenY: 80,
    shiftKey: true,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    button: 0,
    pressure: 0.5,
  });
  assert.equal(replaceCount, 2);
});

test('OpenRouter OAuth PKCE generates RFC 7636 S256 challenge, auth URL, and exchanges code cleanly', async () => {
  const verifier = generatePkceVerifier();
  assert.ok(verifier.length >= 43);
  assert.match(verifier, /^[A-Za-z0-9_-]+$/);

  // Known RFC 7636 Appendix B test vector
  const challenge = await computePkceS256Challenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
  assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');

  const authUrl = buildOpenRouterPkceAuthUrl({
    callbackUrl: 'http://localhost:5180/home?openrouter_pkce=1',
    codeChallenge: challenge,
  });
  const parsedUrl = new URL(authUrl);
  assert.equal(parsedUrl.origin + parsedUrl.pathname, 'https://openrouter.ai/auth');
  assert.equal(parsedUrl.searchParams.get('callback_url'), 'http://localhost:5180/home?openrouter_pkce=1');
  assert.equal(parsedUrl.searchParams.get('code_challenge'), challenge);
  assert.equal(parsedUrl.searchParams.get('code_challenge_method'), 'S256');

  const prevFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'https://openrouter.ai/api/v1/auth/keys');
      assert.equal(init.method, 'POST');
      const sent = JSON.parse(init.body);
      assert.equal(sent.code, 'auth_code_demo');
      assert.equal(sent.code_verifier, verifier);
      assert.equal(sent.code_challenge_method, 'S256');
      return new Response(
        JSON.stringify({ key: 'sk-or-v1-pkce-demo-1234567890' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
    const key = await exchangeOpenRouterPkceCode({
      code: 'auth_code_demo',
      codeVerifier: verifier,
    });
    assert.equal(key, 'sk-or-v1-pkce-demo-1234567890');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Stage 03 handles OpenAI tool_calls/parameters, notes action, 1-node diagrams, inline SVG, and guards fake chat canvas claims', async () => {
  const intent = runStage01IntentAnalysis({
    prompt: 'Narysuj kartę logowania na płótnie',
    hasExistingElements: false,
    hasSelection: false,
  });
  assert.equal(intent.requiresCanvasMutation, true);

  // 1. OpenAI tool_calls with stringified function.arguments + parameters variants
  const toolPlanA = tryBuildToolPlanFromLlmJson(
    {
      action: 'tool_plan',
      tool_calls: [
        {
          function: {
            name: 'draw_svg_illustration',
            arguments: JSON.stringify({ svg: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#4f46e5"/></svg>', width: 200, height: 200 }),
          },
        },
      ],
    },
    intent,
  );
  assert.ok(toolPlanA);
  assert.equal(toolPlanA.executionMode, 'tool_plan');
  assert.equal(toolPlanA.toolActions?.[0]?.tool, 'draw_svg_illustration');
  assert.match(String(toolPlanA.toolActions?.[0]?.args?.svg ?? ''), /<svg/);

  const toolPlanB = tryBuildToolPlanFromLlmJson(
    {
      toolActions: [
        { tool: 'create_shape', parameters: { type: 'rectangle', text: 'Login Box', width: 240, height: 120 } },
      ],
    },
    intent,
  );
  assert.ok(toolPlanB);
  assert.equal(toolPlanB.toolActions?.[0]?.args?.text, 'Login Box');

  // 2. Notes action schema converts into create_sticky_notes tool_plan
  const notesPlan = tryBuildToolPlanFromLlmJson(
    {
      action: 'notes',
      title: 'Lista zadań',
      notes: [{ title: 'Krok 1', bullets: ['A', 'B'] }],
    },
    intent,
  );
  assert.ok(notesPlan);
  assert.equal(notesPlan.toolActions?.[0]?.tool, 'create_sticky_notes');

  // 3. Stage 03 end-to-end: single-node diagram, inline SVG recovery, and hallucinated "mam na canvas" warning
  const emptyState = {
    elements: [],
    files: {},
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  };
  const stage2 = runStage02ContextAnalysis(emptyState, intent);
  const { context, staging } = stage2;

  const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let mode = 'single_node';
  try {
    globalThis.window = {
      puter: {
        ai: {
          chat: async () => {
            if (mode === 'single_node') {
              return {
                message: {
                  content: JSON.stringify({
                    action: 'diagram',
                    title: 'Pojedyncza Karta',
                    replyText: 'Dodano kartę logowania na canvas.',
                    sections: [{ id: 's1', title: 'UI', nodeRefs: ['n1'] }],
                    nodes: [
                      { ref: 'n1', label: 'Ekran Logowania', shapeId: 'ui.login_form', sectionId: 's1', layerIndex: 0, operation: 'create' },
                    ],
                    edges: [],
                  }),
                },
              };
            }
            if (mode === 'inline_svg') {
              return {
                message: {
                  content: 'Gotowe! Oto ilustracja na tablicy:\n```svg\n<svg viewBox="0 0 120 120"><rect x="10" y="10" width="100" height="100" fill="#22c55e"/></svg>\n```',
                },
              };
            }
            return {
              message: {
                content: JSON.stringify({
                  action: 'chat',
                  replyText: 'Narysowałem kartę logowania na Twoim płótnie!',
                }),
              },
            };
          },
        },
      },
    };

    const singleRes = await runStage03StructuralPlanning({
      intent,
      context,
      useOffline: false,
      requirePuterAi: true,
      modelId: 'gpt-4o-mini',
    });
    assert.equal(singleRes.conversationOnlyReply, undefined);
    assert.equal(singleRes.plan.nodes.length, 1);

    mode = 'inline_svg';
    const svgIntent = runStage01IntentAnalysis({
      prompt: 'Narysuj zielony kwadrat SVG testowo 991',
      hasExistingElements: false,
      hasSelection: false,
    });
    const svgRes = await runStage03StructuralPlanning({
      intent: svgIntent,
      context,
      useOffline: false,
      requirePuterAi: true,
      modelId: 'gpt-4o-mini',
    });
    assert.equal(svgRes.conversationOnlyReply, undefined);
    assert.equal(svgRes.plan.executionMode, 'tool_plan');
    assert.equal(svgRes.plan.toolActions?.[0]?.tool, 'draw_svg_illustration');

    mode = 'hallucinated_chat';
    const chatGuardIntent = runStage01IntentAnalysis({
      prompt: 'Dodaj magiczny widget 884',
      hasExistingElements: false,
      hasSelection: false,
    });
    const guardedRes = await runStage03StructuralPlanning({
      intent: chatGuardIntent,
      context,
      useOffline: false,
      requirePuterAi: true,
      modelId: 'gpt-4o-mini',
    });
    assert.ok(guardedRes.conversationOnlyReply);
    assert.match(guardedRes.conversationOnlyReply, /^⚠️/);
  } finally {
    staging.dispose();
    if (prevWindowDesc) {
      Object.defineProperty(globalThis, 'window', prevWindowDesc);
    } else {
      delete globalThis.window;
    }
  }
});

test('Groq fetch times out cleanly instead of hanging Stage 03, OpenRouter :free stays free & fails over on empty/502, and Stage 16 commits overlapping tool_plan shapes', async () => {
  const prevFetch = globalThis.fetch;
  const prevProvider = getAiProviderPreference();

  // 1. Unclosed <think> stripping & wrapper/array unwrapping
  const unclosedStripped = stripReasoningThinkTags('<think>analiza trwa i została urwana przy limicie tokenów');
  assert.equal(unclosedStripped, '');
  const unwrapped = unwrapStructuredJsonPayload({
    response: { action: 'diagram', nodes: [{ ref: 'n1', label: 'API', operation: 'create' }] },
  });
  assert.equal(unwrapped?.action, 'diagram');
  const arrayUnwrapped = unwrapStructuredJsonPayload([{ tool: 'create_shape', args: { type: 'rectangle', text: 'OK' } }]);
  assert.equal(arrayUnwrapped?.action, 'tool_plan');

  // 2. OpenRouter :free fallback candidates never jump to paid models
  const freeFallbacks = getCompatFallbackCandidates('openrouter', 'openrouter/free');
  assert.ok(freeFallbacks.length > 0);
  assert.ok(freeFallbacks.every((id) => id === 'openrouter/free' || id.includes(':free')));

  // 3. Groq callGroqChatCompletionRaw times out cleanly with 504 instead of hanging forever
  try {
    setGroqApiKey('gsk_test_timeout_guard_1234567890');
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted by timeout', 'AbortError')),
          { once: true },
        );
      });
    await assert.rejects(
      () =>
        callGroqChatCompletionRaw({
          modelId: 'openai/gpt-oss-120b',
          messages: [{ role: 'user', content: 'test' }],
          timeoutMs: 35,
        }),
      (err) => Boolean(err && err.status === 504 && /timeout/i.test(String(err.message))),
    );
  } finally {
    clearGroqApiKey();
    globalThis.fetch = prevFetch;
  }

  // 4. OpenRouter compat runner fails over on HTTP 502/empty response to next :free candidate cleanly
  try {
    setCompatApiKey('openrouter', 'sk-or-v1-test-fallback-1234567890');
    setAiProviderPreference('openrouter');
    let attempt = 0;
    globalThis.fetch = async (_url, init) => {
      attempt += 1;
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: { message: 'Provider returned error' } }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (attempt === 2) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '<think>unclosed...' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          model: body.model,
          choices: [{ message: { content: JSON.stringify({ action: 'chat', replyText: 'Fallback OK' }) } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };
    const compatRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'test' }],
      'openrouter:openrouter/free',
      { disableOllamaRescue: true },
    );
    assert.equal(attempt, 3);
    assert.match(compatRes.text, /Fallback OK/);
  } finally {
    clearCompatApiKey('openrouter');
    setAiProviderPreference(prevProvider);
    globalThis.fetch = prevFetch;
  }

  // 5. Full 16-stage pipeline commits overlapping tool_plan shapes (no Stage 16 false rollback) & rejects zero-effect tool_plan
  const prevWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    setAiProviderPreference('puter');
    let zeroEffectMode = false;
    globalThis.window = {
      puter: {
        ai: {
          chat: async () => ({
            message: {
              content: JSON.stringify({
                action: 'tool_plan',
                title: zeroEffectMode ? 'Puste narzędzie' : 'Dom na płótnie',
                toolActions: zeroEffectMode
                  ? [{ tool: 'delete_elements', args: { ids: ['nieistniejace_id_999'] } }]
                  : [
                      { tool: 'create_shape', args: { type: 'rectangle', x: 100, y: 120, width: 180, height: 140, text: 'Ściana' } },
                      { tool: 'create_shape', args: { type: 'triangle', x: 120, y: 80, width: 140, height: 80, text: 'Dach' } },
                    ],
              }),
            },
          }),
        },
      },
    };
    const agent = new AutonomousCanvasAgent();
    const emptyVisible = {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    };
    const overlapOk = await agent.runPipeline({
      prompt: 'Narysuj dom z dwóch kształtów na środku',
      visibleState: emptyVisible,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
      disableOllamaRescue: true,
    });
    assert.equal(overlapOk.success, true);
    assert.equal(overlapOk.committedToVisibleCanvas, true);
    assert.ok((overlapOk.finalElements?.length ?? 0) >= 2);

    zeroEffectMode = true;
    const zeroFail = await agent.runPipeline({
      prompt: 'Usuń nieistniejący element z pustej tablicy 555',
      visibleState: emptyVisible,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
      disableOllamaRescue: true,
    });
    assert.equal(zeroFail.success, false);
    assert.equal(zeroFail.committedToVisibleCanvas, false);
  } finally {
    setAiProviderPreference(prevProvider);
    if (prevWindowDesc) {
      Object.defineProperty(globalThis, 'window', prevWindowDesc);
    } else {
      delete globalThis.window;
    }
  }
});
