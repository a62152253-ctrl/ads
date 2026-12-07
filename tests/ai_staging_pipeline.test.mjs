import assert from 'node:assert/strict';
import test from 'node:test';

import { CanvasEngine } from '../src/canvas/core/CanvasEngine';
import { createElement } from '../src/canvas/elements/ElementFactory';
import { getElementBounds } from '../src/canvas/geometry/Bounds';
import {
  AutonomousCanvasAgent,
  commitDeliveryResultToEngine,
} from '../src/canvas/ai/pipeline/AutonomousAgent';
import { runStage01IntentAnalysis } from '../src/canvas/ai/pipeline/stage01IntentAnalysis';
import { runStage09StructuralAnalysis } from '../src/canvas/ai/pipeline/stage09StructuralAnalysis';
import { runStage10VisualAnalysis } from '../src/canvas/ai/pipeline/stage10VisualAnalysis';
import { runStage11CorrectionPlanning } from '../src/canvas/ai/pipeline/stage11CorrectionPlanning';
import { runStage12AutonomousCorrection } from '../src/canvas/ai/pipeline/stage12AutonomousCorrection';
import { formatPipelineRunReportMarkdown } from '../src/canvas/ai/pipeline/stageTelemetryAndBenchmarks';
import { tryComputeSpecializedNodePositions } from '../src/canvas/ai/pipeline/stage07SpecializedLayouts';
import { synthesizeRichPlanFromIntent } from '../src/canvas/ai/pipeline/promptUnderstandingPro';
import { synthesizeSpecializedDomainStructure } from '../src/canvas/ai/pipeline/stageDomainSynthesizers';
import { matchBestKnowledgeBlueprint } from '../src/canvas/ai/pipeline/agentKnowledgeBase';
import {
  evaluateDomainCompleteness,
  runHolisticCanvasCritique,
} from '../src/canvas/ai/pipeline/stageCritiqueEngine';
import { selectOptimalStagingLayoutCandidate } from '../src/canvas/ai/pipeline/multiAgentSolver';
import {
  estimatePipelineRunCostAndDuration,
  suggestContextAwareAiPrompts,
} from '../src/canvas/ai/pipeline/intentGlossaryAndExamples';
import {
  adaptComponentSpec,
  selectComponentForPlanNode,
  validateAndSanitizeHtmlCss,
} from '../src/canvas/ai/staging/ComponentAdapter';
import {
  computeContrastRatio,
  OffscreenVisualInspector,
} from '../src/canvas/ai/staging/OffscreenInspector';
import { InvisibleStagingCanvas } from '../src/canvas/ai/staging/StagingCanvas';
import { isFrontendCodeEnabled } from '../src/canvas/smart/codeBridge';
import { createSmartElement, isSmartBlockElement } from '../src/canvas/smart/index';

test('AutonomousCanvasAgent executes all 16 stages in isolated staging and commits atomically as a single Undo/Redo entry', async () => {
  const visibleEngine = new CanvasEngine();
  visibleEngine.initialize({
    elements: [],
    files: {},
    appState: { theme: 'light', canvasTitle: 'Architecture Lab' },
  });

  // Add an unrelated user-created node that must remain 100% preserved and untouched during generation
  const userBoxId = visibleEngine.createElement({
    type: 'rectangle',
    x: 60,
    y: 80,
    width: 180,
    height: 90,
    text: 'User Custom Box',
    strokeColor: '#1971c2',
    backgroundColor: '#e7f5ff',
    fillStyle: 'solid',
  });
  const revBefore = visibleEngine.getSceneRevision();
  const undoBefore = visibleEngine.canUndo();
  assert.equal(undoBefore, true);

  const progressStages = [];
  const visibleSnapshotsDuringRun = [];

  const agent = new AutonomousCanvasAgent();
  const delivery = await agent.runPipeline({
    prompt: 'Zaprojektuj architekturę SaaS: Client -> API Gateway -> Core Service -> PostgreSQL & Redis',
    visibleState: {
      elements: visibleEngine.getScene().elements,
      files: visibleEngine.getScene().files,
      selectedIds: visibleEngine.getSelection(),
      camera: visibleEngine.getAppState().camera,
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: visibleEngine.getAppState().theme,
      revision: visibleEngine.getSceneRevision(),
    },
    useOffline: true,
    wrapInFrame: true,
    autoFocusViewport: true,
    onProgress: (ev) => {
      progressStages.push(`${ev.currentStage}:${ev.status}`);
      // Visible canvas MUST NOT change while staging runs
      visibleSnapshotsDuringRun.push(visibleEngine.getScene().elements.length);
    },
  });

  // Verify zero visible canvas mutations occurred during all 16 stages
  assert.equal(visibleEngine.getSceneRevision(), revBefore);
  assert.equal(visibleEngine.getScene().elements.length, 1);
  assert.ok(visibleSnapshotsDuringRun.every((cnt) => cnt === 1));
  assert.ok(progressStages.some((s) => s.startsWith('1:')));
  assert.ok(progressStages.some((s) => s.startsWith('16:')));

  assert.equal(delivery.success, true);
  assert.equal(delivery.cancelled, false);
  assert.equal(delivery.committedToVisibleCanvas, true);
  assert.equal(delivery.registeredSingleUndoStep, true);
  assert.equal(delivery.disposedStaging, true);
  assert.equal(delivery.stages.length, 16);
  assert.equal(delivery.generationResult?.renderCyclesTriggeredOnVisibleCanvas, 0);

  // Stage 05 should have skipped custom HTML/CSS because native Smart Blocks cover the architecture
  assert.equal(delivery.adaptationReport?.skipped, true);

  // Commit atomically into visibleEngine as ONE Undo step
  const committed = commitDeliveryResultToEngine(visibleEngine, delivery);
  assert.equal(committed, true);

  const afterElements = visibleEngine.getScene().elements;
  assert.ok(afterElements.length >= 6);
  const preservedBox = afterElements.find((e) => e.id === userBoxId);
  assert.ok(preservedBox);
  assert.equal(preservedBox.x, 60);
  assert.equal(preservedBox.y, 80);
  assert.equal(preservedBox.text, 'User Custom Box');

  // Verify generated nodes don't overlap preserved user box or each other
  const genShapes = afterElements.filter(
    (e) => e.id !== userBoxId && e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line',
  );
  assert.ok(genShapes.length >= 4);
  for (let i = 0; i < genShapes.length; i += 1) {
    const a = getElementBounds(genShapes[i]);
    const ub = getElementBounds(preservedBox);
    const ovlUser = !(a.x + a.width <= ub.x || ub.x + ub.width <= a.x || a.y + a.height <= ub.y || ub.y + ub.height <= a.y);
    assert.equal(ovlUser, false, 'Generated element overlapped preserved user box');
    for (let j = i + 1; j < genShapes.length; j += 1) {
      const b = getElementBounds(genShapes[j]);
      const ovlSibling = !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
      assert.equal(ovlSibling, false, 'Generated siblings overlapped');
    }
  }

  // Verify bound connectors exist & point to valid elements
  const arrows = afterElements.filter((e) => e.type === 'arrow');
  assert.ok(arrows.length >= 3);
  for (const ar of arrows) {
    assert.ok(ar.startBinding?.elementId);
    assert.ok(ar.endBinding?.elementId);
  }

  // Verify camera was focused on generated content
  assert.ok(delivery.finalCamera);
  assert.equal(typeof visibleEngine.getAppState().camera.zoom, 'number');

  // ONE single Undo removes the ENTIRE 16-stage generation and leaves only User Custom Box!
  visibleEngine.undo();
  assert.equal(visibleEngine.getScene().elements.length, 1);
  assert.equal(visibleEngine.getScene().elements[0].id, userBoxId);

  // ONE Redo restores the entire generated composition atomically!
  visibleEngine.redo();
  assert.equal(visibleEngine.getScene().elements.length, afterElements.length);
});

test('AutonomousCanvasAgent handles HTML+CSS adaptation, XSS sanitization, and offline/local blueprints across domains', async () => {
  const dirtyCheck = validateAndSanitizeHtmlCss(
    '<div onclick="alert(1)">KPI</div><script>steal()</script><a href="javascript:bad()">x</a>',
    '@import url("https://evil.test/x.css"); .root { color: #0f172a; width: expression(1); }',
  );
  assert.equal(dirtyCheck.sanitizedHtml.includes('<script'), false);
  assert.equal(dirtyCheck.sanitizedHtml.includes('onclick'), false);
  assert.equal(dirtyCheck.sanitizedHtml.includes('javascript:'), false);
  assert.equal(dirtyCheck.sanitizedCss.includes('@import'), false);
  assert.equal(dirtyCheck.valid, true);

  const agent = new AutonomousCanvasAgent();
  const res = await agent.runPipeline({
    prompt: 'Create a SaaS analytics dashboard KPI widget using custom HTML+CSS',
    visibleState: {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1440,
      viewportHeight: 900,
      theme: 'dark',
    },
    useOffline: true,
    wrapInFrame: true,
  });

  assert.equal(res.success, true);
  assert.equal(res.adaptationReport?.skipped, false);
  assert.ok((res.adaptationReport?.customGeneratedCount ?? 0) >= 1);
  const htmlEls = (res.finalElements ?? []).filter((e) => isFrontendCodeEnabled(e));
  assert.ok(htmlEls.length >= 1);
  assert.equal(res.finalTheme, 'dark');

  // Test ERD domain generation
  const erdRes = await agent.runPipeline({
    prompt: 'Zaprojektuj schemat bazy danych ERD multi-tenant PostgreSQL z tabelami users, organizations, tasks',
    visibleState: {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
  });
  assert.equal(erdRes.success, true);
  assert.equal(erdRes.intent?.diagramType, 'erd');
  assert.ok((erdRes.finalElements ?? []).some((e) => isSmartBlockElement(e)));
});

test('InvisibleStagingCanvas enforces cancellation, concurrent edit detection, and automatic rollback', async () => {
  const engine = new CanvasEngine();
  engine.initialize();
  const baseId = engine.createElement({
    type: 'rectangle',
    x: 40,
    y: 40,
    width: 160,
    height: 80,
    text: 'Original User Card',
  });

  // 1. Pre-cancelled AbortSignal leaves visible canvas completely untouched
  const controller = new AbortController();
  controller.abort();
  const agent = new AutonomousCanvasAgent();
  const cancelledRes = await agent.runPipeline({
    prompt: 'Stwórz architekturę RAG AI z bazą wektorową i Redisem',
    visibleState: {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
    signal: controller.signal,
  });

  assert.equal(cancelledRes.success, false);
  assert.equal(cancelledRes.cancelled, true);
  assert.equal(cancelledRes.committedToVisibleCanvas, false);
  assert.equal(cancelledRes.disposedStaging, true);
  assert.equal(engine.getScene().elements.length, 1);

  // 2. Non-conflicting concurrent user addition merges cleanly on Stage 16 commit
  let concurrentAdded = false;
  const mergeRes = await agent.runPipeline({
    prompt: 'Stwórz prosty flowchart: Start -> Walidacja -> Koniec',
    visibleState: {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
      revision: engine.getSceneRevision(),
    },
    useOffline: true,
    getLiveVisibleState: () => {
      if (!concurrentAdded) {
        concurrentAdded = true;
        engine.createElement({
          type: 'note',
          x: -250,
          y: -150,
          width: 180,
          height: 120,
          text: 'User Concurrent Note',
        });
      }
      return {
        elements: engine.getScene().elements,
        files: engine.getScene().files,
        selectedIds: engine.getSelection(),
        camera: engine.getAppState().camera,
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: engine.getAppState().theme,
        revision: engine.getSceneRevision(),
      };
    },
  });

  assert.equal(mergeRes.success, true);
  assert.equal(mergeRes.concurrentCheck.hasChanges, true);
  assert.equal(mergeRes.concurrentCheck.hasConflict, false);
  assert.ok((mergeRes.finalElements ?? []).some((e) => e.text === 'User Concurrent Note'));
  assert.ok((mergeRes.finalElements ?? []).some((e) => e.id === baseId));

  // 3. Conflicting concurrent edit on an editable target rolls back without overwriting user changes
  const stagingConflict = new InvisibleStagingCanvas(
    {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [baseId],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    { allowedEditablePreservedIds: [baseId] },
  );
  stagingConflict.batchUpdateElements([{ id: baseId, patch: { text: 'AI Updated Text' } }]);
  // Meanwhile user edits same element on visible canvas
  engine.updateElement(baseId, { text: 'User Live Edit' });
  const conflictReport = stagingConflict.detectConcurrentChanges({
    elements: engine.getScene().elements,
    files: {},
    selectedIds: [baseId],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });
  assert.equal(conflictReport.hasConflict, true);
  assert.ok(conflictReport.conflictingIds.includes(baseId));
  stagingConflict.dispose();
  assert.equal(stagingConflict.isDisposed(), true);
});

test('OffscreenVisualInspector & Stage 11-12 autonomously fix overlaps, clipped text, and low contrast', () => {
  const staging = new InvisibleStagingCanvas({
    elements: [],
    files: {},
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });

  // Intentionally introduce overlapping nodes, clipped narrow text box, and low-contrast yellow-on-white box
  const narrowClipped = createElement({
    type: 'rectangle',
    x: 100,
    y: 100,
    width: 80,
    height: 44,
    text: 'Very Long Architecture Gateway Service Label That Clips',
    strokeColor: '#e2e8f0',
    backgroundColor: '#ffffff',
    fillStyle: 'solid',
    fontSize: 18,
  });
  const overlappingSibling = createSmartElement('arch.cache', 110, 108, {
    props: { title: 'Redis Cache' },
  });
  staging.batchAddElements([
    { element: narrowClipped, ref: 'n1' },
    { element: overlappingSibling, ref: 'n2' },
  ]);

  const inspector = new OffscreenVisualInspector();
  const visBefore = inspector.inspect({
    elements: staging.getAllElements(false),
    files: {},
    theme: 'light',
    targetGeneratedIds: staging.getGeneratedIds(),
  });

  assert.equal(visBefore.passed, false);
  assert.ok(visBefore.metrics.overlapPairCount >= 1);
  assert.ok(visBefore.metrics.clippedTextCount >= 1);
  assert.ok(visBefore.metrics.lowContrastCount >= 1);

  const intent = runStage01IntentAnalysis({
    prompt: 'Service -> Redis Cache',
    hasExistingElements: false,
    hasSelection: false,
  });
  const plan = {
    planId: 'p_fix',
    title: 'Fix Test',
    summary: 'Fix test',
    diagramType: intent.diagramType,
    layoutDirection: 'LR',
    sections: [],
    nodes: [
      {
        ref: 'n1',
        label: narrowClipped.text,
        role: 'service',
        domainKind: 'service',
        layerIndex: 0,
        orderInLayer: 0,
        fallbackElementType: 'rectangle',
        requirementIds: [],
        operation: 'create',
      },
      {
        ref: 'n2',
        label: 'Redis Cache',
        role: 'cache',
        domainKind: 'cache',
        layerIndex: 1,
        orderInLayer: 0,
        preferredShapeId: 'arch.cache',
        fallbackElementType: 'rectangle',
        requirementIds: [],
        operation: 'create',
      },
    ],
    edges: [],
    generationOrder: [],
    requirementCoverage: {},
    expectedOutcomeDescription: '',
    warnings: [],
  };

  const structBefore = runStage09StructuralAnalysis({
    staging,
    plan,
    generationResult: {
      refToElementId: { n1: narrowClipped.id, n2: overlappingSibling.id },
      sectionToFrameId: {},
      edgeRefToElementId: {},
      createdElementIds: [narrowClipped.id, overlappingSibling.id],
      updatedElementIds: [],
      deletedElementIds: [],
      batchedOperationCount: 1,
      renderCyclesTriggeredOnVisibleCanvas: 0,
    },
  });

  const corPlan = runStage11CorrectionPlanning({
    passNumber: 1,
    staging,
    structuralReport: structBefore,
    visualReport: visBefore,
  });
  assert.ok(corPlan.actions.some((a) => a.kind === 'resize_to_fit_text'));
  assert.ok(corPlan.actions.some((a) => a.kind === 'resolve_overlap'));
  assert.ok(corPlan.actions.some((a) => a.kind === 'fix_contrast'));

  const execReport = runStage12AutonomousCorrection({
    staging,
    correctionPlan: corPlan,
    executionPlan: plan,
  });
  assert.ok(execReport.executedActions >= 3);

  const visAfter = inspector.inspect({
    elements: staging.getAllElements(false),
    files: {},
    theme: 'light',
    targetGeneratedIds: staging.getGeneratedIds(),
  });
  assert.equal(visAfter.metrics.overlapPairCount, 0);
  assert.equal(visAfter.metrics.lowContrastCount, 0);
  assert.ok(visAfter.visualScore > visBefore.visualScore);

  const fixedBox = staging.getElementById(narrowClipped.id);
  assert.ok(fixedBox.width > 80);
  assert.ok(computeContrastRatio(fixedBox.strokeColor, fixedBox.backgroundColor, 'light') >= 4.5);

  inspector.dispose();
  staging.dispose();
});

test('AI planning pro: natural flow synthesis, Compare X vs Y, Q1-Q4 roadmap, Knowledge Blueprints, Critique & MultiAgentSolver', async () => {
  const flowIntent = runStage01IntentAnalysis({
    prompt: 'Client -> API Gateway -> Auth Service -> PostgreSQL',
    hasExistingElements: false,
    hasSelection: false,
  });
  const flowPlan = synthesizeRichPlanFromIntent(flowIntent, ['req_1']);
  assert.ok(flowPlan && flowPlan.nodes.length >= 4 && flowPlan.edges.length >= 3);

  const cmpIntent = runStage01IntentAnalysis({
    prompt: 'Porównaj PostgreSQL vs DynamoDB dla SaaS',
    hasExistingElements: false,
    hasSelection: false,
  });
  const cmpStruct = synthesizeSpecializedDomainStructure(cmpIntent, ['req_cmp']);
  assert.ok(cmpStruct && cmpStruct.title.toLowerCase().includes('postgresql'));
  assert.ok(cmpStruct.nodes.length >= 3);

  const roadmapIntent = runStage01IntentAnalysis({
    prompt: 'Roadmap Q1-Q4 AI Platform Launch',
    hasExistingElements: false,
    hasSelection: false,
  });
  const roadmapStruct = synthesizeSpecializedDomainStructure(roadmapIntent, ['req_rm']);
  assert.ok(roadmapStruct && roadmapStruct.nodes.length >= 4);

  const kbMatch = matchBestKnowledgeBlueprint('Fintech PCI-DSS ledger fraud ML payment');
  assert.ok(kbMatch && kbMatch.nodes.length >= 4);

  const critiqueEngineFindings = evaluateDomainCompleteness(flowIntent, {
    planId: 'plan_test',
    title: flowPlan.title,
    summary: flowPlan.summary,
    diagramType: flowIntent.diagramType,
    layoutDirection: 'LR',
    sections: flowPlan.sections,
    nodes: flowPlan.nodes,
    edges: flowPlan.edges,
    generationOrder: flowPlan.nodes.map((n) => n.ref),
    requirementCoverage: {},
    expectedOutcomeDescription: '',
    warnings: [],
  });
  assert.ok(Array.isArray(critiqueEngineFindings));

  // End-to-end 16-stage agent verification on comparison prompt
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light' } });
  const agent = new AutonomousCanvasAgent();
  const delivery = await agent.runPipeline({
    prompt: 'Compare Kafka vs RabbitMQ event streaming',
    visibleState: {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    wrapInFrame: true,
    useRemoteModel: false,
  });

  assert.equal(delivery.success, true);
  assert.equal(delivery.registeredSingleUndoStep, true);
  assert.equal(delivery.disposedStaging, true);
  assert.equal(delivery.stages.length, 16);
  const committed = commitDeliveryResultToEngine(engine, delivery);
  assert.equal(committed, true);
  const generatedEls = engine.getScene().elements.filter((e) => !e.isDeleted);
  assert.ok(generatedEls.length >= 3);

  const critique = runHolisticCanvasCritique(
    cmpIntent,
    {
      planId: 'plan_cmp',
      title: cmpStruct.title,
      summary: cmpStruct.summary,
      diagramType: cmpIntent.diagramType,
      layoutDirection: 'LR',
      sections: cmpStruct.sections,
      nodes: cmpStruct.nodes,
      edges: cmpStruct.edges,
      generationOrder: cmpStruct.nodes.map((n) => n.ref),
      requirementCoverage: {},
      expectedOutcomeDescription: '',
      warnings: [],
    },
    generatedEls,
    '#ffffff',
  );
  assert.ok(critique.combinedScore >= 50 && critique.combinedScore <= 100);

  const solved = selectOptimalStagingLayoutCandidate(
    generatedEls,
    generatedEls.filter((e) => e.type !== 'frame' && e.type !== 'arrow').map((e) => e.id),
    ['LR', 'TD'],
    '#ffffff',
  );
  assert.ok(['LR', 'TD'].includes(solved.direction));
  assert.ok(solved.elements.length >= 3);

  const emptySuggestions = suggestContextAwareAiPrompts([]);
  assert.ok(emptySuggestions.length >= 3);
  const boardSuggestions = suggestContextAwareAiPrompts(generatedEls);
  assert.ok(boardSuggestions.length >= 2);
  const estimate = estimatePipelineRunCostAndDuration('Compare Kafka vs RabbitMQ', true);
  assert.equal(estimate.recommendedOfflineMode, true);
  assert.ok(estimate.estimatedSeconds > 0);
});

test('16-Stage organize_existing & summarize_canvas operate accurately on existing elements without hallucinating clones', async () => {
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light' } });

  const idA = engine.createElement({
    type: 'rectangle',
    x: 90,
    y: 120,
    width: 170,
    height: 82,
    text: 'API Gateway',
  });
  const idB = engine.createElement({
    type: 'rectangle',
    x: 420,
    y: 260,
    width: 170,
    height: 82,
    text: 'PostgreSQL',
  });

  const agent = new AutonomousCanvasAgent();
  const orgDelivery = await agent.runPipeline({
    prompt: 'Uporządkuj obecne elementy i zamknij w ramce',
    visibleState: {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    wrapInFrame: true,
    useOffline: true,
  });

  assert.equal(orgDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(engine, orgDelivery), true);
  const afterOrg = engine.getScene().elements.filter((e) => !e.isDeleted);
  const orgNodes = afterOrg.filter((e) => e.type !== 'frame');
  const orgFrames = afterOrg.filter((e) => e.type === 'frame');
  assert.equal(orgNodes.length, 2);
  assert.equal(orgFrames.length, 1);
  assert.ok(orgNodes.every((n) => n.frameId === orgFrames[0].id));
  assert.ok(orgNodes.some((n) => n.id === idA) && orgNodes.some((n) => n.id === idB));

  const sumDelivery = await agent.runPipeline({
    prompt: 'Podsumuj tablicę jako kolorowe notatki',
    visibleState: {
      elements: engine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    wrapInFrame: true,
    useOffline: true,
  });
  assert.equal(sumDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(engine, sumDelivery), true);
  const notes = engine.getScene().elements.filter((e) => !e.isDeleted && e.type === 'note');
  assert.ok(notes.length >= 2);
  const joinedNotes = notes.map((n) => n.text ?? '').join(' ');
  assert.ok(joinedNotes.includes('API Gateway') || joinedNotes.includes('PostgreSQL'));
});

test('16-Stage compositional natural prose synthesis & markdown telemetry report work end-to-end', async () => {
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light' } });
  const agent = new AutonomousCanvasAgent();

  const delivery = await agent.runPipeline({
    prompt: 'Zbuduj system płatności z React, OAuth PKCE, API Gateway, Stripe, Kafka, PostgreSQL i Grafana',
    visibleState: {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1440,
      viewportHeight: 900,
      theme: 'light',
    },
    wrapInFrame: true,
    useOffline: true,
  });

  assert.equal(delivery.success, true);
  assert.ok((delivery.plan?.nodes.length ?? 0) >= 6);
  assert.ok((delivery.plan?.edges.length ?? 0) >= 4);
  assert.ok(typeof delivery.verification?.visualReport.metrics.edgeEdgeCrossingCount === 'number');
  assert.ok(typeof delivery.verification?.visualReport.metrics.canvasBalanceScore === 'number');

  const md = formatPipelineRunReportMarkdown(delivery);
  assert.ok(md.includes('/100') && !md.includes('Wizualny: —/100'));
});

test('Stage 09-12 recover missing planned edges, fix Kuberentes/Postgresl typos, and validate role-specific HTML+CSS widgets', () => {
  const staging = new InvisibleStagingCanvas({
    elements: [],
    files: {},
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'dark',
  });

  const n1 = createSmartElement('cloud.azure_aks', 100, 120, { props: { title: 'Kuberentes Pod' } });
  const n2 = createSmartElement('arch.relational_db', 440, 120, { props: { title: 'Postgresl Primary' } });
  staging.batchAddElements([
    { element: n1, ref: 'k8s' },
    { element: n2, ref: 'pg' },
  ]);

  const intent = runStage01IntentAnalysis({
    prompt: 'Kubernetes Pod -> PostgreSQL Primary',
    hasExistingElements: false,
    hasSelection: false,
  });
  const plan = {
    planId: 'plan_recover',
    title: 'Recovery Test',
    summary: 'Recover edge + spelling',
    diagramType: intent.diagramType,
    layoutDirection: 'LR',
    sections: [],
    nodes: [
      {
        ref: 'k8s',
        label: 'Kubernetes Pod',
        role: 'compute',
        domainKind: 'cloud',
        layerIndex: 0,
        orderInLayer: 0,
        preferredShapeId: 'cloud.azure_aks',
        fallbackElementType: 'rectangle',
        requirementIds: [],
        operation: 'create',
      },
      {
        ref: 'pg',
        label: 'PostgreSQL Primary',
        role: 'database',
        domainKind: 'erd',
        layerIndex: 1,
        orderInLayer: 0,
        preferredShapeId: 'arch.relational_db',
        fallbackElementType: 'rectangle',
        requirementIds: [],
        operation: 'create',
      },
    ],
    edges: [
      {
        ref: 'e_missing',
        fromRef: 'k8s',
        toRef: 'pg',
        label: 'TLS SQL',
        elbowed: true,
        requirementIds: [],
      },
    ],
    generationOrder: [],
    requirementCoverage: {},
    expectedOutcomeDescription: '',
    warnings: [],
  };

  const genRes = {
    refToElementId: { k8s: n1.id, pg: n2.id },
    sectionToFrameId: {},
    edgeRefToElementId: {},
    createdElementIds: [n1.id, n2.id],
    updatedElementIds: [],
    deletedElementIds: [],
    batchedOperationCount: 1,
    renderCyclesTriggeredOnVisibleCanvas: 0,
  };

  const structReport = runStage09StructuralAnalysis({ staging, plan, generationResult: genRes });
  assert.ok(structReport.issues.some((i) => i.kind === 'missing_planned_edge'));

  const inspector = new OffscreenVisualInspector();
  const visReport = runStage10VisualAnalysis(staging, inspector);
  const corPlan = runStage11CorrectionPlanning({
    passNumber: 1,
    staging,
    structuralReport: structReport,
    visualReport: visReport,
  });
  assert.ok(corPlan.actions.some((a) => a.kind === 'create_missing_edge'));
  assert.ok(corPlan.terminologyFixes.some((t) => t.after.includes('Kubernetes')));

  runStage12AutonomousCorrection({
    staging,
    correctionPlan: corPlan,
    executionPlan: plan,
  });

  const healedArrows = staging.getAllElements(false).filter((e) => e.type === 'arrow');
  assert.equal(healedArrows.length, 1);
  assert.equal(healedArrows[0].startBinding?.elementId, n1.id);
  assert.equal(healedArrows[0].endBinding?.elementId, n2.id);

  const secCand = selectComponentForPlanNode(
    {
      ref: 's1',
      label: 'Zero-Trust Vault KMS',
      role: 'security',
      domainKind: 'security',
      layerIndex: 0,
      orderInLayer: 0,
      fallbackElementType: 'rectangle',
      requiresCustomHtml: true,
      requirementIds: [],
      operation: 'create',
    },
    true,
  );
  const adapted = adaptComponentSpec(
    {
      ref: 's1',
      label: 'Zero-Trust Vault KMS',
      role: 'security',
      domainKind: 'security',
      layerIndex: 0,
      orderInLayer: 0,
      fallbackElementType: 'rectangle',
      requiresCustomHtml: true,
      requirementIds: [],
      operation: 'create',
    },
    secCand,
    'dark',
  );
  assert.equal(adapted.validated, true);
  assert.ok(adapted.customHtml?.includes('ZERO-TRUST'));

  inspector.dispose();
  staging.dispose();
});

test('16-Stage pipeline compiles pasted SQL DDL & Mermaid directly, executes rename/connect/delete verbs, and supports radial/mindmap Stage 07 layouts', async () => {
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light' } });
  const agent = new AutonomousCanvasAgent();

  // 1. Inline SQL DDL pasted straight into 16-stage agent
  const sqlDelivery = await agent.runPipeline({
    prompt: 'CREATE TABLE accounts (id INT PRIMARY KEY, email TEXT);\nCREATE TABLE invoices (id INT PRIMARY KEY, account_id INT REFERENCES accounts(id), total NUMERIC);',
    visibleState: {
      elements: [],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    wrapInFrame: true,
    useOffline: true,
  });
  assert.equal(sqlDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(engine, sqlDelivery), true);
  const afterSql = engine.getScene().elements.filter((e) => !e.isDeleted);
  assert.ok(afterSql.some((e) => JSON.stringify(e.customData ?? {}).includes('accounts') || (e.text ?? '').includes('accounts')));
  assert.ok(afterSql.some((e) => e.type === 'arrow'));

  // 2. Rename & Connect & Delete incremental verbs on live canvas elements
  const editEngine = new CanvasEngine();
  editEngine.initialize({ elements: [], files: {}, appState: { theme: 'light' } });
  const gwId = editEngine.createElement({ type: 'rectangle', x: 100, y: 120, width: 170, height: 80, text: 'API Gateway' });
  const dbId = editEngine.createElement({ type: 'rectangle', x: 420, y: 120, width: 170, height: 80, text: 'PostgreSQL' });
  const tempId = editEngine.createElement({ type: 'rectangle', x: 100, y: 320, width: 150, height: 70, text: 'TempBox' });

  const renDelivery = await agent.runPipeline({
    prompt: 'Przemianuj "API Gateway" na "Edge Proxy"',
    visibleState: {
      elements: editEngine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
  });
  assert.equal(renDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(editEngine, renDelivery), true);
  const renamedGw = editEngine.getScene().elements.find((e) => e.id === gwId);
  assert.equal(renamedGw?.text, 'Edge Proxy');
  assert.ok(editEngine.getScene().elements.some((e) => e.id === dbId && !e.isDeleted));

  const connDelivery = await agent.runPipeline({
    prompt: 'Połącz "Edge Proxy" z "PostgreSQL"',
    visibleState: {
      elements: editEngine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
  });
  assert.equal(connDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(editEngine, connDelivery), true);
  const connArrow = editEngine.getScene().elements.find(
    (e) => !e.isDeleted && e.type === 'arrow' && e.startBinding?.elementId === gwId && e.endBinding?.elementId === dbId,
  );
  assert.ok(connArrow);

  const delDelivery = await agent.runPipeline({
    prompt: 'Usuń "TempBox"',
    visibleState: {
      elements: editEngine.getScene().elements,
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    },
    useOffline: true,
  });
  assert.equal(delDelivery.success, true);
  assert.equal(commitDeliveryResultToEngine(editEngine, delDelivery), true);
  const stillActiveTemp = editEngine.getScene().elements.find((e) => e.id === tempId);
  assert.equal(stillActiveTemp, undefined);
  assert.equal(editEngine.getScene().elements.some((e) => e.id === gwId), true);

  // 3. Stage 07 Specialized radial & mindmap geometric placement
  const sized = new Map([
    ['n1', { w: 200, h: 90 }],
    ['n2', { w: 200, h: 90 }],
    ['n3', { w: 200, h: 90 }],
    ['n4', { w: 200, h: 90 }],
  ]);
  const sampleNodes = ['n1', 'n2', 'n3', 'n4'].map((ref, i) => ({
    ref,
    label: ref,
    role: 'service',
    domainKind: 'arch',
    layerIndex: i,
    orderInLayer: 0,
    fallbackElementType: 'rectangle',
    requirementIds: [],
    operation: 'create',
  }));
  const radialCoords = tryComputeSpecializedNodePositions({
    creatableNodes: sampleNodes,
    plan: {
      planId: 'p_rad',
      title: 'Radial',
      summary: '',
      diagramType: 'architecture',
      layoutDirection: 'radial',
      sections: [],
      nodes: sampleNodes,
      edges: [{ ref: 'e1', fromRef: 'n1', toRef: 'n2', requirementIds: [] }],
      generationOrder: [],
      requirementCoverage: {},
      expectedOutcomeDescription: '',
      warnings: [],
    },
    intent: runStage01IntentAnalysis({ prompt: 'Radial hub around Gateway', hasExistingElements: false, hasSelection: false }),
    sized,
    origin: { x: 100, y: 100 },
    gapX: 80,
    gapY: 60,
  });
  assert.ok(radialCoords && Object.keys(radialCoords).length === 4);
  assert.ok(new Set(Object.values(radialCoords).map((c) => `${c.x}:${c.y}`)).size === 4);
});

test('Puter-only AI enforcement (requirePuterAi): Q&A + 16-stage generation + no silent offline fallback', async () => {
  const agent = new AutonomousCanvasAgent();
  const baseState = {
    elements: [],
    files: {},
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  };

  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');

  try {
    // 1. Without window.puter -> requirePuterAi MUST fail instead of silently falling back to deterministic planner
    delete globalThis.window;
    const missingPuter = await agent.runPipeline({
      prompt: 'Stwórz architekturę Redis API',
      visibleState: baseState,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(missingPuter.success, false);
    assert.equal(missingPuter.committedToVisibleCanvas, false);
    assert.equal(missingPuter.disposedStaging, true);

    // 2. Contradictory useOffline + requirePuterAi MUST fail cleanly
    const conflictingFlags = await agent.runPipeline({
      prompt: 'Stwórz architekturę Redis API',
      visibleState: baseState,
      modelId: 'gpt-4o-mini',
      useOffline: true,
      requirePuterAi: true,
    });
    assert.equal(conflictingFlags.success, false);

    // 3. When mocked Puter rejects with auth_canceled -> MUST fail with clear Puter error and zero fallback
    globalThis.window = {
      puter: {
        ai: {
          chat: async () => {
            throw { error: { code: 'auth_canceled', message: 'auth_canceled' } };
          },
        },
      },
    };
    const authRejected = await agent.runPipeline({
      prompt: 'Zbuduj system kolejkowania Kafka',
      visibleState: baseState,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(authRejected.success, false);
    assert.equal(authRejected.committedToVisibleCanvas, false);
    assert.match(authRejected.error ?? '', /Puter/i);

    // 4. With working mocked window.puter.ai.chat -> Q&A and 16-stage generation both call Puter AI
    let chatCallCount = 0;
    globalThis.window = {
      puter: {
        ai: {
          chat: async (messages) => {
            chatCallCount += 1;
            const userPrompt = String(messages[messages.length - 1]?.content ?? '');
            if (userPrompt.includes('Question:')) {
              return {
                message: {
                  content: 'Odpowiedź wyłącznie z Puter AI: na tablicy znajduje się diagram do analizy.',
                },
              };
            }
            return {
              message: {
                content: JSON.stringify({
                  title: 'Puter Microservice Stack',
                  summary: 'Wygenerowano przez Puter AI',
                  sections: [{ id: 'sec_core', title: 'Core Layer', nodeRefs: ['n_api', 'n_redis'] }],
                  nodes: [
                    {
                      ref: 'n_api',
                      label: 'Puter Gateway API',
                      subtitle: 'HTTPS :443',
                      shapeId: 'arch.api_gateway',
                      sectionId: 'sec_core',
                      layerIndex: 0,
                    },
                    {
                      ref: 'n_redis',
                      label: 'Puter Redis Store',
                      subtitle: 'Cluster Cache',
                      shapeId: 'arch.redis_cache',
                      sectionId: 'sec_core',
                      layerIndex: 1,
                    },
                  ],
                  edges: [{ fromRef: 'n_api', toRef: 'n_redis', label: 'TCP', dashed: false }],
                }),
              },
            };
          },
        },
      },
    };

    const qaDelivery = await agent.runPipeline({
      prompt: 'Przeanalizuj mój obecny diagram i powiedz co warto poprawić (odpowiedz tylko w czacie).',
      visibleState: baseState,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(qaDelivery.success, true);
    assert.equal(qaDelivery.committedToVisibleCanvas, false);
    assert.equal(qaDelivery.modelUsed, 'gpt-4o-mini');
    assert.match(qaDelivery.replyText, /Puter AI/);
    assert.equal(chatCallCount, 1);

    const engine = new CanvasEngine();
    const genDelivery = await agent.runPipeline({
      prompt: 'Zaprojektuj unikalny stos Gateway i Redis',
      visibleState: baseState,
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(genDelivery.success, true);
    assert.equal(genDelivery.modelUsed, 'gpt-4o-mini');
    assert.ok(chatCallCount >= 2);
    assert.equal(commitDeliveryResultToEngine(engine, genDelivery), true);
    const createdTexts = engine
      .getScene()
      .elements.filter((e) => !e.isDeleted && typeof e.text === 'string')
      .map((e) => e.text);
    assert.ok(createdTexts.some((t) => t.includes('Puter Gateway API')));
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});

test('Zero-mock Puter AI thinking: "hi" chats without mock diagrams, "daj wykres" builds ONLY native chart, prose never spawns blueprints', async () => {
  const hiIntent = runStage01IntentAnalysis({
    prompt: 'hi',
    hasExistingElements: false,
    hasSelection: false,
  });
  assert.equal(hiIntent.requiresCanvasMutation, false);
  assert.equal(hiIntent.editScope, 'explain_only');

  const chartIntent = runStage01IntentAnalysis({
    prompt: 'hej stwurz wykres',
    hasExistingElements: true,
    hasSelection: false,
  });
  assert.equal(chartIntent.language, 'pl');
  assert.equal(chartIntent.editScope, 'create_new');

  const engine = new CanvasEngine();
  const existingBoxA = createElement({ type: 'rectangle', x: 100, y: 100, width: 180, height: 80, text: 'Old Box A' });
  engine.initialize({
    elements: [existingBoxA],
    appState: { theme: 'light', selectedIds: [] },
  });

  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  try {
    globalThis.window = {
      puter: {
        ai: {
          chat: async (messages) => {
            const promptText = String(messages[messages.length - 1]?.content ?? '');
            if (promptText.includes('Question: hi')) {
              return { message: { content: 'Hi! Tell me what chart or diagram you want to create.' } };
            }
            if (promptText.includes('doprecyzuj')) {
              return {
                message: {
                  content: JSON.stringify({
                    action: 'chat',
                    replyText: 'Napisz proszę, jakich danych ma dotyczyć wykres.',
                  }),
                },
              };
            }
            if (promptText.includes('niezrozumiale')) {
              // Plain prose without JSON must NEVER fall back to a mock Data Flow Architecture diagram!
              return {
                message: {
                  content: 'Nie jestem pewien co narysować — podaj więcej szczegółów.',
                },
              };
            }
            // "daj wykres" / "hej stwurz wykres" -> AI outputs ONLY chart data + natural reply
            return {
              message: {
                content: JSON.stringify({
                  action: 'chart',
                  chartKind: 'bar',
                  title: 'Sprzedaż Miesięczna',
                  data: [
                    { label: 'Sty', value: 120 },
                    { label: 'Lut', value: 185 },
                    { label: 'Mar', value: 260 },
                  ],
                  replyText: 'Jasne! Narysowałem wykres słupkowy sprzedaży.',
                }),
              },
            };
          },
        },
      },
    };

    const agent = new AutonomousCanvasAgent();

    // 1. "hi" must chat cleanly without modifying visible canvas or building a Data Flow diagram
    const hiDelivery = await agent.runPipeline({
      prompt: 'hi',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(hiDelivery.success, true);
    assert.equal(hiDelivery.committedToVisibleCanvas, false);
    assert.match(hiDelivery.replyText, /Hi!/);

    // 2. Plain prose response during create_new must stay conversational (zero mock Data Flow blueprints!)
    const proseDelivery = await agent.runPipeline({
      prompt: 'stwórz coś niezrozumiale testowo',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(proseDelivery.success, true);
    assert.equal(proseDelivery.committedToVisibleCanvas, false);
    assert.match(proseDelivery.replyText, /więcej szczegółów/);

    // 3. "hej stwurz wykres" builds ONLY the native editable chart (no extra roadmap/KPI/sidebar!)
    const chartDelivery = await agent.runPipeline({
      prompt: 'hej stwurz wykres',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(chartDelivery.success, true);
    assert.equal(chartDelivery.replyText, 'Jasne! Narysowałem wykres słupkowy sprzedaży.');
    assert.equal(chartDelivery.plan?.executionMode, 'chart');
    assert.equal(commitDeliveryResultToEngine(engine, chartDelivery), true);

    const sceneEls = engine.getScene().elements.filter((e) => !e.isDeleted);
    assert.ok(sceneEls.some((e) => e.id === existingBoxA.id));
    const chartPrimitives = sceneEls.filter((e) => e.customData?.chartPrimitive);
    assert.ok(chartPrimitives.length >= 6);
    assert.ok(sceneEls.some((e) => e.text === 'Sprzedaż Miesięczna'));
    assert.ok(sceneEls.some((e) => e.text === 'Sty'));
    assert.ok(!sceneEls.some((e) => /Roadmap|Data Flow|ExcaliSaaS/i.test(String(e.text ?? ''))));

    // Direct Stage 09 check: 0 generated nodes on create_new must always fail with critical zero_generated_nodes
    const emptyStaging = new InvisibleStagingCanvas({
      elements: [existingBoxA],
      files: {},
      selectedIds: [],
      camera: { scrollX: 0, scrollY: 0, zoom: 1 },
      viewportWidth: 1280,
      viewportHeight: 720,
      theme: 'light',
    });
    const zeroNodeAudit = runStage09StructuralAnalysis({
      staging: emptyStaging,
      intent: chartIntent,
      plan: {
        planId: 'p_zero',
        title: 'Broken Plan',
        summary: '',
        diagramType: 'dashboard',
        layoutDirection: 'grid',
        sections: [],
        nodes: [],
        edges: [],
        generationOrder: [],
        requirementCoverage: {},
        expectedOutcomeDescription: '',
        warnings: [],
      },
      generationResult: {
        refToElementId: {},
        sectionToFrameId: {},
        edgeRefToElementId: {},
        createdElementIds: [],
        updatedElementIds: [],
        deletedElementIds: [],
        batchedOperationCount: 0,
        renderCyclesTriggeredOnVisibleCanvas: 0,
      },
    });
    emptyStaging.dispose();
    assert.equal(zeroNodeAudit.passed, false);
    assert.ok(zeroNodeAudit.issues.some((i) => i.kind === 'zero_generated_nodes' && i.severity === 'critical'));
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});

test('16-Stage pipeline executes AI tool_plan with 41-tool access inside isolated staging and answers deep scene Q&A cleanly', async () => {
  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const engine = new CanvasEngine();
  const authBox = createElement({
    type: 'rectangle',
    x: 100,
    y: 120,
    width: 180,
    height: 90,
    text: 'Auth Box',
    backgroundColor: '#dbeafe',
    strokeColor: '#1d4ed8',
    fillStyle: 'solid',
  });
  const unrelatedBox = createElement({
    type: 'rectangle',
    x: 920,
    y: 120,
    width: 160,
    height: 80,
    text: 'Unrelated Box',
  });
  engine.initialize({
    elements: [authBox, unrelatedBox],
    files: {},
    appState: { theme: 'light', activeTool: 'select' },
  });

  const capturedMessages = [];
  globalThis.window = {
    puter: {
      ai: {
        async chat(messages) {
          capturedMessages.push(messages);
          const userContent = String(messages.find((m) => m.role === 'user')?.content ?? '');
          if (userContent.includes('co jest na tablicy') || userContent.includes('Question:')) {
            assert.ok(userContent.includes('Auth Box'));
            assert.ok(userContent.includes('Rozkład typów'));
            return {
              model: 'gpt-4o-mini',
              message: { content: 'Na tablicy są 2 prostokąty: Auth Box (po lewej) oraz Unrelated Box (po prawej).' },
            };
          }
          assert.ok(userContent.includes('Canvas Deep Scene & Topology Context:'));
          assert.ok(userContent.includes('Auth Box'));
          return {
            model: 'gpt-4o-mini',
            message: {
              content: JSON.stringify({
                action: 'tool_plan',
                title: 'Adnotacje i gwiazda AI',
                replyText: 'Podkreśliłem Auth Box zakreślaczem, dodałem krok 1, gwiazdę ze skopiowanym stylem, pomiar i przełączyłem na laser.',
                toolActions: [
                  {
                    tool: 'draw_freehand_or_bezier',
                    args: { brushType: 'marker', annotateTargetId: authBox.id, gestureKind: 'circle' },
                  },
                  {
                    tool: 'create_shape',
                    args: { type: 'step', targetId: authBox.id, stepPreset: '1', text: '1' },
                  },
                  {
                    tool: 'create_shape',
                    args: { type: 'star', ref: 'ai_star', x: 420, y: 120, width: 120, height: 120, polygonSides: 5 },
                  },
                  {
                    tool: 'style_bucket_and_painter',
                    args: { mode: 'copy_style', copyStyleFromId: authBox.id, targetId: 'ai_star' },
                  },
                  {
                    tool: 'measure_distance',
                    args: { fromId: authBox.id, toId: 'ai_star', annotateOnCanvas: true },
                  },
                  {
                    tool: 'control_viewport',
                    args: { activeTool: 'laser' },
                  },
                ],
              }),
            },
          };
        },
      },
    },
  };

  try {
    const agent = new AutonomousCanvasAgent();

    // 1. Deep Q&A sees rich topology without mutating
    const qaRes = await agent.runPipeline({
      prompt: 'co jest na tablicy? odpowiedz tylko w czacie',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });
    assert.equal(qaRes.success, true);
    assert.equal(qaRes.committedToVisibleCanvas, false);
    assert.match(qaRes.replyText, /Auth Box/);

    // 2. Full 16-stage tool_plan execution with atomic commit & single Undo
    const toolDelivery = await agent.runPipeline({
      prompt: 'zakreśl markerem Auth Box, przypnij krok 1, dodaj gwiazdę po prawej ze stylem Auth Box, zmierz dystans i włącz laser',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });

    assert.equal(toolDelivery.success, true, toolDelivery.error);
    assert.equal(toolDelivery.plan?.executionMode, 'tool_plan');
    assert.equal(toolDelivery.finalTool, 'laser');
    assert.equal(commitDeliveryResultToEngine(engine, toolDelivery), true);

    const active = engine.getScene().elements.filter((e) => !e.isDeleted);
    assert.equal(engine.getScene().appState.activeTool, 'laser');
    assert.ok(active.some((e) => e.id === unrelatedBox.id && e.version === unrelatedBox.version));
    assert.ok(active.some((e) => e.type === 'marker'));
    assert.ok(active.some((e) => e.type === 'step' && e.stepPreset === '1'));
    const starEl = active.find((e) => e.type === 'star');
    assert.ok(starEl);
    assert.equal(starEl.backgroundColor, '#dbeafe');
    assert.equal(starEl.strokeColor, '#1d4ed8');
    assert.ok(active.some((e) => e.type === 'line' && e.startArrowhead === 'bar' && /px/.test(e.text ?? '')));

    // Single Undo step rolls back ALL tool_plan creations cleanly
    engine.undo();
    const afterUndo = engine.getScene().elements.filter((e) => !e.isDeleted);
    assert.equal(afterUndo.length, 2);
    assert.equal(afterUndo.some((e) => e.type === 'star' || e.type === 'marker' || e.type === 'step'), false);
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});

test('16-Stage agent rejects lazy diagram cloud draft for "narysuj kota" and delivers rich multi-part SVG cat artwork cleanly', async () => {
  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light', activeTool: 'select' } });

  let callCount = 0;
  globalThis.window = {
    puter: {
      ai: {
        async chat() {
          callCount += 1;
          if (callCount === 1) {
            // Simulate a weak initial model returning a diagram box/cloud labeled "kot"
            return {
              model: 'gpt-4o-mini',
              message: {
                content: JSON.stringify({
                  action: 'diagram',
                  title: 'Kot',
                  sections: [{ id: 's1', title: 'Kot', nodeRefs: ['n1'] }],
                  nodes: [{ ref: 'n1', label: 'kot', operation: 'create' }],
                  edges: [],
                }),
              },
            };
          }
          // Self-critique upgrade replaces lazy cloud with genuine SVG vector cat
          return {
            model: 'gpt-4o-mini',
            message: {
              content: JSON.stringify({
                action: 'tool_plan',
                title: 'Ilustracja kota',
                replyText: 'Narysowałem wektorowego kota!',
                toolActions: [
                  {
                    tool: 'draw_svg_illustration',
                    args: {
                      width: 260,
                      height: 260,
                      roughness: 0,
                      svg: '<svg viewBox="0 0 240 240"><ellipse cx="120" cy="170" rx="52" ry="45" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/><polygon points="74,90 86,42 110,74" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/><polygon points="166,90 154,42 130,74" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/><ellipse cx="120" cy="102" rx="50" ry="42" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/><circle cx="102" cy="96" r="7" fill="#16a34a"/><circle cx="138" cy="96" r="7" fill="#16a34a"/><polygon points="114,108 126,108 120,115" fill="#f43f5e"/><path d="M 106 122 Q 113 128 120 120 Q 127 128 134 122" fill="none" stroke="#7c2d12" stroke-width="2.5"/><path d="M 170 185 C 210 185 215 125 186 116" fill="none" stroke="#c2410c" stroke-width="12"/></svg>',
                    },
                  },
                ],
              }),
            },
          };
        },
      },
    },
  };

  try {
    const agent = new AutonomousCanvasAgent();
    const delivery = await agent.runPipeline({
      prompt: 'narysuj kota',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      modelId: 'gpt-4o-mini',
      useOffline: false,
      requirePuterAi: true,
    });

    assert.equal(callCount, 2);
    assert.equal(delivery.success, true, delivery.error);
    assert.equal(delivery.plan?.executionMode, 'tool_plan');
    assert.deepEqual(delivery.finalSelectedIds, []);
    assert.ok((delivery.verification?.overallScore ?? 0) >= 85);
    assert.equal(commitDeliveryResultToEngine(engine, delivery), true);

    const els = engine.getScene().elements.filter((e) => !e.isDeleted);
    assert.ok(els.length >= 9);
    assert.equal(els.some((e) => e.customKind === 'cloud'), false);
    assert.equal(els.some((e) => (e.text ?? '').toLowerCase() === 'kot'), false);
    assert.equal(els.every((e) => e.customData?.illustrationPart === true), true);
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});

test('16-Stage agent critiques shallow 8-shape potato dog SVG drafts, escalates auto model for illustrations, and rebuilds full-body dog cleanly', async () => {
  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const engine = new CanvasEngine();
  engine.initialize({ elements: [], files: {}, appState: { theme: 'light', activeTool: 'select' } });

  const requestedModels = [];
  let callCount = 0;
  globalThis.window = {
    puter: {
      ai: {
        async chat(_msgs, opts) {
          callCount += 1;
          requestedModels.push(opts?.model);
          if (callCount === 1) {
            // Simulate weak 8-shape wireframe/alien-face SVG (hollow outline ears + no body/muzzle/nose)
            return {
              model: opts?.model || 'claude-sonnet-4-6',
              message: {
                content: JSON.stringify({
                  action: 'tool_plan',
                  title: 'Pies',
                  replyText: 'Narysowałem psa',
                  toolActions: [
                    {
                      tool: 'draw_svg_illustration',
                      args: {
                        svg: '<svg viewBox="0 0 240 240"><ellipse cx="120" cy="120" rx="50" ry="40" fill="#7c2d12"/><circle cx="100" cy="110" r="8" fill="#000"/><circle cx="140" cy="110" r="8" fill="#000"/><path d="M 60 110 Q 50 160 70 175" fill="none" stroke="#7c2d12" stroke-width="4"/><path d="M 180 110 Q 190 160 170 175" fill="none" stroke="#7c2d12" stroke-width="4"/><path d="M 105 135 Q 120 148 135 135" fill="none" stroke="#000" stroke-width="3"/></svg>',
                      },
                    },
                  ],
                }),
              },
            };
          }
          // Rebuild turn delivers detailed 15-layer filled dog illustration
          return {
            model: opts?.model || 'claude-sonnet-4-6',
            message: {
              content: JSON.stringify({
                action: 'tool_plan',
                title: 'Pies wektorowy',
                replyText: 'Narysowałem sympatycznego psa!',
                toolActions: [
                  {
                    tool: 'draw_svg_illustration',
                    args: {
                      width: 260,
                      height: 260,
                      roughness: 0,
                      svg: '<svg viewBox="0 0 260 260"><path d="M 176 188 C 218 175 224 135 198 128" fill="none" stroke="#9a5b25" stroke-width="14"/><ellipse cx="130" cy="182" rx="46" ry="44" fill="#c68642" stroke="#5c3412" stroke-width="3"/><ellipse cx="130" cy="184" rx="26" ry="28" fill="#f5deb3"/><rect x="92" y="138" width="76" height="12" rx="6" fill="#dc2626" stroke="#7f1d1d" stroke-width="2"/><circle cx="130" cy="154" r="6" fill="#facc15" stroke="#a16207" stroke-width="2"/><path d="M 86 72 C 56 76 54 132 76 142 C 88 144 96 122 92 94 Z" fill="#7c471b" stroke="#4a260a" stroke-width="3"/><path d="M 174 72 C 204 76 206 132 184 142 C 172 144 164 122 168 94 Z" fill="#7c471b" stroke="#4a260a" stroke-width="3"/><ellipse cx="130" cy="102" rx="50" ry="42" fill="#c68642" stroke="#5c3412" stroke-width="3"/><ellipse cx="130" cy="116" rx="26" ry="18" fill="#f5deb3"/><circle cx="110" cy="92" r="8" fill="#1e293b"/><circle cx="150" cy="92" r="8" fill="#1e293b"/><circle cx="107" cy="89" r="3" fill="#ffffff"/><circle cx="147" cy="89" r="3" fill="#ffffff"/><ellipse cx="130" cy="110" rx="10" ry="7" fill="#1f2937"/><path d="M 116 122 Q 123 130 130 122 Q 137 130 144 122" fill="none" stroke="#5c3412" stroke-width="2.5"/><ellipse cx="104" cy="222" rx="14" ry="9" fill="#c68642" stroke="#5c3412" stroke-width="2.5"/><ellipse cx="156" cy="222" rx="14" ry="9" fill="#c68642" stroke="#5c3412" stroke-width="2.5"/></svg>',
                    },
                  },
                ],
              }),
            },
          };
        },
      },
    },
  };

  try {
    const agent = new AutonomousCanvasAgent();
    const delivery = await agent.runPipeline({
      prompt: 'narysuj psa',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      modelId: 'auto',
      useOffline: false,
      requirePuterAi: true,
    });

    assert.equal(callCount, 2);
    assert.equal(requestedModels[0], 'claude-sonnet-4-6');
    assert.equal(delivery.success, true, delivery.error);
    assert.deepEqual(delivery.finalSelectedIds, []);
    assert.equal(commitDeliveryResultToEngine(engine, delivery), true);
    const active = engine.getScene().elements.filter((e) => !e.isDeleted);
    assert.ok(active.length >= 15);
    assert.equal(active.some((e) => e.backgroundColor === '#f5deb3'), true);
    assert.equal(active.some((e) => e.backgroundColor === '#ffffff'), true);
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});

test('16-Stage agent preserves multi-part village/sky/grass background alignment behind existing cat (zero Stage 12 scatter + gradient shading)', async () => {
  const prevWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const engine = new CanvasEngine();
  const catHead = createElement({
    type: 'ellipse',
    x: 420,
    y: 260,
    width: 140,
    height: 160,
    backgroundColor: '#fb923c',
    fillStyle: 'solid',
    customData: { illustrationPart: true, illustrationGroupId: 'grp_cat_fg' },
  });
  engine.initialize({
    elements: [catHead],
    files: {},
    appState: { theme: 'light', activeTool: 'select' },
  });

  globalThis.window = {
    puter: {
      ai: {
        async chat() {
          return {
            model: 'claude-sonnet-4-6',
            message: {
              content: JSON.stringify({
                action: 'tool_plan',
                title: 'Tło wioski z cieniami',
                replyText: 'Ułożyłem cieniowane tło z niebem, trawą i domkami za kotem!',
                toolActions: [
                  {
                    tool: 'draw_svg_illustration',
                    args: {
                      layerPlacement: 'back',
                      width: 660,
                      height: 440,
                      roughness: 0,
                      svg: `<svg viewBox="0 0 600 400">
                        <defs>
                          <linearGradient id="skyG" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#bae6fd"/></linearGradient>
                          <linearGradient id="grassG" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#4ade80"/><stop offset="100%" stop-color="#16a34a"/></linearGradient>
                        </defs>
                        <rect x="0" y="0" width="600" height="260" fill="url(#skyG)"/>
                        <circle cx="510" cy="70" r="38" fill="#fde047"/>
                        <path d="M 0 260 Q 300 220 600 260 L 600 400 L 0 400 Z" fill="url(#grassG)"/>
                        <rect x="45" y="175" width="90" height="80" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
                        <polygon points="35,175 90,125 145,175" fill="#dc2626" stroke="#7f1d1d" stroke-width="2"/>
                        <rect x="65" y="200" width="20" height="20" fill="#93c5fd" stroke="#1e3a8a" stroke-width="1.5"/>
                        <line x1="75" y1="200" x2="75" y2="220" stroke="#1e3a8a" stroke-width="1.5"/>
                        <rect x="460" y="180" width="90" height="75" fill="#fce7f3" stroke="#9d174d" stroke-width="2"/>
                        <polygon points="450,180 505,130 560,180" fill="#9333ea" stroke="#581c87" stroke-width="2"/>
                        <ellipse cx="300" cy="340" rx="68" ry="14" fill="#0f172a" fill-opacity="0.22"/>
                        <ellipse cx="185" cy="180" rx="34" ry="40" fill="#15803d"/>
                        <rect x="178" y="215" width="14" height="45" fill="#78350f"/>
                      </svg>`,
                    },
                  },
                ],
              }),
            },
          };
        },
      },
    },
  };

  try {
    const agent = new AutonomousCanvasAgent();
    const delivery = await agent.runPipeline({
      prompt: 'ułóż cieniowane tło wioski za kotem',
      visibleState: {
        elements: engine.getScene().elements,
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
        activeTool: 'select',
      },
      modelId: 'auto',
      useOffline: false,
      requirePuterAi: true,
    });

    assert.equal(delivery.success, true, delivery.error);
    assert.equal(commitDeliveryResultToEngine(engine, delivery), true);

    const active = engine.getScene().elements.filter((e) => !e.isDeleted);
    const catIdx = active.findIndex((e) => e.id === catHead.id);
    // Cat MUST remain in the foreground (after all background elements!)
    assert.equal(catIdx, active.length - 1);

    // House walls and roofs MUST stay aligned (no Stage 12 resolveElementOverlaps scattering!)
    const leftWall = active.find((e) => e.type === 'rectangle' && e.backgroundColor === '#fef3c7');
    const leftRoof = active.find((e) => e.type === 'bezier' && e.backgroundColor === '#dc2626');
    const leftWindow = active.find((e) => e.type === 'rectangle' && e.backgroundColor === '#93c5fd');
    assert.ok(leftWall && leftRoof && leftWindow);
    // Roof sits directly above wall top edge (within 4px!) and window sits INSIDE wall!
    assert.ok(Math.abs((leftRoof.y + leftRoof.height) - leftWall.y) < 4);
    assert.ok(leftWindow.x >= leftWall.x && leftWindow.x + leftWindow.width <= leftWall.x + leftWall.width);
    assert.ok(leftWindow.y >= leftWall.y && leftWindow.y + leftWindow.height <= leftWall.y + leftWall.height);
    // Sky has multi-stop linear gradient vectorShading
    const sky = active.find((e) => e.type === 'rectangle' && e.customData?.vectorShading?.gradient?.stops?.length === 2);
    assert.ok(sky);
  } finally {
    if (prevWindowDescriptor) {
      Object.defineProperty(globalThis, 'window', prevWindowDescriptor);
    } else {
      delete globalThis.window;
    }
  }
});
