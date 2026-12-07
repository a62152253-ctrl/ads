import assert from 'node:assert/strict';
import test from 'node:test';

import { createElement } from '../src/canvas/elements/ElementFactory';
import { buildConnectedArrow } from '../src/canvas/connectors/ArrowEngine';
import { autoLayoutElements } from '../src/canvas/connectors/AutoLayoutEngine';
import {
  computeOptimalEdgeLabelPosition,
  detectConnectorIntersections,
  routeMultiChannelConnectors,
} from '../src/canvas/connectors/ElbowRouting';
import { importChartFromDelimitedData } from '../src/canvas/connectors/ChartImporter';
import {
  computeCriticalPathAndBottlenecks,
  computeMinimalTopologyArrows,
  findShortestNodePath,
} from '../src/canvas/connectors/GraphAlgorithmsPro';
import {
  exportSceneToMermaidExtended,
  importMermaidToElements,
} from '../src/canvas/connectors/MermaidImporter';
import {
  createSmartElement,
  evaluateSmartBlock,
  instantiateSmartTemplate,
  SMART_MANIFESTS,
  SMART_TEMPLATES,
} from '../src/canvas/smart/index';
import {
  applyDesignThemeToElements,
  DESIGN_THEMES,
  recommendDesignTheme,
} from '../src/canvas/smart/themesAndPresets';
import {
  exportErdElementsToSqlDdl,
  importDockerComposeToElements,
  importSqlDdlToErdElements,
  importTypeScriptInterfacesToUml,
} from '../src/canvas/persistence/ImportExportProEngine';
import {
  importGraphQlSchemaToElements,
  importOpenApiSpecToElements,
  importPrismaSchemaToErd,
} from '../src/canvas/persistence/OpenApiAndGraphQlImporter';
import {
  groupSelectionByElementType,
  invertSelection,
  selectConnectedSubgraph,
  selectElementsByCriterion,
  selectElementsInsideBounds,
} from '../src/canvas/selection/SmartSelectionEngine';
import {
  batchAutoNumberNodes,
  batchReplaceSceneColor,
  batchReverseConnectors,
  batchSwapTwoPositions,
} from '../src/canvas/editing/CommandMacrosAndBatchOps';
import {
  analyzeMindmapTree,
  buildMindmapFromOutline,
  buildSequentialFlowChain,
  colorizeMindmapBranches,
} from '../src/canvas/tools/SmartMindmapController';
import {
  instantiateStencilPreset,
  STENCIL_PRESETS_CATALOG,
} from '../src/canvas/tools/DiagramStencilEngine';
import {
  generateSmartGridMatrix,
  QUICK_SHAPE_PRESET_BLUEPRINTS,
  spawnDirectionalLinkedBranch,
} from '../src/canvas/tools/ShapeToolPresetsPro';
import {
  computeSceneIntegrityChecksum,
  sanitizeAndRepairLoadedScene,
} from '../src/canvas/core/SceneValidationAndRepair';
import {
  CameraBookmarkRegistry,
  computeFocusCameraForElements,
  interpolateCameraEaseOut,
  zoomCameraAroundScreenPoint,
} from '../src/canvas/viewport/CameraNavigationEngine';
import {
  pickDeterministicCollaboratorColor,
  PresenceInterpolationManager,
} from '../src/canvas/collaboration/PresenceAndCursorEngine';
import {
  analyzeSpatialDensityHeatmap,
  renderSceneDiffComparisonSvg,
  renderSceneTelemetrySummaryCardSvg,
  renderSceneToMiniatureSvg,
} from '../src/canvas/rendering/MiniDiagramSvgRenderer';
import {
  CURATED_STYLE_PRESETS,
  StyleManager,
} from '../src/canvas/editing/StyleManager';
import {
  decodeTokenMetadata,
  isTokenExpired,
} from '../src/services/authService';
import {
  createAgentExecutionContext,
  executeCanvasToolCall,
} from '../src/canvas/ai/canvasTools';
import {
  parseSmartDiagramFromAiText,
} from '../src/canvas/ai/noteGenerator';
import { compileSvgToCanvasElements } from '../src/canvas/ai/svgIllustrationCompiler';
import { CanvasEngine } from '../src/canvas/core/CanvasEngine';
import {
  applyFrameAutoLayout,
  applyFrameConstraintsOnResize,
  computeAltRedlines,
  createComponentMaster,
  detachComponentInstance,
  findClosestBezierSegment,
  generateElementCssSnippet,
  generateElementSvgSnippet,
  insertBezierNodeAtSegment,
  instantiateComponent,
  syncComponentInstances,
} from '../src/canvas/editing/FigmaDesignEngine';
import {
  exportToExcalidrawJson,
  importFromExcalidrawJson,
} from '../src/canvas/persistence/ExcalidrawAdapter';
import { CanvasRenderer } from '../src/canvas/rendering/CanvasRenderer';
import { parseRichTextSegments } from '../src/canvas/rendering/TextRenderer';
import { EraserTool } from '../src/canvas/tools/EraserTool';
import { KnifeTool } from '../src/canvas/tools/ExtendedTools';
import { SelectionTool } from '../src/canvas/tools/SelectionTool';

test('Smart catalog (555+ blocks), templates (100+), and 14 design themes instantiate and evaluate cleanly', () => {
  assert.ok(SMART_MANIFESTS.length >= 555, `Expected >= 555 blocks, got ${SMART_MANIFESTS.length}`);
  assert.ok(SMART_TEMPLATES.length >= 100, `Expected >= 100 templates, got ${SMART_TEMPLATES.length}`);
  assert.ok(DESIGN_THEMES.length >= 14, `Expected >= 14 themes, got ${DESIGN_THEMES.length}`);

  const seenIds = new Set();
  for (const manifest of SMART_MANIFESTS) {
    assert.ok(!seenIds.has(manifest.id), `Duplicate manifest ID: ${manifest.id}`);
    seenIds.add(manifest.id);

    const el = createSmartElement(manifest.id, 100, 120);
    const ev = evaluateSmartBlock(el);
    assert.ok(ev, `Failed evaluating smart block ${manifest.id}`);
    assert.ok(ev.result.primitives.length > 0, `Empty primitives on ${manifest.id}`);
  }

  for (const tpl of SMART_TEMPLATES) {
    const items = instantiateSmartTemplate(tpl, 400, 300);
    assert.ok(items.length >= tpl.nodes.length, `Template ${tpl.id} produced no elements`);
  }

  const recommended = recommendDesignTheme('genomics kubernetes database schema');
  assert.ok(DESIGN_THEMES.some((t) => t.id === recommended.id));

  const sample = [
    createElement({ type: 'rectangle', x: 50, y: 50, width: 160, height: 80, text: 'Box A' }),
    createSmartElement('arch.microservice', 300, 50),
  ];
  const themed = applyDesignThemeToElements(sample, DESIGN_THEMES[0].id);
  assert.equal(themed.length, 2);
  assert.equal(themed[0].strokeColor, DESIGN_THEMES[0].stroke);
});

test('AutoLayoutEngine supports radial, mindmap, swimlane, org_tree, and force modes', () => {
  const root = createElement({ type: 'rectangle', x: 100, y: 100, width: 160, height: 70, text: 'Root' });
  const c1 = createElement({ type: 'rectangle', x: 100, y: 100, width: 160, height: 70, text: 'Child 1' });
  const c2 = createElement({ type: 'rectangle', x: 100, y: 100, width: 160, height: 70, text: 'Child 2' });
  const c3 = createElement({ type: 'rectangle', x: 100, y: 100, width: 160, height: 70, text: 'Child 3' });

  const e1 = buildConnectedArrow(root, c1);
  const e2 = buildConnectedArrow(root, c2);
  const e3 = buildConnectedArrow(c1, c3);
  const baseScene = [root, c1, c2, c3, e1, e2, e3];

  for (const direction of ['radial', 'mindmap', 'swimlane', 'org_tree', 'force']) {
    const out = autoLayoutElements(baseScene, undefined, { direction });
    const nodes = out.filter((e) => e.type === 'rectangle');
    const uniquePositions = new Set(nodes.map((n) => `${Math.round(n.x)}:${Math.round(n.y)}`));
    assert.ok(uniquePositions.size >= 3, `Expected spread nodes for direction=${direction}`);
  }
});

test('ElbowRouting intersection detector, multi-channel router, and label anchor compute valid geometry', () => {
  const a1 = createElement({ type: 'rectangle', x: 100, y: 100, width: 120, height: 60, text: 'A1' });
  const a2 = createElement({ type: 'rectangle', x: 420, y: 260, width: 120, height: 60, text: 'A2' });
  const b1 = createElement({ type: 'rectangle', x: 100, y: 260, width: 120, height: 60, text: 'B1' });
  const b2 = createElement({ type: 'rectangle', x: 420, y: 100, width: 120, height: 60, text: 'B2' });

  const arrA = createElement({
    type: 'arrow',
    x: 220,
    y: 130,
    points: [{ x: 0, y: 0 }, { x: 200, y: 160 }],
    endArrowhead: 'arrow',
    startBinding: { elementId: a1.id, focus: 0, gap: 4 },
    endBinding: { elementId: a2.id, focus: 0, gap: 4 },
  });
  const arrB = createElement({
    type: 'arrow',
    x: 220,
    y: 290,
    points: [{ x: 0, y: 0 }, { x: 200, y: -160 }],
    endArrowhead: 'arrow',
    startBinding: { elementId: b1.id, focus: 0, gap: 4 },
    endBinding: { elementId: b2.id, focus: 0, gap: 4 },
  });

  const crossings = detectConnectorIntersections([a1, a2, b1, b2, arrA, arrB]);
  assert.ok(crossings.length >= 1, 'Expected diagonal arrows to register intersection');

  const routed = routeMultiChannelConnectors([a1, a2, b1, b2, arrA, arrB], 16);
  assert.equal(routed.length, 6);

  const labelPos = computeOptimalEdgeLabelPosition(routed[4].points, routed[4].x, routed[4].y);
  assert.ok(Number.isFinite(labelPos.x) && Number.isFinite(labelPos.y));
});

test('Mermaid extended importer/exporter and expanded ChartImporter support all new diagram kinds', () => {
  const gantt = importMermaidToElements(
    `gantt
    title Release Plan
    Architecture Design :done, a1, 2026-01-01, 5d
    Core Pipeline :active, a2, 2026-01-06, 7d`,
    100,
    100,
  );
  assert.ok(gantt.elements.length >= 2);

  const pie = importMermaidToElements(
    `pie title Traffic Share
    "Web" : 65
    "Mobile" : 25
    "API" : 10`,
    100,
    100,
  );
  assert.ok(pie.elements.length >= 3);

  const journey = importMermaidToElements(
    `journey
    title Onboarding Flow
    Sign Up: 5: User
    First Board: 4: User`,
    100,
    100,
  );
  assert.ok(journey.elements.length >= 2);

  const n1 = createSmartElement('cloud.gateway', 100, 100, { props: { title: 'Gateway' } });
  const n2 = createSmartElement('arch.microservice', 360, 100, { props: { title: 'Core' } });
  const arr = buildConnectedArrow(n1, n2, { label: 'REST' });
  const mermaidOut = exportSceneToMermaidExtended([n1, n2, arr], 'flowchart');
  assert.ok(mermaidOut.includes('flowchart') && mermaidOut.includes('-->'));

  for (const kind of ['bar', 'line', 'area', 'donut', 'radar', 'funnel', 'stacked_bar']) {
    const chart = importChartFromDelimitedData('Q1,120\nQ2,185\nQ3,240\nQ4,310', kind, 80, 80);
    assert.ok(chart.elements.length >= 3, `Chart kind ${kind} produced too few elements`);
  }
});

test('Code-to-Diagram importers (SQL DDL, TypeScript, Docker Compose, Prisma, GraphQL, OpenAPI) convert accurately', () => {
  const sql = `CREATE TABLE users (id INT PRIMARY KEY, email VARCHAR(255) NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, user_id INT REFERENCES users(id), total DECIMAL);`;
  const erd = importSqlDdlToErdElements(sql, 100, 100);
  assert.equal(erd.tableCount, 2);
  assert.ok(erd.relationCount >= 1);
  const ddlBack = exportErdElementsToSqlDdl(erd.elements);
  assert.ok(ddlBack.toLowerCase().includes('create table'));

  const ts = `export interface Account { id: string; balance: number; org: Organization; }
export interface Organization { id: string; name: string; }`;
  const uml = importTypeScriptInterfacesToUml(ts, 100, 100);
  assert.equal(uml.interfaceCount, 2);

  const docker = `services:
  api:
    image: node:20
    ports: ["3000:3000"]
    depends_on: [db, redis]
  db:
    image: postgres:16
  redis:
    image: redis:7`;
  const compose = importDockerComposeToElements(docker, 100, 100);
  assert.equal(compose.serviceCount, 3);

  const prisma = `model Team { id Int @id\n name String }\nmodel Member { id Int @id\n teamId Int\n team Team @relation(fields: [teamId], references: [id]) }`;
  const prismaRes = importPrismaSchemaToErd(prisma, 100, 100);
  assert.equal(prismaRes.modelCount, 2);

  const gql = `type Query { user(id: ID!): User }\ntype User { id: ID!\n posts: [Post!]! }\ntype Post { id: ID!\n title: String! }`;
  const gqlRes = importGraphQlSchemaToElements(gql, 100, 100);
  assert.ok(gqlRes.typeCount >= 2);

  const openapi = JSON.stringify({
    openapi: '3.0.0',
    info: { title: 'Billing API', version: '1.0' },
    paths: {
      '/invoices': { get: { summary: 'List invoices' }, post: { summary: 'Create invoice' } },
      '/health': { get: { summary: 'Healthcheck' } },
    },
  });
  const oaiRes = importOpenApiSpecToElements(openapi, 100, 100);
  assert.equal(oaiRes.endpointCount, 2);
});

test('GraphAlgorithmsPro computes shortest path, critical path bottlenecks, and Kruskal MST', () => {
  const a = createElement({ type: 'rectangle', x: 50, y: 100, width: 120, height: 60, text: 'A' });
  const b = createElement({ type: 'rectangle', x: 250, y: 100, width: 120, height: 60, text: 'B' });
  const c = createElement({ type: 'rectangle', x: 250, y: 240, width: 120, height: 60, text: 'C' });
  const d = createElement({ type: 'rectangle', x: 460, y: 100, width: 120, height: 60, text: 'D' });

  const ab = buildConnectedArrow(a, b);
  const bd = buildConnectedArrow(b, d);
  const ac = buildConnectedArrow(a, c);
  const cd = buildConnectedArrow(c, d);
  const bc = buildConnectedArrow(b, c);
  const scene = [a, b, c, d, ab, bd, ac, cd, bc];

  const shortest = findShortestNodePath(scene, a.id, d.id);
  assert.equal(shortest.found, true);
  assert.equal(shortest.nodeIds.length, 3);

  const critical = computeCriticalPathAndBottlenecks(scene);
  assert.ok(critical.longestChainNodeIds.length >= 3);

  const mst = computeMinimalTopologyArrows(scene);
  assert.equal(mst.essentialArrowIds.length, 3);
  assert.equal(mst.redundantArrowIds.length, 2);
});

test('SmartSelectionEngine, CommandMacros, SmartMindmapController, Stencils, and Presets operate cleanly', () => {
  const box1 = createElement({ type: 'rectangle', x: 100, y: 100, width: 140, height: 70, strokeColor: '#4f46e5', text: 'First' });
  const box2 = createElement({ type: 'rectangle', x: 340, y: 100, width: 140, height: 70, strokeColor: '#4f46e5', text: 'Second' });
  const note1 = createElement({ type: 'note', x: 100, y: 260, width: 150, height: 110, text: 'Side Note' });
  const arrow1 = buildConnectedArrow(box1, box2);
  const scene = [box1, box2, note1, arrow1];

  const byType = selectElementsByCriterion(scene, [box1.id], 'same_type');
  assert.deepEqual(new Set(byType), new Set([box1.id, box2.id]));

  const subgraph = selectConnectedSubgraph(scene, [box1.id], 'downstream');
  assert.ok(subgraph.includes(box2.id) && !subgraph.includes(note1.id));

  const inside = selectElementsInsideBounds(scene, { x: 80, y: 80, width: 180, height: 110 });
  assert.ok(inside.includes(box1.id));

  const inverted = invertSelection(scene, [box1.id]);
  assert.equal(inverted.includes(box1.id), false);

  const counts = groupSelectionByElementType(scene, [box1.id, box2.id, note1.id]);
  assert.equal(counts.rectangle, 2);
  assert.equal(counts.note, 1);

  const colorRep = batchReplaceSceneColor(scene, '#4f46e5', '#0ea5e9', 'stroke');
  assert.equal(colorRep.replacedCount, 2);

  const swapped = batchSwapTwoPositions(scene, box1.id, box2.id);
  const swapped1 = swapped.find((e) => e.id === box1.id);
  assert.equal(swapped1.x, 340);

  const reversed = batchReverseConnectors(scene, [arrow1.id]);
  const revArrow = reversed.find((e) => e.id === arrow1.id);
  assert.equal(revArrow.startBinding.elementId, box2.id);

  const numbered = batchAutoNumberNodes(scene, [box1.id, box2.id]);
  assert.ok(numbered.find((e) => e.id === box1.id).text.startsWith('1.'));

  const mindmap = buildMindmapFromOutline('- Core Platform\n  - Auth\n    - Passkeys\n  - Storage\n  - Analytics', 300, 200, 'Platform');
  assert.ok(mindmap.length >= 6);
  const rootNode = mindmap.find((e) => e.type !== 'arrow' && e.type !== 'frame');
  const treeStats = analyzeMindmapTree(mindmap);
  assert.ok(treeStats.maxDepth >= 1);
  const coloredMap = colorizeMindmapBranches(mindmap, rootNode.id);
  assert.equal(coloredMap.length, mindmap.length);

  const chain = buildSequentialFlowChain(['Step 1', 'Step 2', 'Step 3'], 100, 100, 'LR');
  assert.equal(chain.length, 5);

  for (const stencil of STENCIL_PRESETS_CATALOG) {
    const els = instantiateStencilPreset(stencil.id, 120, 120);
    assert.ok(els.length >= 2, `Stencil ${stencil.id} empty`);
  }

  for (const preset of QUICK_SHAPE_PRESET_BLUEPRINTS) {
    const built = preset.build(100, 100);
    assert.ok(built.length >= 3, `Preset ${preset.id} empty`);
  }
  const matrix = generateSmartGridMatrix(50, 50, 2, 3, { frameTitle: 'Grid Test' });
  assert.equal(matrix.length, 7);

  const branch = spawnDirectionalLinkedBranch(box2, 'right');
  assert.ok(branch.node.x > box2.x && branch.connector.type === 'arrow');
});

test('SceneValidation, CameraNavigation, PresenceInterpolation, and MiniDiagramSvgRenderer work end-to-end', () => {
  const broken = [
    createElement({ type: 'rectangle', x: Number.NaN, y: 100, width: -120, height: 60, text: 'NaN Box' }),
    createElement({
      type: 'arrow',
      x: 10,
      y: 10,
      startBinding: { elementId: 'missing_id_1', focus: 0, gap: 4 },
    }),
  ];
  const repaired = sanitizeAndRepairLoadedScene(broken);
  assert.ok(repaired.repairedCoordsCount >= 1);
  assert.ok(Number.isFinite(repaired.elements[0].x));
  const checksum = computeSceneIntegrityChecksum(repaired.elements);
  assert.ok(checksum.length > 0);

  const cam = computeFocusCameraForElements(repaired.elements, 1280, 720);
  assert.ok(Number.isFinite(cam.zoom) && cam.zoom > 0);
  const lerped = interpolateCameraEaseOut({ scrollX: 0, scrollY: 0, zoom: 1 }, cam, 0.5);
  assert.ok(Number.isFinite(lerped.scrollX));
  const zoomed = zoomCameraAroundScreenPoint(cam, { x: 640, y: 360 }, 1.5);
  assert.equal(zoomed.zoom, 1.5);

  const registry = new CameraBookmarkRegistry();
  const bm = registry.addBookmark('Overview', cam);
  assert.equal(registry.list().length, 1);
  assert.equal(registry.find(bm.id)?.label, 'Overview');

  const colorA = pickDeterministicCollaboratorColor('user_42');
  const colorB = pickDeterministicCollaboratorColor('user_42');
  assert.equal(colorA, colorB);

  const presence = new PresenceInterpolationManager();
  presence.updateRemoteCollaborators([
    { id: 'u1', name: 'Anna', cursor: { x: 200, y: 300 } },
  ]);
  const stepped = presence.stepAnimation(0.5);
  assert.equal(stepped.length, 1);

  const before = [
    createElement({ type: 'rectangle', x: 50, y: 50, width: 160, height: 80, text: 'Original' }),
  ];
  const after = [
    before[0],
    createSmartElement('arch.cache', 320, 50, { props: { title: 'Added Redis' } }),
  ];

  const miniSvg = renderSceneToMiniatureSvg(after, { showGrid: true, titleHeader: 'Preview' });
  assert.ok(miniSvg.startsWith('<svg') && miniSvg.includes('Added Redis'));

  const diffReport = renderSceneDiffComparisonSvg(before, after);
  assert.equal(diffReport.diff.addedIds.length, 1);
  assert.ok(diffReport.svg.includes('+NEW'));

  const heatmap = analyzeSpatialDensityHeatmap(after);
  assert.ok(heatmap.cells.length === 40 && heatmap.svgOverlay.startsWith('<svg'));

  const summaryCard = renderSceneTelemetrySummaryCardSvg(after);
  assert.ok(summaryCard.includes('TELEMETRIA SCENY DIAGRAMU'));
});

test('StyleManager presets, contrast-safe styling, role harmonization & REST JWT utilities work accurately', () => {
  const sm = new StyleManager();
  const darkNode = createElement({
    type: 'rectangle',
    x: 40,
    y: 40,
    width: 180,
    height: 80,
    strokeColor: '#000000',
    backgroundColor: '#0f172a',
    fillStyle: 'solid',
    text: 'Service',
  });
  const secNode = createSmartElement('sec.firewall', 280, 40, { props: { title: 'WAF Shield' } });

  // Contrast-safe style fix: black text on #0f172a background must auto-flip to light ink
  const fixedContrast = sm.applyStyleContrastSafe([darkNode], [darkNode.id], { backgroundColor: '#0f172a' });
  assert.equal(fixedContrast[0].strokeColor, '#f8fafc');

  // Presets & fill cycle & width adjustment
  assert.ok(CURATED_STYLE_PRESETS.length >= 8);
  const styled = sm.applyStylePreset([darkNode], [darkNode.id], 'preset.saas_indigo');
  assert.equal(styled[0].backgroundColor, '#eef2ff');

  sm.copyStyle(styled[0]);
  assert.equal(sm.getCopiedStyleHistory().length, 1);

  const cycled = sm.cycleFillStyle(styled, [darkNode.id]);
  assert.equal(cycled[0].fillStyle, 'hachure');

  const thicker = sm.adjustStrokeWidth(cycled, [darkNode.id], 1.5);
  assert.equal(thicker[0].strokeWidth, 3.5);

  const harmonized = sm.harmonizePaletteBySemanticRole([secNode], [secNode.id]);
  assert.equal(harmonized[0].backgroundColor, '#fff1f2');

  // JWT metadata decoder & expiry check
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const payloadB64 = Buffer.from(JSON.stringify({ sub: 'u1', email: 'dev@test.io', exp: futureExp })).toString('base64url');
  const fakeJwt = `eyJhbGciOiJIUzI1NiJ9.${payloadB64}.sig`;
  const claims = decodeTokenMetadata(fakeJwt);
  assert.equal(claims?.email, 'dev@test.io');
  assert.equal(isTokenExpired(fakeJwt), false);

  const pastPayloadB64 = Buffer.from(JSON.stringify({ sub: 'u1', exp: 1000 })).toString('base64url');
  assert.equal(isTokenExpired(`eyJ.${pastPayloadB64}.s`), true);

  // noteGenerator JSON repair fallback test
  const repairedDiagram = parseSmartDiagramFromAiText(
    '```json\n{"title":"Recovered","nodes":[{"id":"a","shapeId":"arch.api_gateway","title":"GW"},{"id":"b","shapeId":"arch.relational_db","title":"DB",}],"edges":[{"from":"a","to":"b","label":"SQL",}]}\n```',
    400,
    300,
  );
  assert.ok(repairedDiagram.length >= 3);
});

test('Figma Auto-Layout, Constraints, Components, Redlines, Dev Mode CSS/SVG & Rich Text work 1:1', () => {
  // 1. Frame Auto-Layout (Horizontal & Wrap)
  const frame = createElement({
    type: 'frame',
    x: 100,
    y: 100,
    width: 300,
    height: 160,
    name: 'Toolbar',
    autoLayout: { direction: 'horizontal', gap: 16, paddingX: 20, paddingY: 16, alignItems: 'center' },
  });
  const c1 = createElement({ type: 'rectangle', x: 500, y: 400, width: 80, height: 40, frameId: frame.id, cornerRadius: 12 });
  const c2 = createElement({ type: 'rectangle', x: 600, y: 400, width: 100, height: 60, frameId: frame.id });
  const c3 = createElement({ type: 'rectangle', x: 700, y: 400, width: 60, height: 30, frameId: frame.id });

  const laidOut = applyFrameAutoLayout([frame, c1, c2, c3], frame.id);
  const fAfter = laidOut.find((e) => e.id === frame.id);
  const c1After = laidOut.find((e) => e.id === c1.id);
  const c2After = laidOut.find((e) => e.id === c2.id);
  const c3After = laidOut.find((e) => e.id === c3.id);

  assert.equal(c1After.x, 120);
  assert.equal(c2After.x, 216); // 120 + 80 + 16 gap
  assert.equal(c3After.x, 332); // 216 + 100 + 16 gap
  assert.equal(fAfter.width, 312); // 20 + (80+100+60) + 32 + 20
  assert.equal(c1After.y, 126); // centered inside 60px inner height (116 + 10)

  // Wrap layout
  const wrapFrame = {
    ...fAfter,
    width: 240,
    autoLayout: { direction: 'wrap', gap: 10, paddingX: 16, paddingY: 16, wrap: true },
  };
  const wrapped = applyFrameAutoLayout([wrapFrame, c1, c2, c3], wrapFrame.id);
  assert.ok(wrapped.find((e) => e.id === c3.id).y > wrapped.find((e) => e.id === c1.id).y);

  // 2. Constraints on frame resize (right, left_right, center, bottom)
  const rFrame = createElement({ type: 'frame', x: 0, y: 0, width: 400, height: 300 });
  const pinnedRight = createElement({
    type: 'rectangle',
    x: 320,
    y: 20,
    width: 60,
    height: 40,
    frameId: rFrame.id,
    constraints: { horizontal: 'right', vertical: 'top' },
  });
  const stretchedH = createElement({
    type: 'rectangle',
    x: 20,
    y: 240,
    width: 360,
    height: 40,
    frameId: rFrame.id,
    constraints: { horizontal: 'left_right', vertical: 'bottom' },
  });
  const nextFrame = { ...rFrame, width: 600, height: 420 };
  const resized = applyFrameConstraintsOnResize([rFrame, pinnedRight, stretchedH], rFrame, nextFrame);
  assert.equal(resized.find((e) => e.id === pinnedRight.id).x, 520); // preserves 20px right margin
  assert.equal(resized.find((e) => e.id === stretchedH.id).width, 560); // 600 - 20 - 20
  assert.equal(resized.find((e) => e.id === stretchedH.id).y, 360); // preserves 20px bottom margin

  // 3. Figma Components: Master -> Instantiate -> Sync (with override preservation) -> Detach
  const btnRect = createElement({
    type: 'rectangle',
    x: 50,
    y: 50,
    width: 140,
    height: 44,
    backgroundColor: '#6965db',
    fillStyle: 'solid',
    cornerRadius: 10,
    text: 'Submit',
  });
  const compRes = createComponentMaster([btnRect], [btnRect.id], 'Primary Button');
  assert.ok(compRes.masterId);
  const instRes = instantiateComponent(compRes.elements, compRes.masterId, 200, 0);
  assert.ok(instRes.instanceId);
  const instChild = instRes.elements.find((e) => e.frameId === instRes.instanceId);
  assert.ok(instChild);

  // Override text on instance child, update master background color, then sync!
  const edited = instRes.elements.map((e) => {
    if (e.id === btnRect.id) return { ...e, backgroundColor: '#10b981' };
    if (e.id === instChild.id) return { ...e, text: 'Save Now' };
    return e;
  });
  const synced = syncComponentInstances(edited, compRes.masterId);
  const syncedChild = synced.find((e) => e.id === instChild.id);
  assert.equal(syncedChild.backgroundColor, '#10b981');
  assert.equal(syncedChild.text, 'Save Now');
  const detached = detachComponentInstance(synced, instRes.instanceId);
  assert.equal(detached.find((e) => e.id === instRes.instanceId).componentId, null);

  // 4. Alt Redlines, CSS/SVG Dev Inspect, Rich Text, and Excalidraw adapter round-trip
  const redlines = computeAltRedlines(
    { x: 100, y: 100, width: 80, height: 40 },
    { x: 230, y: 180, width: 100, height: 60 },
  );
  assert.ok(redlines.segments.some((s) => s.label === '50px'));
  assert.ok(redlines.segments.some((s) => s.label === '40px'));

  const styledCard = createElement({
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 160,
    height: 80,
    cornerRadius: 16,
    blendMode: 'multiply',
    clipContent: false,
    lineHeight: 1.5,
    letterSpacing: 1.5,
    prototypeLink: { targetFrameId: frame.id, trigger: 'click', transition: 'slide' },
    effects: {
      gradientType: 'linear',
      gradientAngleDeg: 135,
      gradientStartColor: '#6965db',
      gradientEndColor: '#a855f7',
      shadowColor: 'rgba(0,0,0,0.2)',
      shadowBlur: 12,
      softBlurPx: 2,
    },
  });
  const css = generateElementCssSnippet(styledCard);
  assert.ok(css.includes('border-radius: 16px;') && css.includes('linear-gradient(135deg') && css.includes('mix-blend-mode: multiply;'));
  const svg = generateElementSvgSnippet(styledCard);
  assert.ok(svg.startsWith('<svg') && svg.includes('rx="16"'));

  const richSegs = parseRichTextSegments('Hello **World** and `code`');
  assert.ok(richSegs.some((s) => s.bold && s.text === 'World'));
  assert.ok(richSegs.some((s) => s.code && s.text === 'code'));

  const exJson = exportToExcalidrawJson({ elements: [styledCard], files: {} });
  const reimported = importFromExcalidrawJson(exJson);
  assert.equal(reimported.scene.elements[0].cornerRadius, 16);
  assert.equal(reimported.scene.elements[0].blendMode, 'multiply');
  assert.equal(reimported.scene.elements[0].lineHeight, 1.5);
});

test('SelectionTool Smart Handles, Bezier split, Alt-Redlines, Knife on Star/Arc/Custom & Swept Eraser work end-to-end', () => {
  const engine = new CanvasEngine();
  let lastRedlines = null;
  const ctx = {
    getScene: () => engine.getScene(),
    getAppState: () => engine.getAppState(),
    getElements: () => engine.getScene().elements,
    setAppState: (p) => engine.setAppState(p),
    execute: (c) => engine.execute(c),
    createElement: (i) => engine.createElement(i),
    updateElement: (id, p, rec) => engine.updateElement(id, p, rec),
    deleteElements: (ids) => engine.deleteElements(ids),
    setSelection: (ids) => engine.execute({ type: 'SET_SELECTION', payload: ids }),
    setPreviewElement: () => {},
    setMarqueeBox: () => {},
    setRedlineOverlay: (r) => {
      lastRedlines = r;
    },
    openTextEditor: () => {},
    openImagePicker: () => {},
    addLaserPoint: () => {},
    requestRender: () => {},
  };

  // 1. Smart corner radius handle drag + Alt-Hover Redlines
  const boxId = engine.createElement({ type: 'rectangle', x: 100, y: 100, width: 140, height: 100 });
  const sibId = engine.createElement({ type: 'rectangle', x: 300, y: 100, width: 100, height: 100 });
  engine.execute({ type: 'SET_SELECTION', payload: [boxId] });

  const selTool = new SelectionTool();
  selTool.activate(ctx);
  // Drag smart corner-radius handle at (100+10, 100+10) -> (126, 126)
  const ev = (x, y, extra = {}) => ({
    screenX: x,
    screenY: y,
    worldX: x,
    worldY: y,
    pressure: 0.5,
    button: 0,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    pointerType: 'mouse',
    ...extra,
  });
  selTool.onPointerDown(ev(110, 110));
  selTool.onPointerMove(ev(126, 126));
  selTool.onPointerUp();
  assert.equal(engine.getScene().elements.find((e) => e.id === boxId).cornerRadius, 26);

  // Alt+Hover over sibling box produces 60px gap redline
  selTool.onPointerMove(ev(350, 150, { altKey: true }));
  assert.ok(lastRedlines && lastRedlines.segments.some((s) => s.label === '60px'));

  // 2. Bezier De Casteljau midpoint insertion
  const bezId = engine.createElement({
    type: 'bezier',
    x: 0,
    y: 0,
    bezierNodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 40, outY: 0 },
      { x: 120, y: 0, inX: -40, inY: 0, outX: 0, outY: 0 },
    ],
    closed: false,
  });
  const bezEl = engine.getScene().elements.find((e) => e.id === bezId);
  const hitSeg = findClosestBezierSegment(bezEl, 60, 0, 12);
  assert.ok(hitSeg);
  const splitNodes = insertBezierNodeAtSegment(bezEl, hitSeg.segIndex, hitSeg.t);
  assert.equal(splitNodes.length, 3);

  // 3. KnifeTool cuts star & arc into 2 closed bezier halves
  const starId = engine.createElement({ type: 'star', x: 50, y: 400, width: 120, height: 120 });
  const arcId = engine.createElement({ type: 'arc', x: 250, y: 400, width: 120, height: 120 });
  const knife = new KnifeTool();
  knife.activate(ctx);
  knife.onPointerDown(ev(110, 380));
  knife.onPointerUp(ev(110, 540));
  knife.onPointerDown(ev(310, 380));
  knife.onPointerUp(ev(310, 540));
  assert.equal(engine.getScene().elements.find((e) => e.id === starId).type, 'bezier');
  assert.equal(engine.getScene().elements.find((e) => e.id === arcId).type, 'bezier');

  // 4. Swept Eraser splits thin arrow line even during fast swipe across stroke
  const arrowId = engine.createElement({
    type: 'arrow',
    x: 100,
    y: 650,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 0 },
    ],
  });
  const eraser = new EraserTool();
  eraser.activate(ctx);
  eraser.onPointerDown(ev(200, 600, { altKey: true }));
  eraser.onPointerMove(ev(200, 700, { altKey: true })); // Fast jump across y=650
  eraser.onPointerUp();
  const arrowsAfter = engine.getScene().elements.filter((e) => !e.isDeleted && e.type === 'arrow');
  assert.equal(arrowsAfter.length, 2);
  assert.ok(engine.getScene().elements.find((e) => e.id === arrowId) || arrowsAfter.length === 2);

  // 5. Rotated arc Smart Handle hit-testing
  const rotArcId = engine.createElement({
    type: 'arc',
    x: 400,
    y: 400,
    width: 100,
    height: 100,
    angle: Math.PI / 2,
    startAngle: 0,
    endAngle: 180,
  });
  engine.execute({ type: 'SET_SELECTION', payload: [rotArcId] });
  // center=(450,450), startAngle=0 unrotated=(500,450), rotated 90deg -> (450,500)
  selTool.onPointerDown(ev(450, 500));
  selTool.onPointerMove(ev(400, 450)); // drag handle
  selTool.onPointerUp();
  const arcAfter = engine.getScene().elements.find((e) => e.id === rotArcId);
  assert.notEqual(arcAfter.startAngle, 0);
});

test('AI figma_design_ops, SVG Compiler (arc+text+rx+effects), StyleManager Figma presets & safe Mask clipping', () => {
  // 1. SVG compiler: rounded rect cornerRadius, SVG elliptical arc, <text>, gradient->effects
  const svg = `<svg viewBox="0 0 200 200">
    <defs>
      <linearGradient id="g1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#6366f1"/>
        <stop offset="100%" stop-color="#a855f7"/>
      </linearGradient>
    </defs>
    <rect x="10" y="10" width="180" height="80" rx="16" fill="url(#g1)" stroke="#1e1e1e"/>
    <path d="M 20 140 A 40 40 0 0 1 180 140" stroke="#0ea5e9" fill="none" stroke-width="3"/>
    <text x="100" y="55" font-size="18" text-anchor="middle" fill="#ffffff">Figma Vector</text>
  </svg>`;
  const compiled = compileSvgToCanvasElements({ svg, originX: 0, originY: 0, targetWidth: 200, targetHeight: 200 });
  const svgRect = compiled.elements.find((e) => e.type === 'rectangle');
  const svgArcPath = compiled.elements.find((e) => e.type === 'bezier');
  const svgText = compiled.elements.find((e) => e.type === 'text');
  assert.ok(svgRect && svgRect.cornerRadius === 16);
  assert.equal(svgRect.effects?.gradientStartColor, '#6366f1');
  assert.ok(svgArcPath && svgArcPath.bezierNodes.length >= 2);
  assert.ok(svgText && svgText.text === 'Figma Vector');

  // 2. StyleManager Figma presets
  const sm = new StyleManager();
  const card = createElement({ type: 'rectangle', x: 10, y: 10, width: 140, height: 80, text: 'Card' });
  const heroStyled = sm.applyStylePreset([card], [card.id], 'preset.hero_gradient');
  assert.equal(heroStyled[0].cornerRadius, 16);
  assert.equal(heroStyled[0].effects?.gradientEndColor, '#a855f7');

  // 3. AI figma_design_ops: create -> wrap_auto_layout -> create_component -> instantiate -> apply_effects -> sync -> inspect
  const aiCtx = createAgentExecutionContext({
    elements: [],
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
  });
  const b1 = executeCanvasToolCall('create_shape', { type: 'rectangle', x: 50, y: 50, width: 120, height: 48, text: 'Save', ref: 'btn1' }, aiCtx);
  const b2 = executeCanvasToolCall('create_shape', { type: 'rectangle', x: 50, y: 50, width: 100, height: 48, text: 'Cancel', ref: 'btn2' }, aiCtx);
  assert.ok(b1.ok && b2.ok);

  const wrapped = executeCanvasToolCall('figma_design_ops', {
    action: 'wrap_auto_layout',
    ids: ['btn1', 'btn2'],
    direction: 'horizontal',
    gap: 12,
    paddingX: 16,
    paddingY: 16,
    componentName: 'ActionBar',
    ref: 'bar',
  }, aiCtx);
  assert.ok(wrapped.ok);

  const comp = executeCanvasToolCall('figma_design_ops', { action: 'create_component', targetId: 'bar', ref: 'barComp' }, aiCtx);
  assert.ok(comp.ok);
  const inst = executeCanvasToolCall('figma_design_ops', { action: 'instantiate_component', targetId: 'barComp', offsetX: 0, offsetY: 140, ref: 'barInst' }, aiCtx);
  assert.ok(inst.ok);

  const fx = executeCanvasToolCall('figma_design_ops', {
    action: 'apply_effects',
    ids: ['btn1'],
    cornerRadius: 12,
    gradientStartColor: '#10b981',
    gradientEndColor: '#059669',
    shadowBlur: 10,
  }, aiCtx);
  assert.ok(fx.ok);

  const synced = executeCanvasToolCall('figma_design_ops', { action: 'sync_components', targetId: 'barComp' }, aiCtx);
  assert.ok(synced.ok);

  const inspected = executeCanvasToolCall('figma_design_ops', { action: 'inspect_dev_code', targetId: 'barComp' }, aiCtx);
  assert.ok(inspected.ok);
  assert.ok(String(inspected.svg).includes('<defs>') && String(inspected.svg).includes('Save'));
  assert.ok(String(inspected.css).includes('display: flex;'));

  // 4. CanvasRenderer mask scope regression: standalone ungrouped mask MUST NOT clip subsequent root elements
  let clipCalls = 0;
  const noop = () => {};
  const mockCtx = {
    canvas: null,
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    rotate: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    bezierCurveTo: noop,
    quadraticCurveTo: noop,
    closePath: noop,
    rect: noop,
    ellipse: noop,
    arc: noop,
    fill: noop,
    stroke: noop,
    clip: () => { clipCalls += 1; },
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    measureText: () => ({ width: 40 }),
    setLineDash: noop,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    drawImage: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'top',
  };
  const renderer = new CanvasRenderer();
  const rootMask = createElement({ type: 'ellipse', x: 0, y: 0, width: 100, height: 100, isMask: true });
  const rootFollowing = createElement({ type: 'rectangle', x: 200, y: 200, width: 120, height: 80, fillStyle: 'none' });
  renderer.renderScene(
    mockCtx,
    800,
    600,
    [rootMask, rootFollowing],
    {},
    { scrollX: 0, scrollY: 0, zoom: 1 },
    'light',
    false,
    24,
  );
  assert.equal(clipCalls, 0);

  // Mask inside a shared group DOES clip its sibling in the same group
  const grpMask = createElement({ type: 'ellipse', x: 0, y: 0, width: 100, height: 100, isMask: true, groupIds: ['g_clip'] });
  const grpSibling = createElement({ type: 'rectangle', x: 10, y: 10, width: 90, height: 90, fillStyle: 'none', groupIds: ['g_clip'] });
  renderer.renderScene(
    mockCtx,
    800,
    600,
    [grpMask, grpSibling],
    {},
    { scrollX: 0, scrollY: 0, zoom: 1 },
    'light',
    false,
    24,
  );
  assert.equal(clipCalls, 1);
});
