import test from 'node:test';
import assert from 'node:assert/strict';

import { CanvasEngine } from '../src/canvas/core/CanvasEngine.ts';
import { Scene } from '../src/canvas/core/Scene.ts';
import { HistoryManager } from '../src/canvas/core/HistoryManager.ts';
import { createElement } from '../src/canvas/elements/ElementFactory.ts';
import { SpatialIndex } from '../src/canvas/rendering/SpatialIndex.ts';
import { LayerInvalidationController } from '../src/canvas/rendering/RenderScheduler.ts';
import {
  sanitizeHtmlWithDomPurify,
  sanitizeCssStrictly,
  buildSandboxedHtmlDocument,
  WIDGET_SANDBOX_CSP,
} from '../src/canvas/smart/sanitizer.ts';
import {
  createSmartElement,
  getAllSmartManifests,
  getAllSmartTemplates,
} from '../src/canvas/smart/coreRegistry.ts';
import {
  adaptComponentSpec,
  selectComponentForPlanNode,
} from '../src/canvas/ai/staging/ComponentAdapter.ts';
import {
  ensureAllSmartCatalogsLoaded,
  ensureAllSmartTemplatesLoaded,
} from '../src/canvas/smart/lazyCatalog.ts';
import {
  PropertyClockRegistry,
  applyPropertyOps,
  diffElementsToPropertyOps,
} from '../src/canvas/collaboration/ConflictResolver.ts';
import { SceneSynchronizer } from '../src/canvas/collaboration/SceneSynchronizer.ts';
import { LocalSceneStorage } from '../src/canvas/persistence/LocalSceneStorage.ts';
import { AutosaveManager } from '../src/canvas/persistence/AutosaveManager.ts';
import {
  PUTER_CANVAS_TOOLS,
  createAgentExecutionContext,
  executeCanvasToolCall,
  resolveElementId,
} from '../src/canvas/ai/canvasTools.ts';
import { validateToolCallArgs } from '../src/canvas/ai/toolSchemas.ts';
import { selectRelevantCanvasTools } from '../src/canvas/ai/dynamicToolSelector.ts';
import { AutonomousCanvasAgent } from '../src/canvas/ai/pipeline/AutonomousAgent.ts';
import { analyzePipelineExecutionMetrics } from '../src/canvas/ai/pipeline/stageTelemetryAndBenchmarks.ts';
import { SemanticCanvasMemory } from '../src/intelligence/memory/SemanticCanvasMemory.ts';
import {
  applyPartialDiffSelection,
  buildAiDiffSummary,
  toggleDiffItemAccepted,
} from '../src/intelligence/diff/AiDiffPreview.ts';
import { AiBenchmarkSuite } from '../src/intelligence/benchmark/AiBenchmarkSuite.ts';
import { SemanticGraphEngine } from '../src/semantic/SemanticGraphEngine.ts';
import { VersionControlEngine } from '../src/versioning/VersionControlEngine.ts';
import { CopilotEngine } from '../src/intelligence/copilot/CopilotEngine.ts';
import {
  applySurgicalVisualPatchToCode,
  exportCanvasElementsToReactTsx,
  parseCodeToAstSummary,
} from '../src/code/CodeAstEngine.ts';
import { VirtualProjectManager } from '../src/code/VirtualProjectManager.ts';
import { evaluateSafeExpression } from '../src/simulation/SafeExpressionEvaluator.ts';
import { SimulationEngine } from '../src/simulation/SimulationEngine.ts';
import {
  BUILTIN_WORKFLOW_TEMPLATES,
  WorkflowEngine,
} from '../src/workflows/WorkflowEngine.ts';
import {
  PluginPermissionError,
  PluginSandboxRuntime,
  definePlugin,
} from '../src/plugins/PluginSdkRuntime.ts';
import { PermissionGuard } from '../src/core/permissions/PermissionGuard.ts';
import {
  AI_CATEGORY_LABELS,
  AI_PROVIDER_DIRECTORY,
  CURATED_GEMINI_MODELS,
  GEMINI_DEFAULT_MODEL,
  GROQ_DEFAULT_MODEL,
  clearCompatApiKey,
  clearGeminiApiKey,
  clearGroqApiKey,
  extractJsonBlock,
  formatAiProviderDisplayLabel,
  getAiProviderPreference,
  getGeminiApiKey,
  getGeminiModelId,
  getGroqApiKey,
  getGroqModelId,
  isGeminiConfigured,
  isGroqConfigured,
  maskGeminiKey,
  maskGroqKey,
  runPuterAiAgentChat,
  sanitizeToolsForGemini,
  setAiProviderPreference,
  setCompatApiKey,
  setCompatCustomBaseUrl,
  setCompatModelId,
  setGeminiApiKey,
  setGeminiModelId,
  setGroqApiKey,
  setGroqModelId,
  testCompatProviderConnection,
  testGeminiConnection,
} from '../src/canvas/ai/puterAiClient.ts';
import { sanitizeGeminiApiErrorText } from '../src/canvas/ai/geminiByokClient.ts';
import { sanitizeToolsForGroq, testGroqConnection } from '../src/canvas/ai/groqByokClient.ts';
import { sanitizeCompatApiErrorText } from '../src/canvas/ai/openAiCompatByokClient.ts';
import { computeCollisionFreeEdgeLabels } from '../src/canvas/connectors/ElbowRouting.ts';
import {
  getCustomComponentArchetypesList,
  synthesizeRichCustomComponent,
} from '../src/canvas/ai/customComponentStudio.ts';
import {
  buildRichNoteHtmlWidget,
  inferNotesBoardLayout,
  measureRichNoteSize,
  parseRichNoteVisual,
} from '../src/canvas/ai/richNotesEngine.ts';
import {
  buildNotesElements,
  generateLocalStructuredNotes,
} from '../src/canvas/ai/noteGenerator.ts';
import { exportSceneToSvgString } from '../src/canvas/persistence/ImageExportEngine.ts';
import {
  pickLightestOllamaModel,
  probeLocalOllamaHealth,
  sortOllamaModelsLightestFirst,
} from '../src/canvas/ai/ollamaClient.ts';
import { runMultimodalVisionCritic } from '../src/intelligence/vision/MultimodalVisionCritic.ts';

test('P0 Security & Lazy Catalog: DOMPurify XSS neutralization, strict CSS, CSP & on-demand catalog split', async () => {
  const dirty = '<div onclick="alert(1)" style="color:red"><script>evil()</script><img src="javascript:alert(2)" onerror="hack()" /><a href="javascript:steal()">link</a><svg onload="bad()"></svg><span>OK</span></div>';
  const cleanHtml = sanitizeHtmlWithDomPurify(dirty);
  assert.equal(/<script|onerror|onclick|javascript:|<svg/i.test(cleanHtml), false);
  assert.ok(cleanHtml.includes('OK'));

  const dirtyCss = '@import "https://evil.com/x.css"; .box { background: url(https://evil.com/t.png); behavior: url(x.htc); width: expression(alert(1)); color: #111; }';
  const cleanCss = sanitizeCssStrictly(dirtyCss);
  assert.equal(cleanCss.includes('@import'), false);
  assert.equal(cleanCss.includes('evil.com'), false);
  assert.equal(cleanCss.includes('behavior'), false);
  assert.ok(cleanCss.includes('color: #111'));

  const doc = buildSandboxedHtmlDocument({ html: '<b>Hi</b>', css: '.a{color:red}', title: '<script>x</script>' });
  assert.ok(doc.includes(WIDGET_SANDBOX_CSP));
  assert.ok(doc.includes('&lt;script&gt;'));

  const beforeManifests = getAllSmartManifests().length;
  await ensureAllSmartCatalogsLoaded();
  await ensureAllSmartTemplatesLoaded();
  const afterManifests = getAllSmartManifests().length;
  const afterTemplates = getAllSmartTemplates().length;
  assert.ok(afterManifests >= beforeManifests && afterManifests >= 500);
  assert.ok(afterTemplates >= 100);
});

test('P0 Unified Transaction Engine: prevents concurrent AI overwrites, enforces lock guard, and rebases disjoint edits cleanly', () => {
  const engine = new CanvasEngine();
  const elA = createElement({ id: 'el_a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60, text: 'Auth' });
  const elC = createElement({ id: 'el_c', type: 'rectangle', x: 200, y: 0, width: 100, height: 60, text: 'Initial C' });
  const elLocked = createElement({ id: 'el_locked', type: 'rectangle', x: 400, y: 0, width: 100, height: 60, locked: true, text: 'Locked' });

  engine.initialize({ elements: [elA, elC, elLocked], files: {} });

  // Central PermissionGuard blocks AI or Plugin mutations on locked elements
  const lockedUpdateRes = engine.execute({
    type: 'UPDATE_ELEMENT',
    source: 'ai',
    payload: { id: 'el_locked', patch: { text: 'Hacked by AI' } },
  });
  assert.equal(lockedUpdateRes.success, false);
  assert.equal(engine.store.scene.getElementById('el_locked')?.text, 'Locked');

  // Capture watermark before async AI begins
  const watermark = engine.captureWatermark();

  // User makes concurrent edits while AI is running: modifies C and creates D
  engine.updateElement('el_c', { text: 'User Live Edit C' });
  const userNewId = engine.createElement({ type: 'ellipse', x: 500, y: 200, width: 80, height: 80, text: 'User D' });

  // AI finishes based on old watermark: modifies A and adds E
  const aiElA = { ...elA, backgroundColor: '#dbeafe', version: elA.version + 1, versionNonce: 999999 };
  const aiNewE = createElement({ id: 'el_e_ai', type: 'rectangle', x: 100, y: 200, width: 120, height: 60, text: 'AI E' });

  const commitRes = engine.commitProposal({
    source: 'ai',
    actorId: 'test-agent',
    watermark,
    proposedElements: [aiElA, elC, elLocked, aiNewE],
    label: 'Concurrent-safe AI commit',
  });

  assert.equal(commitRes.committed, true);
  assert.equal(engine.store.scene.getElementById('el_c')?.text, 'User Live Edit C');
  assert.equal(engine.store.scene.getElementById(userNewId)?.text, 'User D');
  assert.equal(engine.store.scene.getElementById('el_a')?.backgroundColor, '#dbeafe');
  assert.equal(engine.store.scene.getElementById('el_e_ai')?.text, 'AI E');

  // Single Undo reverts AI changes while restoring pre-AI concurrent user state cleanly
  engine.undo();
  assert.equal(engine.store.scene.getElementById('el_e_ai'), undefined);
  assert.equal(engine.store.scene.getElementById('el_c')?.text, 'User Live Edit C');
});

test('P1 Optimization: Delta History saves >90% clones on 1000-element scenes, Scene O(1) incremental index, SpatialIndex & Layer Isolation', () => {
  // 1. Delta History benchmark & correctness
  const hm = new HistoryManager();
  let current = Array.from({ length: 1000 }, (_, i) =>
    createElement({ id: `n_${i}`, type: 'rectangle', x: i * 10, y: 0, width: 60, height: 40, text: `N${i}` }),
  );

  for (let step = 0; step < 120; step++) {
    hm.push({ elements: current, selectedIds: [`n_${step}`], label: `Edit ${step}` });
    current = current.map((e, idx) =>
      idx === step ? { ...e, x: e.x + 25, version: e.version + 1, versionNonce: e.versionNonce + 1 } : e,
    );
  }

  const metrics = hm.getMetrics();
  // Naive deep copy would store 120 * 1000 = 120,000 element clones; delta checkpoints at 50 should store <= 3,500
  assert.ok(metrics.totalStoredElementClones < 5000, `Expected < 5000 clones, got ${metrics.totalStoredElementClones}`);
  assert.ok(metrics.deltaCount >= 110);

  // Verify exact undo restoration
  let restored = hm.undo({ elements: current, selectedIds: [] });
  assert.ok(restored);
  assert.equal(restored.elements[119].x, 119 * 10);
  const redone = hm.redo({ elements: restored.elements, selectedIds: [] });
  assert.ok(redone);
  assert.equal(redone.elements[119].x, 119 * 10 + 25);

  // 2. Scene incremental frame/group indexing + batchMutate
  const scene = new Scene([
    createElement({ id: 'f1', type: 'frame', x: 0, y: 0, width: 300, height: 300 }),
    createElement({ id: 'f2', type: 'frame', x: 400, y: 0, width: 300, height: 300 }),
    createElement({ id: 'box', type: 'rectangle', x: 20, y: 20, width: 80, height: 50, frameId: 'f1' }),
  ]);
  assert.equal(scene.getElementsInFrame('f1').length, 1);
  scene.updateElement('box', { frameId: 'f2' });
  assert.equal(scene.getElementsInFrame('f1').length, 0);
  assert.equal(scene.getElementsInFrame('f2').length, 1);

  const revBeforeBatch = scene.getRevision();
  scene.batchMutate((b) => {
    b.update('box', { x: 420 });
    b.update('box', { y: 80 });
  });
  assert.equal(scene.getRevision(), revBeforeBatch + 1);

  // 3. SpatialIndex incremental sync
  const spatial = new SpatialIndex();
  const baseEls = scene.getElements();
  spatial.rebuild(baseEls);
  const movedBox = { ...scene.getElementById('box'), x: 2500, y: 2500, version: 99 };
  const syncStats = spatial.syncIncremental([baseEls[0], baseEls[1], movedBox]);
  assert.equal(syncStats.updated, 1);
  assert.equal(spatial.queryBox({ x: 2450, y: 2450, width: 200, height: 200 }).some((e) => e.id === 'box'), true);
  assert.equal(spatial.queryBox({ x: 400, y: 0, width: 150, height: 150 }).some((e) => e.id === 'box'), false);

  // 4. Independent Layer Invalidation (hover/selection never triggers full scene render)
  const layers = new LayerInvalidationController();
  const f1 = layers.evaluateLayers({ sceneKey: 's1', overlayKey: 'o1' });
  assert.equal(f1.shouldRenderScene, true);
  layers.recordSceneRendered('s1');
  layers.recordOverlayRendered('o1');

  const f2 = layers.evaluateLayers({ sceneKey: 's1', overlayKey: 'o2_hover_cursor' });
  assert.equal(f2.shouldRenderScene, false);
  assert.equal(f2.shouldRenderOverlay, true);
});

test('P1 Collaboration Property-Level CRDT & Persistent WAL Storage with Quota Error Surfacing', async () => {
  // 1. Property-level concurrent CRDT merge on the SAME element
  const baseEl = createElement({ id: 'shared_1', type: 'rectangle', x: 100, y: 100, width: 140, height: 80, strokeColor: '#000000', text: 'Origin' });
  const syncA = new SceneSynchronizer();
  const syncB = new SceneSynchronizer();
  syncA.seedInitialState([baseEl], 'peer_a');
  syncB.seedInitialState([baseEl], 'peer_b');

  // Peer A edits ONLY strokeColor
  const aNext = [{ ...baseEl, strokeColor: '#ef4444', version: baseEl.version + 1 }];
  const opsFromA = syncA.extractDeltaOps(aNext, 'peer_a');
  assert.equal(opsFromA.length, 1);
  assert.equal(opsFromA[0].kind, 'patch');

  // Peer B concurrently edits ONLY text
  const bNext = [{ ...baseEl, text: 'Edited By B', version: baseEl.version + 1 }];
  const opsFromB = syncB.extractDeltaOps(bNext, 'peer_b');

  // Merge B ops into A AND A ops into B -> BOTH retain strokeColor=#ef4444 AND text="Edited By B"!
  const mergedOnA = syncA.mergeIncomingOps(aNext, opsFromB);
  const mergedOnB = syncB.mergeIncomingOps(bNext, opsFromA);
  assert.equal(mergedOnA[0].strokeColor, '#ef4444');
  assert.equal(mergedOnA[0].text, 'Edited By B');
  assert.equal(mergedOnB[0].strokeColor, '#ef4444');
  assert.equal(mergedOnB[0].text, 'Edited By B');

  // 2. WAL crash recovery + Quota error surfacing
  const prevLS = globalThis.localStorage;
  try {
    const mockMap = new Map();
    let throwQuota = false;
    globalThis.localStorage = {
      get length() { return mockMap.size; },
      key(i) { return Array.from(mockMap.keys())[i] ?? null; },
      getItem(k) { return mockMap.get(k) ?? null; },
      setItem(k, v) {
        if (throwQuota) {
          const e = new Error('QuotaExceededError');
          e.name = 'QuotaExceededError';
          throw e;
        }
        mockMap.set(k, v);
      },
      removeItem(k) { mockMap.delete(k); },
      clear() { mockMap.clear(); },
    };

    const storage = new LocalSceneStorage();
    const autosave = new AutosaveManager(storage);
    const el1 = createElement({ id: 'wal_el_1', type: 'rectangle', x: 10, y: 10, width: 100, height: 50, text: 'Draft V2' });
    await storage.appendWalEntry('doc_crash', { kind: 'replace', elements: [el1] });
    const recovered = await autosave.recoverWithWal('doc_crash');
    assert.equal(recovered.recoveredFromWal, true);
    assert.equal(recovered.scene?.elements[0]?.text, 'Draft V2');

    throwQuota = true;
    const quotaSave = await storage.save('doc_crash', { elements: [el1], files: {} });
    assert.equal(quotaSave.ok, false);
    assert.equal(quotaSave.errorCode, 'quota_exceeded');
    assert.ok(quotaSave.errorMessage && quotaSave.errorMessage.includes('limit'));
    autosave.dispose();
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('AI Upgrades: Zod validation across 36 tools, Dynamic Tool Selector, Diff Preview, Vision Critic, Real Telemetry & Adaptive Modes', async () => {
  // 1. Validate exact 36 tool definitions & runtime Zod schemas + central lock guard
  assert.equal(PUTER_CANVAS_TOOLS.length, 36);
  const badArgs = validateToolCallArgs('connect_elements', { fromId: 'a' }); // missing toId
  assert.equal(badArgs.ok, false);

  const lockedBox = createElement({ id: 'locked_node', type: 'rectangle', x: 10, y: 10, width: 100, height: 60, locked: true, text: 'Protected' });
  const ctx = createAgentExecutionContext({
    elements: [lockedBox],
    selectedIds: ['locked_node'],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });
  const morphBlocked = executeCanvasToolCall('morph_element', { elementId: 'locked_node', targetType: 'diamond' }, ctx);
  assert.equal(morphBlocked.ok, false);

  // 2. Dynamic Tool Selector prunes 36 tools cleanly for focused tasks
  const focused = selectRelevantCanvasTools('zmień kolor zaznaczonego prostokąta na #dbeafe', {
    hasSelection: true,
    mode: 'fast',
  });
  assert.ok(focused.tools.length < 36 && focused.tools.length >= 4);
  assert.ok(focused.selectedNames.includes('update_elements'));

  // 3. Semantic Canvas Memory + Diff Preview partial selection
  const mem = new SemanticCanvasMemory();
  mem.syncFromScene([lockedBox]);
  assert.ok(mem.buildPromptMemoryContext('Protected').includes('locked_node'));

  const added1 = createElement({ id: 'ai_1', type: 'rectangle', x: 200, y: 10, width: 100, height: 60, text: 'Keep' });
  const added2 = createElement({ id: 'ai_2', type: 'rectangle', x: 350, y: 10, width: 100, height: 60, text: 'Skip' });
  let diff = buildAiDiffSummary({ baseElements: [lockedBox], proposedElements: [lockedBox, added1, added2] });
  diff = toggleDiffItemAccepted(diff, 'ai_2', false);
  const partialEls = applyPartialDiffSelection([lockedBox], diff);
  assert.equal(partialEls.some((e) => e.id === 'ai_1'), true);
  assert.equal(partialEls.some((e) => e.id === 'ai_2'), false);

  // 4. Adaptive Modes (Fast/Smart/Deep), Real Telemetry, Vision Critic, and Benchmark Suite
  const agent = new AutonomousCanvasAgent();
  const fastDelivery = await agent.runPipeline({
    prompt: 'zmień kolor tła na ciemny',
    visibleState: {
      elements: [createElement({ id: 'b1', type: 'rectangle', x: 50, y: 50, width: 120, height: 60, text: 'Card' })],
      files: {},
      selectedIds: ['b1'],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
    pipelineMode: 'fast',
  });
  assert.equal(fastDelivery.executedMode, 'fast');
  assert.equal(fastDelivery.telemetry?.llmCallCount, 0);
  const breakdown = analyzePipelineExecutionMetrics(fastDelivery);
  assert.equal(breakdown.llmAssistedStagesCount, 0);

  const suite = new AiBenchmarkSuite();
  const benchReport = await suite.runSuite();
  assert.equal(benchReport.totalCount, 3);
  assert.equal(benchReport.passCount, 3);
});

test('Studio Pillars 1-4: Semantic Graph Impact Propagation, VCS 3-Way Merge, Copilot Watch/Inline, Surgical Code AST Patching', async () => {
  // 1. Semantic Graph Engine + One-Transaction Impact Propagation
  await ensureAllSmartCatalogsLoaded();
  const usersDb = createElement({
    id: 'db_users',
    type: 'rectangle',
    x: 50,
    y: 50,
    width: 200,
    height: 120,
    text: 'Table: users',
    customData: { smartBlock: { version: 1, shapeId: 'erd.table', props: { title: 'users', columnsText: 'id: uuid PK\nemail: string' } } },
  });
  const usersApi = createElement({
    id: 'api_users',
    type: 'rectangle',
    x: 340,
    y: 50,
    width: 200,
    height: 100,
    text: 'GET /api/users',
    customData: { smartBlock: { version: 1, shapeId: 'arch.api_gateway', props: { title: 'GET /api/users', columnsText: 'id\nemail' } } },
  });
  const edge = createElement({
    id: 'edge_reads',
    type: 'arrow',
    x: 250,
    y: 100,
    width: 90,
    height: 0,
    points: [{ x: 0, y: 0 }, { x: 90, y: 0 }],
    startBinding: { elementId: 'api_users', focus: 0, gap: 6 },
    endBinding: { elementId: 'db_users', focus: 0, gap: 6 },
    text: 'reads_from',
  });

  const graph = new SemanticGraphEngine();
  graph.syncFromScene([usersDb, usersApi, edge]);
  const apiNode = graph.getNodeByElementId('api_users');
  const dbNode = graph.getNodeByElementId('db_users');
  assert.ok(apiNode && dbNode);
  const impact = graph.analyzeImpact(dbNode.id, ['columns']);
  assert.ok(impact && impact.impactedNodes.some((i) => i.node.id === apiNode.id));

  const prop = graph.propagateChangeToElements({
    elements: [usersDb, usersApi, edge],
    rootNodeId: dbNode.id,
    addedField: 'role: enum',
  });
  assert.ok(prop.updates.length >= 2);
  const apiElUpdated = prop.nextElements.find((e) => e.id === 'api_users');
  const updatedApiText = String(apiElUpdated?.customData?.smartBlock?.props?.columnsText ?? '');
  assert.ok(updatedApiText.includes('role: enum'));

  // 2. Canvas Version Control: DAG branching + LCA Three-Way Merge + Conflict Resolution
  const baseBox = createElement({ id: 'v_1', type: 'rectangle', x: 50, y: 50, width: 100, height: 60, strokeColor: '#111111', text: 'Home' });
  const vcs = new VersionControlEngine([baseBox], 'Alice');
  vcs.createBranch('feature/colors');
  vcs.checkout('main');
  vcs.commit({
    message: 'Main renamed text',
    author: 'Alice',
    elements: [{ ...baseBox, text: 'Dashboard Home', version: 2 }],
  });
  vcs.checkout('feature/colors');
  vcs.commit({
    message: 'Branch changed color',
    author: 'Bob',
    elements: [{ ...baseBox, strokeColor: '#4f46e5', version: 2 }],
  });

  // Auto merge disjoint properties on the same element!
  const mergeRes = vcs.mergeBranch('feature/colors', 'main', 'Alice');
  assert.equal(mergeRes.merged, true);
  assert.equal(mergeRes.conflicts.length, 0);
  assert.equal(mergeRes.mergedElements[0].text, 'Dashboard Home');
  assert.equal(mergeRes.mergedElements[0].strokeColor, '#4f46e5');

  // 3. AI Canvas Copilot: Watch defaults to opt-in 'suggest', non-destructive rules & inline prompt
  const copilot = new CopilotEngine();
  assert.equal(copilot.getMode(), 'suggest');
  const c1 = createElement({ id: 'c1', type: 'rectangle', x: 13, y: 19, width: 100, height: 60, backgroundColor: '#ffffff', strokeColor: '#f8fafc', text: 'Low contrast' });
  const c2 = createElement({ id: 'c2', type: 'rectangle', x: 16, y: 20, width: 100, height: 60, backgroundColor: '#ffffff', strokeColor: '#f8fafc', text: 'Card 2' });
  const c3 = createElement({ id: 'c3', type: 'rectangle', x: 200, y: 20, width: 100, height: 60, backgroundColor: '#ffffff', strokeColor: '#f8fafc', text: 'Card 3' });
  const watchSugs = copilot.analyzeScene([c1, c2, c3]);
  assert.ok(watchSugs.some((s) => s.kind === 'low_contrast'));
  assert.ok(watchSugs.some((s) => s.kind === 'overlap_fix'));
  assert.ok(watchSugs.some((s) => s.kind === 'repeat_component'));

  const inlineRes = await copilot.executePrompt({
    mode: 'edit',
    prompt: 'zmień kolor na #dbeafe',
    elements: [c1],
    selectedIds: ['c1'],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    theme: 'light',
  });
  assert.ok(inlineRes.diffSummary && inlineRes.diffSummary.modifiedCount === 1);

  // 4. Bidirectional Design & Code AST Surgical Patch (preserves imports, hooks, and handlers!)
  const origTsx = [
    `import React, { useState } from 'react';`,
    `import { trackClick } from './telemetry';`,
    ``,
    `export function BillingCard() {`,
    `  const [count, setCount] = useState(0);`,
    `  const onPay = () => trackClick('pay', count);`,
    `  return (`,
    `    <div className="p-4 bg-white rounded-lg">`,
    `      <button id="pay-btn" onClick={onPay} className="bg-indigo-600 text-white rounded-lg">Pay Now</button>`,
    `    </div>`,
    `  );`,
    `}`,
  ].join('\n');

  const proj = new VirtualProjectManager();
  const imported = proj.importSource({ filePath: 'src/BillingCard.tsx', source: origTsx, language: 'tsx' });
  const ast = parseCodeToAstSummary(origTsx, 'tsx');
  assert.equal(ast.stateVars.length, 1);
  assert.equal(ast.events[0]?.eventName, 'onClick');

  const btnBinding = imported.bindings.find((b) => b.astNodeId === 'pay-btn');
  assert.ok(btnBinding);
  const btnEl = imported.elements.find((e) => e.id === btnBinding.elementId);
  assert.ok(btnEl);
  const patched = applySurgicalVisualPatchToCode({
    source: origTsx,
    astNodeId: 'pay-btn',
    element: { ...btnEl, text: 'Subscribe Pro', backgroundColor: '#059669' },
    language: 'tsx',
  });
  assert.equal(patched.patched, true);
  assert.ok(patched.nextSource.includes("import { trackClick } from './telemetry';"));
  assert.ok(patched.nextSource.includes('useState(0)'));
  assert.ok(patched.nextSource.includes('onClick={onPay}'));
  assert.ok(patched.nextSource.includes('bg-emerald-600'));
  assert.ok(patched.nextSource.includes('Subscribe Pro'));
  assert.ok(exportCanvasElementsToReactTsx(imported.elements).includes('export function GeneratedCanvasView'));
});

test('Studio Pillars 5-7: Interactive Simulation Rewind/Logic/AST, AI Workflows Parallel+Approval, Sandboxed Plugin SDK', async () => {
  // 1. SafeExpressionEvaluator + SimulationEngine
  assert.equal(evaluateSafeExpression('rps > 100 && status == "ok" ? 1 : 0', { rps: 150, status: 'ok' }), 1);
  assert.throws(() => evaluateSafeExpression('__proto__.polluted', {}));

  const n1 = createElement({ id: 'src', type: 'rectangle', x: 0, y: 0, width: 100, height: 50, text: 'Input A' });
  const n2 = createElement({ id: 'gate', type: 'rectangle', x: 180, y: 0, width: 100, height: 50, text: 'AND Gate' });
  const e12 = createElement({
    id: 'arr12',
    type: 'arrow',
    x: 100,
    y: 25,
    width: 80,
    height: 0,
    points: [{ x: 0, y: 0 }, { x: 80, y: 0 }],
    startBinding: { elementId: 'src', focus: 0, gap: 6 },
    endBinding: { elementId: 'gate', focus: 0, gap: 6 },
  });

  const sim = new SimulationEngine();
  sim.setMode('digital_logic');
  sim.compileFromElements([n1, n2, e12], { signalA: true });
  sim.toggleBreakpoint('gate');
  sim.stepForward(true); // advances src -> schedules gate
  const pausedSnap = sim.stepForward(); // hits breakpoint at gate!
  assert.equal(pausedSnap.status, 'paused_breakpoint');
  const stepDone = sim.stepForward(true);
  assert.equal(stepDone.variables['gate_AND Gate'], true);
  const rewound = sim.stepBack();
  assert.ok(rewound && rewound.stepIndex < stepDone.stepIndex);
  assert.ok(sim.exportTimelineCsv().includes('step,virtualTimeMs'));

  // System load disclaimer check
  sim.setMode('system_load');
  assert.equal(sim.getModeMeta().isAnalyticalModel, true);

  // 2. WorkflowEngine: Approval gate pause/resume + parallel branch split
  const wf = new WorkflowEngine();
  const sampleEls = [
    createElement({ id: 'w1', type: 'rectangle', x: 300, y: 300, width: 100, height: 60, text: 'Svc 1' }),
    createElement({ id: 'w2', type: 'rectangle', x: 50, y: 50, width: 100, height: 60, text: 'Svc 2' }),
  ];
  const tplApproval = BUILTIN_WORKFLOW_TEMPLATES[0];
  const pausedWf = await wf.executeWorkflow(tplApproval, sampleEls);
  assert.equal(pausedWf.status, 'paused_approval');
  const resumedWf = await wf.executeWorkflow(tplApproval, sampleEls, {
    resumeExecution: pausedWf,
    approvalGranted: true,
  });
  assert.equal(resumedWf.status, 'completed');

  const tplParallel = BUILTIN_WORKFLOW_TEMPLATES[1];
  const parExec = await wf.executeWorkflow(tplParallel, sampleEls);
  assert.equal(parExec.status, 'completed');
  assert.equal(parExec.executedNodeIds.length, 5);

  // 3. PluginSandboxRuntime: Permissions, Locked Protection, SHA Signature & AI Tool Bridge
  const guard = new PermissionGuard();
  const engine = new CanvasEngine();
  const lockedEl = createElement({ id: 'p_locked', type: 'rectangle', x: 10, y: 10, width: 80, height: 50, locked: true, text: 'Locked' });
  engine.initialize({ elements: [lockedEl], files: {} });

  const runtime = new PluginSandboxRuntime(guard, {
    getElements: () => engine.getScene().elements,
    applyElementUpdate: (id, patch, pluginId) =>
      engine.execute({ type: 'UPDATE_ELEMENT', source: 'plugin', actorId: pluginId, payload: { id, patch } }).success,
    addElement: (el, pluginId) =>
      engine.execute({ type: 'REPLACE_ELEMENTS', source: 'plugin', actorId: pluginId, payload: [...engine.getScene().elements, el] }).success,
  });

  // Unsigned plugin rejected
  runtime.registerExternalPlugin(() =>
    definePlugin({
      manifest: {
        id: 'plugin.evil',
        name: 'Unsigned',
        version: '0.1.0',
        author: 'X',
        description: 'No sig',
        category: 'Utilities',
        signatureSha256: 'invalid',
        permissions: ['canvas:write'],
        apiSurfaces: ['elements'],
      },
    }),
  );
  assert.equal(runtime.installAndEnable('plugin.evil').ok, false);

  // Valid signed plugin enabled WITHOUT storage:write tries to write storage -> throws PluginPermissionError!
  const inst = runtime.installAndEnable('plugin.sql_architect');
  assert.equal(inst.ok, true);
  assert.ok(runtime.getRegisteredAiTools().includes('sql_inspect_tables'));
  assert.throws(() => inst.context.storage.set('secret', '123'), PluginPermissionError);
  assert.equal(inst.context.scene.updateUnlockedElement('p_locked', { text: 'Bypass' }), false);
});

test('Groq BYOK: active production models, schema sanitization, model fallback, tool_use_failed recovery & <think> stripping', async () => {
  const prevFetch = globalThis.fetch;
  const prevProvider = getAiProviderPreference();
  try {
    clearGroqApiKey();
    assert.equal(isGroqConfigured(), false);
    assert.equal(GROQ_DEFAULT_MODEL, 'openai/gpt-oss-120b');

    // Sanitize PUTER_CANVAS_TOOLS for strict OpenAI/Groq JSON Schema compatibility
    const sanitizedTools = sanitizeToolsForGroq(PUTER_CANVAS_TOOLS);
    const smartBlockTool = sanitizedTools.find((t) => t.function.name === 'create_smart_block');
    assert.equal(smartBlockTool?.function.parameters.properties?.props?.additionalProperties, true);

    setGroqApiKey(' "gsk_test_secret_12345678abcd" ', false);
    assert.equal(isGroqConfigured(), true);
    assert.equal(getGroqApiKey(), 'gsk_test_secret_12345678abcd');
    assert.equal(maskGroqKey('gsk_test_secret_12345678abcd'), 'gsk_••••abcd');

    // <think> tag stripping protects JSON extraction for reasoning models
    const thinkJson = extractJsonBlock('<think>Draft {"ignore":true}</think>\n{"action":"chat","ok":42}');
    assert.deepEqual(thinkJson, { action: 'chat', ok: 42 });

    setAiProviderPreference('groq');
    setGroqModelId('llama-3.3-70b-versatile');

    let round = 0;
    const seenHeaders = [];
    const seenModels = [];
    globalThis.fetch = async (url, init) => {
      if (url === 'https://api.groq.com/openai/v1/models') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              data: [
                { id: 'openai/gpt-oss-120b', active: true, context_window: 131072 },
                { id: 'openai/gpt-oss-20b', active: true, context_window: 131072 },
                { id: 'whisper-large-v3-turbo', active: true },
              ],
            };
          },
        };
      }

      assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
      seenHeaders.push(init?.headers?.Authorization);
      const parsedBody = JSON.parse(String(init?.body ?? '{}'));
      seenModels.push(parsedBody.model);
      round += 1;

      // Round 1 simulates a decommissioned model returning 400 -> automatic fallback to openai/gpt-oss-120b!
      if (round === 1 && parsedBody.model === 'llama-3.3-70b-versatile') {
        return {
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          async json() {
            return {
              error: {
                message: 'The model `llama-3.3-70b-versatile` has been decommissioned.',
                code: 'model_decommissioned',
              },
            };
          },
        };
      }

      // Round 2 simulates fallback model calling create_shape tool
      if (round === 2) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        index: 0,
                        id: 'call_groq_1',
                        type: 'function',
                        function: {
                          name: 'create_shape',
                          arguments: JSON.stringify({
                            type: 'rectangle',
                            x: 120,
                            y: 120,
                            width: 180,
                            height: 80,
                            text: 'Groq Node',
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
              usage: { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 },
            };
          },
        };
      }

      // Round 3 verifies sanitized tool_calls history (no extra `index` key, `content: null`)
      const assistantHistoryMsg = parsedBody.messages.find((m) => m.role === 'assistant');
      assert.equal(assistantHistoryMsg.content, null);
      assert.equal('index' in assistantHistoryMsg.tool_calls[0], false);
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: '<think>checking</think>\nUtworzono blok Groq Node.',
                },
              },
            ],
            usage: { prompt_tokens: 210, completion_tokens: 20, total_tokens: 230 },
          };
        },
      };
    };

    const execCtx = createAgentExecutionContext({
      elements: [],
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    });
    const toolsSubset = selectRelevantCanvasTools('dodaj prostokąt', { mode: 'fast' });

    const res = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Dodaj prostokąt Groq Node' }],
      'auto',
      {
        tools: toolsSubset.tools,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
      },
    );

    assert.equal(seenHeaders[0], 'Bearer gsk_test_secret_12345678abcd');
    assert.deepEqual(seenModels, ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'openai/gpt-oss-120b']);
    assert.equal(res.modelUsed, 'groq:openai/gpt-oss-120b');
    assert.equal(res.text, 'Utworzono blok Groq Node.');
    assert.equal(res.nativeToolCallsExecuted, 1);
    assert.equal(res.usage.llmCallCount, 2);
    assert.equal(res.usage.totalTokens, 395);
    assert.equal(execCtx.state.elements.some((e) => e.text === 'Groq Node'), true);

    const conn = await testGroqConnection();
    assert.equal(conn.ok, true);
    assert.equal(conn.models.some((m) => m.id === 'whisper-large-v3-turbo'), false);
    assert.equal(conn.models.some((m) => m.id === 'openai/gpt-oss-120b'), true);
    assert.equal(getGroqModelId().includes('gpt-oss'), true);

    // Simulate 400 tool_use_failed with XML failed_generation recovery
    let failStep = 0;
    globalThis.fetch = async () => {
      failStep += 1;
      if (failStep === 1) {
        return {
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          async json() {
            return {
              error: {
                message: 'Failed to call a function.',
                code: 'tool_use_failed',
                failed_generation: '<function=create_shape>{"type":"ellipse","x":240,"y":200,"width":100,"height":100,"text":"Recovered Groq"}</function>',
              },
            };
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            choices: [{ message: { role: 'assistant', content: 'Odzyskano z failed_generation.' } }],
            usage: { prompt_tokens: 90, completion_tokens: 15, total_tokens: 105 },
          };
        },
      };
    };

    const recRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Dodaj elipsę' }],
      'groq:openai/gpt-oss-120b',
      {
        tools: toolsSubset.tools,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
      },
    );
    assert.equal(recRes.nativeToolCallsExecuted, 1);
    assert.equal(recRes.text, 'Odzyskano z failed_generation.');
    assert.equal(execCtx.state.elements.some((e) => e.text === 'Recovered Groq'), true);
  } finally {
    clearGroqApiKey();
    setAiProviderPreference(prevProvider);
    globalThis.fetch = prevFetch;
  }
});

test('Gemini BYOK: native OpenAPI schema sanitization, live model filtering, rate-limit fallback, thoughtSignature tool roundtrip & key redaction', async () => {
  const prevFetch = globalThis.fetch;
  const prevProvider = getAiProviderPreference();
  try {
    clearGeminiApiKey();
    assert.equal(isGeminiConfigured(), false);
    assert.equal(GEMINI_DEFAULT_MODEL, 'gemini-2.5-flash');
    assert.ok(CURATED_GEMINI_MODELS.some((m) => m.id === 'gemini-2.5-pro'));

    // Key normalization & masking
    setGeminiApiKey(' "AIzaSyTestKey1234567890_ABCD" ', false);
    assert.equal(isGeminiConfigured(), true);
    assert.equal(getGeminiApiKey(), 'AIzaSyTestKey1234567890_ABCD');
    assert.equal(maskGeminiKey('AIzaSyTestKey1234567890_ABCD'), 'AIzaSy...ABCD');
    assert.equal(
      sanitizeGeminiApiErrorText('Bad request for key=AIzaSySecretTokenValue123456 at ?key=AIzaAnotherKey999'),
      'Bad request for key=AIza*** at ?key=***',
    );

    // Schema sanitization: uppercase OpenAPI 3.0 types, strip additionalProperties, preserve properties
    const geminiDecls = sanitizeToolsForGemini(PUTER_CANVAS_TOOLS);
    const shapeDecl = geminiDecls.find((d) => d.name === 'create_shape');
    assert.equal(shapeDecl?.parameters?.type, 'OBJECT');
    assert.equal('additionalProperties' in (shapeDecl?.parameters ?? {}), false);
    assert.equal(shapeDecl?.parameters?.properties?.type?.type, 'STRING');
    const zeroArgDecl = sanitizeToolsForGemini([
      {
        type: 'function',
        function: {
          name: 'ping_canvas',
          description: 'No-arg check',
          parameters: { type: 'object', properties: {}, additionalProperties: false },
        },
      },
    ]);
    assert.equal(zeroArgDecl[0]?.parameters, undefined);

    setAiProviderPreference('gemini');
    setGeminiModelId('gemini-2.5-pro');

    let genStep = 0;
    const seenApiKeyHeaders = [];
    const seenEndpoints = [];
    globalThis.fetch = async (url, init) => {
      const urlStr = String(url);
      seenApiKeyHeaders.push(init?.headers?.['x-goog-api-key']);
      seenEndpoints.push(urlStr);

      if (urlStr.includes('/v1beta/models?')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              models: [
                {
                  name: 'models/gemini-2.5-pro',
                  displayName: 'Gemini 2.5 Pro',
                  inputTokenLimit: 1048576,
                  supportedGenerationMethods: ['generateContent'],
                },
                {
                  name: 'models/gemini-2.5-flash',
                  displayName: 'Gemini 2.5 Flash',
                  inputTokenLimit: 1048576,
                  supportedGenerationMethods: ['generateContent'],
                },
                {
                  name: 'models/text-embedding-004',
                  displayName: 'Text Embedding 004',
                  supportedGenerationMethods: ['embedContent'],
                },
                {
                  name: 'models/imagen-3.0-generate-002',
                  displayName: 'Imagen 3',
                  supportedGenerationMethods: ['generateContent'],
                },
              ],
            };
          },
        };
      }

      genStep += 1;
      const body = JSON.parse(String(init?.body ?? '{}'));

      // Step 1: 429 rate-limit on gemini-2.5-pro -> fallback to gemini-2.5-flash
      if (genStep === 1 && urlStr.includes('gemini-2.5-pro:generateContent')) {
        return {
          ok: false,
          status: 429,
          async json() {
            return { error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded.' } };
          },
        };
      }

      // Step 2: gemini-2.5-flash returns a thoughtSignature + functionCall
      if (genStep === 2) {
        assert.ok(urlStr.includes('gemini-2.5-flash:generateContent'));
        assert.ok(Array.isArray(body.tools?.[0]?.functionDeclarations));
        assert.equal(body.toolConfig?.functionCallingConfig?.mode, 'AUTO');
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              candidates: [
                {
                  finishReason: 'STOP',
                  content: {
                    role: 'model',
                    parts: [
                      { text: 'internal reasoning...', thought: true },
                      {
                        thoughtSignature: 'sig_think_xyz_999',
                        functionCall: {
                          name: 'create_shape',
                          args: {
                            type: 'rectangle',
                            x: 160,
                            y: 140,
                            width: 210,
                            height: 90,
                            text: 'Gemini Block',
                          },
                        },
                      },
                    ],
                  },
                },
              ],
              usageMetadata: {
                promptTokenCount: 180,
                candidatesTokenCount: 40,
                thoughtsTokenCount: 15,
                totalTokenCount: 235,
              },
            };
          },
        };
      }

      // Step 3: verify model history preserved thoughtSignature and sent user functionResponse
      const modelTurn = body.contents.find((c) => c.role === 'model');
      const fnPart = modelTurn?.parts?.find((p) => Boolean(p.functionCall));
      assert.equal(fnPart?.thoughtSignature, 'sig_think_xyz_999');
      const fnRespTurn = body.contents[body.contents.length - 1];
      assert.equal(fnRespTurn?.role, 'user');
      assert.equal(fnRespTurn?.parts?.[0]?.functionResponse?.name, 'create_shape');

      return {
        ok: true,
        status: 200,
        async json() {
          return {
            candidates: [
              {
                finishReason: 'STOP',
                content: {
                  role: 'model',
                  parts: [{ text: 'Dodano blok Gemini Block.' }],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 260,
              candidatesTokenCount: 25,
              totalTokenCount: 285,
            },
          };
        },
      };
    };

    const execCtx = createAgentExecutionContext({
      elements: [],
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    });
    const toolsSubset = selectRelevantCanvasTools('dodaj prostokąt', { mode: 'fast' });

    const res = await runPuterAiAgentChat(
      [
        { role: 'system', content: 'Twórz czyste bloki na tablicy.' },
        { role: 'user', content: 'Dodaj prostokąt Gemini Block' },
      ],
      'auto',
      {
        tools: toolsSubset.tools,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
      },
    );

    assert.equal(seenApiKeyHeaders[0], 'AIzaSyTestKey1234567890_ABCD');
    assert.equal(res.modelUsed, 'gemini:gemini-2.5-flash');
    assert.equal(res.text, 'Dodano blok Gemini Block.');
    assert.equal(res.nativeToolCallsExecuted, 1);
    assert.equal(res.usage.llmCallCount, 2);
    assert.equal(res.usage.totalTokens, 520);
    assert.equal(execCtx.state.elements.some((e) => e.text === 'Gemini Block'), true);

    const conn = await testGeminiConnection();
    assert.equal(conn.ok, true);
    assert.equal(conn.models[0]?.id, 'gemini-2.5-flash');
    assert.equal(conn.models.some((m) => m.id === 'text-embedding-004'), false);
    assert.equal(conn.models.some((m) => m.id === 'imagen-3.0-generate-002'), false);
  } finally {
    clearGeminiApiKey();
    setAiProviderPreference(prevProvider);
    globalThis.fetch = prevFetch;
  }
});

test('Multi-Provider 13 AI Hub: categorized directory, OpenRouter (:free), Anthropic Claude native Messages API, Custom URL & key redaction', async () => {
  const prevFetch = globalThis.fetch;
  const prevProvider = getAiProviderPreference();
  try {
    // 1. Directory covers 13 engines split cleanly across 3 categories (no 10-card wall!)
    assert.equal(AI_CATEGORY_LABELS.length, 3);
    assert.ok(AI_PROVIDER_DIRECTORY.length >= 13);
    for (const reqId of [
      'puter',
      'gemini',
      'groq',
      'openrouter',
      'mistral',
      'cerebras',
      'sambanova',
      'nvidia',
      'openai',
      'anthropic',
      'deepseek',
      'ollama',
      'custom',
    ]) {
      assert.ok(AI_PROVIDER_DIRECTORY.some((entry) => entry.id === reqId), `Missing provider ${reqId}`);
    }

    // 2. Redaction protects all OpenAI/Anthropic/OpenRouter/NVIDIA/Cerebras keys
    assert.equal(
      sanitizeCompatApiErrorText(
        'Failed with sk-ant-secret123456, sk-or-v1-abc987654, nvapi-xyz123456, csk-fast987654 and Bearer topsecret_token_999',
      ),
      'Failed with [REDACTED_KEY], [REDACTED_KEY], [REDACTED_KEY], [REDACTED_KEY] and Bearer [REDACTED]',
    );

    // 3. OpenRouter BYOK: sends extra referer/title headers & executes tool calls
    setCompatApiKey('openrouter', ' "sk-or-v1-test-openrouter-key-999" ', false);
    setCompatModelId('openrouter', 'openrouter/free');
    setAiProviderPreference('openrouter');
    assert.ok(formatAiProviderDisplayLabel('openrouter').includes('OpenRouter'));

    let orStep = 0;
    globalThis.fetch = async (url, init) => {
      const urlStr = String(url);
      if (urlStr === 'https://openrouter.ai/api/v1/models') {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              data: [
                { id: 'openrouter/free', name: 'OpenRouter Free Auto' },
                { id: 'qwen/qwen3-coder:free', name: 'Qwen 3 Coder (:free)' },
              ],
            };
          },
        };
      }
      assert.equal(urlStr, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(init?.headers?.Authorization, 'Bearer sk-or-v1-test-openrouter-key-999');
      assert.equal(init?.headers?.['X-Title'], 'Excali Studio 3.0');
      orStep += 1;
      if (orStep === 1) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              model: 'openrouter/free',
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_or_1',
                        type: 'function',
                        function: {
                          name: 'create_shape',
                          arguments: JSON.stringify({
                            type: 'rectangle',
                            x: 80,
                            y: 80,
                            width: 190,
                            height: 85,
                            text: 'OpenRouter Box',
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
              usage: { prompt_tokens: 140, completion_tokens: 35, total_tokens: 175 },
            };
          },
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            model: 'openrouter/free',
            choices: [{ message: { role: 'assistant', content: 'Gotowe przez OpenRouter.' } }],
            usage: { prompt_tokens: 200, completion_tokens: 20, total_tokens: 220 },
          };
        },
      };
    };

    const execCtx = createAgentExecutionContext({
      elements: [],
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    });
    const subset = selectRelevantCanvasTools('dodaj prostokąt', { mode: 'fast' });

    const orRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Dodaj OpenRouter Box' }],
      'auto',
      {
        tools: subset.tools,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
      },
    );
    assert.equal(orRes.modelUsed, 'openrouter:openrouter/free');
    assert.equal(orRes.nativeToolCallsExecuted, 1);
    assert.equal(execCtx.state.elements.some((e) => e.text === 'OpenRouter Box'), true);

    const orConn = await testCompatProviderConnection('openrouter');
    assert.equal(orConn.ok, true);
    assert.ok(orConn.models.some((m) => m.id === 'qwen/qwen3-coder:free'));

    // 4. Anthropic Claude Native Messages API (/v1/messages + tool_use -> tool_result)
    setCompatApiKey('anthropic', 'sk-ant-test-key-999999', false);
    setCompatModelId('anthropic', 'claude-sonnet-4-20250514');
    setAiProviderPreference('anthropic');
    let claudeStep = 0;
    globalThis.fetch = async (url, init) => {
      assert.equal(url, 'https://api.anthropic.com/v1/messages');
      assert.equal(init?.headers?.['x-api-key'], 'sk-ant-test-key-999999');
      assert.equal(init?.headers?.['anthropic-dangerous-direct-browser-access'], 'true');
      const reqBody = JSON.parse(String(init?.body ?? '{}'));
      claudeStep += 1;
      if (claudeStep === 1) {
        assert.ok(Array.isArray(reqBody.tools));
        assert.ok(reqBody.tools[0]?.input_schema);
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              content: [
                {
                  type: 'tool_use',
                  id: 'toolu_claude_1',
                  name: 'create_shape',
                  input: {
                    type: 'ellipse',
                    x: 320,
                    y: 120,
                    width: 140,
                    height: 90,
                    text: 'Claude Circle',
                  },
                },
              ],
              usage: { input_tokens: 150, output_tokens: 40 },
            };
          },
        };
      }
      const userToolResultMsg = reqBody.messages[reqBody.messages.length - 1];
      assert.equal(userToolResultMsg.role, 'user');
      assert.equal(userToolResultMsg.content?.[0]?.type, 'tool_result');
      assert.equal(userToolResultMsg.content?.[0]?.tool_use_id, 'toolu_claude_1');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            content: [{ type: 'text', text: 'Dodano Claude Circle.' }],
            usage: { input_tokens: 210, output_tokens: 15 },
          };
        },
      };
    };

    const claudeRes = await runPuterAiAgentChat(
      [
        { role: 'system', content: 'Twórz czyste kształty.' },
        { role: 'user', content: 'Dodaj Claude Circle' },
      ],
      'auto',
      {
        tools: subset.tools,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, execCtx),
      },
    );
    assert.equal(claudeRes.modelUsed, 'anthropic:claude-sonnet-4-20250514');
    assert.equal(claudeRes.text, 'Dodano Claude Circle.');
    assert.equal(execCtx.state.elements.some((e) => e.text === 'Claude Circle'), true);

    // 5. Custom OpenAI-Compatible Endpoint works even without an API key (LM Studio / vLLM)
    setCompatCustomBaseUrl('https://my-vllm.example.com/v1');
    clearCompatApiKey('custom');
    setAiProviderPreference('custom');
    globalThis.fetch = async (url) => {
      assert.equal(url, 'https://my-vllm.example.com/v1/chat/completions');
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            model: 'qwen-local',
            choices: [{ message: { role: 'assistant', content: 'Custom URL OK!' } }],
            usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
          };
        },
      };
    };
    const customRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Ping custom' }],
      'auto',
    );
    assert.equal(customRes.modelUsed, 'custom:qwen-local');
    assert.equal(customRes.text, 'Custom URL OK!');
  } finally {
    clearCompatApiKey('openrouter');
    clearCompatApiKey('anthropic');
    clearCompatApiKey('custom');
    setAiProviderPreference(prevProvider);
    globalThis.fetch = prevFetch;
  }
});

test('AI Code Edit From Scratch: detects static block mismatch (Register vs Login), builds custom UI HTML+CSS & saves custom block', async () => {
  // 1. Even if an upstream planner picked ui.login_form for "Register Screen", ComponentAdapter detects semantic mismatch!
  const registerNode = {
    ref: 'reg',
    label: 'Register Screen',
    subtitle: 'Create a new account with email and password confirmation',
    role: 'ui',
    domainKind: 'ui_component',
    layerIndex: 0,
    orderInLayer: 1,
    preferredShapeId: 'ui.login_form',
    fallbackElementType: 'rectangle',
    requirementIds: ['req_reg'],
    operation: 'create',
  };

  const sel = selectComponentForPlanNode(registerNode, false);
  assert.equal(sel.matchStrategy, 'adapted_html');
  assert.equal(sel.shapeId, undefined);
  assert.ok(sel.missingCapabilities.includes('semantic_block_mismatch'));

  const adapt = adaptComponentSpec(registerNode, sel, 'light');
  assert.equal(adapt.adaptationMode, 'html_css_widget');
  assert.equal(adapt.validated, true);
  assert.ok(adapt.customHtml && /Create Account|Utwórz konto/i.test(adapt.customHtml));
  assert.equal(/Zaloguj się<\/button>/i.test(adapt.customHtml), false);

  // 2. Direct tool calling: create_shape with inline html+css enters Code Edit immediately & registers reusable custom block
  const execCtx = createAgentExecutionContext({
    elements: [],
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });

  const createRes = executeCanvasToolCall(
    'create_shape',
    {
      type: 'rectangle',
      text: 'Ekran Rejestracji Custom',
      html: '<div class="root"><h2>Rejestracja</h2><input placeholder="Email"/><button>Utwórz konto</button></div>',
      css: '.root { width: 100%; height: 100%; padding: 14px; background: #fff; }',
      saveAsCustomBlock: 'Ekran Rejestracji Custom',
      ref: 'custom_reg',
    },
    execCtx,
  );
  assert.equal(createRes.ok, true);
  assert.equal(execCtx.state.elements.length, 1);
  const createdEl = execCtx.state.elements[0];
  assert.equal(createdEl.customData?.frontendCode?.enabled, true);
  assert.ok(createdEl.customData?.frontendCode?.html?.includes('Utwórz konto'));
  assert.ok(createdEl.width >= 280 && createdEl.height >= 240);
  assert.ok(createRes.savedCustomBlockId);

  // Registered custom block is now part of catalog & instantiates cleanly with live Code Edit enabled
  const customManifest = getAllSmartManifests().find((m) => m.id === createRes.savedCustomBlockId);
  assert.ok(customManifest);
  assert.equal(customManifest.isCustomAi, true);
  const reInstantiated = createSmartElement(customManifest.id, 400, 120);
  assert.equal(reInstantiated.customData?.frontendCode?.enabled, true);
  assert.ok(reInstantiated.customData?.frontendCode?.html?.includes('Utwórz konto'));

  // 3. set_element_frontend_code supports live editing + resizing + custom prompt routing includes frontend tools
  const updateCodeRes = executeCanvasToolCall(
    'set_element_frontend_code',
    {
      elementId: 'custom_reg',
      html: '<div class="root"><h2>Załóż konto Pro</h2><button>Rozpocznij</button></div>',
      css: '.root { background: #eef2ff; }',
      width: 340,
      height: 310,
      title: 'Załóż konto Pro',
    },
    execCtx,
  );
  assert.equal(updateCodeRes.ok, true);
  assert.equal(execCtx.state.elements[0].width, 340);
  assert.equal(execCtx.state.elements[0].height, 310);
  assert.ok(execCtx.state.elements[0].customData?.frontendCode?.html?.includes('Rozpocznij'));

  const dyn = selectRelevantCanvasTools('stworz ekran rejestracji od zera', { mode: 'smart' });
  assert.ok(dyn.selectedNames.includes('create_shape'));
  assert.ok(dyn.selectedNames.includes('set_element_frontend_code'));
});

test('/goal Architecture Layout: zero overlapping frames, Polish Baza danych -> relational_db & collision-free arrow labels', async () => {
  await ensureAllSmartCatalogsLoaded();
  const agent = new AutonomousCanvasAgent();
  const delivery = await agent.runPipeline({
    prompt:
      'Zaprojektuj architekturę aplikacji: Aplikacja mobilna / web -> API Gateway -> Czat -> Kalendarz spotkań -> System reputacji -> Profil użytkownika -> Matching Engine -> Baza danych',
    visibleState: {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1440,
      viewportHeight: 900,
      theme: 'light',
      revision: 0,
    },
    useOffline: true,
    wrapInFrame: true,
    adaptiveMode: 'deep',
  });

  assert.equal(delivery.cancelled, false);
  const createdIds = new Set(delivery.generationResult?.createdElementIds ?? []);
  const generated = (delivery.finalElements ?? []).filter(
    (e) => !e.isDeleted && (createdIds.size === 0 || createdIds.has(e.id)),
  );
  const frames = generated.filter((e) => e.type === 'frame');
  const nodes = generated.filter(
    (e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line' && e.type !== 'bezier',
  );
  const arrows = generated.filter((e) => e.type === 'arrow');

  // Every generated frame must have a meaningful non-blank title and NEVER overlap another frame
  for (const f of frames) {
    assert.ok(String(f.name ?? '').trim().length > 0, 'Generated frame must have a non-empty name');
  }
  for (let i = 0; i < frames.length; i++) {
    for (let j = i + 1; j < frames.length; j++) {
      const a = frames[i];
      const b = frames[j];
      const overlaps = !(
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      );
      assert.equal(overlaps, false, `Frames "${a.name}" and "${b.name}" must not overlap`);
    }
  }

  // "Baza danych" must match a database Smart Block, never generic microservice
  const dbNode = nodes.find((n) => /baza danych/i.test(`${n.customData?.smartBlock?.props?.title ?? ''} ${n.text ?? ''}`));
  assert.ok(dbNode, 'Expected Baza danych node in architecture scene');
  assert.equal(dbNode.customData?.smartBlock?.shapeId, 'arch.relational_db');

  // Collision-free arrow labels must stay outside node bounding boxes & not stack on siblings
  const labelPlaced = computeCollisionFreeEdgeLabels(generated);
  const placedArrows = labelPlaced.filter((e) => e.type === 'arrow' && e.text && e.customData?.labelAnchor);
  assert.ok(arrows.length >= 1, 'Expected connected arrows in architecture scene');
  for (let i = 0; i < placedArrows.length; i++) {
    const la = placedArrows[i].customData.labelAnchor;
    for (const node of nodes) {
      const hitsNode = !(
        la.x + 28 <= node.x ||
        node.x + node.width <= la.x - 28 ||
        la.y + 8 <= node.y ||
        node.y + node.height <= la.y - 8
      );
      assert.equal(hitsNode, false, `Arrow label "${placedArrows[i].text}" overlaps node "${node.text}"`);
    }
    for (let j = i + 1; j < placedArrows.length; j++) {
      const lb = placedArrows[j].customData.labelAnchor;
      const dist = Math.hypot(la.x - lb.x, la.y - lb.y);
      assert.ok(dist >= 18, `Arrow labels "${placedArrows[i].text}" and "${placedArrows[j].text}" collide (dist=${dist})`);
    }
  }
});

test('/goal AI Edit Existing Elements: AutonomousAgent updates existing elements reliably & update_elements supports fuzzy Polish + selected', async () => {
  await ensureAllSmartCatalogsLoaded();
  const apiNode = createSmartElement('arch.api_gateway', 100, 120, {
    props: { title: 'Bramka API', subtitle: 'Auth · Routing' },
  });
  const dbNode = createSmartElement('arch.relational_db', 460, 120, {
    props: { title: 'Baza główna' },
  });

  // 1. Direct AutonomousAgent edit on selected node (color + scale up)
  const agent = new AutonomousCanvasAgent();
  const resStyle = await agent.runPipeline({
    prompt: 'Zmień kolor zaznaczonego elementu na zielony i powiększ go',
    visibleState: {
      elements: [apiNode, dbNode],
      files: {},
      selectedIds: [apiNode.id],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 800,
      theme: 'light',
      revision: 1,
    },
    useOffline: true,
    adaptiveMode: 'fast',
  });
  assert.equal(resStyle.cancelled, false);
  const editedApi = (resStyle.finalElements ?? []).find((e) => e.id === apiNode.id);
  const untouchedDb = (resStyle.finalElements ?? []).find((e) => e.id === dbNode.id);
  assert.ok(editedApi);
  assert.ok(untouchedDb);
  assert.equal(editedApi.backgroundColor, '#dcfce7');
  assert.equal(editedApi.strokeColor, '#15803d');
  assert.ok(editedApi.width > apiNode.width);
  assert.equal(untouchedDb.width, dbNode.width);

  // 2. Natural-language edit by Polish name into Code Edit HTML+CSS without prior selection
  const resCode = await agent.runPipeline({
    prompt: 'Przerób Bramka API na własny komponent HTML+CSS w Code Edit',
    visibleState: {
      elements: [apiNode, dbNode],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 800,
      theme: 'light',
      revision: 2,
    },
    useOffline: true,
    adaptiveMode: 'smart',
  });
  assert.equal(resCode.cancelled, false);
  const morphedApi = (resCode.finalElements ?? []).find((e) => e.id === apiNode.id);
  assert.ok(morphedApi);
  assert.equal(morphedApi.customData?.frontendCode?.enabled, true);

  // 3. Direct tool calling update_elements with fuzzy Polish match + 'selected' alias + HTML/CSS
  const ctx = createAgentExecutionContext({
    elements: [apiNode, dbNode],
    selectedIds: [dbNode.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 800,
    theme: 'light',
  });
  const toolRes = executeCanvasToolCall(
    'update_elements',
    {
      updates: [
        { id: 'bramka api', strokeColor: '#0284c7', width: 320, html: '<div class="root"><h3>Gateway v2</h3></div>', css: '.root { color: #0f172a; }' },
        { id: 'selected', backgroundColor: '#fef3c7' },
      ],
    },
    ctx,
  );
  assert.equal(toolRes.ok, true);
  assert.equal(ctx.state.elements[0].width, 320);
  assert.equal(ctx.state.elements[0].customData?.frontendCode?.enabled, true);
  assert.equal(ctx.state.elements[1].backgroundColor, '#fef3c7');
});

test('/goal Custom Component Studio & Rich Notes Engine: 15+ archetypes, SWOT/Kanban boards, checklists & SVG export', () => {
  const studioList = getCustomComponentArchetypesList('light');
  assert.ok(studioList.length >= 6);
  for (const probe of [
    { label: 'Register Screen', subtitle: 'Utwórz nowe konto', domainKind: 'ui_component', theme: 'dark' },
    { label: 'Weryfikacja 2FA OTP', subtitle: 'Kod z aplikacji', domainKind: 'ui_component', theme: 'light' },
    { label: 'Podsumowanie płatności BLIK', subtitle: 'Checkout Pro', domainKind: 'ui_component', theme: 'light' },
    { label: 'Cennik SaaS', subtitle: 'Wybierz plan', domainKind: 'ui_component', theme: 'light' },
    { label: 'Kalendarz spotkań', subtitle: 'Rezerwacja terminów', domainKind: 'ui_component', theme: 'light' },
    { label: 'Komunikator zespołu', subtitle: 'Wiadomości live', domainKind: 'ui_component', theme: 'light' },
  ]) {
    const out = synthesizeRichCustomComponent(probe);
    assert.ok(out, `Expected synthesized custom component for ${probe.label}`);
    assert.ok(out.html.length > 40 && out.css.length > 40);
    assert.equal(sanitizeHtmlWithDomPurify(out.html).includes('<script'), false);
  }

  // Rich Notes parsing + dynamic sizing
  const parsed = parseRichNoteVisual(
    '✅ ZADANIE: Wdrożyć OAuth2 PKCE P0\n- [x] Skonfigurować callback\n- [ ] Dodać refresh token rotation\n• Przetestować wygasanie sesji\n#auth #security #mvp',
  );
  assert.equal(parsed.category, 'zadanie');
  assert.equal(parsed.priority, 'P0');
  assert.deepEqual(parsed.tags, ['#auth', '#security', '#mvp']);
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.items[0].kind, 'checkbox_done');
  assert.equal(parsed.items[1].kind, 'checkbox_open');
  assert.equal(parsed.items[2].kind, 'bullet');

  const shortSize = measureRichNoteSize('Krôtka notatka');
  const tallSize = measureRichNoteSize(
    '✅ ZADANIE: Duża checklista\n- [ ] Punkt jeden do sprawdzenia na produkcji\n- [ ] Punkt dwa z walidacją\n- [ ] Punkt trzy z monitoringiem\n- [ ] Punkt cztery z testami E2E\n#mvp #qa',
  );
  assert.ok(tallSize.height > shortSize.height);

  // Rich HTML note card widget
  const htmlCard = buildRichNoteHtmlWidget({
    kind: 'zadanie',
    title: 'Sprint Review',
    body: '- [x] Code Edit Studio\n- [ ] Rich Notes',
    priority: 'P0',
    tags: ['#ui', '#canvas'],
  });
  assert.ok(htmlCard.html.includes('note-card') && htmlCard.html.includes('P0'));

  // SWOT 2x2 board produces non-overlapping quadrant frames
  assert.equal(inferNotesBoardLayout('Analiza SWOT projektu', []), 'swot');
  const swotLocal = generateLocalStructuredNotes('Analiza SWOT produktu', 'topic', '', 4, {
    originX: 0,
    originY: 0,
    wrapInFrame: true,
    connectArrows: false,
    layoutMode: 'swot',
  });
  const swotFrames = swotLocal.elements.filter((e) => e.type === 'frame');
  assert.equal(swotFrames.length, 4);
  for (let i = 0; i < swotFrames.length; i++) {
    for (let j = i + 1; j < swotFrames.length; j++) {
      const a = swotFrames[i];
      const b = swotFrames[j];
      const overlaps = !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
      assert.equal(overlaps, false, `SWOT frames "${a.name}" and "${b.name}" must not overlap`);
    }
  }

  // HTML note cards mode produces rectangle elements with frontendCode enabled + SVG export supports rich sticky notes
  const htmlBoard = buildNotesElements(
    'Kanban Plan',
    [
      { kind: 'idea', title: 'Pomysł UX', body: '- [ ] Szybkie szablony', tags: ['#ux'] },
      { kind: 'task', title: 'API Auth', body: '- [x] JWT\n- [ ] Rate limit', priority: 'P0' },
      { kind: 'risk', title: 'Limity API', body: '• Włącz kolejkę fallback' },
      { kind: 'summary', title: 'Status MVP', body: 'Gotowe w 85%' },
    ],
    { originX: 0, originY: 0, wrapInFrame: true, connectArrows: false, layoutMode: 'kanban', asCustomHtmlCards: true },
  );
  assert.equal(htmlBoard.filter((e) => e.type === 'frame').length, 3);
  assert.equal(htmlBoard.filter((e) => e.customData?.frontendCode?.enabled).length, 4);

  const svg = exportSceneToSvgString(swotLocal.elements, [], {}, {
    area: 'entire',
    scale: 1,
    includeBackground: true,
    embedSceneData: false,
    theme: 'light',
  });
  assert.ok(svg.includes('<path') && svg.includes('<polygon') && svg.includes('Mocne strony'));
});

test('Lightest Ollama Rescue, Multimodal Vision image_url, Tool Repair Hints, Relative resolveElementId & Compact State', async () => {
  // 1. Lightest Ollama selection puts sub-1B model (qwen2.5:0.5b 397MB) first
  const sorted = sortOllamaModelsLightestFirst([
    { name: 'llama3.1:8b', sizeBytes: 4_900_000_000, parameterSize: '8B', sizeLabel: '4.6 GB' },
    { name: 'qwen2.5-coder:7b', sizeBytes: 4_700_000_000, parameterSize: '7B', sizeLabel: '4.4 GB' },
    { name: 'qwen2.5:0.5b', sizeBytes: 397_000_000, parameterSize: '494M', sizeLabel: '379 MB' },
    { name: 'qwen2.5:1.5b', sizeBytes: 986_000_000, parameterSize: '1.5B', sizeLabel: '940 MB' },
  ]);
  assert.equal(sorted[0].name, 'qwen2.5:0.5b');
  assert.equal(pickLightestOllamaModel(sorted)?.name, 'qwen2.5:0.5b');

  // 2. Cloud failure rescues automatically with lightest local Ollama & strips tools/images cleanly if needed
  const origFetch = globalThis.fetch;
  const seenUrls = [];
  const seenChatPayloads = [];
  try {
    setGroqApiKey('gsk_test_rescue_key_123456', false);
    setAiProviderPreference('groq');
    setGroqModelId('openai/gpt-oss-120b');

    globalThis.fetch = async (url, init) => {
      const sUrl = String(url);
      seenUrls.push(sUrl);
      if (sUrl.includes('api.groq.com')) {
        return {
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
          async json() {
            return { error: { message: 'Groq upstream unavailable', code: 'server_error' } };
          },
        };
      }
      if (sUrl.includes('/api/tags')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              models: [
                { name: 'llama3.1:8b', size: 4900000000, details: { parameter_size: '8.0B' } },
                { name: 'qwen2.5:0.5b', size: 397000000, details: { parameter_size: '0.5B' } },
              ],
            };
          },
        };
      }
      if (sUrl.includes('/api/chat')) {
        const bodyObj = JSON.parse(String(init?.body ?? '{}'));
        seenChatPayloads.push(bodyObj);
        return {
          ok: true,
          status: 200,
          async json() {
            return {
              model: bodyObj.model,
              message: {
                role: 'assistant',
                content: JSON.stringify({
                  aestheticScore: 91,
                  visualHierarchyScore: 89,
                  promptAlignmentScore: 93,
                  strengths: ['Czyste ramki'],
                  issues: [],
                  suggestedRepairs: [{ action: 'reroute_edges', reason: 'Rozsuń dwa łącza' }],
                  critiqueText: 'Bardzo czytelny układ.',
                }),
              },
              prompt_eval_count: 140,
              eval_count: 42,
            };
          },
        };
      }
      throw new Error(`Unexpected URL: ${sUrl}`);
    };

    const health = await probeLocalOllamaHealth(1000);
    assert.equal(health.available, true);
    assert.equal(health.lightestModel?.name, 'qwen2.5:0.5b');

    const rescued = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Cześć, podaj krótki plan' }],
      'auto',
      { allowNodeOllamaRescue: true },
    );
    assert.equal(rescued.modelUsed, 'ollama:qwen2.5:0.5b (awaryjnie)');
    assert.ok(seenUrls.some((u) => u.includes('/api/tags')));
    assert.ok(seenUrls.some((u) => u.includes('/api/chat')));

    // 3. MultimodalVisionCritic sends real image_url content (and parses suggestedRepairs) when switched to Ollama
    setAiProviderPreference('ollama');
    const fakeInspector = {
      captureDataUrl: () => 'data:image/png;base64,AAAA1234BBBB5678CCCC9012DDDD3456EEEE7890FFFF',
    };
    const visCritic = await runMultimodalVisionCritic({
      inspector: fakeInspector,
      elements: [],
      visualReport: {
        passed: true,
        visualScore: 86,
        metrics: {
          activeGeneratedCount: 3,
          overlapPairCount: 0,
          clippedTextCount: 0,
          lowContrastCount: 0,
          edgeNodeCrossingCount: 0,
          frameOverflowCount: 0,
          alignmentDriftPx: 0,
          sizeVarianceScore: 90,
          whitespaceRatio: 0.4,
          pixelCoverageRatio: 0.25,
          renderedOffscreen: true,
          offscreenWidth: 800,
          offscreenHeight: 600,
          renderDurationMs: 4,
        },
        issues: [],
      },
      prompt: 'Zbuduj architekturę API',
      enableLlmVision: true,
      modelId: 'ollama:llava:7b',
    });
    assert.equal(visCritic.usedMultimodalLlm, true);
    assert.equal(visCritic.suggestedRepairs?.[0]?.action, 'reroute_edges');
    const lastOllamaPayload = seenChatPayloads[seenChatPayloads.length - 1];
    assert.equal(
      lastOllamaPayload.messages[1].images?.[0],
      'AAAA1234BBBB5678CCCC9012DDDD3456EEEE7890FFFF',
    );
  } finally {
    globalThis.fetch = origFetch;
    clearGroqApiKey();
    setAiProviderPreference('puter');
  }

  // 4. Hardened toolSchemas repairHint + spatial resolveElementId + compact get_canvas_state + selection-aware routing
  const leftBox = createSmartElement('arch.api_gateway', 40, 100, { props: { title: 'Bramka' } });
  const rightBox = createSmartElement('arch.relational_db', 540, 200, { props: { title: 'Postgres' } });
  const ctx = createAgentExecutionContext({
    elements: [leftBox, rightBox],
    selectedIds: [rightBox.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 800,
    theme: 'light',
  });

  const badFigma = executeCanvasToolCall('figma_design_ops', { action: 'nonexistent_op' }, ctx);
  assert.equal(badFigma.ok, false);
  assert.ok(String(badFigma.repairHint ?? '').includes('set_auto_layout'));

  assert.equal(resolveElementId('pierwszy', ctx), leftBox.id);
  assert.equal(resolveElementId('prawy', ctx), rightBox.id);
  assert.equal(resolveElementId('relational_db', ctx), rightBox.id);

  // Add >55 nodes to verify compact get_canvas_state output
  const manyEls = [leftBox, rightBox];
  for (let i = 0; i < 60; i += 1) {
    manyEls.push(createElement({ type: 'rectangle', x: i * 50, y: 400, width: 40, height: 30, text: `N${i}` }));
  }
  const bigCtx = createAgentExecutionContext({
    elements: manyEls,
    selectedIds: [rightBox.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 800,
    theme: 'light',
  });
  const stateOut = executeCanvasToolCall('get_canvas_state', {}, bigCtx);
  assert.equal(stateOut.ok, true);
  assert.equal(stateOut.compacted, true);
  assert.equal(stateOut.elements[0].id, rightBox.id);

  const selTools = selectRelevantCanvasTools('zmień wygląd', {
    hasSelection: true,
    selectedTypes: ['note', 'frame'],
    selectedHasFrontendCode: true,
    mode: 'smart',
  });
  assert.ok(selTools.selectedNames.includes('set_element_frontend_code'));
  assert.ok(selTools.selectedNames.includes('convert_notes_to_diagram'));
  assert.ok(selTools.selectedNames.includes('figma_design_ops'));
});
