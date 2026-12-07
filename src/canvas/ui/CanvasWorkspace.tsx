import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { tokenStorage } from '../../services/authService';
import {
  canvasService,
  type CanvasDocument,
} from '../../services/canvasService';
import { isLocalBoardId, localBoardsService } from '../../services/localBoardsService';
import { CollaborationEngine, type CollabPingNotification } from '../collaboration/CollaborationEngine';
import { parseShareLinkFromLocation } from '../collaboration/ShareLinkManager';
import type { WorkspaceObjectKind } from '../../core/objects/WorkspaceObjects';
import {
  buildProjectChildElements,
  parseWorkspaceUri,
} from '../workspace/WorkspaceCanvasBridge';
import {
  autoLayoutElements,
  type AutoLayoutDirection,
} from '../connectors/AutoLayoutEngine';
import {
  applyFrameAutoLayout,
  createComponentMaster,
  detachComponentInstance,
  generateElementCssSnippet,
  generateElementSvgSnippet,
  instantiateComponent,
  syncComponentInstances,
} from '../editing/FigmaDesignEngine';
import { bumpElementVersion, generateElementId } from '../elements/BaseElement';
import { createFrameElement } from '../elements/FrameElement';
import { commitDeliveryResultToEngine } from '../ai/pipeline/commitDelivery';
import type {
  FinalDeliveryResult,
  PipelineAdaptiveMode,
  PipelineProgressEvent,
  VisibleCanvasStateInput,
} from '../ai/pipeline/types';
import {
  autoHealCanvasScene,
  spawnMindmapBranch,
} from '../tools/AdvancedCanvasTools';
import { AiAgentProgressPill } from './AiAgentProgressPill';
import { CanvasMinimapWidget } from './CanvasMinimapWidget';
import { PresentationModeOverlay } from './PresentationModeOverlay';
import { ViewportRulersOverlay } from './ViewportRulersAndStatusBar';
import { ShortcutsAndHelpDrawer } from './ShortcutsAndHelpDrawer';

const AiPipelineInspectorModal = lazy(() =>
  import('./AiPipelineInspectorModal').then((m) => ({ default: m.AiPipelineInspectorModal })),
);
const DiagramHealthPanel = lazy(() =>
  import('./DiagramHealthPanel').then((m) => ({ default: m.DiagramHealthPanel })),
);
const QuickBuildersModal = lazy(() =>
  import('./QuickBuildersModal').then((m) => ({ default: m.QuickBuildersModal })),
);
const BatchMacrosDrawer = lazy(() =>
  import('./BatchMacrosDrawer').then((m) => ({ default: m.BatchMacrosDrawer })),
);
const CommentThreadsDrawer = lazy(() =>
  import('./CommentThreadsDrawer').then((m) => ({ default: m.CommentThreadsDrawer })),
);
const GraphInspectorDrawer = lazy(() =>
  import('./GraphInspectorDrawer').then((m) => ({ default: m.GraphInspectorDrawer })),
);
const StencilGalleryDrawer = lazy(() =>
  import('./StencilGalleryDrawer').then((m) => ({ default: m.StencilGalleryDrawer })),
);
import type { CanvasCommentThread } from '../collaboration/HistoryAndCommentEngine';
import { CameraBookmarkRegistry } from '../viewport/CameraNavigationEngine';
import type { ChartKind } from '../connectors/ChartImporter';
import {
  createNextFlowchartNode,
  type FlowchartDirection,
} from '../connectors/FlowchartController';
import { CanvasEngine } from '../core/CanvasEngine';
import { sanitizeAndRepairLoadedScene } from '../core/SceneValidationAndRepair';
import type {
  AppStateData,
  BaseElement,
  BoundingBox,
  Collaborator,
  EditorMode,
  EyedropperPreview,
  GridStyle,
  LibraryItem,
  MeasureReadout,
  Point,
  RedlineMeasureOverlay,
  SceneData,
  StyleDefaults,
  ToolContext,
  ToolId,
} from '../core/types';
import { ActionRegistry } from '../editing/ActionRegistry';
import { alignSelectedElements } from '../editing/AlignmentEngine';
import { ClipboardManager } from '../editing/ClipboardManager';
import { distributeSelectedElements } from '../editing/DistributionEngine';
import { duplicateSelectedElements } from '../editing/DuplicateManager';
import { applyImageCrop, resetImageCrop } from '../editing/ImageCropEditor';
import { resolveShortcutAction } from '../editing/KeyboardShortcuts';
import type { SnapGuide } from '../editing/SnappingEngine';
import { StyleManager } from '../editing/StyleManager';
import { updateTextContent } from '../editing/TextEditor';
import { createEmbeddableElement } from '../elements/EmbeddableElement';
import {
  booleanCombineElements,
  convertElementToBezier,
  morphShapeElement,
} from '../geometry/BooleanOps';
import { getGroupBounds } from '../geometry/Bounds';
import { findTopElementAt } from '../geometry/HitTest';
import { readImageFileAsAsset } from '../persistence/BinaryAssetStore';
import { AutosaveManager } from '../persistence/AutosaveManager';
import type { ImageExportOptions } from '../persistence/ImageExportEngine';
import { LibraryManager } from '../persistence/LibraryManager';
import { OfflineManager } from '../persistence/OfflineManager';
import type { LaserPoint } from '../rendering/OverlayRenderer';
import { flipSelectedElements } from '../selection/FlipController';
import { groupElements, ungroupElements } from '../selection/GroupManager';
import { toggleElementsLock } from '../selection/LockManager';
import { SelectionManager } from '../selection/SelectionManager';
import { moveElementsWithRelations } from '../selection/MoveController';
import { reorderElements, type ZOrderAction } from '../selection/ZOrderManager';
import { EraserTool } from '../tools/EraserTool';
import {
  BezierTool,
  EmbeddableTool,
  EyedropperTool,
  FormatPainterTool,
  HandTool,
  KnifeTool,
  LaserTool,
  LassoTool,
  MeasureTool,
  PaintBucketTool,
  ScreenshotTool,
  StickyNoteTool,
  ZoomTool,
} from '../tools/ExtendedTools';
import { FrameTool } from '../tools/FrameTool';
import { FreehandTool } from '../tools/FreehandTool';
import { CropTool, ImageTool } from '../tools/ImageTool';
import { LinearTool } from '../tools/LinearTool';
import { SelectionTool } from '../tools/SelectionTool';
import { ShapeTool } from '../tools/ShapeTool';
import { TextTool } from '../tools/TextTool';
import { ToolRegistry } from '../tools/ToolRegistry';
import {
  applyDesignThemeToElements,
  createSmartElement,
  getAllSmartManifests,
  instantiateSmartTemplate,
  SMART_TEMPLATES,
  subscribeSmartCatalog,
  updateSmartElementProps,
} from '../smart/coreRegistry';
import {
  ensureAllSmartCatalogsLoaded,
  ensureSmartManifestsForElements,
} from '../smart/lazyCatalog';
import type { AiAssistantMode, AiChatTurn } from '../ai/noteGenerator';
import { updateElementFrontendCode } from '../smart/codeBridge';
import { computeFitToContentCamera } from '../viewport/FitToContent';
import {
  computeSlideCamera,
  extractPresentationSlides,
} from '../viewport/PresentationEngine';
import { stepZoom } from '../viewport/ZoomController';
import { CanvasSurface } from './CanvasSurface';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import type { ActiveDialogType } from './EditorDialogs';
import { ALL_TOOL_GROUPS, FloatingToolbar } from './FloatingToolbar';
import { MainMenu } from './MainMenu';
import { PresentationPlayer } from './PresentationPlayer';
import { PropertiesPanel } from './PropertiesPanel';
import { SearchCommandPalette } from './SearchCommandPalette';
import { ToolOptionsHud } from './ToolOptionsHud';
import { ViewportControls } from './ViewportControls';

const EditorDialogs = lazy(() =>
  import('./EditorDialogs').then((m) => ({ default: m.EditorDialogs })),
);
const OutlineLayersPanel = lazy(() =>
  import('./OutlineLayersPanel').then((m) => ({ default: m.OutlineLayersPanel })),
);

import { STUDIO_MODES, type StudioModeId } from '../../workspace/StudioTypes';
import { VirtualProjectManager } from '../../code/VirtualProjectManager';
import { SemanticGraphEngine } from '../../semantic/SemanticGraphEngine';
import { VersionControlEngine } from '../../versioning/VersionControlEngine';
import { CopilotEngine } from '../../intelligence/copilot/CopilotEngine';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { WorkflowEngine } from '../../workflows/WorkflowEngine';
import { PluginSandboxRuntime } from '../../plugins/PluginSdkRuntime';
import type { AutosaveStatus } from '../persistence/AutosaveManager';
import type { RecoveryDraftSummary } from '../persistence/LocalSceneStorage';

const AiNotesDrawer = lazy(() =>
  import('./AiNotesDrawer').then((m) => ({ default: m.AiNotesDrawer })),
);
const CodeEditorDrawer = lazy(() =>
  import('./CodeEditorDrawer').then((m) => ({ default: m.CodeEditorDrawer })),
);
const LibraryPanel = lazy(() =>
  import('./LibraryPanel').then((m) => ({ default: m.LibraryPanel })),
);
const StudioModePanels = lazy(() =>
  import('../../workspace/StudioModePanels').then((m) => ({ default: m.StudioModePanels })),
);

interface CanvasWorkspaceProps {
  initialCanvas: CanvasDocument | null;
  userName: string;
  isGuest?: boolean;
  initialAiPrompt?: string;
  initialAiOffline?: boolean;
  initialAiTier?: PipelineAdaptiveMode;
  onConsumeInitialAiPrompt?: () => void;
  onBackHome: () => void;
  onSaved?: (doc: CanvasDocument) => void;
  onOpenWorkspaceLink?: (link: {
    kind: WorkspaceObjectKind;
    objectId: string;
    filePath?: string;
  }) => void;
}

export function CanvasWorkspace({
  initialCanvas,
  userName,
  isGuest = false,
  initialAiPrompt,
  initialAiOffline = false,
  initialAiTier,
  onConsumeInitialAiPrompt,
  onBackHome,
  onSaved,
  onOpenWorkspaceLink,
}: CanvasWorkspaceProps) {
  const engineRef = useRef<CanvasEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CanvasEngine();
  }
  const engine = engineRef.current;

  const toolRegistryRef = useRef<ToolRegistry | null>(null);
  if (!toolRegistryRef.current) {
    toolRegistryRef.current = new ToolRegistry();
  }
  const toolRegistry = toolRegistryRef.current;

  const actionRegistryRef = useRef(new ActionRegistry());
  const clipboardRef = useRef(new ClipboardManager());
  const styleManagerRef = useRef(new StyleManager());
  const libraryManagerRef = useRef(new LibraryManager());
  const autosaveRef = useRef(new AutosaveManager());
  const offlineRef = useRef(new OfflineManager());
  const collabRef = useRef(new CollaborationEngine());
  const selectionMgrRef = useRef(new SelectionManager());

  const fileOpenInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagePointRef = useRef<Point | null>(null);
  const pendingEmbedPointRef = useRef<Point | null>(null);

  const [canvasId, setCanvasId] = useState<string | null>(
    initialCanvas?.id || null,
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);
  const [sceneState, setSceneState] = useState<SceneData>(() => engine.getScene());
  const [appState, setAppState] = useState<AppStateData>(() => engine.getAppState());
  const [previewElement, setPreviewElement] = useState<BaseElement | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<BoundingBox | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [laserTrail, setLaserTrail] = useState<LaserPoint[]>([]);
  const [lassoPoints, setLassoPoints] = useState<Point[] | null>(null);
  const [knifeLine, setKnifeLine] = useState<[Point, Point] | null>(null);
  const [eraserTrail, setEraserTrail] = useState<Point[] | null>(null);
  const [pendingEraseIds, setPendingEraseIds] = useState<string[]>([]);
  const [smartPortsHint, setSmartPortsHint] = useState<
    Array<{ id: string; point: Point; side: 'top' | 'right' | 'bottom' | 'left'; active?: boolean }> | null
  >(null);
  const [measureOverlay, setMeasureOverlay] = useState<MeasureReadout | null>(null);
  const [redlineOverlay, setRedlineOverlay] = useState<RedlineMeasureOverlay | null>(null);
  const [eyedropperPreview, setEyedropperPreview] = useState<EyedropperPreview | null>(null);
  const pixelSamplerRef = useRef<(worldX: number, worldY: number) => string | null>(() => null);
  const [bindHighlightId, setBindHighlightId] = useState<string | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [codeEditorOpen, setCodeEditorOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(Boolean(initialAiPrompt));
  const [queuedAiPrompt, setQueuedAiPrompt] = useState<string | null>(initialAiPrompt ?? null);
  useEffect(() => {
    if (initialAiPrompt) {
      setAiOpen(true);
      setQueuedAiPrompt(initialAiPrompt);
    }
  }, [initialAiPrompt]);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [presentationActive, setPresentationActive] = useState(false);
  const [presentationSlideIdx, setPresentationSlideIdx] = useState(0);
  const [aiMode, setAiMode] = useState<AiAssistantMode>('topic');
  const [aiMessages, setAiMessages] = useState<AiChatTurn[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() =>
    libraryManagerRef.current.loadItems(),
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeDialog, setActiveDialog] = useState<ActiveDialogType>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [healthOpen, setHealthOpen] = useState(false);
  const [quickBuildersOpen, setQuickBuildersOpen] = useState(false);
  const [minimapVisible, setMinimapVisible] = useState(true);
  const [macrosOpen, setMacrosOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [rulersVisible, setRulersVisible] = useState(false);
  const [smartCatalogVersion, setSmartCatalogVersion] = useState(0);
  const [graphInspectorOpen, setGraphInspectorOpen] = useState(false);
  const [stencilGalleryOpen, setStencilGalleryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [commentThreads, setCommentThreads] = useState<CanvasCommentThread[]>([]);
  const [collabPings, setCollabPings] = useState<CollabPingNotification[]>([]);
  const bookmarkRegistryRef = useRef(new CameraBookmarkRegistry());
  const [bookmarkList, setBookmarkList] = useState(() => bookmarkRegistryRef.current.list());
  const [pipelineProgress, setPipelineProgress] = useState<PipelineProgressEvent | null>(null);
  const [inspectorResult, setInspectorResult] = useState<FinalDeliveryResult | null>(null);
  const pipelineAbortRef = useRef<AbortController | null>(null);

  const [saveStatus, setSaveStatus] = useState<
    'saved' | 'local' | 'saving' | 'dirty' | 'error'
  >(initialCanvas?.id ? 'saved' : 'local');
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>(() =>
    autosaveRef.current.getStatus(),
  );
  const [recoveryDrafts, setRecoveryDrafts] = useState<RecoveryDraftSummary[]>([]);
  const [recoveryModalOpen, setRecoveryModalOpen] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioModeId>('draw');
  const [inlineCopilotOpen, setInlineCopilotOpen] = useState(false);

  const vcsEngineRef = useRef<VersionControlEngine | null>(null);
  if (!vcsEngineRef.current) {
    vcsEngineRef.current = new VersionControlEngine(initialCanvas?.elements, userName);
  }
  const semanticEngineRef = useRef(new SemanticGraphEngine());
  const codeManagerRef = useRef(new VirtualProjectManager(initialCanvas?.elements));
  const copilotEngineRef = useRef(new CopilotEngine());
  const simEngineRef = useRef(new SimulationEngine());
  const workflowEngineRef = useRef(new WorkflowEngine());
  const pluginRuntimeRef = useRef<PluginSandboxRuntime | null>(null);
  if (!pluginRuntimeRef.current) {
    pluginRuntimeRef.current = new PluginSandboxRuntime(engine.unified.permissions, {
      getElements: () => engine.getScene().elements,
      applyElementUpdate: (id, patch, pluginId) =>
        engine.execute({
          type: 'UPDATE_ELEMENT',
          source: 'plugin',
          actorId: pluginId,
          payload: { id, patch },
        }).success,
      addElement: (el, pluginId) =>
        engine.execute({
          type: 'REPLACE_ELEMENTS',
          source: 'plugin',
          actorId: pluginId,
          payload: [...engine.getScene().elements, el],
        }).success,
    });
  }
  const [isOnline, setIsOnline] = useState(() => offlineRef.current.isOnline());
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [collabActive, setCollabActive] = useState(false);

  const draftKey = canvasId ? `canvas_${canvasId}` : 'canvas_unsaved_draft';
  const draftKeyRef = useRef(draftKey);
  draftKeyRef.current = draftKey;
  const initialCanvasRef = useRef(initialCanvas);
  const userNameRef = useRef(userName);
  userNameRef.current = userName;
  const suppressDirtyRef = useRef(false);

  // Initialize scene & register tools once
  useEffect(() => {
    const selectionTool = new SelectionTool();
    selectionTool.onSnapGuides = setSnapGuides;
    selectionTool.onCursorHint = setHoverCursor;
    selectionTool.onBindHighlight = setBindHighlightId;

    const arrowTool = new LinearTool('arrow', 'Arrow', 'A');
    const connectorTool = new LinearTool('connector', 'Smart Connector', 'Shift+A');
    const lineTool = new LinearTool('line', 'Line', 'L');
    arrowTool.onBindHighlight = setBindHighlightId;
    connectorTool.onBindHighlight = setBindHighlightId;
    lineTool.onBindHighlight = setBindHighlightId;

    const context: ToolContext = {
      getScene: () => engine.getScene(),
      getAppState: () => engine.getAppState(),
      getElements: () => engine.getScene().elements,
      setAppState: (patch) => engine.setAppState(patch),
      execute: (cmd) => engine.execute(cmd),
      createElement: (input) => engine.createElement(input),
      updateElement: (id, patch, rec) => engine.updateElement(id, patch, rec),
      deleteElements: (ids) => engine.deleteElements(ids),
      setSelection: (ids) =>
        engine.execute({ type: 'SET_SELECTION', payload: ids }),
      setPreviewElement,
      setMarqueeBox,
      setLassoPoints,
      setKnifeLine,
      setEraserTrail: (pts, pending) => {
        setEraserTrail(pts);
        setPendingEraseIds(pending ?? []);
      },
      setSmartPortsHint,
      setSnapGuidesOverlay: (guides) => setSnapGuides(guides ?? []),
      setMeasureOverlay,
      setRedlineOverlay,
      setEyedropperPreview,
      sampleCanvasPixel: (wx, wy) => pixelSamplerRef.current(wx, wy),
      captureRegionPng: async (box) => {
        const sc = engine.getScene();
        const { exportRegionToPngBlob } = await import('../persistence/ImageExportEngine');
        const blob = await exportRegionToPngBlob(
          sc.elements,
          sc.files,
          box,
          engine.getAppState().theme,
          2,
        );
        if (!blob) return;
        try {
          if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
            await Promise.race([
              navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]),
              new Promise((_, rej) => window.setTimeout(() => rej(new Error('clipboard_timeout')), 500)),
            ]);
            showToast('Skopiowano wycinek PNG do schowka!');
            return;
          }
        } catch {
          // Fallback to download
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `wycinek_${Date.now()}.png`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Pobrano wycinek PNG!');
      },
      notifyStatus: showToast,
      openTextEditor: (id) => engine.setAppState({ editingTextId: id }),
      openImagePicker: (wx, wy) => {
        pendingImagePointRef.current = { x: wx, y: wy };
        imageInputRef.current?.click();
      },
      addLaserPoint: (pt) => {
        setLaserTrail((prev) => [
          ...prev.filter((p) => Date.now() - p.timestamp < 1000),
          { x: pt.x, y: pt.y, timestamp: Date.now() },
        ]);
      },
      requestRender: () => engine.store.notify(),
    };

    const embedTool = new EmbeddableTool();
    embedTool.onRequestEmbedUrl = (wx, wy) => {
      pendingEmbedPointRef.current = { x: wx, y: wy };
      setActiveDialog('embed');
    };

    toolRegistry.setContext(context);
    toolRegistry.registerMany([
      selectionTool,
      new LassoTool(),
      new HandTool(),
      new ZoomTool(),
      new ShapeTool('rectangle', 'Rectangle', 'R'),
      new ShapeTool('diamond', 'Diamond', 'D'),
      new ShapeTool('ellipse', 'Ellipse', 'O'),
      new ShapeTool('triangle', 'Triangle', 'G'),
      new ShapeTool('polygon', 'Polygon', 'Y'),
      new ShapeTool('star', 'Star', 'S'),
      new ShapeTool('arc', 'Arc', 'U'),
      new ShapeTool('callout', 'Callout', 'J'),
      new ShapeTool('custom', 'Custom', 'C'),
      arrowTool,
      connectorTool,
      lineTool,
      new BezierTool(),
      new FreehandTool('freedraw', 'Freedraw', 'P'),
      new FreehandTool('pencil', 'Pencil', '1'),
      new FreehandTool('pen', 'Pen', '2'),
      new FreehandTool('brush', 'Brush', '3'),
      new FreehandTool('marker', 'Marker', '4'),
      new FreehandTool('calligraphy', 'Calligraphy', '5'),
      new FreehandTool('spray', 'Spray', '6'),
      new TextTool(),
      new ImageTool(),
      new CropTool(),
      new EraserTool(),
      new KnifeTool(),
      new FrameTool(),
      new StickyNoteTool(),
      new ShapeTool('step', 'Step Stamp', '8'),
      new ShapeTool('tape', 'Spoiler Tape', '7'),
      new ShapeTool('redact', 'Blur / Redact', '9'),
      new LaserTool(),
      embedTool,
      new EyedropperTool(),
      new FormatPainterTool(),
      new PaintBucketTool(),
      new MeasureTool(),
      new ScreenshotTool(),
    ]);

    let cancelled = false;

    const initial = initialCanvasRef.current;
    const sanitizedInitial = sanitizeAndRepairLoadedScene(
      (initial?.elements ?? []) as unknown as BaseElement[],
    );
    engine.initialize({
      elements: sanitizedInitial.elements,
      files: initial?.files ?? {},
      appState: {
        canvasTitle: initial?.title ?? 'Untitled canvas',
        theme: initial?.boardTheme ?? 'light',
      },
    });
    if (initial?.elements?.length) {
      void ensureSmartManifestsForElements(initial.elements as unknown as BaseElement[]).then((loaded) => {
        if (loaded && !cancelled) engine.store.notify();
      });
    }
    const unsubCatalog = subscribeSmartCatalog(() => {
      if (!cancelled) {
        setSmartCatalogVersion((v) => v + 1);
        engine.store.notify();
      }
    });
    toolRegistry.activate('select');

    let prevSceneRevision = engine.store.scene.getRevision();
    let prevFiles = engine.getScene().files;
    let prevTitle = engine.getAppState().canvasTitle;
    let prevTheme = engine.getAppState().theme;

    const unsub = engine.subscribe((scene, nextAppState) => {
      setSceneState(scene);
      setAppState(nextAppState);
      if (toolRegistry.getActive()?.id !== nextAppState.activeTool) {
        toolRegistry.activate(nextAppState.activeTool);
      }

      const curRev = engine.store.scene.getRevision();
      const sceneChanged =
        curRev !== prevSceneRevision ||
        scene.files !== prevFiles ||
        nextAppState.canvasTitle !== prevTitle ||
        nextAppState.theme !== prevTheme;

      if (sceneChanged) {
        prevSceneRevision = curRev;
        prevFiles = scene.files;
        prevTitle = nextAppState.canvasTitle;
        prevTheme = nextAppState.theme;

        if (!suppressDirtyRef.current) {
          autosaveRef.current.scheduleLocalSave(draftKeyRef.current, scene);
          setSaveStatus((prev) => (prev === 'saving' ? prev : 'dirty'));
          void collabRef.current.broadcastScene(
            engine.getAllElementsIncludingDeleted(),
            scene.files,
          );
        }
      }
    });

    const unsubOffline = offlineRef.current.subscribe(setIsOnline);
    autosaveRef.current.attachUnloadGuard();
    const unsubAutosave = autosaveRef.current.subscribeStatus((st) => {
      setAutosaveStatus(st);
      if (st.state === 'error') {
        setSaveStatus('error');
        if (st.errorMessage) showToast(st.errorMessage);
      }
    });
    void autosaveRef.current.listRecoveryDrafts().then((drafts) => {
      if (cancelled) return;
      const withWal = drafts.filter((d) => d.hasUnflushedWal);
      if (withWal.length > 0) {
        setRecoveryDrafts(withWal);
        if (initial) {
          setRecoveryModalOpen(true);
        }
      }
    });

    // Auto-join collaboration room if URL hash contains #room=...&key=...
    const hashRoom = parseShareLinkFromLocation();
    if (!initial && !hashRoom) {
      void autosaveRef.current.loadLocalDraft('canvas_unsaved_draft').then((draft) => {
        if (cancelled) return;
        if (draft && draft.elements.length > 0 && engine.getScene().elements.length === 0) {
          suppressDirtyRef.current = true;
          engine.initialize({
            ...draft,
            appState: {
              ...engine.getAppState(),
              ...(draft.appState ?? {}),
              selectedIds: [],
              editingTextId: null,
              croppingImageId: null,
            },
          });
          suppressDirtyRef.current = false;
          prevSceneRevision = engine.store.scene.getRevision();
          prevFiles = engine.getScene().files;
          prevTitle = engine.getAppState().canvasTitle;
          prevTheme = engine.getAppState().theme;
          setSaveStatus('local');
          showToast('Przywrócono niezapisany szkic z pamięci przeglądarki');
        }
      });
    }

    if (hashRoom) {
      void collabRef.current
        .startSession({
          userName: userNameRef.current,
          roomId: hashRoom.roomId,
          key: hashRoom.key,
          getLocalElements: () => engine.getAllElementsIncludingDeleted(),
          getLocalFiles: () => engine.getScene().files,
          onRemoteScene: (merged, mergedFiles) => {
            if (cancelled) return;
            suppressDirtyRef.current = true;
            try {
              if (mergedFiles) {
                engine.store.setFiles(mergedFiles);
              }
              engine.execute({
                type: 'REPLACE_ELEMENTS',
                payload: merged,
                recordHistory: false,
              });
            } finally {
              suppressDirtyRef.current = false;
            }
          },
          onPresenceChange: (collabs) => {
            if (!cancelled) setCollaborators(collabs);
          },
          onPing: (ping) => {
            if (!cancelled) {
              setCollabPings((prev) => [ping, ...prev].slice(0, 8));
              showToast(`🔔 @${ping.targetName}: ${ping.fromName} — ${ping.message.slice(0, 60)}`);
            }
          },
        })
        .then(() => {
          if (!cancelled) setCollabActive(true);
        })
        .catch(() => {
          if (!cancelled) showToast('Nieprawidłowy link pokoju współpracy');
        });
    }

    return () => {
      cancelled = true;
      unsub();
      unsubCatalog();
      unsubOffline();
      unsubAutosave();
      copilotEngineRef.current.dispose();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      autosaveRef.current.dispose();
      collabRef.current.stopSession();
      engine.destroy();
    };
  }, [engine, showToast, toolRegistry]);

  // Prune laser points over time
  useEffect(() => {
    if (laserTrail.length === 0) return;
    const id = window.setInterval(() => {
      setLaserTrail((prev) =>
        prev.filter((p) => Date.now() - p.timestamp < 1050),
      );
    }, 80);
    return () => window.clearInterval(id);
  }, [laserTrail.length]);

  const saveToBackend = useCallback(async () => {
    const state = engine.getAppState();
    const scene = engine.getScene();
    const payload = {
      title: state.canvasTitle.trim() || 'Untitled canvas',
      elements: scene.elements,
      files: scene.files,
      boardTheme: state.theme,
    };

    const isLocalSave = !tokenStorage.getToken() || isLocalBoardId(canvasId);
    if (isLocalSave) {
      setSaveStatus('saving');
      const existing = canvasId ? localBoardsService.getBoard(canvasId) : null;
      const saved = existing
        ? localBoardsService.updateBoard(existing.id, payload)
        : localBoardsService.createBoard(payload);
      if (saved) {
        if (!canvasId) {
          void autosaveRef.current.clearLocalDraft('canvas_unsaved_draft');
        }
        void autosaveRef.current.clearLocalDraft(`canvas_${saved.id}`);
        setCanvasId(saved.id);
        setSaveStatus('saved');
        onSaved?.(saved);
        showToast('Zapisano lokalnie w przeglądarce');
      } else {
        setSaveStatus('error');
      }
      return;
    }

    if (!offlineRef.current.isOnline()) {
      setSaveStatus('local');
      return;
    }
    setSaveStatus('saving');
    try {
      const saved = canvasId
        ? await canvasService.updateCanvas(canvasId, payload)
        : await canvasService.createCanvas(payload);
      if (!canvasId) {
        void autosaveRef.current.clearLocalDraft('canvas_unsaved_draft');
      }
      void autosaveRef.current.clearLocalDraft(`canvas_${saved.id}`);
      setCanvasId(saved.id);
      setSaveStatus('saved');
      onSaved?.(saved);
    } catch (err) {
      setSaveStatus('error');
      showToast(
        err instanceof Error
          ? `Błąd zapisu: ${err.message}`
          : 'Nie udało się zapisać tablicy w bazie.',
      );
    }
  }, [canvasId, engine, onSaved, showToast]);

  // Auto-save to PHP DB when canvas already exists on server
  useEffect(() => {
    if (!canvasId || saveStatus !== 'dirty' || !isOnline) return;
    const timer = window.setTimeout(() => {
      void saveToBackend();
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [canvasId, isOnline, saveStatus, saveToBackend]);

  const selectTool = useCallback(
    (toolId: ToolId) => {
      setLassoPoints(null);
      setKnifeLine(null);
      setMeasureOverlay(null);
      setRedlineOverlay(null);
      setEyedropperPreview(null);
      engine.setAppState({ activeTool: toolId });
      toolRegistry.activate(toolId);
      if (toolId === 'image') {
        pendingImagePointRef.current = null;
        imageInputRef.current?.click();
      }
    },
    [engine, toolRegistry],
  );

  // Sync ToolRegistry whenever activeTool changes programmatically (e.g. after drawing a shape)
  useEffect(() => {
    if (toolRegistry.getActive()?.id !== appState.activeTool) {
      toolRegistry.activate(appState.activeTool);
    }
  }, [appState.activeTool, toolRegistry]);

  const selectedElements = useMemo(
    () =>
      sceneState.elements.filter((el) => appState.selectedIds.includes(el.id)),
    [sceneState.elements, appState.selectedIds],
  );

  const runAction = useCallback(
    (actionId: string) => {
      const elements = engine.getScene().elements;
      const selectedIds = engine.getSelection();

      if (actionId.startsWith('TOOL:')) {
        selectTool(actionId.slice(5) as ToolId);
        return;
      }

      switch (actionId) {
        case 'UNDO':
          engine.undo();
          return;
        case 'REDO':
          engine.redo();
          return;
        case 'SELECT_ALL':
          engine.execute({
            type: 'SET_SELECTION',
            payload: selectionMgrRef.current.selectAll(elements),
          });
          return;
        case 'COPY':
          clipboardRef.current.copy(elements, selectedIds);
          return;
        case 'CUT':
          clipboardRef.current.copy(elements, selectedIds);
          engine.deleteElements(selectedIds);
          return;
        case 'PASTE': {
          const pasted = clipboardRef.current.paste();
          if (pasted.length > 0) {
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: [...elements, ...pasted],
            });
            engine.execute({
              type: 'SET_SELECTION',
              payload: pasted.map((p) => p.id),
            });
          }
          return;
        }
        case 'DUPLICATE': {
          const { nextElements, duplicatedIds } = duplicateSelectedElements(
            elements,
            selectedIds,
          );
          if (duplicatedIds.length > 0) {
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: nextElements });
            engine.execute({ type: 'SET_SELECTION', payload: duplicatedIds });
          }
          return;
        }
        case 'DELETE_SELECTED':
          engine.deleteElements(selectedIds);
          return;
        case 'COPY_STYLE':
          if (selectedElements[0]) {
            styleManagerRef.current.copyStyle(selectedElements[0]);
            showToast('Skopiowano styl elementu');
          }
          return;
        case 'PASTE_STYLE': {
          const copied = styleManagerRef.current.getCopiedStyle();
          if (copied) {
            const next = styleManagerRef.current.applyStyle(
              elements,
              selectedIds,
              copied,
            );
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
            showToast('Wklejono styl');
          }
          return;
        }
        case 'GROUP':
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: groupElements(elements, selectedIds),
          });
          return;
        case 'UNGROUP':
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: ungroupElements(elements, selectedIds),
          });
          return;
        case 'BRING_TO_FRONT':
        case 'BRING_FORWARD':
        case 'SEND_BACKWARD':
        case 'SEND_TO_BACK': {
          const map: Record<string, ZOrderAction> = {
            BRING_TO_FRONT: 'front',
            BRING_FORWARD: 'forward',
            SEND_BACKWARD: 'backward',
            SEND_TO_BACK: 'back',
          };
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: reorderElements(elements, selectedIds, map[actionId]),
          });
          return;
        }
        case 'FLIP_H':
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: flipSelectedElements(elements, selectedIds, 'horizontal'),
          });
          return;
        case 'FLIP_V':
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: flipSelectedElements(elements, selectedIds, 'vertical'),
          });
          return;
        case 'TOGGLE_LOCK':
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: toggleElementsLock(elements, selectedIds),
          });
          return;
        case 'FLOWCHART_NEXT':
        case 'FLOWCHART_DOWN':
        case 'FLOWCHART_LEFT':
        case 'FLOWCHART_UP': {
          const src = selectedElements[0];
          if (!src) return;
          const dir: FlowchartDirection =
            actionId === 'FLOWCHART_DOWN'
              ? 'down'
              : actionId === 'FLOWCHART_LEFT'
                ? 'left'
                : actionId === 'FLOWCHART_UP'
                  ? 'up'
                  : 'right';
          const { node, arrow } = createNextFlowchartNode(
            src,
            elements,
            dir,
            appState.currentStyle,
          );
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...elements, node, arrow],
          });
          engine.execute({ type: 'SET_SELECTION', payload: [node.id] });
          return;
        }
        case 'ADD_LINK':
          if (selectedElements.length > 0) {
            setActiveDialog('link');
          }
          return;
        case 'ADD_TO_LIBRARY':
          if (selectedElements.length > 0) {
            setActiveDialog('addLibrary');
          }
          return;
        case 'OPEN_CODE_EDITOR':
          if (selectedElements[0]) {
            setLibraryOpen(false);
            setAiOpen(false);
            setCodeEditorOpen(true);
          }
          return;
        case 'ASK_AI_SELECTION':
          setLibraryOpen(false);
          setCodeEditorOpen(false);
          setAiMode(selectedElements.length > 0 ? 'brainstorm' : 'topic');
          setAiOpen(true);
          return;
        case 'BOOLEAN_UNION':
        case 'BOOLEAN_SUBTRACT':
        case 'BOOLEAN_INTERSECT': {
          if (selectedElements.length !== 2) return;
          const mode =
            actionId === 'BOOLEAN_UNION'
              ? 'union'
              : actionId === 'BOOLEAN_SUBTRACT'
                ? 'subtract'
                : 'intersect';
          const res = booleanCombineElements(
            elements,
            selectedElements[0].id,
            selectedElements[1].id,
            mode,
          );
          if (res.createdIds.length > 0) {
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: res.nextElements });
            engine.execute({ type: 'SET_SELECTION', payload: res.createdIds });
            showToast(`Wykonano operację Boole’a (${mode})`);
          } else {
            showToast('Kształty muszą się przecinać lub nakładać');
          }
          return;
        }
        case 'CONVERT_TO_BEZIER': {
          const target = selectedElements[0];
          if (!target) return;
          const bez = convertElementToBezier(target);
          if (!bez) return;
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: elements.map((e) => (e.id === target.id ? bez : e)),
          });
          engine.execute({ type: 'SET_SELECTION', payload: [bez.id] });
          showToast('Zamieniono kształt na krzywą Bézier');
          return;
        }
        case 'AUTO_LAYOUT_LR':
        case 'AUTO_LAYOUT_TD': {
          const dir: AutoLayoutDirection = actionId === 'AUTO_LAYOUT_TD' ? 'TD' : 'LR';
          const arranged = autoLayoutElements(
            elements,
            selectedIds.length >= 2 ? selectedIds : undefined,
            { direction: dir },
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: arranged });
          showToast(`Ułożono diagram automatycznie (${dir})`);
          return;
        }
        case 'CREATE_COMPONENT': {
          if (selectedIds.length === 0) return;
          const firstSel = selectedElements[0];
          if (firstSel?.isComponentMaster) {
            const inst = instantiateComponent(elements, firstSel.id);
            if (inst.instanceId) {
              engine.execute({ type: 'REPLACE_ELEMENTS', payload: inst.elements });
              engine.execute({ type: 'SET_SELECTION', payload: [inst.instanceId] });
              showToast('Utworzono instancję komponentu ◇');
            }
            return;
          }
          const res = createComponentMaster(elements, selectedIds);
          if (res.masterId) {
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: res.elements });
            engine.execute({ type: 'SET_SELECTION', payload: [res.masterId] });
            showToast('Utworzono główny Komponent ❖');
          }
          return;
        }
        case 'WRAP_AUTOLAYOUT': {
          if (selectedElements.length === 0) return;
          const box = getGroupBounds(selectedElements);
          if (!box) return;
          const fid = generateElementId();
          const pad = 16;
          const frame = createFrameElement({
            id: fid,
            type: 'frame',
            x: Math.round(box.x - pad),
            y: Math.round(box.y - pad),
            width: Math.max(80, Math.round(box.width + pad * 2)),
            height: Math.max(60, Math.round(box.height + pad * 2)),
            name: 'Auto Layout',
            text: 'Auto Layout',
            clipContent: true,
            autoLayout: { direction: 'horizontal', gap: 12, paddingX: pad, paddingY: pad, alignItems: 'center' },
          });
          const selSet = new Set(selectedIds);
          const firstIdx = Math.max(0, elements.findIndex((e) => selSet.has(e.id)));
          const tagged = elements.map((e) =>
            selSet.has(e.id) && e.type !== 'frame' ? bumpElementVersion({ ...e, frameId: fid }) : e,
          );
          const withFrame = [...tagged.slice(0, firstIdx), frame, ...tagged.slice(firstIdx)];
          const laidOut = applyFrameAutoLayout(withFrame, fid);
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: laidOut });
          engine.execute({ type: 'SET_SELECTION', payload: [fid] });
          showToast('Otulono zaznaczenie w Auto-Layout Frame ⊞');
          return;
        }
        case 'TOGGLE_MASK': {
          if (selectedIds.length === 0) return;
          const selSet = new Set(selectedIds);
          const next = elements.map((e) =>
            selSet.has(e.id) && e.type !== 'frame'
              ? bumpElementVersion({ ...e, isMask: !e.isMask })
              : e,
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          showToast('Przełączono maskę warstwy ◑');
          return;
        }
        case 'COPY_CSS':
        case 'COPY_SVG': {
          const target = selectedElements[0];
          if (!target) return;
          const code =
            actionId === 'COPY_CSS'
              ? generateElementCssSnippet(target)
              : generateElementSvgSnippet(target, elements);
          void navigator.clipboard?.writeText(code).catch(() => undefined);
          showToast(actionId === 'COPY_CSS' ? 'Skopiowano CSS elementu' : 'Skopiowano SVG elementu');
          return;
        }
        case 'OPEN_COMMAND_PALETTE':
          void ensureAllSmartCatalogsLoaded();
          setSearchOpen(true);
          return;
        case 'SAVE_SCENE':
          void saveToBackend();
          return;
        case 'ZOOM_IN':
          engine.setAppState({
            camera: stepZoom(
              engine.getAppState().camera,
              1.15,
              window.innerWidth / 2,
              window.innerHeight / 2,
            ),
          });
          return;
        case 'ZOOM_OUT':
          engine.setAppState({
            camera: stepZoom(
              engine.getAppState().camera,
              0.85,
              window.innerWidth / 2,
              window.innerHeight / 2,
            ),
          });
          return;
        case 'ZOOM_RESET':
          engine.setAppState({ camera: { scrollX: 0, scrollY: 0, zoom: 1 } });
          return;
        case 'FIT_TO_CONTENT':
          engine.setAppState({
            camera: computeFitToContentCamera(
              elements,
              window.innerWidth,
              window.innerHeight,
            ),
          });
          return;
        case 'NUDGE_UP':
        case 'NUDGE_DOWN':
        case 'NUDGE_LEFT':
        case 'NUDGE_RIGHT':
        case 'NUDGE_FAST_UP':
        case 'NUDGE_FAST_DOWN':
        case 'NUDGE_FAST_LEFT':
        case 'NUDGE_FAST_RIGHT': {
          if (selectedIds.length === 0) return;
          const step = actionId.includes('FAST') ? 10 : 1;
          const dx = actionId.endsWith('LEFT')
            ? -step
            : actionId.endsWith('RIGHT')
              ? step
              : 0;
          const dy = actionId.endsWith('UP')
            ? -step
            : actionId.endsWith('DOWN')
              ? step
              : 0;
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: moveElementsWithRelations(elements, selectedIds, dx, dy),
          });
          return;
        }
        case 'ESCAPE':
          toolRegistry.getActive()?.cancel();
          setLassoPoints(null);
          setKnifeLine(null);
          setEraserTrail(null);
          setPendingEraseIds([]);
          setRedlineOverlay(null);
          setSmartPortsHint(null);
          setMeasureOverlay(null);
          setEyedropperPreview(null);
          engine.execute({ type: 'SET_SELECTION', payload: [] });
          engine.setAppState({ editingTextId: null, croppingImageId: null });
          setSearchOpen(false);
          setActiveDialog(null);
          setCodeEditorOpen(false);
          setAiOpen(false);
          setOutlineOpen(false);
          if (presentationActive) setPresentationActive(false);
          return;
      }
    },
    [appState.currentStyle, engine, presentationActive, saveToBackend, selectTool, selectedElements, showToast, toolRegistry],
  );

  // Register actions for Command Palette
  useEffect(() => {
    actionRegistryRef.current.clear();
    actionRegistryRef.current.registerMany([
      { id: 'save', label: 'Zapisz tablicę w bazie', shortcut: 'Ctrl+S', category: 'Plik', perform: () => runAction('SAVE_SCENE') },
      {
        id: 'code_editor',
        label: 'Edytor kodu HTML + CSS zaznaczonego elementu',
        category: 'Narzędzia',
        perform: () => {
          setLibraryOpen(false);
          setAiOpen(false);
          setCodeEditorOpen(true);
        },
      },
      {
        id: 'ai_notes',
        label: '✨ Puter AI: Generuj lub podsumuj notatki na płótnie',
        category: 'Narzędzia',
        perform: () => {
          setLibraryOpen(false);
          setCodeEditorOpen(false);
          setAiMode('topic');
          setAiOpen(true);
        },
      },
      { id: 'export', label: 'Eksportuj PNG / SVG', category: 'Plik', perform: () => setActiveDialog('export') },
      { id: 'mermaid', label: 'Importuj diagram Mermaid (bez AI)', category: 'Narzędzia', perform: () => setActiveDialog('mermaid') },
      { id: 'chart', label: 'Utwórz wykres z danych CSV (bez AI)', category: 'Narzędzia', perform: () => setActiveDialog('chart') },
      { id: 'collab', label: 'Współpraca na żywo (E2EE)', category: 'Narzędzia', perform: () => setActiveDialog('collab') },
      { id: 'fit', label: 'Dopasuj widok do zawartości', category: 'Widok', perform: () => engine.setAppState({ camera: computeFitToContentCamera(engine.getScene().elements, window.innerWidth, window.innerHeight) }) },
      { id: 'outline_layers', label: 'Warstwy i Struktura (Outline)', category: 'Widok', perform: () => setOutlineOpen((p) => !p) },
      {
        id: 'presentation',
        label: 'Tryb Prezentacji (Slajdy z ramek)',
        category: 'Widok',
        perform: () => {
          const slides = extractPresentationSlides(engine.getScene().elements);
          if (slides.length === 0) {
            showToast('Dodaj najpierw elementy lub ramki na tablicę');
            return;
          }
          setPresentationSlideIdx(0);
          setPresentationActive(true);
          engine.setAppState({
            camera: computeSlideCamera(slides[0], window.innerWidth, window.innerHeight),
          });
        },
      },
      { id: 'snapshots', label: 'Historia wersji i migawki', category: 'Plik', perform: () => setActiveDialog('snapshots') },
      { id: 'auto_layout_lr', label: 'Auto-układ diagramu (Poziomy →)', category: 'Warstwy', perform: () => runAction('AUTO_LAYOUT_LR') },
      { id: 'auto_layout_td', label: 'Auto-układ diagramu (Pionowy ↓)', category: 'Warstwy', perform: () => runAction('AUTO_LAYOUT_TD') },
      {
        id: 'auto_layout_mindmap',
        label: 'Auto-układ: Drzewo Mindmapy',
        category: 'Warstwy',
        perform: () => {
          const next = autoLayoutElements(
            engine.getScene().elements,
            engine.getAppState().selectedIds.length >= 2 ? engine.getAppState().selectedIds : undefined,
            { direction: 'mindmap' },
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          showToast('Ułożono jako drzewo Mindmapy');
        },
      },
      {
        id: 'auto_layout_radial',
        label: 'Auto-układ: Concentric Radial',
        category: 'Warstwy',
        perform: () => {
          const next = autoLayoutElements(
            engine.getScene().elements,
            engine.getAppState().selectedIds.length >= 2 ? engine.getAppState().selectedIds : undefined,
            { direction: 'radial' },
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          showToast('Ułożono w układzie radialnym');
        },
      },
      {
        id: 'auto_layout_force',
        label: 'Auto-układ: Organiczny (Force-Directed)',
        category: 'Warstwy',
        perform: () => {
          const next = autoLayoutElements(
            engine.getScene().elements,
            engine.getAppState().selectedIds.length >= 2 ? engine.getAppState().selectedIds : undefined,
            { direction: 'force' },
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          showToast('Ułożono w układzie Force-Directed');
        },
      },
      {
        id: 'auto_heal_scene',
        label: 'Auto-Naprawa sceny (Kolizje, Kontrast, Wiązania)',
        category: 'Narzędzia',
        perform: () => {
          const healed = autoHealCanvasScene(engine.getScene().elements);
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: healed.elements });
          showToast(healed.reportLines[0] ?? 'Naprawiono scenę');
        },
      },
      {
        id: 'open_health_panel',
        label: 'Diagnostyka jakości & WCAG Offscreen',
        category: 'Narzędzia',
        perform: () => {
          setLibraryOpen(false);
          setAiOpen(false);
          setCodeEditorOpen(false);
          setHealthOpen(true);
        },
      },
      {
        id: 'open_quick_builders',
        label: 'Studio Architekta Pro (SQL / TS / Docker / Stencile)',
        category: 'Narzędzia',
        perform: () => setQuickBuildersOpen(true),
      },
      {
        id: 'toggle_minimap',
        label: 'Pokaż / Ukryj Minimapę nawigacyjną',
        category: 'Widok',
        perform: () => setMinimapVisible((v) => !v),
      },
      {
        id: 'toggle_rulers',
        label: 'Pokaż / Ukryj Linijki (Rulers)',
        category: 'Widok',
        perform: () => setRulersVisible((v) => !v),
      },
      {
        id: 'open_graph_inspector',
        label: 'Analizator Topologii Grafu (Ścieżka krytyczna / BFS)',
        category: 'Narzędzia',
        perform: () => setGraphInspectorOpen(true),
      },
      {
        id: 'open_stencil_gallery',
        label: 'Galeria Szablonów Pro i Palet Motywów (85+)',
        category: 'Biblioteka',
        perform: () => setStencilGalleryOpen(true),
      },
      {
        id: 'open_shortcuts_help',
        label: 'Skróty Klawiszowe & Przewodnik',
        category: 'Widok',
        shortcut: '?',
        perform: () => setShortcutsOpen(true),
      },
      { id: 'theme', label: 'Przełącz motyw Jasny / Ciemny', category: 'Widok', perform: () => engine.setAppState({ theme: engine.getAppState().theme === 'light' ? 'dark' : 'light' }) },
      {
        id: 'grid_style',
        label: 'Zmień styl siatki (Kropki / Kratka / Izometryczna)',
        category: 'Widok',
        perform: () => {
          const order: GridStyle[] = ['dots', 'lines', 'isometric'];
          const cur = engine.getAppState().gridStyle;
          const next = order[(order.indexOf(cur) + 1) % order.length];
          engine.setAppState({ gridEnabled: true, gridStyle: next });
        },
      },
      { id: 'grid', label: 'Włącz / Wyłącz siatkę', category: 'Widok', perform: () => engine.setAppState({ gridEnabled: !engine.getAppState().gridEnabled }) },
      { id: 'undo', label: 'Cofnij', shortcut: 'Ctrl+Z', category: 'Edycja', perform: () => runAction('UNDO') },
      { id: 'redo', label: 'Ponów', shortcut: 'Ctrl+Y', category: 'Edycja', perform: () => runAction('REDO') },
      { id: 'duplicate', label: 'Duplikuj zaznaczone', shortcut: 'Ctrl+D', category: 'Edycja', perform: () => runAction('DUPLICATE') },
      { id: 'group', label: 'Grupuj zaznaczone', shortcut: 'Ctrl+G', category: 'Warstwy', perform: () => runAction('GROUP') },
      { id: 'front', label: 'Przesuń na wierzch', category: 'Warstwy', perform: () => runAction('BRING_TO_FRONT') },
      ...ALL_TOOL_GROUPS.flatMap((grp) =>
        grp.items.map((t) => ({
          id: `tool_${t.id}`,
          label: `Narzędzie: ${t.label}`,
          shortcut: t.shortcut,
          category: 'Narzędzia' as const,
          perform: () => selectTool(t.id),
        })),
      ),
      ...getAllSmartManifests().map((m) => ({
        id: `smart_${m.id}`,
        label: `Blok: ${m.title}`,
        category: 'Biblioteka' as const,
        perform: () => {
          const cam = engine.getAppState().camera;
          const cx = (window.innerWidth / 2 - cam.scrollX) / cam.zoom;
          const cy = (window.innerHeight / 2 - cam.scrollY) / cam.zoom;
          const el = createSmartElement(
            m.id,
            cx - m.defaultSize.width / 2,
            cy - m.defaultSize.height / 2,
          );
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...engine.getScene().elements, el],
          });
          engine.execute({ type: 'SET_SELECTION', payload: [el.id] });
          selectTool('select');
        },
      })),
      ...SMART_TEMPLATES.map((tpl) => ({
        id: `tpl_${tpl.id}`,
        label: `Szablon: ${tpl.title}`,
        category: 'Szablony' as const,
        perform: () => {
          const cam = engine.getAppState().camera;
          const cx = (window.innerWidth / 2 - cam.scrollX) / cam.zoom;
          const cy = (window.innerHeight / 2 - cam.scrollY) / cam.zoom;
          const created = instantiateSmartTemplate(tpl, cx, cy);
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...engine.getScene().elements, ...created],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: created.map((e) => e.id),
          });
          selectTool('select');
        },
      })),
    ]);
  }, [engine, runAction, selectTool, smartCatalogVersion]);

  // Global keyboard shortcuts & clipboard image paste
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      if (
        event.key === 'Tab' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        engine.getAppState().selectedIds.length === 1
      ) {
        const targetId = engine.getAppState().selectedIds[0];
        const targetEl = engine.getScene().elements.find((e) => e.id === targetId && !e.isDeleted);
        if (targetEl && !targetEl.locked && targetEl.type !== 'frame' && targetEl.type !== 'arrow' && targetEl.type !== 'line') {
          event.preventDefault();
          const branched = spawnMindmapBranch(
            engine.getScene().elements,
            targetId,
            event.shiftKey ? 'sibling' : 'child',
          );
          if (branched.newElementId) {
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: branched.elements });
            engine.execute({ type: 'SET_SELECTION', payload: [branched.newElementId] });
            showToast(event.shiftKey ? 'Dodano gałąź równorzędną' : 'Dodano podgałąź Mindmapy');
            return;
          }
        }
      }

      const activeToolId = engine.getAppState().activeTool;
      if (activeToolId === 'bezier' && event.key === 'Backspace' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        toolRegistry.getActive()?.onKeyDown(event);
        return;
      }

      const action = resolveShortcutAction(event);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setInlineCopilotOpen((prev) => !prev);
        return;
      }
      if (action) {
        event.preventDefault();
        runAction(action);
        return;
      }
      toolRegistry.getActive()?.onKeyDown(event);
    };

    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (items) {
        for (const item of items) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (!file) continue;
            void readImageFileAsAsset(file)
              .then((asset) => {
                engine.addFile(asset);
                const scale = Math.min(1, 360 / Math.max(asset.width, asset.height));
                const cam = engine.getAppState().camera;
                const zoom = Math.max(0.1, cam.zoom || 1);
                const id = engine.createElement({
                  type: 'image',
                  x: Math.round((120 - cam.scrollX) / zoom),
                  y: Math.round((120 - cam.scrollY) / zoom),
                  width: Math.round(asset.width * scale),
                  height: Math.round(asset.height * scale),
                  fileId: asset.id,
                });
                engine.execute({ type: 'SET_SELECTION', payload: [id] });
              })
              .catch((err) => {
                showToast(err instanceof Error ? err.message : 'Nie udało się wkleić obrazu.');
              });
            return;
          }
        }
      }

      const svgRaw =
        event.clipboardData?.getData('image/svg+xml') ||
        event.clipboardData?.getData('text/plain') ||
        '';
      const svgMatch = svgRaw.match(/<svg[\s\S]*?<\/svg>/i);
      if (svgMatch) {
        event.preventDefault();
        const svgSource = svgMatch[0];
        const cam = engine.getAppState().camera;
        const zoom = Math.max(0.1, cam.zoom || 1);
        const originX = Math.round((window.innerWidth / 2 - cam.scrollX) / zoom - 140);
        const originY = Math.round((window.innerHeight / 2 - cam.scrollY) / zoom - 140);
        void import('../ai/svgIllustrationCompiler').then(({ compileSvgToCanvasElements }) => {
          const compiled = compileSvgToCanvasElements({
            svg: svgSource,
            originX,
            originY,
            targetWidth: 280,
            targetHeight: 280,
            roughness: 0,
          });
          if (compiled.elements.length > 0) {
            const cur = engine.getScene().elements;
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: [...cur, ...compiled.elements],
            });
            engine.execute({
              type: 'SET_SELECTION',
              payload: compiled.elements.map((e) => e.id),
            });
            showToast(`Wklejono ${compiled.elements.length} wektorów SVG do edycji!`);
          }
        });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [engine, runAction, toolRegistry]);

  const handleStyleChange = (patch: Partial<StyleDefaults>) => {
    engine.setAppState({
      currentStyle: { ...appState.currentStyle, ...patch },
    });
    if (appState.selectedIds.length > 0) {
      const next = styleManagerRef.current.applyStyle(
        sceneState.elements,
        appState.selectedIds,
        patch,
      );
      engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
    }
  };

  const handleImageInput = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      selectTool('select');
      return;
    }

    try {
      const asset = await readImageFileAsAsset(file);
      engine.addFile(asset);
      const scale = Math.min(1, 360 / Math.max(asset.width, asset.height));
      const w = Math.round(asset.width * scale);
      const h = Math.round(asset.height * scale);
      const cam = engine.getAppState().camera;
      const pt = pendingImagePointRef.current ?? {
        x: (window.innerWidth / 2 - cam.scrollX) / cam.zoom - w / 2,
        y: (window.innerHeight / 2 - cam.scrollY) / cam.zoom - h / 2,
      };
      pendingImagePointRef.current = null;

      const id = engine.createElement({
        type: 'image',
        x: pt.x,
        y: pt.y,
        width: w,
        height: h,
        fileId: asset.id,
      });
      engine.execute({ type: 'SET_SELECTION', payload: [id] });
      if (!appState.toolLocked) selectTool('select');
    } catch (err) {
      pendingImagePointRef.current = null;
      showToast(err instanceof Error ? err.message : 'Nie udało się wczytać obrazu.');
    }
  };

  const handleOpenSceneFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      let parsed = null;
      if (file.name.toLowerCase().endsWith('.png')) {
        const [
          { extractEmbeddedSceneFromPng },
          { importFromExcalidrawJson },
          { deserializeScene },
        ] = await Promise.all([
          import('../persistence/ImageExportEngine'),
          import('../persistence/ExcalidrawAdapter'),
          import('../persistence/SceneDeserializer'),
        ]);
        const embedded = extractEmbeddedSceneFromPng(await file.arrayBuffer());
        if (embedded) {
          parsed =
            importFromExcalidrawJson(embedded).scene ??
            deserializeScene(embedded).scene;
        }
      } else if (file.name.toLowerCase().endsWith('.svg')) {
        const [
          { extractEmbeddedSceneFromSvg },
          { importFromExcalidrawJson },
          { deserializeScene },
        ] = await Promise.all([
          import('../persistence/ImageExportEngine'),
          import('../persistence/ExcalidrawAdapter'),
          import('../persistence/SceneDeserializer'),
        ]);
        const text = await file.text();
        const embedded = extractEmbeddedSceneFromSvg(text);
        if (embedded) {
          parsed =
            importFromExcalidrawJson(embedded).scene ??
            deserializeScene(embedded).scene;
        }
      } else {
        const [{ importFromExcalidrawJson }, { deserializeScene }] = await Promise.all([
          import('../persistence/ExcalidrawAdapter'),
          import('../persistence/SceneDeserializer'),
        ]);
        const text = await file.text();
        parsed =
          importFromExcalidrawJson(text).scene ?? deserializeScene(text).scene;
      }

      if (parsed) {
        const repaired = sanitizeAndRepairLoadedScene(parsed.elements);
        engine.initialize({
          ...parsed,
          elements: repaired.elements,
          appState: {
            ...engine.getAppState(),
            ...(parsed.appState ?? {}),
          },
        });
        showToast(`Wczytano scenę (${repaired.elements.length} elem.)`);
      } else {
        showToast('Plik nie zawiera osadzonej sceny ExcaliCanvas / .excalidraw');
      }
    } catch {
      showToast('Nie udało się odczytać wybranego pliku.');
    }
  };

  const handleDropFiles = async (fileList: FileList, world: Point) => {
    for (const file of Array.from(fileList)) {
      if (file.type.startsWith('image/')) {
        try {
          const asset = await readImageFileAsAsset(file);
          engine.addFile(asset);
          const scale = Math.min(1, 340 / Math.max(asset.width, asset.height));
          const id = engine.createElement({
            type: 'image',
            x: world.x,
            y: world.y,
            width: Math.round(asset.width * scale),
            height: Math.round(asset.height * scale),
            fileId: asset.id,
          });
          engine.execute({ type: 'SET_SELECTION', payload: [id] });
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Błąd wczytywania obrazu.');
        }
      } else if (
        file.name.endsWith('.excalidraw') ||
        file.name.endsWith('.json')
      ) {
        const [{ importFromExcalidrawJson }, { deserializeScene }] = await Promise.all([
          import('../persistence/ExcalidrawAdapter'),
          import('../persistence/SceneDeserializer'),
        ]);
        const text = await file.text();
        const scene =
          importFromExcalidrawJson(text).scene ?? deserializeScene(text).scene;
        if (scene) {
          const repaired = sanitizeAndRepairLoadedScene(scene.elements);
          engine.initialize({ ...scene, elements: repaired.elements });
          showToast('Wczytano upuszczoną scenę');
        } else {
          showToast('Nieprawidłowy plik sceny JSON / .excalidraw');
        }
      }
    }
  };

  const editingTextElement = useMemo(
    () =>
      appState.editingTextId
        ? sceneState.elements.find((e) => e.id === appState.editingTextId) ?? null
        : null,
    [appState.editingTextId, sceneState.elements],
  );

  const croppingImageElement = useMemo(
    () =>
      appState.croppingImageId
        ? sceneState.elements.find((e) => e.id === appState.croppingImageId) ?? null
        : null,
    [appState.croppingImageId, sceneState.elements],
  );

  const handlePingCollaborator = useCallback(
    (payload: {
      targetName: string;
      message: string;
      elementId?: string | null;
      x?: number;
      y?: number;
    }) => {
      const isLive = collabRef.current.isActive();
      void collabRef.current
        .sendPing({
          targetName: payload.targetName,
          message: payload.message,
          elementId: payload.elementId ?? undefined,
          x: payload.x,
          y: payload.y,
        })
        .then((sentPing) => {
          if (!isLive) {
            setCollabPings((prev) => [sentPing, ...prev].slice(0, 8));
            showToast(`Zapisano ping lokalnie dla @${payload.targetName}`);
          } else {
            showToast(`Wysłano ping do @${payload.targetName}`);
          }
        })
        .catch(() => {
          showToast('Nie udało się wysłać pingu współpracy');
        });
    },
    [showToast],
  );

  const handleOpenWorkspaceLink = useCallback(
    (link: { kind: WorkspaceObjectKind; objectId: string; filePath?: string }) => {
      if (onOpenWorkspaceLink) {
        onOpenWorkspaceLink(link);
      } else {
        showToast(`Powiązany obiekt: ${link.kind}/${link.objectId}`);
      }
    },
    [onOpenWorkspaceLink, showToast],
  );

  const handleQuickAddProjectChild = useCallback(
    (kind: 'note' | 'text') => {
      const projectEl = selectedElements[0];
      if (!projectEl) return;
      const res = buildProjectChildElements({
        projectElement: projectEl,
        allElements: sceneState.elements,
        kind,
        text: kind === 'note' ? '💡 Notatka projektu' : 'Nowy opis / zadanie',
      });
      const next = res.updatedProject
        ? sceneState.elements.map((e) => (e.id === res.updatedProject!.id ? res.updatedProject! : e))
        : [...sceneState.elements];
      next.push(res.createdElement);
      engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
      engine.execute({ type: 'SET_SELECTION', payload: [res.createdElement.id] });
      engine.setAppState({ editingTextId: res.createdElement.id });
      showToast(kind === 'note' ? 'Dodano notatkę pod projekt' : 'Dodano tekst pod projekt');
    },
    [engine, sceneState.elements, selectedElements, showToast],
  );

  const isDark = appState.theme === 'dark';

  return (
    <div
      className={`relative h-screen w-screen overflow-hidden select-none ${
        isDark ? 'bg-[#101116] text-slate-100' : 'bg-[#fcfcfd] text-slate-900'
      }`}
    >
      <CanvasSurface
        elements={sceneState.elements}
        files={sceneState.files}
        appState={appState}
        previewElement={previewElement}
        croppingElement={croppingImageElement}
        marqueeBox={marqueeBox}
        snapGuides={snapGuides}
        laserTrail={laserTrail}
        collaborators={collaborators}
        bindHighlightId={bindHighlightId}
        lassoPoints={lassoPoints}
        knifeLine={knifeLine}
        eraserTrail={eraserTrail}
        pendingEraseIds={pendingEraseIds}
        smartPortsHint={smartPortsHint}
        measureOverlay={measureOverlay}
        redlineOverlay={redlineOverlay}
        eyedropperPreview={eyedropperPreview}
        onPrototypeNavigate={(targetFrameId) => {
          const targetFrame = sceneState.elements.find(
            (e) => e.id === targetFrameId && !e.isDeleted,
          );
          if (targetFrame) {
            engine.setAppState({
              camera: computeFitToContentCamera(
                [targetFrame],
                window.innerWidth,
                window.innerHeight,
              ),
            });
            showToast(`Prototyp → ${targetFrame.name || targetFrame.text || 'Frame'}`);
          }
        }}
        hoverCursor={hoverCursor}
        toolRegistry={toolRegistry}
        editingTextElement={editingTextElement}
        onRegisterPixelSampler={(fn) => {
          pixelSamplerRef.current = fn;
        }}
        onToggleTapeReveal={(id) => {
          const target = sceneState.elements.find((e) => e.id === id);
          if (target) {
            engine.updateElement(id, { revealed: !target.revealed }, true);
          }
        }}
        onOpenWorkspaceUri={(uri) => {
          const parsed = parseWorkspaceUri(uri);
          if (parsed) {
            handleOpenWorkspaceLink(parsed);
          }
        }}
        onCommitText={(id, text) => {
          const target = sceneState.elements.find((e) => e.id === id);
          if (target) {
            if (target.type === 'text' && text.trim() === '') {
              engine.deleteElements([id]);
            } else {
              const updated = updateTextContent(target, text);
              engine.updateElement(id, updated);
            }
          }
          engine.setAppState({ editingTextId: null });
          if (!appState.toolLocked && appState.activeTool === 'text') {
            selectTool('select');
          }
        }}
        onCancelText={() => engine.setAppState({ editingTextId: null })}
        onOpenTextEditor={(id) => engine.setAppState({ editingTextId: id })}
        onOpenCodeEditor={(id) => {
          engine.execute({ type: 'SET_SELECTION', payload: [id] });
          engine.setAppState({ editingTextId: null });
          setLibraryOpen(false);
          setAiOpen(false);
          setCodeEditorOpen(true);
        }}
        onOpenAiNotes={(id) => {
          if (id) {
            engine.execute({ type: 'SET_SELECTION', payload: [id] });
          }
          setLibraryOpen(false);
          setCodeEditorOpen(false);
          setAiMode(id ? 'brainstorm' : 'topic');
          setAiOpen(true);
        }}
        onQuickSmartPropChange={(id, patch) => {
          const target = sceneState.elements.find((e) => e.id === id);
          if (target && !target.locked) {
            engine.updateElement(id, updateSmartElementProps(target, patch), true);
          }
        }}
        onCreateTextAt={(world) => {
          const id = engine.createElement({
            type: 'text',
            x: world.x,
            y: world.y,
            text: '',
          });
          engine.execute({ type: 'SET_SELECTION', payload: [id] });
          engine.setAppState({ editingTextId: id });
        }}
        onOpenCropEditor={(id) => engine.setAppState({ croppingImageId: id })}
        onCameraChange={(patch) =>
          engine.setAppState({ camera: { ...appState.camera, ...patch } })
        }
        onCursorBroadcast={(world) => {
          void collabRef.current.broadcastCursor(world, appState.selectedIds);
        }}
        onContextMenuOpen={(sx, sy, world) => {
          const hit = findTopElementAt(
            sceneState.elements,
            world,
            appState.camera.zoom,
          );
          if (hit && !appState.selectedIds.includes(hit.id)) {
            engine.execute({ type: 'SET_SELECTION', payload: [hit.id] });
          }
          const sel = hit && !appState.selectedIds.includes(hit.id)
            ? [hit]
            : selectedElements;

          setContextMenu({
            x: sx,
            y: sy,
            hasSelection: sel.length > 0,
            selectionCount: sel.length,
            canGroup: sel.length >= 2,
            canUngroup: sel.some((e) => e.groupIds.length > 0),
            canPasteStyle: styleManagerRef.current.hasCopiedStyle(),
            isLocked: sel.some((e) => e.locked),
          });
        }}
        onDropFiles={(files, world) => void handleDropFiles(files, world)}
      />

      <input
        ref={fileOpenInputRef}
        type="file"
        accept=".excalidraw,.json,.svg,.png"
        onChange={(e) => void handleOpenSceneFile(e)}
        className="hidden"
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleImageInput(e)}
        className="hidden"
      />

      {/* Top-left bar: Menu, Back Home, Title */}
      {appState.mode !== 'zen' && (
        <div
          className={`absolute top-3 left-3 z-30 flex items-center gap-1 rounded-2xl border p-1 backdrop-blur-xl ${
            isDark
              ? 'border-white/[0.09] bg-[#18181f]/88 text-[#e4e4ec] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'border-slate-200/80 bg-white/86 text-[#18181b] shadow-[0_8px_28px_-6px_rgba(15,23,42,0.11),0_0_0_1px_rgba(15,23,42,0.04)]'
          }`}
        >
          <MainMenu
            theme={appState.theme}
            gridEnabled={appState.gridEnabled}
            gridStyle={appState.gridStyle}
            snapToObjects={appState.snapToObjects}
            penMode={appState.penMode}
            outlineOpen={outlineOpen}
            onOpenFile={() => fileOpenInputRef.current?.click()}
            onSaveDb={() => void saveToBackend()}
            onExportExcalidraw={() => {
              void import('../persistence/ExcalidrawAdapter').then(({ exportToExcalidrawJson }) => {
                const json = exportToExcalidrawJson(sceneState);
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.download = `${appState.canvasTitle || 'canvas'}.excalidraw`;
                a.href = url;
                a.click();
                URL.revokeObjectURL(url);
              });
            }}
            onOpenExportImage={() => setActiveDialog('export')}
            onOpenMermaid={() => setActiveDialog('mermaid')}
            onOpenChart={() => setActiveDialog('chart')}
            onOpenCollab={() => setActiveDialog('collab')}
            onOpenSearch={() => {
              void ensureAllSmartCatalogsLoaded();
              setSearchOpen(true);
            }}
            onOpenHelp={() => setActiveDialog('help')}
            onOpenSnapshots={() => setActiveDialog('snapshots')}
            onToggleOutline={() => setOutlineOpen((p) => !p)}
            onStartPresentation={() => {
              const slides = extractPresentationSlides(sceneState.elements);
              if (slides.length === 0) {
                showToast('Dodaj najpierw elementy lub ramki na tablicę');
                return;
              }
              setPresentationSlideIdx(0);
              setPresentationActive(true);
              engine.setAppState({
                camera: computeSlideCamera(slides[0], window.innerWidth, window.innerHeight),
              });
            }}
            onCycleGridStyle={() => {
              const order: GridStyle[] = ['dots', 'lines', 'isometric'];
              const next = order[(order.indexOf(appState.gridStyle) + 1) % order.length];
              engine.setAppState({ gridEnabled: true, gridStyle: next });
            }}
            onToggleTheme={() =>
              engine.setAppState({
                theme: appState.theme === 'light' ? 'dark' : 'light',
              })
            }
            onToggleGrid={() =>
              engine.setAppState({ gridEnabled: !appState.gridEnabled })
            }
            onToggleSnapObjects={() =>
              engine.setAppState({ snapToObjects: !appState.snapToObjects })
            }
            onTogglePenMode={() =>
              engine.setAppState({ penMode: !appState.penMode })
            }
            onResetCanvas={() => {
              if (sceneState.elements.length === 0) return;
              setActiveDialog('confirmReset');
            }}
          />

          <button
            type="button"
            onClick={onBackHome}
            title="Wróć do listy tablic"
            className="rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-slate-500/10"
          >
            ← Tablice
          </button>

          <input
            type="text"
            value={appState.canvasTitle}
            onChange={(e) => engine.setAppState({ canvasTitle: e.target.value })}
            aria-label="Nazwa tablicy"
            className="w-36 rounded-md bg-transparent px-2 py-1 text-xs font-semibold outline-none transition-all focus:w-64 focus:ring-1 focus:ring-indigo-500 sm:w-44"
          />
        </div>
      )}

      {/* ExcaliCanvas Studio Mode Switcher Bar */}
      {appState.mode !== 'zen' && (
        <div
          className={`absolute top-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-0.5 rounded-2xl border p-1 backdrop-blur-xl sm:top-3 ${
            isDark
              ? 'border-white/[0.09] bg-[#18181f]/90 text-[#e4e4ec] shadow-xl'
              : 'border-slate-200/90 bg-white/90 text-[#18181b] shadow-md'
          }`}
          role="tablist"
          aria-label="Tryby ExcaliCanvas Studio"
        >
          {STUDIO_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={studioMode === m.id}
              title={m.hint}
              onClick={() => {
                setStudioMode(m.id);
                if (m.id === 'design') {
                  setOutlineOpen(true);
                } else if (m.id !== 'draw') {
                  setLibraryOpen(false);
                  setCodeEditorOpen(false);
                  setOutlineOpen(false);
                }
              }}
              className={`flex items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-semibold transition-colors ${
                studioMode === m.id
                  ? 'bg-[#6965db] text-white shadow-sm'
                  : 'opacity-75 hover:bg-slate-500/10 hover:opacity-100'
              }`}
            >
              <span>{m.icon}</span>
              <span className="hidden lg:inline">{m.label}</span>
            </button>
          ))}
        </div>
      )}

      <FloatingToolbar
        activeTool={appState.activeTool}
        toolLocked={appState.toolLocked}
        mode={appState.mode}
        theme={appState.theme}
        onSelectTool={selectTool}
        onToggleLock={() =>
          engine.setAppState({ toolLocked: !appState.toolLocked })
        }
        onChangeMode={(mode: EditorMode) => engine.setAppState({ mode })}
      />

      {appState.mode === 'edit' && (
        <ToolOptionsHud
          activeTool={appState.activeTool}
          theme={appState.theme}
          gridEnabled={appState.gridEnabled}
          gridStyle={appState.gridStyle}
          style={appState.currentStyle}
          onStyleChange={handleStyleChange}
          onGridStyleChange={(gs) => engine.setAppState({ gridEnabled: true, gridStyle: gs })}
          onToggleGrid={() => engine.setAppState({ gridEnabled: !appState.gridEnabled })}
        />
      )}

      {/* Top-right bar: Library, Layers, AI, Search, Share, Save */}
      {appState.mode !== 'zen' && (
        <div
          className={`absolute top-3 right-3 z-30 flex items-center gap-1 rounded-2xl border p-1 backdrop-blur-xl ${
            isDark
              ? 'border-white/[0.09] bg-[#18181f]/88 text-[#e4e4ec] shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'border-slate-200/80 bg-white/86 text-[#18181b] shadow-[0_8px_28px_-6px_rgba(15,23,42,0.11),0_0_0_1px_rgba(15,23,42,0.04)]'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              void ensureAllSmartCatalogsLoaded();
              setSearchOpen(true);
            }}
            title="Szukaj (Ctrl+K)"
            className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium hover:bg-slate-500/10"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <span className="hidden sm:inline">Szukaj</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setLibraryOpen((p) => {
                if (!p) {
                  setCodeEditorOpen(false);
                  setAiOpen(false);
                  setOutlineOpen(false);
                }
                return !p;
              });
            }}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
              libraryOpen
                ? isDark
                  ? 'bg-[#403e6a] text-[#e0dfff]'
                  : 'bg-[#e0dfff] text-[#4338ca]'
                : 'hover:bg-slate-500/10'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m16 6 4 14" />
              <path d="M12 6v14" />
              <path d="M8 8v12" />
              <path d="M4 4v16" />
            </svg>
            <span>Biblioteka</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setOutlineOpen((p) => {
                if (!p) {
                  setLibraryOpen(false);
                  setCodeEditorOpen(false);
                  setAiOpen(false);
                }
                return !p;
              });
            }}
            title="Panel warstw, komponentów i obiektów"
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              outlineOpen
                ? 'bg-[#6965db] text-white shadow-sm'
                : 'hover:bg-slate-500/10'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
              <path d="m22 12-8.6 3.91a2 2 0 0 1-1.65 0L3 12" />
              <path d="m22 17-8.6 3.91a2 2 0 0 1-1.65 0L3 17" />
            </svg>
            <span className="hidden md:inline">Warstwy</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAiOpen((p) => {
                if (!p) {
                  setLibraryOpen(false);
                  setCodeEditorOpen(false);
                  setOutlineOpen(false);
                  setHealthOpen(false);
                }
                return !p;
              });
            }}
            title="Czat AI + Notatki (Puter.js)"
            className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
              aiOpen
                ? 'bg-gradient-to-r from-[#6965db] to-fuchsia-600 text-white'
                : 'bg-fuchsia-500/10 text-fuchsia-500 hover:bg-fuchsia-500/20'
            }`}
          >
            <span>✨ Czat AI</span>
          </button>
          <button
            type="button"
            onClick={() =>
              engine.setAppState({
                theme: isDark ? 'light' : 'dark',
              })
            }
            title={isDark ? 'Przełącz na jasny motyw' : 'Przełącz na ciemny motyw'}
            aria-label="Przełącz motyw tablicy"
            className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-500/10"
          >
            {isDark ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveDialog('collab')}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ${
              collabActive
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'hover:bg-slate-500/10'
            }`}
          >
            <span>{collabActive ? '● Na żywo' : 'Udostępnij'}</span>
          </button>
          <button
            type="button"
            onClick={() => void saveToBackend()}
            disabled={saveStatus === 'saving'}
            className="h-8 rounded-lg bg-[#6965db] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#5753d0] disabled:opacity-60"
          >
            {saveStatus === 'saving'
              ? '...'
              : saveStatus === 'saved'
                ? '✓ Zapisano'
                : 'Zapisz'}
          </button>
        </div>
      )}

      {appState.mode === 'edit' && (
        <PropertiesPanel
          activeTool={appState.activeTool}
          selectedElements={selectedElements}
          currentStyle={appState.currentStyle}
          theme={appState.theme}
          onStyleChange={handleStyleChange}
          onOpenLinkDialog={() => setActiveDialog('link')}
          onAlign={(kind) =>
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: alignSelectedElements(
                sceneState.elements,
                appState.selectedIds,
                kind,
              ),
            })
          }
          onDistribute={(axis) =>
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: distributeSelectedElements(
                sceneState.elements,
                appState.selectedIds,
                axis,
              ),
            })
          }
          onReorder={(action) =>
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: reorderElements(
                sceneState.elements,
                appState.selectedIds,
                action,
              ),
            })
          }
          onFlip={(axis) =>
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: flipSelectedElements(
                sceneState.elements,
                appState.selectedIds,
                axis,
              ),
            })
          }
          onGroup={() => runAction('GROUP')}
          onUngroup={() => runAction('UNGROUP')}
          onToggleLock={() => runAction('TOGGLE_LOCK')}
          onDuplicate={() => runAction('DUPLICATE')}
          onDelete={() => runAction('DELETE_SELECTED')}
          onResetCrop={() => {
            const first = selectedElements[0];
            if (first) {
              engine.updateElement(first.id, resetImageCrop(first));
            }
          }}
          onToggleRevealTape={() => {
            const target = selectedElements[0];
            if (target && target.type === 'tape') {
              engine.updateElement(target.id, { revealed: !target.revealed }, true);
            }
          }}
          onToggleBezierClosed={() => {
            const target = selectedElements[0];
            if (target && target.type === 'bezier') {
              engine.updateElement(target.id, { closed: !target.closed }, true);
            }
          }}
          onStartCrop={() => {
            const target = selectedElements[0];
            if (target && target.type === 'image') {
              engine.setAppState({ croppingImageId: target.id });
              selectTool('select');
              showToast('Przeciągnij uchwyty obrazu, aby wykadrować');
            }
          }}
          onUpdateTransform={(patch) => {
            const target = selectedElements[0];
            if (!target || target.locked) return;
            const nextPatch: Partial<BaseElement> = {};
            if (typeof patch.x === 'number' && Number.isFinite(patch.x)) nextPatch.x = patch.x;
            if (typeof patch.y === 'number' && Number.isFinite(patch.y)) nextPatch.y = patch.y;
            if (typeof patch.width === 'number' && Number.isFinite(patch.width)) nextPatch.width = Math.max(4, patch.width);
            if (typeof patch.height === 'number' && Number.isFinite(patch.height)) nextPatch.height = Math.max(4, patch.height);
            if (typeof patch.angleDeg === 'number' && Number.isFinite(patch.angleDeg)) {
              nextPatch.angle = (patch.angleDeg * Math.PI) / 180;
            }
            engine.updateElement(target.id, nextPatch, true);
          }}
          onEditText={() => {
            const target = selectedElements[0];
            if (target) {
              engine.setAppState({ editingTextId: target.id });
            }
          }}
          onCreateFlowchartNode={(dir) => {
            const src = selectedElements[0];
            if (!src) return;
            const { node, arrow } = createNextFlowchartNode(
              src,
              sceneState.elements,
              dir,
              appState.currentStyle,
            );
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: [...sceneState.elements, node, arrow],
            });
            engine.execute({ type: 'SET_SELECTION', payload: [node.id] });
          }}
          onUpdateSmartProps={(id, patch) => {
            const target = sceneState.elements.find((e) => e.id === id);
            if (!target || target.locked) return;
            engine.updateElement(id, updateSmartElementProps(target, patch), true);
          }}
          onOpenCodeEditor={(id) => {
            engine.execute({ type: 'SET_SELECTION', payload: [id] });
            setLibraryOpen(false);
            setAiOpen(false);
            setCodeEditorOpen(true);
          }}
          onBooleanOp={(mode) => {
            if (selectedElements.length !== 2) return;
            const res = booleanCombineElements(
              sceneState.elements,
              selectedElements[0].id,
              selectedElements[1].id,
              mode,
            );
            if (res.createdIds.length > 0) {
              engine.execute({ type: 'REPLACE_ELEMENTS', payload: res.nextElements });
              engine.execute({ type: 'SET_SELECTION', payload: res.createdIds });
            } else {
              showToast('Kształty muszą się przecinać');
            }
          }}
          onConvertToBezier={() => runAction('CONVERT_TO_BEZIER')}
          onMorphShape={(targetType) => {
            const first = selectedElements[0];
            if (!first || first.locked) return;
            engine.updateElement(first.id, morphShapeElement(first, targetType), true);
          }}
          onAutoLayout={(dir) => {
            const arranged = autoLayoutElements(
              sceneState.elements,
              appState.selectedIds.length >= 2 ? appState.selectedIds : undefined,
              { direction: dir },
            );
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: arranged });
            showToast(`Ułożono diagram (${dir})`);
          }}
          onApplyDesignTheme={(themeId) => {
            const next = applyDesignThemeToElements(
              sceneState.elements,
              themeId,
              appState.selectedIds.length > 0 ? appState.selectedIds : undefined,
            );
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
            showToast('Zastosowano paletę motywu');
          }}
          onAskAiSelection={() => runAction('ASK_AI_SELECTION')}
          allFrames={sceneState.elements.filter((e) => e.type === 'frame' && !e.isDeleted)}
          onPatchSelectedElements={(patch) => {
            if (appState.selectedIds.length === 0) return;
            const selSet = new Set(appState.selectedIds);
            const next = sceneState.elements.map((e) =>
              selSet.has(e.id) && !e.locked ? bumpElementVersion({ ...e, ...patch }) : e,
            );
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          }}
          onFrameAutoLayoutChange={(frameId, spec) => {
            const withSpec = sceneState.elements.map((e) =>
              e.id === frameId ? bumpElementVersion({ ...e, autoLayout: spec }) : e,
            );
            const laid =
              spec.direction !== 'none' ? applyFrameAutoLayout(withSpec, frameId) : withSpec;
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: laid });
          }}
          onComponentAction={(action) => {
            const firstSel = selectedElements[0];
            if (!firstSel) return;
            if (action === 'make_master') {
              runAction('CREATE_COMPONENT');
            } else if (action === 'create_instance') {
              const res = instantiateComponent(sceneState.elements, firstSel.id);
              if (res.instanceId) {
                engine.execute({ type: 'REPLACE_ELEMENTS', payload: res.elements });
                engine.execute({ type: 'SET_SELECTION', payload: [res.instanceId] });
                showToast('Dodano instancję komponentu ◇');
              }
            } else if (action === 'sync_instances') {
              const next = syncComponentInstances(sceneState.elements, firstSel.id);
              engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
              showToast('Zsynchronizowano instancje komponentu');
            } else if (action === 'detach_instance') {
              const targetFrameId =
                firstSel.type === 'frame' ? firstSel.id : firstSel.frameId ?? firstSel.id;
              const next = detachComponentInstance(sceneState.elements, targetFrameId);
              engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
              showToast('Odłączono instancję komponentu');
            }
          }}
          onCopyDevCode={(format) => {
            runAction(format === 'css' ? 'COPY_CSS' : 'COPY_SVG');
          }}
          onOpenWorkspaceLink={handleOpenWorkspaceLink}
          onQuickAddProjectChild={handleQuickAddProjectChild}
        />
      )}

      {outlineOpen && appState.mode === 'edit' && (
        <Suspense fallback={null}>
          <OutlineLayersPanel
            open={true}
            theme={appState.theme}
            elements={sceneState.elements}
            selectedIds={appState.selectedIds}
            onClose={() => setOutlineOpen(false)}
            onSelectElement={(id, focusCam) => {
              engine.execute({ type: 'SET_SELECTION', payload: [id] });
              if (focusCam) {
                const target = sceneState.elements.find((e) => e.id === id);
                if (target) {
                  engine.setAppState({
                    camera: computeFitToContentCamera([target], window.innerWidth, window.innerHeight),
                  });
                }
              }
            }}
            onToggleLock={(id) =>
              engine.execute({
                type: 'REPLACE_ELEMENTS',
                payload: toggleElementsLock(sceneState.elements, [id]),
              })
            }
            onToggleVisibility={(id) => {
              const target = sceneState.elements.find((e) => e.id === id);
              if (target) {
                engine.updateElement(id, { layerHidden: !target.layerHidden }, true);
              }
            }}
            onReorderElement={(id, action) =>
              engine.execute({
                type: 'REPLACE_ELEMENTS',
                payload: reorderElements(sceneState.elements, [id], action),
              })
            }
            onDeleteElement={(id) => engine.deleteElements([id])}
          />
        </Suspense>
      )}

      <Suspense fallback={null}>
        <CodeEditorDrawer
          open={codeEditorOpen && appState.mode === 'edit'}
        element={selectedElements[0] ?? null}
        theme={appState.theme}
        onClose={() => setCodeEditorOpen(false)}
        onUpdateCode={(id, patch) => {
          const target = sceneState.elements.find((e) => e.id === id);
          if (!target || target.locked) return;
          engine.updateElement(id, updateElementFrontendCode(target, patch), true);
        }}
        onResizeElement={(id, width, height) => {
          const target = sceneState.elements.find((e) => e.id === id);
          if (!target || target.locked) return;
          engine.updateElement(id, { width, height }, true);
        }}
      />
      </Suspense>

      <Suspense fallback={null}>
        <AiNotesDrawer
        open={aiOpen && appState.mode === 'edit'}
        isGuest={isGuest}
        theme={appState.theme}
        activeTool={appState.activeTool}
        elements={sceneState.elements}
        selectedElements={selectedElements}
        camera={appState.camera}
        messages={aiMessages}
        initialMode={aiMode}
        initialAutoPrompt={queuedAiPrompt}
        initialAutoOffline={initialAiOffline}
        initialAutoTier={initialAiTier}
        onConsumeInitialAutoPrompt={() => {
          setQueuedAiPrompt(null);
          onConsumeInitialAiPrompt?.();
        }}
        onMessagesChange={setAiMessages}
        onClose={() => setAiOpen(false)}
        onInsertElements={(newElements, msg) => {
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...newElements],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: newElements.filter((e) => e.type !== 'frame').map((e) => e.id),
          });
          selectTool('select');
          if (msg) showToast(msg);
        }}
        onCaptureWatermark={() => engine.captureWatermark()}
        onApplyAgentState={(patch) => {
          if (patch.elements) {
            const commitRes = engine.commitAtomicScene({
              elements: patch.elements,
              selectedIds: patch.selectedIds,
              camera: patch.camera,
              theme: patch.theme,
              activeTool: patch.activeTool,
              label: patch.label ?? 'AI Agent Action',
              source: 'ai',
              actorId: 'puter-ai',
              watermark: patch.watermark,
              conflictPolicy: 'rebase_disjoint',
            });
            if (commitRes.concurrentPreservedAddedIds.length > 0 || commitRes.concurrentPreservedModifiedIds.length > 0) {
              showToast(
                `${patch.toast ?? 'Zastosowano AI'} (zachowano ${commitRes.concurrentPreservedAddedIds.length + commitRes.concurrentPreservedModifiedIds.length} równoczesnych zmian)`,
              );
            } else if (patch.toast) {
              showToast(patch.toast);
            }
            selectTool(patch.activeTool ?? 'select');
            return;
          }
          if (patch.selectedIds) {
            engine.execute({
              type: 'SET_SELECTION',
              source: 'ai',
              payload: patch.selectedIds,
            });
          }
          if (patch.camera || patch.theme) {
            engine.setAppState({
              ...(patch.camera ? { camera: patch.camera } : {}),
              ...(patch.theme ? { theme: patch.theme } : {}),
            });
          }
          if (patch.activeTool) {
            selectTool(patch.activeTool);
          }
          if (patch.toast) showToast(patch.toast);
        }}
        onPipelineProgress={setPipelineProgress}
        onInspectPipelineResult={(res) => setInspectorResult(res)}
        pipelineAbortRef={pipelineAbortRef}
        getLiveVisibleState={(): VisibleCanvasStateInput => ({
          elements: engine.getScene().elements,
          files: engine.getScene().files,
          selectedIds: engine.getAppState().selectedIds,
          camera: engine.getAppState().camera,
          viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
          viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
          theme: engine.getAppState().theme,
          activeTool: engine.getAppState().activeTool,
          revision: engine.getSceneRevision(),
        })}
        onCommitAtomicDelivery={(delivery) => {
          const ok = commitDeliveryResultToEngine(engine, delivery);
          if (ok) {
            selectTool(delivery.finalTool ?? 'select');
            showToast(delivery.summary);
          } else if (delivery.error) {
            showToast(delivery.error);
          }
          return ok;
        }}
      />
      </Suspense>

      <Suspense fallback={null}>
        <StudioModePanels
          mode={studioMode}
          engine={engine}
          elements={sceneState.elements}
          selectedIds={appState.selectedIds}
          theme={appState.theme}
          userName={userName}
          autosaveStatus={autosaveStatus}
          recoveryDrafts={recoveryDrafts}
          recoveryModalOpen={recoveryModalOpen}
          onRestoreRecoveryDraft={(key) => {
            void autosaveRef.current.recoverWithWal(key).then((rec) => {
              if (rec.scene) {
                engine.commitAtomicScene({
                  elements: rec.scene.elements,
                  label: `WAL Recovery (${key})`,
                  source: 'system',
                });
                showToast(`Odzyskano ${rec.replayedEntries} wpisów WAL dla ${key}`);
              }
              setRecoveryModalOpen(false);
            });
          }}
          onDismissRecoveryModal={() => setRecoveryModalOpen(false)}
          inlineCopilotOpen={inlineCopilotOpen}
          onCloseInlineCopilot={() => setInlineCopilotOpen(false)}
          onToast={showToast}
          onCloseStudioPanel={() => setStudioMode('draw')}
          vcsEngine={vcsEngineRef.current}
          semanticEngine={semanticEngineRef.current}
          codeManager={codeManagerRef.current}
          copilotEngine={copilotEngineRef.current}
          simEngine={simEngineRef.current}
          workflowEngine={workflowEngineRef.current}
          pluginRuntime={pluginRuntimeRef.current}
        />
      </Suspense>

      <Suspense fallback={null}>
        <LibraryPanel
        open={libraryOpen && appState.mode !== 'zen'}
        items={libraryItems}
        hasSelection={selectedElements.length > 0}
        theme={appState.theme}
        onClose={() => setLibraryOpen(false)}
        onInsertItem={(item) => {
          const cam = engine.getAppState().camera;
          const b = getGroupBounds(item.elements);
          const cx = (window.innerWidth / 2 - cam.scrollX) / cam.zoom;
          const cy = (window.innerHeight / 2 - cam.scrollY) / cam.zoom;
          const targetX = b ? cx - b.x - b.width / 2 : cx - 80;
          const targetY = b ? cy - b.y - b.height / 2 : cy - 50;
          const instantiated = libraryManagerRef.current.instantiateItem(
            item,
            targetX,
            targetY,
          );
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...instantiated],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: instantiated.map((e) => e.id),
          });
          selectTool('select');
        }}
        onInsertSmartBlock={(shapeId) => {
          const cam = engine.getAppState().camera;
          const cx = (window.innerWidth / 2 - cam.scrollX) / cam.zoom;
          const cy = (window.innerHeight / 2 - cam.scrollY) / cam.zoom;
          const created = createSmartElement(shapeId, cx, cy);
          const centered = {
            ...created,
            x: cx - created.width / 2,
            y: cy - created.height / 2,
          };
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, centered],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: [centered.id],
          });
          selectTool('select');
        }}
        onInsertSmartTemplate={(tpl) => {
          const cam = engine.getAppState().camera;
          const cx = (window.innerWidth / 2 - cam.scrollX) / cam.zoom;
          const cy = (window.innerHeight / 2 - cam.scrollY) / cam.zoom;
          const created = instantiateSmartTemplate(tpl, cx, cy);
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...created],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: created.map((e) => e.id),
          });
          selectTool('select');
        }}
        onOpenAddLibrary={() => setActiveDialog('addLibrary')}
        onImportItems={(imported) => {
          const merged = [...imported, ...libraryItems];
          libraryManagerRef.current.saveItems(merged);
          setLibraryItems(merged);
        }}
        onDeleteItem={(id) =>
          setLibraryItems(libraryManagerRef.current.removeItem(id))
        }
      />
      </Suspense>

      {appState.mode !== 'zen' && (
        <ViewportControls
          camera={appState.camera}
          theme={appState.theme}
          elements={sceneState.elements}
          gridEnabled={appState.gridEnabled}
          showMinimap={appState.showMinimap}
          canUndo={engine.canUndo()}
          canRedo={engine.canRedo()}
          saveStatus={saveStatus}
          isOnline={isOnline}
          collaborators={collaborators}
          onUndo={() => engine.undo()}
          onRedo={() => engine.redo()}
          onZoomStep={(factor) =>
            engine.setAppState({
              camera: stepZoom(
                appState.camera,
                factor,
                window.innerWidth / 2,
                window.innerHeight / 2,
              ),
            })
          }
          onResetZoom={() =>
            engine.setAppState({ camera: { scrollX: 0, scrollY: 0, zoom: 1 } })
          }
          onFitToContent={() =>
            engine.setAppState({
              camera: computeFitToContentCamera(
                sceneState.elements,
                window.innerWidth,
                window.innerHeight,
              ),
            })
          }
          onToggleMinimap={() =>
            engine.setAppState({ showMinimap: !appState.showMinimap })
          }
          onCameraChange={(camera) => engine.setAppState({ camera })}
        />
      )}

      <ContextMenu
        menu={contextMenu}
        theme={appState.theme}
        onClose={() => setContextMenu(null)}
        onAction={runAction}
      />

      {croppingImageElement && (() => {
        const asset = croppingImageElement.fileId
          ? sceneState.files[croppingImageElement.fileId]
          : undefined;
        if (!asset) return null;
        const crop = croppingImageElement.crop ?? {
          x: 0,
          y: 0,
          width: asset.width,
          height: asset.height,
        };
        return (
          <div
            className={`fixed bottom-16 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-2.5 text-xs shadow-xl backdrop-blur ${
              isDark
                ? 'border-[#363640] bg-[#232329]/95 text-[#e2e2e8]'
                : 'border-[#ececf0] bg-white/95 text-[#1b1b1f]'
            }`}
          >
            <span className="font-semibold">Kadrowanie obrazu:</span>
            <label className="flex items-center gap-1">
              X
              <input
                type="number"
                min={0}
                max={asset.width - 20}
                value={Math.round(crop.x)}
                onChange={(e) =>
                  engine.updateElement(
                    croppingImageElement.id,
                    applyImageCrop(croppingImageElement, asset.width, asset.height, {
                      x: Number(e.target.value),
                    }),
                  )
                }
                className="w-14 rounded border border-slate-300 bg-transparent px-1.5 py-0.5"
              />
            </label>
            <label className="flex items-center gap-1">
              Y
              <input
                type="number"
                min={0}
                max={asset.height - 20}
                value={Math.round(crop.y)}
                onChange={(e) =>
                  engine.updateElement(
                    croppingImageElement.id,
                    applyImageCrop(croppingImageElement, asset.width, asset.height, {
                      y: Number(e.target.value),
                    }),
                  )
                }
                className="w-14 rounded border border-slate-300 bg-transparent px-1.5 py-0.5"
              />
            </label>
            <label className="flex items-center gap-1">
              W
              <input
                type="number"
                min={20}
                max={asset.width}
                value={Math.round(crop.width)}
                onChange={(e) =>
                  engine.updateElement(
                    croppingImageElement.id,
                    applyImageCrop(croppingImageElement, asset.width, asset.height, {
                      width: Number(e.target.value),
                    }),
                  )
                }
                className="w-14 rounded border border-slate-300 bg-transparent px-1.5 py-0.5"
              />
            </label>
            <label className="flex items-center gap-1">
              H
              <input
                type="number"
                min={20}
                max={asset.height}
                value={Math.round(crop.height)}
                onChange={(e) =>
                  engine.updateElement(
                    croppingImageElement.id,
                    applyImageCrop(croppingImageElement, asset.width, asset.height, {
                      height: Number(e.target.value),
                    }),
                  )
                }
                className="w-14 rounded border border-slate-300 bg-transparent px-1.5 py-0.5"
              />
            </label>
            <button
              type="button"
              onClick={() =>
                engine.updateElement(
                  croppingImageElement.id,
                  resetImageCrop(croppingImageElement),
                )
              }
              className="rounded-lg bg-slate-500/15 px-2.5 py-1 font-medium hover:bg-slate-500/25"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => engine.setAppState({ croppingImageId: null })}
              className="rounded-lg bg-[#6965db] px-3 py-1 font-semibold text-white hover:bg-[#5753d0]"
            >
              Gotowe
            </button>
          </div>
        );
      })()}

      <SearchCommandPalette
        open={searchOpen}
        theme={appState.theme}
        actions={actionRegistryRef.current.getAll()}
        elements={sceneState.elements}
        onClose={() => setSearchOpen(false)}
        onSelectElement={(id) => {
          const el = sceneState.elements.find((e) => e.id === id);
          if (!el) return;
          engine.execute({ type: 'SET_SELECTION', payload: [id] });
          engine.setAppState({
            camera: computeFitToContentCamera(
              [el],
              window.innerWidth,
              window.innerHeight,
            ),
          });
        }}
      />

      <PresentationPlayer
        open={presentationActive}
        theme={appState.theme}
        slides={extractPresentationSlides(sceneState.elements)}
        activeIndex={presentationSlideIdx}
        laserActive={appState.activeTool === 'laser'}
        onSelectSlide={(idx) => {
          const slides = extractPresentationSlides(sceneState.elements);
          if (idx < 0 || idx >= slides.length) return;
          setPresentationSlideIdx(idx);
          engine.setAppState({
            camera: computeSlideCamera(slides[idx], window.innerWidth, window.innerHeight),
          });
        }}
        onToggleLaser={() =>
          selectTool(appState.activeTool === 'laser' ? 'select' : 'laser')
        }
        onExit={() => {
          setPresentationActive(false);
          selectTool('select');
        }}
      />

      {activeDialog !== null && (
        <Suspense fallback={null}>
          <EditorDialogs
            dialog={activeDialog}
        theme={appState.theme}
        elements={sceneState.elements}
        selectedIds={appState.selectedIds}
        files={sceneState.files}
        canvasKey={draftKey}
        canvasTitle={appState.canvasTitle}
        hasSelection={selectedElements.length > 0}
        onRestoreSnapshot={(restoredEls, label) => {
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: restoredEls });
          showToast(`Przywrócono migawkę „${label}”`);
        }}
        collabActive={collabActive}
        collabMode={collabRef.current.getTransportMode()}
        shareUrl={collabRef.current.getShareUrl()}
        collaborators={collaborators}
        initialLinkValue={selectedElements[0]?.link ?? ''}
        onClose={() => setActiveDialog(null)}
        onSaveLink={(url) => {
          let safeUrl: string | null = null;
          if (url && url.trim()) {
            try {
              const parsed = new URL(url.trim());
              if (
                parsed.protocol === 'http:' ||
                parsed.protocol === 'https:' ||
                parsed.protocol === 'mailto:'
              ) {
                safeUrl = parsed.href;
              } else {
                showToast('Dozwolone są wyłącznie linki http://, https:// lub mailto:');
                return;
              }
            } catch {
              showToast('Podaj poprawny adres URL (np. https://example.com)');
              return;
            }
          }
          for (const id of appState.selectedIds) {
            engine.updateElement(id, { link: safeUrl });
          }
          showToast(safeUrl ? 'Zapisano link elementu' : 'Usunięto link');
        }}
        onSubmitEmbed={(url) => {
          const cam = engine.getAppState().camera;
          const pt = pendingEmbedPointRef.current ?? {
            x: (window.innerWidth / 2 - cam.scrollX) / cam.zoom - 180,
            y: (window.innerHeight / 2 - cam.scrollY) / cam.zoom - 120,
          };
          pendingEmbedPointRef.current = null;
          const el = createEmbeddableElement({
            type: 'embeddable',
            x: pt.x,
            y: pt.y,
            url,
          });
          const id = engine.createElement(el);
          engine.execute({ type: 'SET_SELECTION', payload: [id] });
          if (!appState.toolLocked) selectTool('select');
          showToast('Osadzono stronę');
        }}
        onSubmitAddLibrary={(name) => {
          setLibraryItems(
            libraryManagerRef.current.addSelectionToLibrary(
              name,
              selectedElements,
            ),
          );
          setLibraryOpen(true);
          showToast(`Dodano „${name}” do biblioteki`);
        }}
        onExportPng={(opts: ImageExportOptions) => {
          void import('../persistence/ImageExportEngine').then(({ exportSceneToPngBlob }) =>
            exportSceneToPngBlob(
              sceneState.elements,
              appState.selectedIds,
              sceneState.files,
              opts,
            ).then((blob) => {
              if (!blob) return;
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.download = `${appState.canvasTitle || 'canvas'}.png`;
              a.href = url;
              a.click();
              URL.revokeObjectURL(url);
            }),
          );
        }}
        onExportSvg={(opts: ImageExportOptions) => {
          void import('../persistence/ImageExportEngine').then(({ exportSceneToSvgString }) => {
            const svg = exportSceneToSvgString(
              sceneState.elements,
              appState.selectedIds,
              sceneState.files,
              opts,
            );
            const blob = new Blob([svg], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.download = `${appState.canvasTitle || 'canvas'}.svg`;
            a.href = url;
            a.click();
            URL.revokeObjectURL(url);
          });
        }}
        onCopyPng={(opts: ImageExportOptions) => {
          void import('../persistence/ImageExportEngine').then(({ exportSceneToPngBlob }) =>
            exportSceneToPngBlob(
              sceneState.elements,
              appState.selectedIds,
              sceneState.files,
              opts,
            ).then(async (blob) => {
              if (!blob || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
                showToast('Przeglądarka nie obsługuje kopiowania PNG do schowka');
                return;
              }
              try {
                await navigator.clipboard.write([
                  new ClipboardItem({ 'image/png': blob }),
                ]);
                showToast('Skopiowano PNG do schowka');
              } catch {
                showToast('Brak dostępu do schowka — użyj pobierania PNG');
              }
            }),
          );
        }}
        onImportMermaid={async (code) => {
          const { importMermaidToElements } = await import('../connectors/MermaidImporter');
          const res = importMermaidToElements(
            code,
            140,
            140,
            appState.currentStyle,
          );
          if (res.error) return res.error;
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...res.elements],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: res.elements.map((c) => c.id),
          });
          showToast(`Zaimportowano ${res.elements.length} obiektów Mermaid`);
          return null;
        }}
        onImportChart={async (csv, kind: ChartKind) => {
          const { importChartFromDelimitedData } = await import('../connectors/ChartImporter');
          const res = importChartFromDelimitedData(
            csv,
            kind,
            140,
            140,
            appState.currentStyle,
          );
          if (res.error) return res.error;
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...res.elements],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: res.elements.map((c) => c.id),
          });
          showToast(`Wygenerowano wykres (${res.elements.length} obiektów)`);
          return null;
        }}
        onStartCollab={() => {
          void collabRef.current
            .startSession({
              userName: userNameRef.current,
              getLocalElements: () => engine.getAllElementsIncludingDeleted(),
              getLocalFiles: () => engine.getScene().files,
              onRemoteScene: (merged, mergedFiles) => {
                suppressDirtyRef.current = true;
                try {
                  if (mergedFiles) engine.store.setFiles(mergedFiles);
                  engine.execute({
                    type: 'REPLACE_ELEMENTS',
                    payload: merged,
                    recordHistory: false,
                  });
                } finally {
                  suppressDirtyRef.current = false;
                }
              },
              onPresenceChange: setCollaborators,
              onPing: (ping) => {
                setCollabPings((prev) => [ping, ...prev].slice(0, 8));
                showToast(`🔔 @${ping.targetName}: ${ping.fromName} — ${ping.message.slice(0, 60)}`);
              },
            })
            .then((info) => {
              setCollabActive(true);
              window.history.replaceState(
                null,
                '',
                `${window.location.pathname}${window.location.search}#room=${encodeURIComponent(info.roomId)}&key=${encodeURIComponent(info.key)}`,
              );
              showToast('Sesja współpracy aktywna');
            })
            .catch(() => {
              showToast('Nie udało się uruchomić sesji współpracy');
            });
        }}
        onJoinCollab={(input) => {
          const rawHash = input.includes('#') ? input.split('#')[1] : input;
          const params = new URLSearchParams(rawHash);
          const roomId = params.get('room')?.trim() || '';
          const key = params.get('key')?.trim() || '';
          if (!roomId || !key) {
            showToast('Nieprawidłowy link pokoju (#room=...&key=...)');
            return;
          }
          void collabRef.current
            .startSession({
              userName: userNameRef.current,
              roomId,
              key,
              getLocalElements: () => engine.getAllElementsIncludingDeleted(),
              getLocalFiles: () => engine.getScene().files,
              onRemoteScene: (merged, mergedFiles) => {
                suppressDirtyRef.current = true;
                try {
                  if (mergedFiles) engine.store.setFiles(mergedFiles);
                  engine.execute({
                    type: 'REPLACE_ELEMENTS',
                    payload: merged,
                    recordHistory: false,
                  });
                } finally {
                  suppressDirtyRef.current = false;
                }
              },
              onPresenceChange: setCollaborators,
              onPing: (ping) => {
                setCollabPings((prev) => [ping, ...prev].slice(0, 8));
                showToast(`🔔 @${ping.targetName}: ${ping.fromName} — ${ping.message.slice(0, 60)}`);
              },
            })
            .then(() => {
              setCollabActive(true);
              window.history.replaceState(
                null,
                '',
                `${window.location.pathname}${window.location.search}#room=${encodeURIComponent(roomId)}&key=${encodeURIComponent(key)}`,
              );
              showToast('Dołączono do pokoju współpracy');
            })
            .catch(() => {
              showToast('Nieprawidłowy klucz szyfrowania pokoju');
            });
        }}
        onStopCollab={() => {
          collabRef.current.stopSession();
          setCollabActive(false);
          if (window.location.hash) {
            window.history.replaceState(
              null,
              '',
              `${window.location.pathname}${window.location.search}`,
            );
          }
          showToast('Zakończono sesję współpracy');
        }}
        onConfirmReset={() => {
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: [] });
          engine.execute({ type: 'SET_SELECTION', payload: [] });
          showToast('Wyczyszczono tablicę (Ctrl+Z aby cofnąć)');
        }}
          />
        </Suspense>
      )}

      {appState.mode === 'edit' &&
        appState.activeTool !== 'select' &&
        !toastMessage &&
        (() => {
          const activeMeta = ALL_TOOL_GROUPS.flatMap((g) => g.items).find(
            (t) => t.id === appState.activeTool,
          );
          if (!activeMeta) return null;
          return (
            <div
              className={`pointer-events-none fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] shadow-sm backdrop-blur lg:flex ${
                isDark
                  ? 'border-[#363640] bg-[#232329]/90 text-slate-300'
                  : 'border-[#ececf0] bg-white/90 text-slate-600'
              }`}
            >
              <span className="font-semibold text-[#6965db]">{activeMeta.label}</span>
              <kbd className="rounded bg-slate-500/15 px-1.5 py-0.5 font-mono text-[10px]">
                {activeMeta.shortcut}
              </kbd>
              {activeMeta.hint && (
                <span className="opacity-75">· {activeMeta.hint}</span>
              )}
              <span className="opacity-45">· Esc = Zaznacz</span>
            </div>
          );
        })()}

      {toastMessage && (
        <div
          className={`pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-2 text-xs font-semibold shadow-lg backdrop-blur ${
            isDark
              ? 'border-[#363640] bg-[#232329]/95 text-[#e2e2e8]'
              : 'border-[#ececf0] bg-white/95 text-[#1b1b1f]'
          }`}
        >
          {toastMessage}
        </div>
      )}

      <AiAgentProgressPill
        progress={pipelineProgress}
        theme={appState.theme}
        onCancel={() => pipelineAbortRef.current?.abort()}
      />

      <Suspense fallback={null}>
        <AiPipelineInspectorModal
          open={Boolean(inspectorResult)}
          result={inspectorResult}
          theme={appState.theme}
          onClose={() => setInspectorResult(null)}
        />

        <DiagramHealthPanel
          open={healthOpen && appState.mode === 'edit'}
          theme={appState.theme}
          elements={sceneState.elements}
          selectedIds={appState.selectedIds}
          onClose={() => setHealthOpen(false)}
          onApplyHealedScene={(nextEls, msg) => {
            engine.execute({ type: 'REPLACE_ELEMENTS', payload: nextEls });
            showToast(msg);
          }}
          onSelectElements={(ids) => {
            engine.execute({ type: 'SET_SELECTION', payload: ids });
          }}
        />

        <QuickBuildersModal
          open={quickBuildersOpen}
          theme={appState.theme}
          elements={sceneState.elements}
          originX={Math.round(-appState.camera.scrollX + 240)}
          originY={Math.round(-appState.camera.scrollY + 180)}
          onClose={() => setQuickBuildersOpen(false)}
          onInsertElements={(added, msg) => {
            engine.execute({
              type: 'REPLACE_ELEMENTS',
              payload: [...sceneState.elements, ...added],
            });
            engine.execute({
              type: 'SET_SELECTION',
              payload: added.filter((e) => e.type !== 'frame').map((e) => e.id),
            });
            selectTool('select');
            showToast(msg);
          }}
        />
      </Suspense>

      {appState.mode === 'edit' && (
        <CanvasMinimapWidget
          visible={minimapVisible}
          theme={appState.theme}
          elements={sceneState.elements}
          selectedIds={appState.selectedIds}
          camera={appState.camera}
          viewportWidth={typeof window !== 'undefined' ? window.innerWidth : 1280}
          viewportHeight={typeof window !== 'undefined' ? window.innerHeight : 720}
          onToggleHide={() => setMinimapVisible(false)}
          onPanToWorldPoint={(wx, wy) => {
            const zoom = Math.max(0.1, appState.camera.zoom);
            const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
            const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
            engine.setAppState({
              camera: {
                zoom,
                scrollX: -wx + vw / (2 * zoom),
                scrollY: -wy + vh / (2 * zoom),
              },
            });
          }}
        />
      )}

      <PresentationModeOverlay
        active={presentationActive}
        theme={appState.theme}
        elements={sceneState.elements}
        currentFrameIndex={presentationSlideIdx}
        onSelectFrameIndex={setPresentationSlideIdx}
        onFocusFrame={(frame) => {
          engine.setAppState({
            camera: computeFitToContentCamera([frame], window.innerWidth, window.innerHeight),
          });
        }}
        onExit={() => setPresentationActive(false)}
      />

      <Suspense fallback={null}>
        <BatchMacrosDrawer
        open={macrosOpen && appState.mode === 'edit'}
        theme={appState.theme}
        elements={sceneState.elements}
        selectedIds={appState.selectedIds}
        camera={appState.camera}
        bookmarks={bookmarkList}
        onClose={() => setMacrosOpen(false)}
        onReplaceElements={(next, toast) => {
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: next });
          showToast(toast);
        }}
        onSetSelection={(ids, toast) => {
          engine.execute({ type: 'SET_SELECTION', payload: ids });
          if (toast) showToast(toast);
        }}
        onAddBookmark={(lbl) => {
          bookmarkRegistryRef.current.addBookmark(lbl, engine.getAppState().camera);
          setBookmarkList(bookmarkRegistryRef.current.list());
          showToast('Zapisano zakładkę widoku');
        }}
        onRemoveBookmark={(id) => {
          bookmarkRegistryRef.current.removeBookmark(id);
          setBookmarkList(bookmarkRegistryRef.current.list());
        }}
        onJumpToCamera={(cam) => {
          engine.setAppState({ camera: cam });
        }}
      />

      <CommentThreadsDrawer
        open={commentsOpen && appState.mode === 'edit'}
        theme={appState.theme}
        userName={userName}
        boardTitle={appState.canvasTitle}
        threads={commentThreads}
        selectedElements={selectedElements}
        collaborators={collaborators}
        originX={Math.round(-appState.camera.scrollX + 300)}
        originY={Math.round(-appState.camera.scrollY + 240)}
        onClose={() => setCommentsOpen(false)}
        onThreadsChange={setCommentThreads}
        onPingCollaborator={handlePingCollaborator}
        onFocusCoordinates={(wx, wy, boundId) => {
          if (boundId) {
            engine.execute({ type: 'SET_SELECTION', payload: [boundId] });
          }
          const zoom = Math.max(0.25, appState.camera.zoom);
          const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
          const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
          engine.setAppState({
            camera: {
              zoom,
              scrollX: -wx + vw / (2 * zoom),
              scrollY: -wy + vh / (2 * zoom),
            },
          });
        }}
      />

      <ViewportRulersOverlay
        visible={rulersVisible && appState.mode === 'edit'}
        theme={appState.theme}
        camera={appState.camera}
        viewportWidth={typeof window !== 'undefined' ? window.innerWidth : 1280}
        viewportHeight={typeof window !== 'undefined' ? window.innerHeight : 720}
      />

      <GraphInspectorDrawer
        open={graphInspectorOpen && appState.mode === 'edit'}
        theme={appState.theme}
        elements={sceneState.elements}
        selectedIds={appState.selectedIds}
        onClose={() => setGraphInspectorOpen(false)}
        onHighlightIds={(ids, msg) => {
          engine.execute({ type: 'SET_SELECTION', payload: ids });
          showToast(msg);
        }}
      />

      <StencilGalleryDrawer
        open={stencilGalleryOpen && appState.mode === 'edit'}
        theme={appState.theme}
        originX={Math.round(-appState.camera.scrollX + 260)}
        originY={Math.round(-appState.camera.scrollY + 200)}
        onClose={() => setStencilGalleryOpen(false)}
        onInsertElements={(els, toast) => {
          engine.execute({
            type: 'REPLACE_ELEMENTS',
            payload: [...sceneState.elements, ...els],
          });
          engine.execute({
            type: 'SET_SELECTION',
            payload: els.filter((e) => e.type !== 'frame').map((e) => e.id),
          });
          selectTool('select');
          showToast(toast);
        }}
        onApplyTheme={(themeId) => {
          const themed = applyDesignThemeToElements(
            sceneState.elements,
            themeId,
            appState.selectedIds.length > 0 ? appState.selectedIds : undefined,
          );
          engine.execute({ type: 'REPLACE_ELEMENTS', payload: themed });
          showToast('Zastosowano paletę motywu na scenie');
        }}
      />
      </Suspense>

      {collabPings.length > 0 && (
        <div
          className={`fixed bottom-14 right-4 z-50 w-80 space-y-1.5 rounded-2xl border p-3 shadow-xl backdrop-blur ${
            isDark
              ? 'border-indigo-500/40 bg-[#141626]/95 text-slate-100'
              : 'border-indigo-300 bg-white/95 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-400">
            <span>🔔 Pingi współpracy ({collabPings.length})</span>
            <button
              type="button"
              onClick={() => setCollabPings([])}
              className="opacity-70 hover:opacity-100"
            >
              Wyczyść
            </button>
          </div>
          {collabPings.slice(0, 3).map((ping) => (
            <div
              key={ping.id}
              className={`rounded-xl border p-2 text-[11px] ${
                isDark ? 'border-slate-700 bg-slate-900/60' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="font-semibold">
                {ping.fromName} → <span className="text-indigo-400">@{ping.targetName}</span>
              </div>
              <div className="mt-0.5 text-[11px] opacity-85">{ping.message}</div>
              <div className="mt-1.5 flex items-center gap-2">
                {(ping.elementId || typeof ping.x === 'number') && (
                  <button
                    type="button"
                    onClick={() => {
                      if (ping.elementId) {
                        engine.execute({ type: 'SET_SELECTION', payload: [ping.elementId] });
                      }
                      if (typeof ping.x === 'number' && typeof ping.y === 'number') {
                        const zoom = Math.max(0.25, appState.camera.zoom);
                        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
                        const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
                        engine.setAppState({
                          camera: {
                            zoom,
                            scrollX: -ping.x + vw / (2 * zoom),
                            scrollY: -ping.y + vh / (2 * zoom),
                          },
                        });
                      }
                    }}
                    className="rounded-md bg-[#6965db] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#5753d0]"
                  >
                    📍 Przejdź
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCollabPings((prev) => prev.filter((p) => p.id !== ping.id))}
                  className="ml-auto text-[10px] opacity-65 hover:opacity-100"
                >
                  Zamknij
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ShortcutsAndHelpDrawer
        open={shortcutsOpen}
        theme={appState.theme}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
