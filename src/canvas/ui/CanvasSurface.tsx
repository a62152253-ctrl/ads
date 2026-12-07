import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type {
  AppStateData,
  BaseElement,
  BinaryFileData,
  BoundingBox,
  Collaborator,
  EyedropperPreview,
  MeasureReadout,
  Point,
  RedlineMeasureOverlay,
} from '../core/types';
import { sanitizeEmbedUrl } from '../elements/EmbeddableElement';
import type { SnapGuide } from '../editing/SnappingEngine';
import { findTopElementAt } from '../geometry/HitTest';
import { CanvasRenderer } from '../rendering/CanvasRenderer';
import { renderInteractionOverlay, type LaserPoint } from '../rendering/OverlayRenderer';
import {
  LayerInvalidationController,
  RenderScheduler,
} from '../rendering/RenderScheduler';
import { ToolRegistry } from '../tools/ToolRegistry';
import { screenToWorld, worldToScreen } from '../viewport/CoordinateSystem';
import { PanController } from '../viewport/PanController';
import { handleWheelCamera } from '../viewport/ScrollController';
import { ViewportGestures } from '../viewport/ViewportGestures';
import { isFrontendCodeEnabled } from '../smart/codeBridge';
import { evaluateSmartBlock, isSmartBlockElement } from '../smart/coreRegistry';
import { parseWorkspaceUri } from '../workspace/WorkspaceCanvasBridge';
import { LiveHtmlOverlay } from './LiveHtmlOverlay';

interface CanvasSurfaceProps {
  elements: BaseElement[];
  files: Record<string, BinaryFileData>;
  appState: AppStateData;
  previewElement: BaseElement | null;
  croppingElement?: BaseElement | null;
  marqueeBox: BoundingBox | null;
  snapGuides: SnapGuide[];
  laserTrail: LaserPoint[];
  collaborators: Collaborator[];
  bindHighlightId: string | null;
  lassoPoints?: Point[] | null;
  knifeLine?: [Point, Point] | null;
  eraserTrail?: Point[] | null;
  pendingEraseIds?: string[];
  smartPortsHint?: Array<{ id: string; point: Point; side: 'top' | 'right' | 'bottom' | 'left'; active?: boolean }> | null;
  measureOverlay?: MeasureReadout | null;
  redlineOverlay?: RedlineMeasureOverlay | null;
  eyedropperPreview?: EyedropperPreview | null;
  onPrototypeNavigate?: (targetFrameId: string) => void;
  hoverCursor: string | null;
  toolRegistry: ToolRegistry;
  editingTextElement: BaseElement | null;
  onCommitText: (id: string, text: string) => void;
  onCancelText: () => void;
  onOpenTextEditor: (id: string) => void;
  onOpenCodeEditor?: (id: string) => void;
  onQuickSmartPropChange?: (id: string, patch: Record<string, unknown>) => void;
  onOpenAiNotes?: (id?: string) => void;
  onCreateTextAt?: (world: Point) => void;
  onOpenCropEditor?: (id: string) => void;
  onToggleTapeReveal?: (id: string) => void;
  onOpenWorkspaceUri?: (uri: string) => void;
  onRegisterPixelSampler?: (
    sampler: (worldX: number, worldY: number) => string | null,
  ) => void;
  onCameraChange: (patch: Partial<AppStateData['camera']>) => void;
  onCursorBroadcast: (world: Point) => void;
  onContextMenuOpen: (x: number, y: number, world: Point) => void;
  onDropFiles: (files: FileList, world: Point) => void;
}

function sanitizeExternalHref(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function CanvasSurface(props: CanvasSurfaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const rendererRef = useRef(new CanvasRenderer());
  const sceneSchedulerRef = useRef(new RenderScheduler());
  const overlaySchedulerRef = useRef(new RenderScheduler());
  const layerControllerRef = useRef(new LayerInvalidationController());
  const panRef = useRef(new PanController());
  const gesturesRef = useRef(new ViewportGestures());
  const spacePressedRef = useRef(false);

  const [textValue, setTextValue] = useState('');
  const [imageTick, setImageTick] = useState(0);
  const [spacePressed, setSpacePressed] = useState(false);
  const onCameraChangeRef = useRef(props.onCameraChange);
  onCameraChangeRef.current = props.onCameraChange;

  const cameraRef = useRef(props.appState.camera);
  cameraRef.current = props.appState.camera;
  const registerPixelSampler = props.onRegisterPixelSampler;

  useEffect(() => {
    if (props.editingTextElement) {
      setTextValue(props.editingTextElement.text ?? '');
      setTimeout(() => textAreaRef.current?.focus(), 0);
    }
  }, [props.editingTextElement]);

  useEffect(() => {
    registerPixelSampler?.((worldX: number, worldY: number) => {
      const sceneCanvas = sceneCanvasRef.current;
      if (!sceneCanvas) return null;
      const ctx = sceneCanvas.getContext('2d');
      if (!ctx) return null;
      const dpr = window.devicePixelRatio || 1;
      const scr = worldToScreen(worldX, worldY, cameraRef.current);
      const px = Math.floor(scr.x * dpr);
      const py = Math.floor(scr.y * dpr);
      if (px < 0 || py < 0 || px >= sceneCanvas.width || py >= sceneCanvas.height) {
        return null;
      }
      try {
        const data = ctx.getImageData(px, py, 1, 1).data;
        const hex = (n: number) => n.toString(16).padStart(2, '0');
        return `#${hex(data[0])}${hex(data[1])}${hex(data[2])}`;
      } catch {
        return null;
      }
    });
  }, [registerPixelSampler]);

  useEffect(() => {
    const isInputFocused = () => {
      const el = document.activeElement as HTMLElement | null;
      return Boolean(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isInputFocused()) {
        spacePressedRef.current = true;
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
        setSpacePressed(false);
      }
    };
    const onBlur = () => {
      spacePressedRef.current = false;
      setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    const overlay = overlayCanvasRef.current;
    if (!overlay) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
      const rect = overlay.getBoundingClientRect();
      const next = handleWheelCamera(
        {
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          shiftKey: e.shiftKey,
          offsetX: e.clientX - rect.left,
          offsetY: e.clientY - rect.top,
        },
        cameraRef.current,
      );
      onCameraChangeRef.current(next);
    };
    overlay.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => overlay.removeEventListener('wheel', onNativeWheel);
  }, []);

  const editingTextId = props.editingTextElement?.id;
  const {
    camera,
    theme,
    gridEnabled,
    gridSize,
    gridStyle,
    selectedIds,
    hoveredId,
  } = props.appState;

  const drawSceneLayer = useCallback(() => {
    const container = containerRef.current;
    const sceneCanvas = sceneCanvasRef.current;
    if (!container || !sceneCanvas) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (sceneCanvas.width !== width * dpr || sceneCanvas.height !== height * dpr) {
      sceneCanvas.width = width * dpr;
      sceneCanvas.height = height * dpr;
    }

    const sceneCtx = sceneCanvas.getContext('2d');
    if (!sceneCtx) return;

    const visibleElements = props.previewElement
      ? [...props.elements, props.previewElement]
      : props.elements;

    const sceneToRender = editingTextId
      ? visibleElements.filter(
          (e) => !(e.id === editingTextId && e.type === 'text'),
        )
      : visibleElements;

    sceneCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rendererRef.current.renderScene(
      sceneCtx,
      width,
      height,
      sceneToRender,
      props.files,
      camera,
      theme,
      gridEnabled,
      gridSize,
      () => setImageTick((t) => t + 1),
      gridStyle,
    );
    layerControllerRef.current.recordSceneRendered(
      `${props.elements.length}:${camera.scrollX}:${camera.scrollY}:${camera.zoom}:${theme}:${gridEnabled}:${gridSize}:${gridStyle}:${editingTextId ?? ''}:${imageTick}:${Boolean(props.previewElement)}`,
    );
  }, [
    props.elements,
    props.files,
    props.previewElement,
    editingTextId,
    camera,
    theme,
    gridEnabled,
    gridSize,
    gridStyle,
    imageTick,
  ]);

  const drawOverlayLayer = useCallback(() => {
    const container = containerRef.current;
    const overlayCanvas = overlayCanvasRef.current;
    if (!container || !overlayCanvas) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (overlayCanvas.width !== width * dpr || overlayCanvas.height !== height * dpr) {
      overlayCanvas.width = width * dpr;
      overlayCanvas.height = height * dpr;
    }

    const overlayCtx = overlayCanvas.getContext('2d');
    if (!overlayCtx) return;

    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const selectedSet = new Set(selectedIds);
    const selectedElements = props.elements.filter((e) => selectedSet.has(e.id));
    const hoveredElement = hoveredId
      ? props.elements.find((e) => e.id === hoveredId) ?? null
      : null;

    renderInteractionOverlay(overlayCtx, width, height, {
      camera,
      theme,
      selectedElements,
      hoveredElement,
      previewElement: props.previewElement,
      croppingElement: props.croppingElement,
      marqueeBox: props.marqueeBox,
      snapGuides: props.snapGuides,
      laserTrail: props.laserTrail,
      collaborators: props.collaborators,
      bindHighlightId: props.bindHighlightId,
      allElements: props.elements,
      lassoPoints: props.lassoPoints,
      knifeLine: props.knifeLine,
      eraserTrail: props.eraserTrail,
      pendingEraseIds: props.pendingEraseIds,
      smartPortsHint: props.smartPortsHint,
      measureOverlay: props.measureOverlay,
      redlineOverlay: props.redlineOverlay,
      eyedropperPreview: props.eyedropperPreview,
    });
    layerControllerRef.current.recordOverlayRendered(
      `${selectedIds.join(',')}:${hoveredId ?? ''}:${props.bindHighlightId ?? ''}:${props.collaborators.length}`,
    );
  }, [
    props.elements,
    props.previewElement,
    props.croppingElement,
    props.marqueeBox,
    props.snapGuides,
    props.laserTrail,
    props.collaborators,
    props.bindHighlightId,
    props.lassoPoints,
    props.knifeLine,
    props.eraserTrail,
    props.pendingEraseIds,
    props.smartPortsHint,
    props.measureOverlay,
    props.redlineOverlay,
    props.eyedropperPreview,
    camera,
    theme,
    selectedIds,
    hoveredId,
  ]);

  useEffect(() => {
    sceneSchedulerRef.current.schedule(drawSceneLayer);
  }, [drawSceneLayer]);

  useEffect(() => {
    overlaySchedulerRef.current.schedule(drawOverlayLayer);
  }, [drawOverlayLayer]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => {
      sceneSchedulerRef.current.schedule(drawSceneLayer);
      overlaySchedulerRef.current.schedule(drawOverlayLayer);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      sceneSchedulerRef.current.cancel();
      overlaySchedulerRef.current.cancel();
    };
  }, [drawSceneLayer, drawOverlayLayer]);

  const toPointerEvent = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const world = screenToWorld(sx, sy, props.appState.camera);
    return {
      screenX: sx,
      screenY: sy,
      worldX: world.x,
      worldY: world.y,
      pressure: e.pressure || 0.5,
      button: e.button,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      pointerType: e.pointerType,
    };
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    if (props.editingTextElement) {
      props.onCommitText(props.editingTextElement.id, textValue);
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointers or non-capturable devices
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    gesturesRef.current.trackDown(e.pointerId, sx, sy);
    if (gesturesRef.current.getActivePointerCount() === 2) {
      return;
    }

    if (spacePressedRef.current || e.button === 1) {
      panRef.current.start(sx, sy, props.appState.camera);
      return;
    }

    if (props.appState.mode === 'view' || props.appState.mode === 'zen') {
      const world = screenToWorld(sx, sy, props.appState.camera);
      const hit = findTopElementAt(props.elements, world, props.appState.camera.zoom);
      if (hit?.prototypeLink?.targetFrameId) {
        props.onPrototypeNavigate?.(hit.prototypeLink.targetFrameId);
        return;
      }
      if (hit?.type === 'tape') {
        props.onToggleTapeReveal?.(hit.id);
        return;
      }
      if (hit?.link) {
        if (parseWorkspaceUri(hit.link)) {
          props.onOpenWorkspaceUri?.(hit.link);
          return;
        }
        const safe = sanitizeExternalHref(hit.link);
        if (safe) {
          window.open(safe, '_blank', 'noopener,noreferrer');
          return;
        }
      }
      if (props.appState.activeTool === 'hand') {
        panRef.current.start(sx, sy, props.appState.camera);
      }
      return;
    }

    if (props.appState.penMode && e.pointerType === 'touch') {
      panRef.current.start(sx, sy, props.appState.camera);
      return;
    }

    const pe = toPointerEvent(e);
    props.toolRegistry.getActive()?.onPointerDown(pe);
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const pinchCam = gesturesRef.current.trackMove(
      e.pointerId,
      sx,
      sy,
      props.appState.camera,
    );
    if (pinchCam) {
      props.onCameraChange(pinchCam);
      return;
    }

    if (panRef.current.isPanning()) {
      const patch = panRef.current.move(sx, sy);
      if (patch) props.onCameraChange(patch);
      return;
    }

    const pe = toPointerEvent(e);
    props.onCursorBroadcast({ x: pe.worldX, y: pe.worldY });
    props.toolRegistry.getActive()?.onPointerMove(pe);
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    gesturesRef.current.trackUp(e.pointerId);
    if (panRef.current.isPanning()) {
      panRef.current.end();
      return;
    }
    props.toolRegistry.getActive()?.onPointerUp(toPointerEvent(e));
  };

  const handleDoubleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    if (props.appState.mode !== 'edit') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const world = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      props.appState.camera,
    );
    const hit = findTopElementAt(
      props.elements,
      world,
      props.appState.camera.zoom,
    );
    if (
      hit &&
      (hit.type === 'text' ||
        hit.type === 'line' ||
        hit.type === 'arrow' ||
        hit.type === 'frame')
    ) {
      props.onOpenTextEditor(hit.id);
    } else if (
      hit &&
      (isSmartBlockElement(hit) ||
        hit.type === 'rectangle' ||
        hit.type === 'diamond' ||
        hit.type === 'ellipse' ||
        hit.type === 'triangle' ||
        hit.type === 'polygon' ||
        hit.type === 'star' ||
        hit.type === 'callout' ||
        hit.type === 'step' ||
        hit.type === 'tape' ||
        hit.type === 'note')
    ) {
      if (props.onOpenCodeEditor) {
        props.onOpenCodeEditor(hit.id);
      } else {
        props.onOpenTextEditor(hit.id);
      }
    } else if (hit && hit.type === 'image') {
      props.onOpenCropEditor?.(hit.id);
    } else if (!hit && props.appState.activeTool === 'select') {
      props.onCreateTextAt?.(world);
    }
  };

  const handleContextMenu = (e: MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const world = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      props.appState.camera,
    );
    props.onContextMenuOpen(e.clientX, e.clientY, world);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const world = screenToWorld(
      e.clientX - rect.left,
      e.clientY - rect.top,
      props.appState.camera,
    );
    props.onDropFiles(e.dataTransfer.files, world);
  };

  const cursor =
    spacePressed || props.appState.activeTool === 'hand'
      ? panRef.current.isPanning()
        ? 'grabbing'
        : 'grab'
      : props.hoverCursor ??
        (props.appState.activeTool === 'select'
          ? 'default'
          : props.appState.activeTool === 'text'
            ? 'text'
            : props.appState.activeTool === 'zoom'
              ? 'zoom-in'
              : 'crosshair');

  const embedElements = props.elements.filter(
    (e) => !e.isDeleted && e.type === 'embeddable' && e.url,
  );

  const selectedWithLink =
    props.appState.selectedIds.length === 1
      ? props.elements.find(
          (e) => e.id === props.appState.selectedIds[0] && Boolean(e.link),
        ) ?? null
      : null;

  const selectedTape =
    props.appState.selectedIds.length === 1
      ? props.elements.find(
          (e) => e.id === props.appState.selectedIds[0] && e.type === 'tape',
        ) ?? null
      : null;

  const singleSelected =
    props.appState.selectedIds.length === 1 &&
    !props.editingTextElement &&
    !props.croppingElement
      ? props.elements.find((e) => !e.isDeleted && e.id === props.appState.selectedIds[0]) ?? null
      : null;

  const canOpenCodeBar = Boolean(
    singleSelected &&
      (isSmartBlockElement(singleSelected) ||
        singleSelected.type === 'rectangle' ||
        singleSelected.type === 'diamond' ||
        singleSelected.type === 'ellipse' ||
        singleSelected.type === 'triangle' ||
        singleSelected.type === 'polygon' ||
        singleSelected.type === 'star' ||
        singleSelected.type === 'callout' ||
        singleSelected.type === 'note' ||
        singleSelected.type === 'step'),
  );

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
      className="relative h-full w-full overflow-hidden"
    >
      <canvas ref={sceneCanvasRef} className="absolute inset-0 h-full w-full" />

      <LiveHtmlOverlay elements={props.elements} camera={props.appState.camera} />

      {/* Sandboxed iframe overlays for Embeddable elements */}
      {embedElements.map((el) => {
        const screen = worldToScreen(el.x, el.y, props.appState.camera);
        const safeUrl = el.url ? sanitizeEmbedUrl(el.url) : null;
        if (!safeUrl) return null;
        return (
          <iframe
            key={el.id}
            src={safeUrl}
            title={`Embed ${el.id}`}
            sandbox="allow-scripts allow-same-origin allow-popups"
            style={{
              left: screen.x,
              top: screen.y,
              width: el.width * props.appState.camera.zoom,
              height: el.height * props.appState.camera.zoom,
              pointerEvents:
                props.appState.mode === 'view' ? 'auto' : 'none',
            }}
            className="absolute z-10 rounded-lg border border-indigo-400/50 bg-white"
          />
        );
      })}

      <canvas
        ref={overlayCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        style={{ cursor }}
        className="absolute inset-0 z-10 h-full w-full touch-none"
      />

      {selectedWithLink && selectedWithLink.link && (() => {
        const wsParsed = parseWorkspaceUri(selectedWithLink.link);
        const badgePos = worldToScreen(
          selectedWithLink.x + selectedWithLink.width,
          selectedWithLink.y - 28,
          props.appState.camera,
        );
        if (wsParsed) {
          return (
            <button
              type="button"
              onClick={() => props.onOpenWorkspaceUri?.(selectedWithLink.link!)}
              style={{ left: Math.max(8, badgePos.x - 132), top: badgePos.y }}
              className="absolute z-30 flex items-center gap-1 rounded-lg border border-indigo-400/60 bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-[#4338ca] shadow-md backdrop-blur hover:bg-[#e0dfff]"
            >
              <span>↗ Otwórz w Workspace</span>
            </button>
          );
        }
        const safeHref = sanitizeExternalHref(selectedWithLink.link);
        if (!safeHref) return null;
        return (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            style={{ left: badgePos.x - 90, top: badgePos.y }}
            className="absolute z-30 flex items-center gap-1 rounded-lg border border-indigo-400/50 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#4338ca] shadow-md backdrop-blur hover:bg-[#e0dfff]"
          >
            <span>↗ Otwórz link</span>
          </a>
        );
      })()}

      {selectedTape && props.onToggleTapeReveal && (() => {
        const badgePos = worldToScreen(
          selectedTape.x,
          selectedTape.y - 30,
          props.appState.camera,
        );
        return (
          <button
            type="button"
            onClick={() => props.onToggleTapeReveal?.(selectedTape.id)}
            style={{ left: badgePos.x, top: badgePos.y }}
            className="absolute z-30 flex items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 shadow-md backdrop-blur hover:bg-amber-100"
          >
            <span>{selectedTape.revealed ? 'Zasłoń taśmą' : 'Odkryj spoiler'}</span>
          </button>
        );
      })()}

      {canOpenCodeBar && singleSelected && props.onOpenCodeEditor && (() => {
        const barPos = worldToScreen(
          singleSelected.x + singleSelected.width / 2,
          singleSelected.y,
          props.appState.camera,
        );
        const topY = Math.max(58, barPos.y - 42);
        const smartEval = evaluateSmartBlock(singleSelected);
        const isHtmlActive = isFrontendCodeEnabled(singleSelected);
        const isDarkTheme = props.appState.theme === 'dark';
        const firstBool = smartEval?.manifest.propsSchema.find((p) => p.type === 'boolean');
        const hasVariant = smartEval?.manifest.propsSchema.some((p) => p.key === 'variant');
        const currentVariant = String(smartEval?.instance.props.variant ?? 'standard');
        const nextVariant =
          currentVariant === 'compact'
            ? 'standard'
            : currentVariant === 'standard'
              ? 'detailed'
              : 'compact';

        return (
          <div
            style={{ left: barPos.x, top: topY, transform: 'translateX(-50%)' }}
            className={`absolute z-30 flex items-center gap-1 rounded-xl border px-1.5 py-1 text-[11px] shadow-lg backdrop-blur ${
              isDarkTheme
                ? 'border-[#363640] bg-[#1e1e26]/95 text-slate-100'
                : 'border-slate-200 bg-white/95 text-slate-800'
            }`}
          >
            <button
              type="button"
              onClick={() => props.onOpenCodeEditor?.(singleSelected.id)}
              title="Edytuj kod HTML + CSS tego elementu (dwuklik)"
              className={`flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                isHtmlActive
                  ? 'bg-emerald-500 text-white'
                  : 'bg-[#6965db] text-white hover:bg-[#5753d0]'
              }`}
            >
              <span>{'</>'}</span>
              <span>{isHtmlActive ? 'HTML+CSS ✓' : 'Kod HTML+CSS'}</span>
            </button>
            <button
              type="button"
              onClick={() => props.onOpenTextEditor(singleSelected.id)}
              className="rounded-lg px-2 py-0.5 text-[10px] font-semibold hover:bg-slate-500/15"
            >
              ✎ Tekst
            </button>
            {props.onOpenAiNotes && (
              <button
                type="button"
                onClick={() => props.onOpenAiNotes?.(singleSelected.id)}
                title="Rozwiń w powiązane notatki przez Puter AI"
                className="rounded-lg bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-bold text-fuchsia-600 hover:bg-fuchsia-500/25"
              >
                ✨ AI
              </button>
            )}
            {hasVariant && props.onQuickSmartPropChange && (
              <button
                type="button"
                onClick={() =>
                  props.onQuickSmartPropChange?.(singleSelected.id, { variant: nextVariant })
                }
                title="Zmień wariant widoku bloku"
                className="rounded-lg bg-slate-500/10 px-2 py-0.5 text-[10px] font-medium hover:bg-slate-500/20"
              >
                {currentVariant}
              </button>
            )}
            {firstBool && props.onQuickSmartPropChange && (
              <button
                type="button"
                onClick={() => {
                  const cur = Boolean(
                    smartEval?.instance.props[firstBool.key] ?? firstBool.defaultValue,
                  );
                  props.onQuickSmartPropChange?.(singleSelected.id, {
                    [firstBool.key]: !cur,
                  });
                }}
                className={`rounded-lg px-2 py-0.5 text-[10px] font-medium ${
                  smartEval?.instance.props[firstBool.key] ?? firstBool.defaultValue
                    ? 'bg-indigo-500/15 text-[#6965db]'
                    : 'bg-slate-500/10 opacity-70'
                }`}
              >
                {firstBool.label.split(' ')[0]}:{' '}
                {smartEval?.instance.props[firstBool.key] ?? firstBool.defaultValue ? '✓' : '✕'}
              </button>
            )}
          </div>
        );
      })()}

      {props.editingTextElement && (() => {
        const el = props.editingTextElement;
        const isLinear = el.type === 'arrow' || el.type === 'line';
        const isShape =
          el.type === 'rectangle' ||
          el.type === 'diamond' ||
          el.type === 'ellipse' ||
          el.type === 'triangle' ||
          el.type === 'polygon' ||
          el.type === 'star' ||
          el.type === 'callout' ||
          el.type === 'step' ||
          el.type === 'tape';
        const worldX = isLinear || isShape
          ? el.x + el.width / 2 - 90
          : el.x + (el.type === 'note' ? 10 : 0);
        const worldY = isLinear || isShape
          ? el.y + el.height / 2 - 20
          : el.y + (el.type === 'frame' ? -26 : el.type === 'note' ? 10 : 0);
        const pos = worldToScreen(worldX, worldY, props.appState.camera);
        const isDarkTheme = props.appState.theme === 'dark';
        const useLightSurface =
          el.type === 'note' ||
          el.type === 'tape' ||
          (!isDarkTheme && el.strokeColor !== '#ffffff') ||
          (isDarkTheme && el.strokeColor === '#1e1e1e');
        const textColor = el.type === 'note' || el.type === 'tape' ? '#1e293b' : el.strokeColor;
        return (
          <textarea
            ref={textAreaRef}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            onBlur={() => props.onCommitText(el.id, textValue)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                props.onCancelText();
              } else if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                props.onCommitText(el.id, textValue);
              }
            }}
            placeholder="Wpisz tekst..."
            style={{
              left: pos.x,
              top: pos.y,
              color: textColor,
              textAlign: isLinear || isShape ? 'center' : 'left',
              fontSize: `${(el.fontSize ?? 20) * props.appState.camera.zoom}px`,
            }}
            className={`absolute z-40 min-w-[180px] resize-none rounded-lg border-2 border-[#6965db] px-2.5 py-1.5 leading-tight shadow-lg outline-none ${
              useLightSurface ? 'bg-white/95' : 'bg-[#1e1e26]/95'
            }`}
            rows={2}
          />
        );
      })()}
    </div>
  );
}
