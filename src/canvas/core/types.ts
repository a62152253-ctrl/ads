export type ToolId =
  | 'select'
  | 'lasso'
  | 'hand'
  | 'zoom'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'arc'
  | 'callout'
  | 'custom'
  | 'arrow'
  | 'line'
  | 'connector'
  | 'bezier'
  | 'freedraw'
  | 'pencil'
  | 'pen'
  | 'brush'
  | 'marker'
  | 'calligraphy'
  | 'spray'
  | 'text'
  | 'image'
  | 'crop'
  | 'eraser'
  | 'knife'
  | 'frame'
  | 'note'
  | 'step'
  | 'tape'
  | 'redact'
  | 'embeddable'
  | 'eyedropper'
  | 'painter'
  | 'bucket'
  | 'measure'
  | 'screenshot'
  | 'laser';

export type ElementType =
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'triangle'
  | 'polygon'
  | 'star'
  | 'arc'
  | 'callout'
  | 'custom'
  | 'line'
  | 'arrow'
  | 'bezier'
  | 'freedraw'
  | 'pencil'
  | 'pen'
  | 'brush'
  | 'marker'
  | 'calligraphy'
  | 'spray'
  | 'text'
  | 'image'
  | 'frame'
  | 'note'
  | 'step'
  | 'tape'
  | 'redact'
  | 'embeddable';

export type FillStyle = 'none' | 'hachure' | 'cross-hatch' | 'solid';
export type StrokeStyle = 'solid' | 'dashed' | 'dotted';
export type ArrowheadType = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';
export type TextAlign = 'left' | 'center' | 'right';
export type FontFamily = 'virgil' | 'helvetica' | 'cascadia';
export type EditorMode = 'edit' | 'view' | 'zen';
export type ThemeMode = 'light' | 'dark';
export type CustomShapeKind =
  | 'heart'
  | 'cloud'
  | 'callout'
  | 'bolt'
  | 'shield'
  | 'hexagon'
  | 'database'
  | 'gear';
export type GridStyle = 'lines' | 'dots' | 'isometric';
export type EraserMode = 'whole' | 'split';
export type ImageCropShape = 'rect' | 'rounded' | 'circle' | 'hex';
export type StepPreset = 'number' | 'check' | 'cross' | 'warn' | 'star';
export type RedactMode = 'pixelate' | 'blur' | 'solid';
export type BlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'soft-light';
export type HorizontalConstraint = 'left' | 'right' | 'left_right' | 'center' | 'scale';
export type VerticalConstraint = 'top' | 'bottom' | 'top_bottom' | 'center' | 'scale';
export type AutoLayoutDirection = 'none' | 'horizontal' | 'vertical' | 'wrap';
export type AutoLayoutAlign = 'start' | 'center' | 'end' | 'stretch';

export interface ElementConstraints {
  horizontal: HorizontalConstraint;
  vertical: VerticalConstraint;
}

export interface FrameAutoLayoutSpec {
  direction: AutoLayoutDirection;
  gap: number;
  paddingX: number;
  paddingY: number;
  alignItems?: AutoLayoutAlign;
  wrap?: boolean;
}

export interface VectorEffectsSpec {
  gradientType?: 'linear' | 'radial';
  gradientAngleDeg?: number;
  gradientStartColor?: string;
  gradientEndColor?: string;
  gradientStops?: Array<{ offset: number; color: string }>;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  softBlurPx?: number;
}

export interface RichTextRun {
  start: number;
  end: number;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  color?: string;
  underline?: boolean;
}

export interface PrototypeLinkSpec {
  targetFrameId: string;
  trigger?: 'click' | 'hover';
  transition?: 'instant' | 'slide' | 'dissolve';
}

export interface RedlineSegment {
  axis: 'x' | 'y';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  label: string;
}

export interface RedlineMeasureOverlay {
  sourceBox: BoundingBox;
  targetBox?: BoundingBox;
  segments: RedlineSegment[];
}

export interface BezierNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
}

export interface MeasureReadout {
  start: Point;
  end: Point;
  dx: number;
  dy: number;
  distance: number;
  angleDeg: number;
}

export interface EyedropperPreview {
  point: Point;
  color: string;
  targetName?: string;
}

export interface CopiedStyleSnapshot {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: number;
  roundness: boolean;
  cornerRadius?: number;
  blendMode?: BlendMode;
  effects?: VectorEffectsSpec;
  opacity: number;
  fontSize?: number;
  fontFamily?: FontFamily;
  textAlign?: TextAlign;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface Point {
  x: number;
  y: number;
  pressure?: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementBinding {
  id: string;
  type: 'arrow' | 'text';
}

export interface ArrowEndBinding {
  elementId: string;
  focus: number;
  gap: number;
}

export interface ImageCrop {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BaseElement {
  id: string;
  type: ElementType;

  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;

  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: number;
  roundness: boolean;
  opacity: number;

  seed: number;
  version: number;
  versionNonce: number;
  updated?: number;

  groupIds: string[];
  frameId: string | null;
  boundElements: ElementBinding[];

  locked: boolean;
  isDeleted: boolean;
  link: string | null;

  points?: Point[];
  startBinding?: ArrowEndBinding | null;
  endBinding?: ArrowEndBinding | null;
  startArrowhead?: ArrowheadType;
  endArrowhead?: ArrowheadType;
  elbowed?: boolean;

  text?: string;
  fontSize?: number;
  fontFamily?: FontFamily;
  textAlign?: TextAlign;
  containerId?: string | null;

  fileId?: string | null;
  crop?: ImageCrop | null;
  cropShape?: ImageCropShape;

  url?: string;
  name?: string;
  polygonSides?: number;
  starInnerRatio?: number;
  customKind?: CustomShapeKind;
  startAngle?: number;
  endAngle?: number;
  tailPoint?: Point;
  bezierNodes?: BezierNode[];
  closed?: boolean;
  revealed?: boolean;
  redactMode?: RedactMode;
  stepPreset?: StepPreset;
  layerHidden?: boolean;
  cornerRadius?: number;
  blendMode?: BlendMode;
  effects?: VectorEffectsSpec;
  clipContent?: boolean;
  autoLayout?: FrameAutoLayoutSpec;
  constraints?: ElementConstraints;
  componentId?: string | null;
  isComponentMaster?: boolean;
  isMask?: boolean;
  prototypeLink?: PrototypeLinkSpec | null;
  lineHeight?: number;
  letterSpacing?: number;
  richTextRuns?: RichTextRun[];
  customData?: Record<string, unknown>;
}

export type ElementInput = Partial<BaseElement> & {
  type: ElementType;
  x: number;
  y: number;
};

export type ElementPatch = Partial<BaseElement>;

export interface BinaryFileData {
  id: string;
  mimeType: string;
  dataURL: string;
  width: number;
  height: number;
  createdAt: number;
}

export interface CameraState {
  scrollX: number;
  scrollY: number;
  zoom: number;
}

export interface StyleDefaults {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: number;
  roundness: boolean;
  opacity: number;
  fontSize: number;
  fontFamily: FontFamily;
  textAlign: TextAlign;
  startArrowhead: ArrowheadType;
  endArrowhead: ArrowheadType;
  elbowed: boolean;
  polygonSides: number;
  starInnerRatio: number;
  customKind: CustomShapeKind;
  startAngle: number;
  endAngle: number;
  stepPreset: StepPreset;
  redactMode: RedactMode;
  cropShape: ImageCropShape;
  freehandSmoothing: number;
  autoShapeDraw: boolean;
  eraserMode: EraserMode;
  calligraphyAngleDeg: number;
  sprayRadius: number;
  cornerRadius?: number;
  blendMode?: BlendMode;
  effects?: VectorEffectsSpec;
  lineHeight?: number;
  letterSpacing?: number;
}

export interface AppStateData {
  activeTool: ToolId;
  toolLocked: boolean;
  selectedIds: string[];
  hoveredId: string | null;
  editingTextId: string | null;
  croppingImageId: string | null;
  copiedStyle: CopiedStyleSnapshot | null;
  mode: EditorMode;
  theme: ThemeMode;
  gridEnabled: boolean;
  gridSize: number;
  gridStyle: GridStyle;
  snapToObjects: boolean;
  penMode: boolean;
  showMinimap: boolean;
  camera: CameraState;
  currentStyle: StyleDefaults;
  canvasTitle: string;
}

export interface SceneData {
  elements: BaseElement[];
  files: Record<string, BinaryFileData>;
  appState?: Partial<AppStateData>;
}

export type CommandSource =
  | 'user'
  | 'ai'
  | 'plugin'
  | 'workflow'
  | 'copilot'
  | 'code'
  | 'semantic'
  | 'sync'
  | 'system';

export interface CanvasCommand {
  id?: string;
  type: string;
  source?: CommandSource;
  actorId?: string;
  payload?: unknown;
  transactionId?: string;
  expectedRevision?: number;
  recordHistory?: boolean;
  allowLocked?: boolean;
  capabilityTokens?: string[];
  timestamp?: number;
}

export interface CommandResult {
  success: boolean;
  affectedIds?: string[];
  error?: string;
  data?: unknown;
}

export type SceneListener = (scene: SceneData, appState: AppStateData) => void;

export interface ToolPointerEvent {
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  pressure: number;
  button: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  pointerType: string;
}

export interface ToolContext {
  getScene: () => SceneData;
  getAppState: () => AppStateData;
  getElements: () => BaseElement[];
  setAppState: (patch: Partial<AppStateData>) => void;
  execute: (command: CanvasCommand) => CommandResult;
  createElement: (input: ElementInput) => string;
  updateElement: (id: string, patch: ElementPatch, recordHistory?: boolean) => void;
  deleteElements: (ids: string[]) => void;
  setSelection: (ids: string[]) => void;
  setPreviewElement: (el: BaseElement | null) => void;
  setMarqueeBox: (box: BoundingBox | null) => void;
  setLassoPoints?: (points: Point[] | null) => void;
  setKnifeLine?: (line: [Point, Point] | null) => void;
  setEraserTrail?: (points: Point[] | null, pendingIds?: string[]) => void;
  setSmartPortsHint?: (
    ports: Array<{ id: string; point: Point; side: 'top' | 'right' | 'bottom' | 'left'; active?: boolean }> | null,
  ) => void;
  setSnapGuidesOverlay?: (
    guides: Array<{ axis: 'x' | 'y'; position: number; start: number; end: number; label?: string }> | null,
  ) => void;
  setMeasureOverlay?: (measure: MeasureReadout | null) => void;
  setRedlineOverlay?: (overlay: RedlineMeasureOverlay | null) => void;
  setEyedropperPreview?: (preview: EyedropperPreview | null) => void;
  sampleCanvasPixel?: (worldX: number, worldY: number) => string | null;
  captureRegionPng?: (box: BoundingBox) => Promise<void>;
  notifyStatus?: (message: string) => void;
  openTextEditor: (id: string) => void;
  openImagePicker: (worldX: number, worldY: number) => void;
  addLaserPoint: (point: Point) => void;
  requestRender: () => void;
}

export interface CanvasTool {
  id: string;
  label: string;
  shortcut?: string;

  activate(context: ToolContext): void;
  deactivate(): void;

  onPointerDown(event: ToolPointerEvent): void;
  onPointerMove(event: ToolPointerEvent): void;
  onPointerUp(event: ToolPointerEvent): void;

  onKeyDown(event: KeyboardEvent): void;
  cancel(): void;
}

export type LibraryCategoryId =
  | 'flowchart'
  | 'architecture'
  | 'database'
  | 'ui_web'
  | 'ui_mobile'
  | 'uml'
  | 'security_devops'
  | 'ai_data'
  | 'product_ux'
  | 'annotations';

export interface LibraryItem {
  id: string;
  name: string;
  elements: BaseElement[];
  createdAt: number;
  category?: LibraryCategoryId;
  tags?: string[];
  description?: string;
}

export interface Collaborator {
  id: string;
  name: string;
  color: string;
  cursor?: Point;
  selectedIds?: string[];
  selectedElementIds?: string[];
  lastSeen: number;
}
