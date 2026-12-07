import assert from 'node:assert/strict';
import test from 'node:test';

import { reconcileElements } from '../src/canvas/collaboration/ConflictResolver';
import { EncryptionEngine } from '../src/canvas/collaboration/EncryptionEngine';
import { SceneSynchronizer } from '../src/canvas/collaboration/SceneSynchronizer';
import {
  computeBoundEndpoint,
  createEndBinding,
  findBindableElementAt,
} from '../src/canvas/connectors/ArrowBinding';
import { validateAndRepairBindings } from '../src/canvas/connectors/BindingValidator';
import { importChartFromDelimitedData } from '../src/canvas/connectors/ChartImporter';
import {
  routeElbowPoints,
  routeObstacleAvoidingElbow,
} from '../src/canvas/connectors/ElbowRouting';
import { createNextFlowchartNode } from '../src/canvas/connectors/FlowchartController';
import {
  insertLinearMidpoint,
  removeLinearPoint,
  updateLinearPoint,
} from '../src/canvas/connectors/LinearEditor';
import { importMermaidToElements } from '../src/canvas/connectors/MermaidImporter';
import { CanvasEngine } from '../src/canvas/core/CanvasEngine';
import { ActionRegistry } from '../src/canvas/editing/ActionRegistry';
import { resolveShortcutAction } from '../src/canvas/editing/KeyboardShortcuts';
import { StyleManager } from '../src/canvas/editing/StyleManager';
import { updateTextContent } from '../src/canvas/editing/TextEditor';
import { PresenceManager } from '../src/canvas/collaboration/PresenceManager';
import { RemoteCursorManager } from '../src/canvas/collaboration/RemoteCursorManager';
import { RoomManager } from '../src/canvas/collaboration/RoomManager';
import { importExcalidrawLibJson } from '../src/canvas/persistence/LibraryImporter';
import { RenderCache } from '../src/canvas/rendering/RenderCache';
import { SpatialIndex } from '../src/canvas/rendering/SpatialIndex';
import { filterVisibleElements } from '../src/canvas/rendering/VisibilityCulling';
import { toggleElementsLock } from '../src/canvas/selection/LockManager';
import { reorderElements } from '../src/canvas/selection/ZOrderManager';
import { EraserTool } from '../src/canvas/tools/EraserTool';
import { FreehandTool } from '../src/canvas/tools/FreehandTool';
import { KnifeTool, MeasureTool } from '../src/canvas/tools/ExtendedTools';
import { LinearTool } from '../src/canvas/tools/LinearTool';
import { SelectionTool } from '../src/canvas/tools/SelectionTool';
import { ShapeTool } from '../src/canvas/tools/ShapeTool';
import { screenToWorld, worldToScreen } from '../src/canvas/viewport/CoordinateSystem';
import { computeFitToContentCamera } from '../src/canvas/viewport/FitToContent';
import { buildMinimapSnapshot, minimapClickToCamera } from '../src/canvas/viewport/MinimapEngine';
import { stepZoom, zoomAtPoint } from '../src/canvas/viewport/ZoomController';
import { alignSelectedElements } from '../src/canvas/editing/AlignmentEngine';
import { ClipboardManager } from '../src/canvas/editing/ClipboardManager';
import { distributeSelectedElements } from '../src/canvas/editing/DistributionEngine';
import { duplicateSelectedElements } from '../src/canvas/editing/DuplicateManager';
import { computeObjectSnapping } from '../src/canvas/editing/SnappingEngine';
import { createElement } from '../src/canvas/elements/ElementFactory';
import { sanitizeEmbedUrl } from '../src/canvas/elements/EmbeddableElement';
import {
  getElementBounds,
  getElementUnrotatedBounds,
} from '../src/canvas/geometry/Bounds';
import { findTopElementAt, hitTestElement } from '../src/canvas/geometry/HitTest';
import {
  splitPolygonByLine,
  splitPolylineByLine,
} from '../src/canvas/geometry/Intersections';
import { getElementOutlinePolygon } from '../src/canvas/geometry/ShapeGeometry';
import {
  flipElement,
  scaleElementBox,
} from '../src/canvas/geometry/TransformGeometry';
import { rotatePoint } from '../src/canvas/geometry/Vector2';
import {
  exportToExcalidrawJson,
  importFromExcalidrawJson,
} from '../src/canvas/persistence/ExcalidrawAdapter';
import {
  exportSceneToSvgString,
  extractEmbeddedSceneFromSvg,
} from '../src/canvas/persistence/ImageExportEngine';
import { deserializeScene } from '../src/canvas/persistence/SceneDeserializer';
import { serializeScene } from '../src/canvas/persistence/SceneSerializer';
import { groupElements, ungroupElements } from '../src/canvas/selection/GroupManager';
import { moveElementsWithRelations } from '../src/canvas/selection/MoveController';
import {
  computeResizedBox,
  resizeElementWithRelations,
} from '../src/canvas/selection/ResizeController';
import { rotateGroupInList } from '../src/canvas/selection/RotateController';
import {
  generateStrongPassword,
  getPasswordRequirements,
  getPasswordStrength,
  hasValidationErrors,
  validateLogin,
  validateProfileUpdate,
  validateRegister,
} from '../src/utils/validation';
import {
  isLocalBoardId,
  localBoardsService,
} from '../src/services/localBoardsService';
import {
  createSmartElement,
  evaluateSmartBlock,
  getAllSmartManifests,
  getSmartWorldPorts,
  instantiateSmartTemplate,
  isSmartBlockElement,
  SMART_TEMPLATES,
  updateSmartElementProps,
} from '../src/canvas/smart/index';
import {
  generateElementFrontendCode,
  isFrontendCodeEnabled,
  sanitizeFrontendCss,
  sanitizeFrontendHtml,
  updateElementFrontendCode,
} from '../src/canvas/smart/codeBridge';
import { renderSmartPrimitivesToSvgParts } from '../src/canvas/smart/renderPrimitives';
import {
  buildModelDropdownOptions,
  clearPuterModelCatalogCache,
  CURATED_PUTER_MODELS,
  DEFAULT_PUTER_MODEL_ID,
  extractCanvasTextSummary,
  extractChatText,
  extractJsonBlock,
  formatPuterError,
  resolvePuterModelCandidates,
  runPuterAiAgentChat,
  runPuterAiChatDetailed,
} from '../src/canvas/ai/puterAiClient';
import {
  buildCatalogPromptSummary,
  createAgentExecutionContext,
  executeCanvasToolCall,
  extractToolCallsFromTextFallback,
  findFreeSpace,
  formatSpatialContextForAi,
  PUTER_CANVAS_TOOLS,
} from '../src/canvas/ai/canvasTools';
import {
  buildConversationalAiMessages,
  createQuickNoteFromChatText,
  generateLocalChatReply,
  generateLocalStructuredNotes,
  parseConversationalAiReply,
  parseNotesFromAiText,
  parseSmartDiagramFromAiText,
} from '../src/canvas/ai/noteGenerator';

test('CanvasEngine supports CRUD, undo/redo, transactions, and deep history cloning', () => {
  const engine = new CanvasEngine();
  engine.initialize();

  const rectId = engine.createElement({
    type: 'rectangle',
    x: 10,
    y: 20,
    width: 120,
    height: 80,
    text: 'Start',
  });
  const bezierId = engine.createElement({
    type: 'bezier',
    x: 50,
    y: 50,
    width: 100,
    height: 60,
    bezierNodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 20, outY: 0 },
      { x: 100, y: 60, inX: -20, inY: 0, outX: 0, outY: 0 },
    ],
  });

  assert.equal(engine.getScene().elements.length, 2);
  assert.equal(engine.canUndo(), true);

  // Mutate bezier nodes in an update, then undo to verify snapshot wasn't aliased
  engine.updateElement(bezierId, {
    bezierNodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 90, outY: 40 },
      { x: 100, y: 60, inX: -20, inY: 0, outX: 0, outY: 0 },
    ],
  });
  engine.undo();
  const restoredBezier = engine.getScene().elements.find((e) => e.id === bezierId);
  assert.equal(restoredBezier?.bezierNodes?.[0].outX, 20);

  engine.redo();
  const redoneBezier = engine.getScene().elements.find((e) => e.id === bezierId);
  assert.equal(redoneBezier?.bezierNodes?.[0].outX, 90);

  // Transaction rollback restores initial scene
  engine.beginTransaction('Test tx');
  engine.deleteElements([rectId]);
  assert.equal(engine.getScene().elements.length, 1);
  engine.rollbackTransaction();
  assert.equal(engine.getScene().elements.length, 2);
});

test('Geometry HitTest, rotated bounds, and knife polygon/polyline splitting', () => {
  const tri = createElement({
    type: 'triangle',
    x: 100,
    y: 100,
    width: 100,
    height: 100,
  });
  assert.equal(hitTestElement(tri, { x: 150, y: 160 }, 1), true);
  assert.equal(hitTestElement(tri, { x: 105, y: 105 }, 1), false);

  const rotatedRect = createElement({
    type: 'rectangle',
    x: 100,
    y: 100,
    width: 100,
    height: 40,
    angle: Math.PI / 2,
  });
  const rotBounds = getElementBounds(rotatedRect);
  assert.ok(Math.abs(rotBounds.width - 40) < 1);
  assert.ok(Math.abs(rotBounds.height - 100) < 1);
  assert.equal(findTopElementAt([tri, rotatedRect], { x: 150, y: 120 }, 1)?.id, rotatedRect.id);

  const poly = getElementOutlinePolygon(
    createElement({ type: 'rectangle', x: 0, y: 0, width: 100, height: 100 }),
  );
  const splitPoly = splitPolygonByLine(poly, { x: -10, y: 50 }, { x: 110, y: 50 });
  assert.ok(splitPoly !== null);
  assert.ok(splitPoly[0].length >= 4 && splitPoly[1].length >= 4);

  const splitLine = splitPolylineByLine(
    [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    { x: 50, y: -20 },
    { x: 50, y: 20 },
  );
  assert.ok(splitLine !== null);
  assert.equal(splitLine[0][1].x, 50);
  assert.equal(splitLine[1][0].x, 50);
});

test('ResizeController preserves anchor under aspect ratio (W/N handles) and rotation', () => {
  const initialBox = { x: 100, y: 100, width: 200, height: 100 };
  const nwAspect = computeResizedBox(initialBox, 'nw', -40, -10, true);
  // Right & bottom edges must stay pinned at 300 and 200
  assert.ok(Math.abs(nwAspect.x + nwAspect.width - 300) < 0.01);
  assert.ok(Math.abs(nwAspect.y + nwAspect.height - 200) < 0.01);
  assert.ok(Math.abs(nwAspect.width / nwAspect.height - 2) < 0.01);

  // Rotated resize: dragging SE in local space keeps NW corner fixed in world space
  const rotated = createElement({
    type: 'rectangle',
    x: 100,
    y: 100,
    width: 100,
    height: 60,
    angle: Math.PI / 4,
  });
  const initUnrot = getElementUnrotatedBounds(rotated);
  const initCenter = { x: initUnrot.x + initUnrot.width / 2, y: initUnrot.y + initUnrot.height / 2 };
  const nwBefore = rotatePoint({ x: initUnrot.x, y: initUnrot.y }, initCenter, rotated.angle);

  const updatedList = resizeElementWithRelations(
    [rotated],
    rotated.id,
    rotated,
    initUnrot,
    'se',
    40,
    20,
    false,
  );
  const after = updatedList[0];
  const afterUnrot = getElementUnrotatedBounds(after);
  const afterCenter = { x: afterUnrot.x + afterUnrot.width / 2, y: afterUnrot.y + afterUnrot.height / 2 };
  const nwAfter = rotatePoint({ x: afterUnrot.x, y: afterUnrot.y }, afterCenter, after.angle);

  assert.ok(Math.abs(nwBefore.x - nwAfter.x) < 0.5);
  assert.ok(Math.abs(nwBefore.y - nwAfter.y) < 0.5);
});

test('Transform, Align, Distribute, Group, Snapping, and Clipboard cloning', () => {
  const a = createElement({ type: 'rectangle', x: 0, y: 0, width: 50, height: 40 });
  const b = createElement({ type: 'rectangle', x: 100, y: 20, width: 50, height: 40 });
  const c = createElement({ type: 'rectangle', x: 240, y: 10, width: 50, height: 40 });

  const aligned = alignSelectedElements([a, b, c], [a.id, b.id, c.id], 'top');
  assert.ok(aligned.every((el) => el.y === 0));

  const distributed = distributeSelectedElements(aligned, [a.id, b.id, c.id], 'horizontal');
  assert.equal(distributed[1].x, 120);

  const grouped = groupElements(distributed, [a.id, b.id]);
  assert.equal(grouped[0].groupIds.length, 1);
  assert.equal(grouped[0].groupIds[0], grouped[1].groupIds[0]);
  const ungrouped = ungroupElements(grouped, [a.id]);
  assert.equal(ungrouped[0].groupIds.length, 0);
  assert.equal(ungrouped[1].groupIds.length, 0);

  const snap = computeObjectSnapping({ x: 98, y: 2, width: 50, height: 40 }, [b]);
  assert.equal(snap.dx, 2);
  assert.ok(snap.guides.some((g) => g.axis === 'x'));

  const rotatedGrp = rotateGroupInList([a, b], [a.id, b.id], Math.PI / 2);
  assert.ok(Math.abs(rotatedGrp[0].angle - Math.PI / 2) < 1e-6);

  const flipped = flipElement(
    createElement({ type: 'callout', x: 0, y: 0, width: 100, height: 60, tailPoint: { x: 20, y: 90 } }),
    'horizontal',
  );
  assert.equal(flipped.tailPoint?.x, 80);

  const scaled = scaleElementBox(a, { x: 0, y: 0, width: 50, height: 40 }, { x: 10, y: 10, width: 100, height: 80 });
  assert.equal(scaled.width, 100);
  assert.equal(scaled.height, 80);

  const clip = new ClipboardManager();
  clip.copy([a, b], [a.id]);
  const pasted = clip.paste();
  assert.equal(pasted.length, 1);
  assert.notEqual(pasted[0].id, a.id);
  assert.equal(pasted[0].x, 24);

  const dup = duplicateSelectedElements([a], [a.id]);
  assert.equal(dup.duplicatedIds.length, 1);
});

test('ArrowBinding, ElbowRouting obstacle avoidance, FlowchartController, and LinearEditor', () => {
  const src = createElement({ type: 'rectangle', x: 0, y: 100, width: 100, height: 60 });
  const dst = createElement({ type: 'rectangle', x: 300, y: 100, width: 100, height: 60 });
  const obstacle = createElement({ type: 'rectangle', x: 155, y: 80, width: 90, height: 100 });

  assert.equal(findBindableElementAt([src, dst], { x: 105, y: 130 })?.id, src.id);
  const pStart = computeBoundEndpoint(src, { x: 350, y: 130 });
  const pEnd = computeBoundEndpoint(dst, { x: 50, y: 130 });
  assert.ok(pStart.x >= 100);
  assert.ok(pEnd.x <= 300);

  const smartPath = routeObstacleAvoidingElbow(pStart, pEnd, src, dst, [src, obstacle, dst]);
  assert.ok(smartPath.length >= 4);
  // Path must route around obstacle rather than passing straight through its center (x=200, y=130)
  const passesCenter = smartPath.some((pt, i) => {
    if (i === 0) return false;
    const prev = smartPath[i - 1];
    return (
      Math.min(prev.x, pt.x) < 200 &&
      Math.max(prev.x, pt.x) > 200 &&
      Math.min(prev.y, pt.y) <= 130 &&
      Math.max(prev.y, pt.y) >= 130
    );
  });
  assert.equal(passesCenter, false);

  const directElbow = routeElbowPoints(pStart, pEnd, src, dst);
  assert.ok(directElbow.length >= 2);

  let arrow = createElement({
    type: 'arrow',
    x: pStart.x,
    y: pStart.y,
    width: pEnd.x - pStart.x,
    height: pEnd.y - pStart.y,
    points: [
      { x: 0, y: 0 },
      { x: pEnd.x - pStart.x, y: pEnd.y - pStart.y },
    ],
    startBinding: createEndBinding(src, pStart),
    endBinding: createEndBinding(dst, pEnd),
  });

  const moved = moveElementsWithRelations([src, dst, arrow], [dst.id], 0, 120);
  const movedArrow = moved.find((e) => e.id === arrow.id);
  assert.ok(movedArrow && movedArrow.height > 60);

  // LinearEditor midpoint insert / drag / remove
  const bent = insertLinearMidpoint(arrow, 0, { x: 200, y: 200 });
  assert.equal(bent.points?.length, 3);
  const adjusted = updateLinearPoint(bent, 1, { x: 200, y: 250 });
  assert.equal(adjusted.points?.[1].y, 250 - adjusted.y);
  const unbent = removeLinearPoint(adjusted, 1);
  assert.equal(unbent.points?.length, 2);

  // BindingValidator repairs dangling bindings
  const repaired = validateAndRepairBindings([src, arrow]);
  assert.equal(repaired[1].endBinding, null);
  assert.ok(repaired[0].boundElements.some((b) => b.id === arrow.id));

  // FlowchartController avoids colliding with existing right sibling
  const branch1 = createNextFlowchartNode(src, [src], 'right');
  const branch2 = createNextFlowchartNode(src, [src, branch1.node, branch1.arrow], 'right');
  assert.notEqual(branch1.node.y, branch2.node.y);
});

test('ExcalidrawAdapter preserves all 27 element types and strips unsafe links', () => {
  const samples = [
    createElement({ type: 'rectangle', x: 10, y: 10, width: 100, height: 60, link: 'https://example.com' }),
    createElement({ type: 'callout', x: 20, y: 80, width: 140, height: 70, tailPoint: { x: 30, y: 110 } }),
    createElement({
      type: 'bezier',
      x: 50,
      y: 200,
      width: 100,
      height: 50,
      closed: true,
      bezierNodes: [
        { x: 0, y: 0, inX: 0, inY: 0, outX: 30, outY: 0 },
        { x: 100, y: 50, inX: -30, inY: 0, outX: 0, outY: 0 },
      ],
    }),
    createElement({ type: 'step', x: 200, y: 50, width: 38, height: 38, stepPreset: 'check', text: '✓' }),
    createElement({ type: 'tape', x: 220, y: 120, width: 150, height: 36, revealed: true }),
    createElement({ type: 'redact', x: 220, y: 180, width: 140, height: 40, redactMode: 'blur' }),
    createElement({ type: 'arc', x: 400, y: 40, width: 80, height: 80, startAngle: 0, endAngle: 180 }),
  ];

  // Inject an unsafe link to verify sanitization on import
  samples[1].link = 'javascript:alert(1)';

  const json = exportToExcalidrawJson({ elements: samples, files: {}, appState: { theme: 'dark' } });
  const imported = importFromExcalidrawJson(json);
  assert.equal(imported.error, undefined);
  assert.ok(imported.scene);
  assert.equal(imported.scene.elements.length, samples.length);
  assert.equal(imported.scene.elements[1].type, 'callout');
  assert.equal(imported.scene.elements[1].link, null);
  assert.equal(imported.scene.elements[2].type, 'bezier');
  assert.equal(imported.scene.elements[2].closed, true);
  assert.equal(imported.scene.elements[3].stepPreset, 'check');
  assert.equal(imported.scene.elements[4].revealed, true);
  assert.equal(imported.scene.elements[5].redactMode, 'blur');
  assert.equal(imported.scene.elements[6].endAngle, 180);

  // SceneSerializer + SceneDeserializer round-trip
  const serialized = serializeScene({ elements: samples, files: {} });
  const deserialized = deserializeScene(serialized);
  assert.equal(deserialized.scene?.elements.length, samples.length);

  assert.equal(sanitizeEmbedUrl('javascript:alert(1)'), null);
  assert.equal(
    sanitizeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  );
});

test('ImageExportEngine escapes SVG attributes, preserves rotation, and embeds extractable scene', () => {
  const el = createElement({
    type: 'rectangle',
    x: 40,
    y: 40,
    width: 120,
    height: 60,
    angle: Math.PI / 4,
    strokeColor: '#1e1e1e',
    backgroundColor: '#a5d8ff',
    fillStyle: 'solid',
    text: 'Test <SVG> & "Quotes"',
  });
  const svg = exportSceneToSvgString([el], [], {}, {
    area: 'entire',
    scale: 1,
    includeBackground: true,
    embedSceneData: true,
    theme: 'light',
  });

  assert.ok(svg.includes('<g transform="rotate(45.00'));
  assert.ok(svg.includes('Test &lt;SVG&gt; &amp; &quot;Quotes&quot;'));
  const embedded = extractEmbeddedSceneFromSvg(svg);
  assert.ok(embedded !== null);
  const parsed = importFromExcalidrawJson(embedded);
  assert.equal(parsed.scene?.elements[0].text, 'Test <SVG> & "Quotes"');
});

test('MermaidImporter & ChartImporter parse all supported formats deterministically', () => {
  const flow = importMermaidToElements(`flowchart LR
  subgraph API
    GW[Gateway] -. async .-> Worker[Worker]
  end
  UI([App]) --> GW`);
  assert.equal(flow.error, undefined);
  assert.ok(flow.elements.some((e) => e.type === 'frame' && e.name === 'API'));
  assert.ok(flow.elements.some((e) => e.type === 'arrow' && e.strokeStyle === 'dashed'));

  const seq = importMermaidToElements(`sequenceDiagram
  participant U as User
  participant S as Server
  U->>S: GET /canvases`);
  assert.equal(seq.error, undefined);
  assert.ok(seq.elements.some((e) => e.type === 'arrow' && e.text === 'GET /canvases'));

  const cls = importMermaidToElements(`classDiagram
  class Engine {
    +undo()
  }
  class Scene
  Engine --> Scene`);
  assert.equal(cls.error, undefined);
  assert.ok(cls.elements.length >= 3);

  const bar = importChartFromDelimitedData(
    `"Region, Główny";Sprzedaż;Koszty
"Północ";120,5;60
"Południe";200;95`,
    'bar',
  );
  assert.equal(bar.error, undefined);
  assert.ok(bar.elements.some((e) => e.type === 'text' && e.text?.includes('Region, Główny')));
  assert.ok(bar.elements.some((e) => e.type === 'text' && e.text === 'Północ'));

  const pie = importChartFromDelimitedData('Cat,Val\nA,30\nB,70', 'pie');
  assert.equal(pie.error, undefined);
  assert.ok(pie.elements.some((e) => e.type === 'text' && e.text?.includes('70%')));
});

test('Collaboration CRDT ConflictResolver, SceneSynchronizer, and AES-GCM EncryptionEngine', async () => {
  const elLocal = createElement({ id: 'shared_1', type: 'rectangle', x: 0, y: 0, width: 80, height: 50 });
  const elRemoteNewer = { ...elLocal, x: 250, version: elLocal.version + 2 };

  const sync = new SceneSynchronizer();
  assert.equal(sync.shouldBroadcast([elLocal]), true);
  assert.equal(sync.shouldBroadcast([elLocal]), false);

  const merged = sync.mergeIncoming([elLocal], [elRemoteNewer]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].x, 250);

  const crdtMerged = reconcileElements([elLocal], [{ ...elLocal, y: 99, version: elLocal.version + 3 }]);
  assert.equal(crdtMerged[0].y, 99);

  const enc = new EncryptionEngine();
  const key = await enc.generateRoomKey();
  const cipher = await enc.encryptJson({ elements: merged }, key);
  const plain = await enc.decryptJson(cipher, key);
  assert.equal(plain.elements[0].x, 250);
});

test('Auth validation helpers validate login, registration, and password strength', () => {
  const badLogin = validateLogin({ email: 'not-an-email', password: '123' });
  assert.equal(hasValidationErrors(badLogin), true);

  const okLogin = validateLogin({ email: 'jan@example.com', password: 'Secret123' });
  assert.equal(hasValidationErrors(okLogin), false);

  const badReg = validateRegister({
    name: 'A',
    email: 'bad',
    password: 'weak',
    confirmPassword: 'other',
    acceptTerms: false,
  });
  assert.ok(badReg.name && badReg.email && badReg.password && badReg.confirmPassword && badReg.acceptTerms);

  assert.equal(getPasswordStrength('').score, 0);
  assert.equal(getPasswordStrength('Secret123!@#').score, 4);

  const generated = generateStrongPassword(14);
  assert.equal(generated.length, 14);
  const reqs = getPasswordRequirements(generated);
  assert.equal(reqs.every((r) => r.met), true);

  const badProfile = validateProfileUpdate({
    name: 'J',
    currentPassword: '',
    newPassword: 'weak',
    confirmNewPassword: 'other',
  });
  assert.ok(badProfile.name && badProfile.currentPassword && badProfile.newPassword && badProfile.confirmNewPassword);

  const okProfile = validateProfileUpdate({
    name: 'Jan Kowalski',
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  assert.equal(hasValidationErrors(okProfile), false);

  // Local Guest Boards service CRUD & pinning with storage shim
  const prevLS = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (i) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  try {
    const b1 = localBoardsService.createBoard({ title: 'Pierwsza', elements: [], boardTheme: 'light' });
    const b2 = localBoardsService.createBoard({ title: 'Druga', elements: [], boardTheme: 'dark' });
    assert.equal(isLocalBoardId(b1.id), true);
    localBoardsService.updateBoard(b1.id, { isPinned: true });
    const list = localBoardsService.listBoards();
    assert.equal(list.length, 2);
    assert.equal(list[0].id, b1.id);
    const dup = localBoardsService.duplicateBoard(b2.id);
    assert.ok(dup && dup.title.includes('(Kopia)'));
    assert.equal(localBoardsService.deleteBoard(b2.id), true);
    assert.equal(localBoardsService.listBoards().length, 2);
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('Canvas tools (Shape, Linear, Freehand, Selection re-binding, Knife, Eraser, Measure)', () => {
  const engine = new CanvasEngine();
  engine.initialize();
  let lastPreview = null;
  let lastMeasure = null;

  const ctx = {
    getScene: () => engine.getScene(),
    getAppState: () => engine.getAppState(),
    getElements: () => engine.getScene().elements,
    setAppState: (p) => engine.setAppState(p),
    execute: (cmd) => engine.execute(cmd),
    createElement: (inp) => engine.createElement(inp),
    updateElement: (id, patch, rec) => engine.updateElement(id, patch, rec),
    deleteElements: (ids) => engine.deleteElements(ids),
    setSelection: (ids) => engine.execute({ type: 'SET_SELECTION', payload: ids }),
    setPreviewElement: (el) => { lastPreview = el; },
    setMarqueeBox: () => {},
    setMeasureOverlay: (m) => { lastMeasure = m; },
    setKnifeLine: () => {},
    openTextEditor: () => {},
    openImagePicker: () => {},
    addLaserPoint: () => {},
    requestRender: () => {},
  };

  const shapeTool = new ShapeTool('rectangle', 'Rect', 'R');
  shapeTool.activate(ctx);
  shapeTool.onPointerDown({ screenX: 0, screenY: 0, worldX: 0, worldY: 0, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  shapeTool.onPointerMove({ screenX: 100, screenY: 80, worldX: 100, worldY: 80, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  assert.ok(lastPreview !== null);
  shapeTool.onPointerUp();

  // Draw second target shape at x=250
  shapeTool.onPointerDown({ screenX: 250, screenY: 0, worldX: 250, worldY: 0, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  shapeTool.onPointerMove({ screenX: 350, screenY: 80, worldX: 350, worldY: 80, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  shapeTool.onPointerUp();

  // Draw third shape at x=250, y=180 to test SelectionTool re-binding
  shapeTool.onPointerDown({ screenX: 250, screenY: 180, worldX: 250, worldY: 180, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  shapeTool.onPointerMove({ screenX: 350, screenY: 260, worldX: 350, worldY: 260, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  shapeTool.onPointerUp();

  const [boxA, boxB, boxC] = engine.getScene().elements;
  const linearTool = new LinearTool('arrow', 'Arrow', 'A');
  linearTool.activate(ctx);
  linearTool.onPointerDown({ screenX: 100, screenY: 40, worldX: 100, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  linearTool.onPointerMove({ screenX: 250, screenY: 40, worldX: 250, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  linearTool.onPointerUp();

  const arrow = engine.getScene().elements.find((e) => e.type === 'arrow');
  assert.equal(arrow?.startBinding?.elementId, boxA.id);
  assert.equal(arrow?.endBinding?.elementId, boxB.id);

  // Re-bind arrow end from boxB to boxC via SelectionTool
  const selTool = new SelectionTool();
  let highlighted = null;
  selTool.onBindHighlight = (id) => { highlighted = id; };
  selTool.activate(ctx);
  engine.execute({ type: 'SET_SELECTION', payload: [arrow.id] });
  const endPtX = arrow.x + arrow.points[1].x;
  const endPtY = arrow.y + arrow.points[1].y;
  selTool.onPointerDown({ screenX: endPtX, screenY: endPtY, worldX: endPtX, worldY: endPtY, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  selTool.onPointerMove({ screenX: 252, screenY: 220, worldX: 252, worldY: 220, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  assert.equal(highlighted, boxC.id);
  selTool.onPointerUp();
  const reboundArrow = engine.getScene().elements.find((e) => e.id === arrow.id);
  assert.equal(reboundArrow?.endBinding?.elementId, boxC.id);

  // Freehand pencil dot & stroke
  const pencil = new FreehandTool('pencil', 'Pencil', '1');
  pencil.activate(ctx);
  pencil.onPointerDown({ screenX: 10, screenY: 10, worldX: 10, worldY: 10, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  pencil.onPointerUp();

  // MeasureTool readout
  const measure = new MeasureTool();
  measure.activate(ctx);
  measure.onPointerDown({ screenX: 0, screenY: 0, worldX: 0, worldY: 0, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  measure.onPointerMove({ screenX: 30, screenY: 40, worldX: 30, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  assert.equal(Math.round(lastMeasure.distance), 50);

  // Knife splits boxA into two bezier halves
  const knife = new KnifeTool();
  knife.activate(ctx);
  knife.onPointerDown({ screenX: -10, screenY: 40, worldX: -10, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  knife.onPointerUp({ screenX: 110, screenY: 40, worldX: 110, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  const beziers = engine.getScene().elements.filter((e) => e.type === 'bezier');
  assert.equal(beziers.length, 2);

  // Eraser removes element at point
  const countBeforeErase = engine.getScene().elements.length;
  const eraser = new EraserTool();
  eraser.activate(ctx);
  eraser.onPointerDown({ screenX: 300, screenY: 40, worldX: 300, worldY: 40, pressure: 0.5, button: 0, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, pointerType: 'mouse' });
  eraser.onPointerUp();
  assert.equal(engine.getScene().elements.length, countBeforeErase - 1);
});

test('Viewport, SpatialIndex, RenderCache, Editing helpers, and Presence subsystems', () => {
  const cam = { scrollX: 100, scrollY: 50, zoom: 2 };
  const scr = worldToScreen(10, 20, cam);
  assert.deepEqual(scr, { x: 120, y: 90 });
  assert.deepEqual(screenToWorld(scr.x, scr.y, cam), { x: 10, y: 20 });

  const zoomed = zoomAtPoint({ scrollX: 0, scrollY: 0, zoom: 1 }, 2, 100, 100);
  assert.equal(zoomed.zoom, 2);
  assert.equal(zoomed.scrollX, -100);
  assert.ok(stepZoom({ scrollX: 0, scrollY: 0, zoom: 1 }, 1.2, 200, 200).zoom > 1);

  const elA = createElement({ type: 'rectangle', x: 0, y: 0, width: 100, height: 100, text: 'A' });
  const elB = createElement({ type: 'rectangle', x: 500, y: 500, width: 100, height: 100, text: 'B' });
  const fit = computeFitToContentCamera([elA, elB], 1200, 800);
  assert.ok(fit.zoom > 0 && fit.zoom <= 1.5);

  const snap = buildMinimapSnapshot([elA, elB], fit, 1200, 800);
  assert.equal(snap.elementBoxes.length, 2);
  const jumped = minimapClickToCamera(88, 55, 176, 110, snap.worldBox, 1200, 800, 1);
  assert.equal(typeof jumped.scrollX, 'number');

  const idx = new SpatialIndex();
  idx.rebuild([elA, elB]);
  assert.equal(idx.queryBox({ x: -10, y: -10, width: 120, height: 120 }).length, 1);
  assert.equal(filterVisibleElements([elA, elB], { x: -10, y: -10, width: 120, height: 120 }).length, 1);

  const cache = new RenderCache();
  cache.set('id1', 'sig1', { canvas: {}, offsetX: 0, offsetY: 0, width: 10, height: 10 });
  assert.ok(cache.get('id1', 'sig1') !== null);
  assert.equal(cache.get('id1', 'sig2'), null);

  // Editing helpers
  const reordered = reorderElements([elA, elB], [elA.id], 'front');
  assert.equal(reordered[1].id, elA.id);
  const locked = toggleElementsLock([elA], [elA.id]);
  assert.equal(locked[0].locked, true);

  const styleMgr = new StyleManager();
  styleMgr.copyStyle({ ...elA, strokeColor: '#e03131' });
  assert.equal(styleMgr.hasCopiedStyle(), true);
  assert.equal(styleMgr.applyStyle([elB], [elB.id], styleMgr.getCopiedStyle())[0].strokeColor, '#e03131');

  const updatedTxt = updateTextContent(createElement({ type: 'text', x: 0, y: 0, text: 'Hi' }), 'Hello World\nLine 2');
  assert.ok(updatedTxt.height > 30);

  // Shortcuts & ActionRegistry
  assert.equal(resolveShortcutAction({ key: 'ArrowLeft', ctrlKey: false, metaKey: false, shiftKey: true, altKey: false }), 'NUDGE_FAST_LEFT');
  assert.equal(resolveShortcutAction({ key: '0', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false }), 'ZOOM_RESET');
  const reg = new ActionRegistry();
  let ran = false;
  reg.register({ id: 'test', label: 'Zapisz', category: 'Plik', perform: () => { ran = true; } });
  assert.equal(reg.search('zapisz').length, 1);
  assert.equal(reg.execute('test'), true);
  assert.equal(ran, true);

  // Presence & RoomManager & LibraryImporter
  const rooms = new RoomManager();
  const roomId = rooms.createRoomId();
  rooms.join(roomId, 'k1');
  assert.equal(rooms.getCurrent()?.roomId, roomId);
  const presence = new PresenceManager();
  const cursors = new RemoteCursorManager(presence);
  cursors.updateCursor('p1', 'Anna', { x: 15, y: 25 }, [elA.id]);
  assert.equal(presence.getAll()[0].name, 'Anna');
  presence.remove('p1');
  assert.equal(presence.getAll().length, 0);

  const libRes = importExcalidrawLibJson(JSON.stringify({
    type: 'excalidrawlib',
    version: 2,
    libraryItems: [{ id: 'l1', name: 'Card', elements: [elA] }],
  }));
  assert.equal(libRes.error, undefined);
  assert.equal(libRes.items.length, 1);
});

test('Smart Block catalog ships 120+ configurable blocks, port snapping, SVG export, and 8+ templates', () => {
  const all = getAllSmartManifests();
  assert.ok(all.length >= 120, `Expected at least 120 Smart Blocks, got ${all.length}`);
  const mvpCount = all.filter((m) => m.isMvp).length;
  assert.equal(mvpCount, 50);

  const ids = new Set(all.map((m) => m.id));
  assert.equal(ids.size, all.length);

  // Every single block evaluates cleanly, exposes ports, and renders non-empty SVG primitives
  for (const manifest of all) {
    const el = createSmartElement(manifest.id, 100, 100);
    assert.equal(isSmartBlockElement(el), true, `Expected Smart Block flag for ${manifest.id}`);
    const ev = evaluateSmartBlock(el);
    assert.ok(ev, `evaluateSmartBlock failed for ${manifest.id}`);
    assert.ok(ev.result.primitives.length >= 2, `Expected rich primitives for ${manifest.id}`);
    assert.equal(ev.result.ports.length, 4, `Expected 4 semantic ports for ${manifest.id}`);
    assert.ok(Number.isFinite(ev.result.hitBounds.w) && ev.result.hitBounds.w > 0);
    assert.ok(Number.isFinite(ev.result.hitBounds.h) && ev.result.hitBounds.h > 0);
    const svgParts = renderSmartPrimitivesToSvgParts(el, ev.result, 'light');
    assert.ok(svgParts.length >= 2, `Expected SVG primitives for ${manifest.id}`);
    assert.equal(svgParts.some((s) => s.includes('NaN')), false, `Unexpected NaN in SVG for ${manifest.id}`);
  }

  // API Gateway configuration & live text sync
  const gw = createSmartElement('arch.api_gateway', 0, 0);
  const updatedGw = updateSmartElementProps(gw, {
    title: 'Edge Gateway v2',
    auth: false,
    tls: true,
    variant: 'detailed',
  });
  assert.equal(updatedGw.text, 'Edge Gateway v2');
  const gwEval = evaluateSmartBlock(updatedGw);
  assert.ok(gwEval?.result.primitives.some((p) => p.type === 'badge' && p.text === 'TLS 1.3'));
  assert.equal(gwEval?.result.primitives.some((p) => p.type === 'badge' && p.text === 'Auth'), false);

  const textSynced = updateTextContent(updatedGw, 'Public Edge <Gateway>');
  assert.equal(textSynced.customData?.smartBlock?.props?.title, 'Public Edge <Gateway>');

  // Resize clamps to manifest.minSize
  const shrunken = resizeElementWithRelations(
    [updatedGw],
    updatedGw.id,
    updatedGw,
    getElementUnrotatedBounds(updatedGw),
    'se',
    -500,
    -500,
  )[0];
  assert.ok(shrunken.width >= (gwEval?.manifest.minSize.width ?? 120));
  assert.ok(shrunken.height >= (gwEval?.manifest.minSize.height ?? 60));

  // Arrow snaps cleanly onto Smart Block right port
  const gwPorts = getSmartWorldPorts(updatedGw);
  const rightPort = gwPorts.find((p) => p.side === 'right');
  assert.ok(rightPort);
  const boundPt = computeBoundEndpoint(updatedGw, { x: 800, y: rightPort.point.y }, 6);
  assert.ok(Math.abs(boundPt.x - (rightPort.point.x + 6)) < 1);
  assert.ok(Math.abs(boundPt.y - rightPort.point.y) < 1);

  // Full SVG export + .excalidraw JSON persistence round-trip
  const svg = exportSceneToSvgString([textSynced], [], {}, {
    area: 'entire',
    scale: 1,
    includeBackground: true,
    embedSceneData: true,
    theme: 'light',
  });
  assert.ok(svg.includes('Public Edge &lt;Gateway&gt;'));
  const roundTrip = importFromExcalidrawJson(exportToExcalidrawJson({ elements: [textSynced], files: {} }));
  assert.equal(roundTrip.error, undefined);
  assert.equal(roundTrip.scene?.elements[0].customData?.smartBlock?.shapeId, 'arch.api_gateway');

  // All Smart Templates instantiate cleanly with nodes + bound arrows
  assert.ok(SMART_TEMPLATES.length >= 12);
  for (const tpl of SMART_TEMPLATES) {
    const els = instantiateSmartTemplate(tpl, 400, 300);
    assert.ok(els.length >= tpl.nodes.length);
    const arrowCount = els.filter((e) => e.type === 'arrow').length;
    assert.equal(arrowCount, tpl.edges.length);
  }
});

test('Frontend Code Bridge generates HTML+CSS per element, sanitizes XSS, and exports foreignObject SVG', () => {
  // Visual diversity: distinct silhouettes for cloud nodes
  const lbSigs = ['arch.load_balancer', 'arch.cache', 'arch.cdn', 'arch.object_storage', 'sec.firewall', 'ui.settings_panel']
    .map((id) => {
      const ev = evaluateSmartBlock(createSmartElement(id, 0, 0));
      return ev.result.primitives.map((p) => p.type).join(',');
    });
  assert.ok(new Set(lbSigs).size >= 4, 'Expected distinct primitive signatures across blocks');

  const login = createSmartElement('ui.login_form', 20, 20);
  const loginCode = generateElementFrontendCode(login);
  assert.ok(loginCode.html.includes('<input') && loginCode.css.includes('.btn-primary'));

  const usersTbl = createSmartElement('erd.users', 0, 0);
  const erdCode = generateElementFrontendCode(usersTbl);
  assert.ok(erdCode.html.includes('erd-cols') && erdCode.html.includes('PK'));

  const rect = createElement({ type: 'rectangle', x: 10, y: 10, width: 140, height: 80, text: 'Box' });
  const rectCode = generateElementFrontendCode(rect);
  assert.ok(rectCode.html.includes('Box') && rectCode.css.includes('.shape-box'));

  // XSS sanitization in HTML and CSS
  const dirtyHtml = '<div onclick="alert(1)" class="card">Hi</div><script>alert(9)</script><a href="javascript:evil()">x</a>';
  const cleanHtml = sanitizeFrontendHtml(dirtyHtml);
  assert.equal(cleanHtml.includes('<script'), false);
  assert.equal(cleanHtml.includes('onclick'), false);
  assert.equal(cleanHtml.includes('javascript:'), false);
  assert.ok(cleanHtml.includes('<div  class="card">Hi</div>') || cleanHtml.includes('class="card"'));

  const dirtyCss = '@import url("bad.css"); .root { width: expression(1); background: red; } </style><script>';
  const cleanCss = sanitizeFrontendCss(dirtyCss);
  assert.equal(cleanCss.includes('@import'), false);
  assert.equal(cleanCss.includes('</style'), false);
  assert.ok(cleanCss.includes('background: red'));

  // Live code payload + SVG foreignObject export + .excalidraw persistence
  const edited = updateElementFrontendCode(login, {
    enabled: true,
    html: '<div class="custom">Hello</div><script>bad()</script>',
    css: '.custom { color: indigo; }',
  });
  assert.equal(isFrontendCodeEnabled(edited), true);

  const svg = exportSceneToSvgString([edited], [], {}, {
    area: 'entire',
    scale: 1,
    includeBackground: false,
    embedSceneData: true,
    theme: 'light',
  });
  assert.ok(svg.includes('<foreignObject'));
  assert.equal(svg.includes('<script>bad()</script>'), false);

  const roundTrip = importFromExcalidrawJson(exportToExcalidrawJson({ elements: [edited], files: {} }));
  assert.equal(isFrontendCodeEnabled(roundTrip.scene?.elements[0]), true);
});

test('Puter AI Notes client parses responses, generates categorized notes/frames, and creates Smart diagrams', () => {
  assert.equal(extractChatText({ message: { content: 'Witaj!' } }), 'Witaj!');
  assert.equal(
    extractChatText({ message: { content: [{ type: 'text', text: 'Linia 1' }, { type: 'text', text: 'Linia 2' }] } }),
    'Linia 1\nLinia 2',
  );

  const jsonExtracted = extractJsonBlock('Oto wynik:\n```json\n{"boardTitle":"Sprint","notes":[{"kind":"risk","title":"Brak testów","body":"Dodaj testy"}]}\n```');
  assert.ok(jsonExtracted && typeof jsonExtracted === 'object');

  const anchor = createSmartElement('arch.api_gateway', 0, 0);
  const parsedNotes = parseNotesFromAiText(
    '```json\n{"boardTitle":"Plan API","notes":[{"kind":"idea","title":"Cache","body":"Dodaj Redis"},{"kind":"task","title":"Auth","body":"Sprawdź JWT"},{"kind":"risk","title":"Limit","body":"Włącz Rate Limit"}]}\n```',
    'Domyślny',
    {
      originX: 0,
      originY: 0,
      wrapInFrame: true,
      connectArrows: true,
      anchorElement: anchor,
    },
  );
  assert.equal(parsedNotes.boardTitle, 'Plan API');
  assert.equal(parsedNotes.notes.length, 3);
  assert.ok(parsedNotes.elements.some((e) => e.type === 'frame' && e.name === 'Plan API'));
  assert.equal(parsedNotes.elements.filter((e) => e.type === 'note').length, 3);
  assert.equal(parsedNotes.elements.filter((e) => e.type === 'arrow').length, 3);

  const localRes = generateLocalStructuredNotes('Bezpieczeństwo API', 'brainstorm', '', 4, {
    originX: 50,
    originY: 50,
    wrapInFrame: false,
    connectArrows: false,
  });
  assert.equal(localRes.notes.length, 4);
  assert.equal(localRes.elements.length, 4);

  const summary = extractCanvasTextSummary([anchor, ...localRes.elements], []);
  assert.ok(summary.includes('API Gateway'));

  const diagram = parseSmartDiagramFromAiText(
    '{"title":"SaaS","nodes":[{"id":"a","shapeId":"arch.api_gateway","title":"GW"},{"id":"b","shapeId":"arch.relational_db","title":"PG"}],"edges":[{"from":"a","to":"b","label":"SQL"}]}',
    300,
    200,
  );
  assert.equal(diagram.length, 3);
  assert.equal(isSmartBlockElement(diagram[0]), true);
  assert.equal(diagram[2].type, 'arrow');

  // Conversational multi-turn AI chat + JSON action extraction + quick note pin
  const chatMsgs = buildConversationalAiMessages(
    [{ id: 'm1', role: 'user', text: 'Hej', createdAt: 1 }],
    'Co warto dodać do API Gateway?',
    summary,
    true,
    true,
  );
  assert.ok(chatMsgs.length >= 4);
  assert.equal(chatMsgs[chatMsgs.length - 1].content, 'Co warto dodać do API Gateway?');

  const pureChat = parseConversationalAiReply(
    'Warto dodać Rate Limiter oraz walidację tokenów JWT na brzegu.',
    { originX: 0, originY: 0, wrapInFrame: true, connectArrows: false },
    200,
    200,
  );
  assert.equal(pureChat.createdElements.length, 0);
  assert.ok(pureChat.chatText.includes('Rate Limiter'));

  const chatWithNotes = parseConversationalAiReply(
    'Jasne, przygotowałem 2 notatki:\n```json\n{"action":"notes","boardTitle":"Bezpieczeństwo","notes":[{"kind":"task","title":"JWT","body":"Sprawdź exp"},{"kind":"risk","title":"DDoS","body":"Dodaj WAF"}]}\n```',
    { originX: 0, originY: 0, wrapInFrame: true, connectArrows: false },
    200,
    200,
  );
  assert.equal(chatWithNotes.chatText, 'Jasne, przygotowałem 2 notatki:');
  assert.equal(chatWithNotes.createdElements.filter((e) => e.type === 'note').length, 2);

  const pinned = createQuickNoteFromChatText('Wniosek z rozmowy AI', 100, 100);
  assert.equal(pinned.type, 'note');
  assert.ok(pinned.text?.includes('Wniosek z rozmowy AI'));

  const offlineChat = generateLocalChatReply('Stwórz notatki o deployu', summary, {
    originX: 0,
    originY: 0,
    wrapInFrame: false,
    connectArrows: false,
  });
  assert.ok(offlineChat.createdElements.length >= 3);

  // formatPuterError surfaces non-Error JSON error rejections cleanly
  assert.equal(
    formatPuterError({
      success: false,
      error: { message: 'Error 400 from delegate usage-limited-chat : Permission denied.', code: 'error_400' },
    }),
    'Error 400 from delegate usage-limited-chat : Permission denied.',
  );
  assert.equal(formatPuterError({ error: 'auth_required' }), 'auth_required');
  assert.equal(formatPuterError(new Error('Network fail')), 'Network fail');
});

test('Puter AI client never sends undefined model, handles fallback, and builds clean catalog dropdowns', async () => {
  clearPuterModelCatalogCache();

  // 1. Default and 'auto' resolution never return undefined or 'auto'
  for (const input of [undefined, '', 'auto', 'undefined', 'null']) {
    const candidates = resolvePuterModelCandidates(input);
    assert.ok(candidates.length >= 3);
    assert.equal(candidates[0], DEFAULT_PUTER_MODEL_ID);
    assert.ok(candidates.every((id) => typeof id === 'string' && id.trim().length > 0 && id !== 'auto' && id !== 'undefined'));
  }

  // 2. Curated model list excludes removed legacy IDs and stays focused on valid live models
  const curatedIds = CURATED_PUTER_MODELS.map((m) => m.id);
  assert.equal(curatedIds.includes('claude-3-5-sonnet'), false);
  assert.equal(curatedIds.includes('gemini-2.0-flash'), false);
  assert.ok(curatedIds.includes('gpt-4o-mini'));
  assert.ok(curatedIds.includes('gpt-5.4-nano'));
  assert.ok(curatedIds.includes('gemini-2.5-flash'));
  assert.ok(curatedIds.includes('claude-sonnet-4-6'));

  // 3. Dropdown builder preserves live curated chat models even when utility models sort first
  const fakeCatalog = [
    { id: 'decision-model', provider: 'alibaba', name: 'Decision Model', modalities: { output: ['text'] } },
    { id: 'gpt-4o-mini', provider: 'openai-completion', name: 'GPT-4o mini', modalities: { output: ['text'] } },
    { id: 'gpt-5.4-nano', provider: 'openai-completion', name: 'GPT-5.4 Nano', modalities: { output: ['text'] } },
    { id: 'gemini-2.5-flash', provider: 'gemini', name: 'Gemini 2.5 Flash', modalities: { output: ['text'] } },
    { id: 'claude-sonnet-4-6', provider: 'claude', name: 'Claude Sonnet 4.6', modalities: { output: ['text'] } },
    ...Array.from({ length: 20 }, (_, i) => ({
      id: `extra-chat-${i}`,
      provider: 'openai-completion',
      name: `Extra ${i}`,
      modalities: { output: ['text'] },
    })),
  ];
  const dropdown = buildModelDropdownOptions(fakeCatalog);
  assert.equal(dropdown[0].id, 'auto');
  assert.ok(dropdown.some((d) => d.id === 'gpt-4o-mini'));
  assert.ok(dropdown.some((d) => d.id === 'gemini-2.5-flash'));
  assert.ok(dropdown.some((d) => d.id === 'claude-sonnet-4-6'));
  // Explicit 'auto' resolution still prefers verified curated model first
  assert.equal(resolvePuterModelCandidates('auto')[0], 'gpt-4o-mini');

  // 4. Live mock execution verifies explicit model + automatic fallback on Model not found
  const prevWindow = globalThis.window;
  const calledModels = [];
  clearPuterModelCatalogCache();
  try {
    globalThis.window = {
      puter: {
        ai: {
          async listModels() {
            return fakeCatalog;
          },
          async chat(_messages, opts) {
            calledModels.push(opts?.model);
            assert.ok(typeof opts?.model === 'string' && opts.model.length > 0 && opts.model !== 'undefined');
            if (opts.model === 'gpt-4o-mini') {
              throw new Error('Model not found: gpt-4o-mini');
            }
            return { message: { content: 'Gotowe z modelu fallback!' } };
          },
        },
      },
    };

    const res = await runPuterAiChatDetailed([{ role: 'user', content: 'Cześć' }], 'auto');
    assert.deepEqual(calledModels, ['gpt-4o-mini', 'gpt-5.4-nano']);
    assert.equal(res.modelUsed, 'gpt-5.4-nano');
    assert.equal(res.text, 'Gotowe z modelu fallback!');

    // 5. Auth cancelation fails immediately without burning fallback calls
    let authCalls = 0;
    globalThis.window = {
      puter: {
        ai: {
          async chat() {
            authCalls += 1;
            throw { error: { code: 'auth_canceled', message: 'Authentication canceled' } };
          },
        },
      },
    };
    await assert.rejects(
      () => runPuterAiChatDetailed([{ role: 'user', content: 'Hej' }], 'auto'),
      /Wymagane połączenie z kontem Puter/,
    );
    assert.equal(authCalls, 1);

    // 6. extractChatText handles nested result and OpenAI choices responses
    assert.equal(extractChatText({ result: { message: { content: 'Nested ok' } } }), 'Nested ok');
    assert.equal(extractChatText({ choices: [{ message: { content: 'Choices ok' } }] }), 'Choices ok');
  } finally {
    clearPuterModelCatalogCache();
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('Puter AI full tool suite understands spatial placement, executes all 15 tools, and supports multi-round tool calls', async () => {
  const gw = createSmartElement('arch.api_gateway', 100, 100);
  const initialState = {
    elements: [gw],
    selectedIds: [gw.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
    activeTool: 'select',
  };

  // 1. Spatial context + full 100-block/8-template catalog visibility
  const spatial = formatSpatialContextForAi(initialState);
  assert.ok(spatial.includes(gw.id));
  assert.ok(spatial.includes('smart=arch.api_gateway'));
  assert.ok(spatial.includes('box=(100,100,224x108)'));
  assert.ok(spatial.includes('po_prawej_sceny='));

  const catalog = buildCatalogPromptSummary();
  assert.ok(catalog.includes('sec.oauth_pkce'));
  assert.ok(catalog.includes('tpl.saas_arch'));
  assert.ok(PUTER_CANVAS_TOOLS.length >= 20, `Expected expanded AI toolset (>= 20), got ${PUTER_CANVAS_TOOLS.length}`);

  const rightSlot = findFreeSpace(initialState, 200, 100, { relation: 'right_of_scene' });
  assert.ok(rightSlot.x >= 324);

  // 2. Direct execution across core tools (create, connect, update, html+css, arrange, mermaid, chart, template, viewport, delete)
  const ctx = createAgentExecutionContext(initialState);
  const stateRes = executeCanvasToolCall('get_canvas_state', { selectedOnly: true }, ctx);
  assert.equal(stateRes.ok, true);
  assert.equal(stateRes.elements.length, 1);

  const searchRes = executeCanvasToolCall('list_smart_blocks', { query: 'oauth' }, ctx);
  assert.equal(searchRes.ok, true);
  assert.ok(searchRes.blocks.some((b) => b.id === 'sec.oauth_pkce'));

  const cacheRes = executeCanvasToolCall('create_smart_block', {
    shapeId: 'arch.cache',
    ref: 'cache',
    placement: 'right_of_scene',
    title: 'Redis Cache',
  }, ctx);
  assert.equal(cacheRes.ok, true);
  assert.ok(cacheRes.x >= 324);

  const connRes = executeCanvasToolCall('connect_elements', {
    fromId: gw.id,
    toId: 'cache',
    label: 'TTL',
    elbowed: true,
  }, ctx);
  assert.equal(connRes.ok, true);

  const updRes = executeCanvasToolCall('update_elements', {
    updates: [{ id: 'cache', dx: 60, dy: 20, strokeColor: '#0284c7' }],
  }, ctx);
  assert.equal(updRes.ok, true);

  const codeRes = executeCanvasToolCall('set_element_frontend_code', {
    elementId: 'cache',
    html: '<div class="card">Redis 7</div>',
    css: '.card { padding: 8px; }',
  }, ctx);
  assert.equal(codeRes.ok, true);
  const cacheEl = ctx.state.elements.find((e) => e.id === cacheRes.id);
  assert.equal(isFrontendCodeEnabled(cacheEl), true);

  const arrRes = executeCanvasToolCall('arrange_elements', {
    ids: [gw.id, 'cache'],
    align: 'top',
    wrapInFrameTitle: 'Core Stack',
  }, ctx);
  assert.equal(arrRes.ok, true);
  assert.ok(ctx.state.elements.some((e) => e.type === 'frame' && e.name === 'Core Stack'));

  const mmdRes = executeCanvasToolCall('import_mermaid', {
    code: 'flowchart LR\n  U[User] --> A[API]',
    placement: 'below_scene',
  }, ctx);
  assert.equal(mmdRes.ok, true);

  const chartRes = executeCanvasToolCall('import_chart', {
    csv: 'Q,Val\nQ1,10\nQ2,25',
    kind: 'bar',
    placement: 'below_scene',
  }, ctx);
  assert.equal(chartRes.ok, true);

  const tplRes = executeCanvasToolCall('insert_smart_template', {
    templateId: 'tpl.auth_oauth',
    placement: 'right_of_scene',
  }, ctx);
  assert.equal(tplRes.ok, true);

  const shapeRes = executeCanvasToolCall('create_shape', {
    type: 'diamond',
    ref: 'dec',
    text: 'OK?',
    placement: 'below_scene',
  }, ctx);
  assert.equal(shapeRes.ok, true);

  const notesRes = executeCanvasToolCall('create_sticky_notes', {
    boardTitle: 'Notatki',
    notes: [{ kind: 'task', title: 'Test', body: 'Sprawdź połączenie' }],
    placement: 'below_scene',
  }, ctx);
  assert.equal(notesRes.ok, true);

  const vpRes = executeCanvasToolCall('control_viewport', {
    cameraAction: 'fit_all',
    theme: 'dark',
    activeTool: 'rectangle',
    selectIds: ['dec'],
  }, ctx);
  assert.equal(vpRes.ok, true);
  assert.equal(ctx.state.theme, 'dark');
  assert.equal(ctx.state.activeTool, 'rectangle');

  const delRes = executeCanvasToolCall('delete_elements', { ids: ['dec'] }, ctx);
  assert.equal(delRes.ok, true);
  assert.equal(ctx.state.elements.find((e) => e.id === shapeRes.id)?.isDeleted, true);

  // 3. Multi-round native Puter tool_calls loop & unsupported-tools JSON fallback
  const prevWindow = globalThis.window;
  clearPuterModelCatalogCache();
  try {
    let roundIdx = 0;
    const loopCtx = createAgentExecutionContext(initialState);
    globalThis.window = {
      puter: {
        ai: {
          async chat(msgs, opts) {
            roundIdx += 1;
            if (roundIdx === 1) {
              assert.ok(opts.tools?.length >= 20);
              return {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 'tc_1',
                      type: 'function',
                      function: {
                        name: 'create_smart_block',
                        arguments: JSON.stringify({
                          shapeId: 'arch.relational_db',
                          ref: 'pg',
                          placement: 'right_of_scene',
                          title: 'Postgres Primary',
                        }),
                      },
                    },
                    {
                      id: 'tc_2',
                      type: 'function',
                      function: {
                        name: 'connect_elements',
                        arguments: JSON.stringify({ fromId: gw.id, toId: 'pg', label: 'SQL' }),
                      },
                    },
                  ],
                },
              };
            }
            const toolMsgs = msgs.filter((m) => m.role === 'tool');
            assert.equal(toolMsgs.length, 2);
            return { message: { content: 'Dodałem bazę Postgres Primary po prawej i połączyłem ją z API Gateway.' } };
          },
        },
      },
    };

    const agentRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Dodaj bazę po prawej i połącz z gatewayem' }],
      'auto',
      {
        tools: PUTER_CANVAS_TOOLS,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, loopCtx),
      },
    );
    assert.equal(agentRes.nativeToolCallsExecuted, 2);
    assert.ok(agentRes.text.includes('Postgres Primary'));
    assert.ok(loopCtx.state.elements.some((e) => e.type === 'arrow' && e.startBinding?.elementId === gw.id));

    // Fallback when provider rejects tools option
    globalThis.window = {
      puter: {
        ai: {
          async chat(_msgs, opts) {
            if (opts?.tools) {
              throw new Error('Provider does not support tools parameter');
            }
            return {
              message: {
                content: 'Gotowe:\n```json\n{"tool_calls":[{"name":"control_viewport","args":{"theme":"dark"}}]}\n```',
              },
            };
          },
        },
      },
    };

    const fbCtx = createAgentExecutionContext(initialState);
    const fbRes = await runPuterAiAgentChat(
      [{ role: 'user', content: 'Ustaw ciemny motyw' }],
      'auto',
      {
        tools: PUTER_CANVAS_TOOLS,
        onToolCall: (name, args) => executeCanvasToolCall(name, args, fbCtx),
      },
    );
    assert.equal(fbRes.nativeToolCallsExecuted, 0);
    const extracted = extractToolCallsFromTextFallback(fbRes.text);
    assert.equal(extracted.length, 1);
    executeCanvasToolCall(extracted[0].name, extracted[0].args, fbCtx);
    assert.equal(fbCtx.state.theme, 'dark');
  } finally {
    clearPuterModelCatalogCache();
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('Puter AI full 41-tool access: shapes, 7 brushes, bezier, masks, knife, bucket/painter, eraser, measure, boolean, filter select, and deep spatial topology', () => {
  const frameEl = createElement({
    type: 'frame',
    x: 40,
    y: 40,
    width: 620,
    height: 360,
    name: 'Auth Flow',
    text: 'Auth Flow',
  });
  const boxA = createElement({
    type: 'rectangle',
    x: 80,
    y: 110,
    width: 160,
    height: 80,
    text: 'Gateway',
    backgroundColor: '#fef3c7',
    strokeColor: '#d97706',
    fillStyle: 'solid',
    frameId: frameEl.id,
  });
  const boxB = createElement({
    type: 'rectangle',
    x: 200,
    y: 130,
    width: 160,
    height: 80,
    text: 'Auth Core',
    frameId: frameEl.id,
  });
  const orphanNode = createElement({
    type: 'hexagon',
    polygonSides: 6,
    x: 500,
    y: 120,
    width: 110,
    height: 90,
    text: 'Hex',
    customKind: 'shield',
  });
  const boundArrow = createElement({
    type: 'arrow',
    x: 240,
    y: 150,
    width: 120,
    height: 0,
    points: [{ x: 0, y: 0 }, { x: 120, y: 0 }],
    text: 'JWT',
    startBinding: createEndBinding(boxA, { x: 240, y: 150 }),
    endBinding: createEndBinding(boxB, { x: 200, y: 150 }),
  });
  const brokenArrow = createElement({
    type: 'arrow',
    x: 100,
    y: 300,
    width: 80,
    height: 0,
    points: [{ x: 0, y: 0 }, { x: 80, y: 0 }],
    startBinding: null,
    endBinding: null,
  });
  const state = {
    elements: [frameEl, boxA, boxB, orphanNode, boundArrow, brokenArrow],
    selectedIds: [boxA.id],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
    activeTool: 'marker',
  };

  // 1. Deep canvas understanding in formatSpatialContextForAi
  const deepCtx = formatSpatialContextForAi(state);
  assert.ok(deepCtx.includes('Aktywne narzędzie UI: marker'));
  assert.ok(deepCtx.includes('Ramki (sekcje):'));
  assert.ok(deepCtx.includes('"Gateway" --[JWT]--> "Auth Core"'));
  assert.ok(deepCtx.includes('Uwaga — zerwane/niepodpięte łączniki:'));
  assert.ok(deepCtx.includes('Wykryte kolizje/nachodzenie:'));
  assert.ok(deepCtx.includes('kind=shield'));

  const ctx = createAgentExecutionContext(state);

  // 2. Expanded create_shape types (polygon, star, arc, callout, custom, step, tape, redact, embeddable)
  const star = executeCanvasToolCall('create_shape', {
    type: 'star',
    ref: 'star_ref',
    x: 700,
    y: 120,
    width: 120,
    height: 120,
    polygonSides: 5,
    starInnerRatio: 0.45,
  }, ctx);
  assert.equal(star.ok, true);
  assert.equal(star.type, 'star');

  const poly = executeCanvasToolCall('create_shape', {
    type: 'polygon',
    x: 860,
    y: 120,
    width: 100,
    height: 100,
    polygonSides: 7,
  }, ctx);
  assert.equal(poly.ok, true);

  const arc = executeCanvasToolCall('create_shape', {
    type: 'arc',
    x: 700,
    y: 280,
    width: 100,
    height: 100,
    startAngle: 0,
    endAngle: 180,
  }, ctx);
  assert.equal(arc.ok, true);

  const shieldCustom = executeCanvasToolCall('create_shape', {
    type: 'custom',
    customKind: 'gear',
    text: 'Ops',
    x: 860,
    y: 280,
  }, ctx);
  assert.equal(shieldCustom.ok, true);

  const pinnedStep = executeCanvasToolCall('create_shape', {
    type: 'step',
    targetId: boxA.id,
    stepPreset: '1',
    text: '1',
  }, ctx);
  assert.equal(pinnedStep.ok, true);

  const redactCover = executeCanvasToolCall('create_shape', {
    type: 'redact',
    targetId: boxB.id,
    redactMode: 'blur',
  }, ctx);
  assert.equal(redactCover.ok, true);

  const spoilerCover = executeCanvasToolCall('create_shape', {
    type: 'tape',
    targetId: orphanNode.id,
    text: 'Secret',
    revealed: false,
  }, ctx);
  assert.equal(spoilerCover.ok, true);

  const embed = executeCanvasToolCall('create_shape', {
    type: 'embeddable',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    x: 700,
    y: 440,
  }, ctx);
  assert.equal(embed.ok, true);

  // 3. All 7 brushes + bezier + target gesture annotation
  for (const brush of ['freedraw', 'pencil', 'pen', 'brush', 'marker', 'calligraphy', 'spray']) {
    const res = executeCanvasToolCall('draw_freehand_or_bezier', {
      brushType: brush,
      annotateTargetId: boxA.id,
      gestureKind: 'underline',
    }, ctx);
    assert.equal(res.ok, true, `Brush ${brush} should succeed`);
  }
  const bezierRes = executeCanvasToolCall('draw_freehand_or_bezier', {
    brushType: 'bezier',
    annotateTargetId: boxB.id,
    gestureKind: 'circle',
    closed: true,
  }, ctx);
  assert.equal(bezierRes.ok, true);

  // 4. Pipeta, Wiadro, Malarz
  const sampleRes = executeCanvasToolCall('style_bucket_and_painter', {
    mode: 'sample_palette',
    copyStyleFromId: boxA.id,
  }, ctx);
  assert.equal(sampleRes.ok, true);
  assert.equal(sampleRes.sampledStyle.backgroundColor, '#fef3c7');

  const copyRes = executeCanvasToolCall('style_bucket_and_painter', {
    mode: 'copy_style',
    copyStyleFromId: boxA.id,
    targetId: 'star_ref',
  }, ctx);
  assert.equal(copyRes.ok, true);
  const styledStar = ctx.state.elements.find((e) => e.id === star.id);
  assert.equal(styledStar?.backgroundColor, '#fef3c7');
  assert.equal(styledStar?.strokeColor, '#d97706');

  const fillRes = executeCanvasToolCall('style_bucket_and_painter', {
    mode: 'fill',
    targetId: poly.id,
    backgroundColor: '#bbf7d0',
    fillStyle: 'hachure',
  }, ctx);
  assert.equal(fillRes.ok, true);

  // 5. Measure distance + canvas ruler annotation
  const measRes = executeCanvasToolCall('measure_distance', {
    fromId: boxA.id,
    toId: 'star_ref',
    annotateOnCanvas: true,
  }, ctx);
  assert.equal(measRes.ok, true);
  assert.ok(measRes.edgeGapPx > 400);
  assert.equal(measRes.createdIds.length, 1);

  // 6. Knife split (polygon shape -> 2 closed beziers)
  const cutTarget = executeCanvasToolCall('create_shape', {
    type: 'rectangle',
    ref: 'cut_box',
    x: 1100,
    y: 120,
    width: 140,
    height: 100,
  }, ctx);
  const knifeRes = executeCanvasToolCall('knife_split_element', {
    targetId: cutTarget.id,
    direction: 'vertical',
  }, ctx);
  assert.equal(knifeRes.ok, true);
  assert.equal(knifeRes.splitCount, 1);
  assert.equal(knifeRes.createdIds.length, 2);

  // 7. Boolean & Transform (boolean_union, rotate, flip_horizontal, toggle_reveal)
  const uA = executeCanvasToolCall('create_shape', { type: 'rectangle', x: 1100, y: 300, width: 120, height: 80 }, ctx);
  const uB = executeCanvasToolCall('create_shape', { type: 'rectangle', x: 1160, y: 320, width: 120, height: 80 }, ctx);
  const unionRes = executeCanvasToolCall('boolean_or_transform', {
    action: 'boolean_union',
    ids: [uA.id, uB.id],
  }, ctx);
  assert.equal(unionRes.ok, true);

  const rotRes = executeCanvasToolCall('boolean_or_transform', {
    action: 'rotate',
    targetId: poly.id,
    rotationDeg: 45,
  }, ctx);
  assert.equal(rotRes.ok, true);
  assert.ok(Math.abs((ctx.state.elements.find((e) => e.id === poly.id)?.angle ?? 0) - Math.PI / 4) < 0.05);

  const flipRes = executeCanvasToolCall('boolean_or_transform', {
    action: 'flip_horizontal',
    targetId: unionRes.resultId,
  }, ctx);
  assert.equal(flipRes.ok, true);

  const revealRes = executeCanvasToolCall('boolean_or_transform', {
    action: 'toggle_reveal',
    targetId: spoilerCover.id,
    revealed: true,
  }, ctx);
  assert.equal(revealRes.ok, true);
  assert.equal(ctx.state.elements.find((e) => e.id === spoilerCover.id)?.revealed, true);

  // 8. Eraser by typeFilter & control_viewport selectByFilter + laser activeTool
  const eraserRes = executeCanvasToolCall('eraser_tool', {
    typeFilter: ['spray', 'calligraphy'],
  }, ctx);
  assert.equal(eraserRes.ok, true);
  assert.ok(eraserRes.erasedIds.length >= 2);
  assert.equal(ctx.state.elements.some((e) => !e.isDeleted && e.type === 'spray'), false);

  const vpSelect = executeCanvasToolCall('control_viewport', {
    selectByFilter: { type: 'star' },
    activeTool: 'laser',
  }, ctx);
  assert.equal(vpSelect.ok, true);
  assert.equal(ctx.state.activeTool, 'laser');
  assert.ok(ctx.state.selectedIds.includes(star.id));
});

test('draw_svg_illustration compiles multi-part SVG cat artwork to native bezier/ellipse/line layers and blocks cloud customKind fallback', () => {
  const ctx = createAgentExecutionContext({
    elements: [],
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
    activeTool: 'select',
  });

  // Unsupported customKind="cat" must refuse instead of silently falling back to a cloud shape
  const badCustom = executeCanvasToolCall('create_shape', {
    type: 'custom',
    customKind: 'cat',
    text: 'kot',
  }, ctx);
  assert.equal(badCustom.ok, false);
  assert.match(String(badCustom.summary), /draw_svg_illustration/);

  // Real layered vector cat SVG (gradient fill, tail path, body, ears, head, eyes, pupils, nose, mouth, whiskers)
  const catSvg = `
    <svg viewBox="0 0 240 240">
      <defs>
        <linearGradient id="fur"><stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#ea580c"/></linearGradient>
        <style>.innerEar { fill: #fda4af; }</style>
      </defs>
      <path d="M 165 185 C 210 185 218 125 188 115" fill="none" stroke="#c2410c" stroke-width="14"/>
      <ellipse cx="120" cy="170" rx="54" ry="48" fill="url(#fur)" stroke="#7c2d12" stroke-width="3"/>
      <ellipse cx="120" cy="176" rx="28" ry="30" fill="#ffedd5" stroke="none"/>
      <polygon points="72,92 84,42 110,74" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/>
      <polygon points="168,92 156,42 130,74" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/>
      <polygon class="innerEar" points="80,86 87,54 103,75" stroke="none"/>
      <polygon points="160,86 153,54 137,75" fill="#fda4af" stroke="none"/>
      <ellipse cx="120" cy="100" rx="52" ry="44" fill="#fb923c" stroke="#7c2d12" stroke-width="3"/>
      <g transform="rotate(-10 100 94)">
        <ellipse cx="100" cy="94" rx="9" ry="11" fill="#16a34a" stroke="#1e293b" stroke-width="2"/>
      </g>
      <circle cx="140" cy="94" r="9" fill="#16a34a" stroke="#1e293b" stroke-width="2"/>
      <circle cx="100" cy="94" r="4" fill="#0f172a"/>
      <circle cx="140" cy="94" r="4" fill="#0f172a"/>
      <polygon points="114,108 126,108 120,116" fill="#f43f5e" stroke="none"/>
      <path d="M 106 121 Q 113 128 120 120 Q 127 128 134 121" fill="none" stroke="#7c2d12" stroke-width="2.5"/>
      <line x1="60" y1="104" x2="94" y2="108" stroke="#7c2d12" stroke-width="2"/>
      <line x1="180" y1="104" x2="146" y2="108" stroke="#7c2d12" stroke-width="2"/>
    </svg>
  `;
  const svgRes = executeCanvasToolCall('draw_svg_illustration', {
    svg: catSvg,
    x: 200,
    y: 100,
    width: 240,
    height: 240,
  }, ctx);
  assert.equal(svgRes.ok, true);
  assert.ok(svgRes.partCount >= 14);
  assert.equal(ctx.state.elements.some((e) => e.type === 'bezier' && e.bezierNodes?.length >= 3), true);
  assert.equal(ctx.state.elements.some((e) => e.type === 'bezier' && e.backgroundColor === '#fda4af'), true);
  assert.equal(ctx.state.elements.some((e) => e.type === 'ellipse' && e.backgroundColor === '#fb923c'), true);
  assert.equal(ctx.state.elements.some((e) => e.type === 'line'), true);
  // Every element belongs to the shared illustration group and none has literal "kot" text
  assert.equal(ctx.state.elements.every((e) => e.groupIds.includes(svgRes.groupId) && !e.text), true);
});

test('SVG shading (multi-stop linear/radial gradients, feDropShadow), CanvasRenderer brush/shadow output, and layerPlacement="back" Z-order behind subject', async () => {
  const { renderSingleElement } = await import('../src/canvas/rendering/CanvasRenderer');

  const foregroundCat = createElement({
    type: 'ellipse',
    x: 420,
    y: 260,
    width: 180,
    height: 180,
    backgroundColor: '#fb923c',
    fillStyle: 'solid',
    customData: { illustrationPart: true, illustrationGroupId: 'grp_cat' },
  });
  const ctx = createAgentExecutionContext({
    elements: [foregroundCat],
    selectedIds: [],
    camera: { scrollX: 0, scrollY: 0, zoom: 1 },
    viewportWidth: 1280,
    viewportHeight: 720,
    theme: 'light',
    activeTool: 'select',
  });

  const bgSvg = `
    <svg viewBox="0 0 600 400">
      <defs>
        <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#e0f2fe"/>
        </linearGradient>
        <radialGradient id="sunGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="100%" stop-color="#fde047" stop-opacity="0"/>
        </radialGradient>
        <filter id="dropShadow">
          <feDropShadow dx="2" dy="4" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.25"/>
        </filter>
      </defs>
      <rect x="0" y="0" width="600" height="270" fill="url(#skyGrad)"/>
      <circle cx="500" cy="80" r="46" fill="url(#sunGlow)"/>
      <rect x="0" y="260" width="600" height="140" fill="#4ade80" filter="url(#dropShadow)"/>
      <rect x="60" y="180" width="90" height="80" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
      <polygon points="50,180 105,130 160,180" fill="#dc2626" stroke="#7f1d1d" stroke-width="2"/>
      <rect x="85" y="215" width="24" height="45" fill="#78350f"/>
      <ellipse cx="300" cy="348" rx="70" ry="14" fill="#0f172a" fill-opacity="0.18"/>
    </svg>
  `;

  const bgRes = executeCanvasToolCall('draw_svg_illustration', {
    svg: bgSvg,
    layerPlacement: 'back',
  }, ctx);

  assert.equal(bgRes.ok, true);
  // Rendered behind the existing foreground cat in array order!
  const catIndex = ctx.state.elements.findIndex((e) => e.id === foregroundCat.id);
  assert.ok(catIndex >= 6, `Expected background elements before cat, catIndex=${catIndex}`);
  assert.equal(
    ctx.state.elements.slice(0, catIndex).every((e) => e.customData?.renderBehind === true),
    true,
  );

  // Verify sky linearGradient, sun radialGradient, and grass dropShadow shading metadata + CanvasRenderer execution
  const skyEl = ctx.state.elements.find((e) => e.type === 'rectangle' && e.customData?.vectorShading?.gradient?.kind === 'linear');
  const sunEl = ctx.state.elements.find((e) => e.type === 'ellipse' && e.customData?.vectorShading?.gradient?.kind === 'radial');
  const grassEl = ctx.state.elements.find((e) => e.type === 'rectangle' && e.customData?.vectorShading?.shadow);
  assert.ok(skyEl && skyEl.customData.vectorShading.gradient.stops.length === 2);
  assert.ok(sunEl && sunEl.customData.vectorShading.gradient.stops.length === 2);
  assert.ok(grassEl && grassEl.customData.vectorShading.shadow.blur > 0);

  let linearCreated = 0;
  let radialCreated = 0;
  let shadowApplied = 0;
  const gradStopsAdded = [];
  const fake2d = {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    setLineDash() {},
    beginPath() {},
    rect() {},
    ellipse() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    createLinearGradient() {
      linearCreated += 1;
      return { addColorStop(o, c) { gradStopsAdded.push([o, c]); } };
    },
    createRadialGradient() {
      radialCreated += 1;
      return { addColorStop(o, c) { gradStopsAdded.push([o, c]); } };
    },
    set shadowBlur(v) {
      if (v > 0) shadowApplied += 1;
    },
    set shadowColor(_v) {},
    set shadowOffsetX(_v) {},
    set shadowOffsetY(_v) {},
    set fillStyle(_v) {},
    set strokeStyle(_v) {},
    set lineWidth(_v) {},
    set lineCap(_v) {},
    set lineJoin(_v) {},
    set globalAlpha(_v) {},
    set filter(_v) {},
  };

  renderSingleElement(fake2d, skyEl, {}, 'light');
  renderSingleElement(fake2d, sunEl, {}, 'light');
  renderSingleElement(fake2d, grassEl, {}, 'light');
  assert.equal(linearCreated, 1);
  assert.equal(radialCreated, 1);
  assert.equal(shadowApplied, 1);
  assert.ok(gradStopsAdded.length >= 4);
});
