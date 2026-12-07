import type {
  BaseElement,
  BinaryFileData,
  BoundingBox,
  CameraState,
  ElementType,
  FillStyle,
  FontFamily,
  Point,
  StrokeStyle,
  ThemeMode,
  ToolId,
} from '../../core/types';
import type { ChartKind } from '../../connectors/ChartImporter';
import type { AutoLayoutDirection } from '../../connectors/AutoLayoutEngine';
import type { SmartCategoryId } from '../../smart/types';

export type PipelineStageNumber =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16;

export type PipelineStageStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'skipped'
  | 'failed'
  | 'cancelled';

export interface PipelineStageInfo {
  stage: PipelineStageNumber;
  key: string;
  title: string;
  status: PipelineStageStatus;
  startedAt?: number;
  endedAt?: number;
  durationMs?: number;
  summary?: string;
  skippedReason?: string;
}

export interface PipelineProgressEvent {
  runId: string;
  currentStage: PipelineStageNumber;
  totalStages: 16;
  stageKey: string;
  stageTitle: string;
  status: PipelineStageStatus;
  detail?: string;
  percent: number;
  elapsedMs: number;
  stages: PipelineStageInfo[];
}

export type DiagramDomainType =
  | 'architecture'
  | 'flowchart'
  | 'erd'
  | 'sequence'
  | 'ui_wireframe'
  | 'dashboard'
  | 'mindmap'
  | 'sticky_notes'
  | 'kanban'
  | 'timeline'
  | 'c4_model'
  | 'security_threat'
  | 'data_pipeline'
  | 'comparison'
  | 'incident_flow'
  | 'freeform';

export type PromptComplexity = 'simple' | 'moderate' | 'complex' | 'enterprise';

export type CanvasEditScope =
  | 'create_new'
  | 'extend_existing'
  | 'modify_selected'
  | 'organize_existing'
  | 'retheme_existing'
  | 'summarize_canvas'
  | 'explain_only';

export type TargetAudience =
  | 'engineers'
  | 'architects'
  | 'product_designers'
  | 'executives'
  | 'general_team';

export interface IntentRequirement {
  id: string;
  kind: 'explicit' | 'implicit';
  category: 'component' | 'relationship' | 'grouping' | 'styling' | 'layout' | 'annotation' | 'quality';
  description: string;
  keywords: string[];
  priority: 'must' | 'should' | 'nice';
  targetRefs?: string[];
}

export interface IntentAnalysisResult {
  rawPrompt: string;
  normalizedPrompt: string;
  language: 'pl' | 'en';
  diagramType: DiagramDomainType;
  editScope: CanvasEditScope;
  purpose: string;
  expectedOutcome: string;
  complexity: PromptComplexity;
  targetAudience: TargetAudience;
  layoutPreference: AutoLayoutDirection;
  explicitRequirements: IntentRequirement[];
  implicitRequirements: IntentRequirement[];
  requestedEntities: string[];
  requestedRelationships: Array<{ fromHint: string; toHint: string; label?: string }>;
  styleHints: {
    requestedThemeId?: string;
    preferDark?: boolean;
    preferLight?: boolean;
    preferHtmlWidgets?: boolean;
    preferSketch?: boolean;
    preferClean?: boolean;
    wrapInFrames?: boolean;
  };
  architecturalConstraints?: string[];
  detectedListSteps?: string[];
  detectedFormat?: 'natural' | 'mermaid' | 'sql_ddl' | 'prisma' | 'comparison' | 'roadmap' | 'list';
  quotedLabels?: string[];
  incrementalDirective?: {
    kind: 'delete' | 'rename' | 'connect';
    targets: string[];
    newName?: string;
  };
  requiresCanvasMutation: boolean;
  confidence: number;
}

export interface CanvasSnapshotWatermark {
  snapshotId: string;
  capturedAt: number;
  revision: number;
  fingerprint: string;
  activeElementIds: string[];
  elementVersionMap: Record<string, number>;
}

export interface CanvasStyleProfile {
  theme: ThemeMode;
  dominantStroke: string;
  dominantFill: string;
  dominantFontFamily: FontFamily;
  dominantFontSize: number;
  dominantRoughness: number;
  dominantFillStyle: FillStyle;
  dominantStrokeWidth: number;
  usesSmartBlocks: boolean;
  usesHtmlWidgets: boolean;
  paletteColors: string[];
}

export interface CanvasContextAnalysis {
  watermark: CanvasSnapshotWatermark;
  activeCount: number;
  deletedCount: number;
  selectedIds: string[];
  preservedElementIds: string[];
  existingFrames: Array<{ id: string; name: string; box: BoundingBox; childIds: string[] }>;
  existingGroups: Array<{ groupId: string; memberIds: string[]; box: BoundingBox | null }>;
  existingConnections: Array<{ id: string; fromId: string | null; toId: string | null; label?: string }>;
  existingNodesSummary: Array<{
    id: string;
    type: ElementType;
    shapeId?: string;
    label: string;
    box: BoundingBox;
    frameId: string | null;
    locked: boolean;
    selected: boolean;
  }>;
  sceneBounds: BoundingBox | null;
  viewportBounds: BoundingBox & { centerX: number; centerY: number };
  recommendedOrigin: { x: number; y: number; relation: 'viewport' | 'right_of_scene' | 'below_scene' | 'right_of_selection' | 'below_selection' | 'inside_frame' };
  availableSpaceSlots: {
    viewport: Point;
    rightOfScene: Point;
    belowScene: Point;
    rightOfSelection?: Point;
    belowSelection?: Point;
  };
  styleProfile: CanvasStyleProfile;
  existingLabels: string[];
  matchedExistingNodeIds?: string[];
  unframedNodeIds?: string[];
  recommendedDesignThemeId?: string;
  semanticSceneSummary?: string;
}

export interface ExecutionPlanSection {
  id: string;
  title: string;
  role: 'container' | 'swimlane' | 'tier' | 'group';
  nodeRefs: string[];
  accentColor?: string;
  order: number;
}

export interface ExecutionPlanNode {
  ref: string;
  label: string;
  subtitle?: string;
  role: string;
  domainKind: string;
  layerIndex: number;
  orderInLayer: number;
  sectionId?: string;
  preferredShapeId?: string;
  fallbackElementType: ElementType;
  propsHint?: Record<string, unknown>;
  requiresCustomHtml?: boolean;
  customWidgetType?: string;
  customHtml?: string;
  customCss?: string;
  recommendedWidth?: number;
  recommendedHeight?: number;
  requirementIds: string[];
  existingElementId?: string;
  operation: 'create' | 'update' | 'preserve' | 'delete';
  updatePatch?: Record<string, unknown>;
  smartPropsPatch?: Record<string, unknown>;
}

export interface ExecutionPlanEdge {
  ref: string;
  fromRef: string;
  toRef: string;
  label?: string;
  protocol?: string;
  dashed?: boolean;
  elbowed?: boolean;
  bidirectional?: boolean;
  styleVariant?: 'primary' | 'secondary' | 'async' | 'error' | 'data';
  requirementIds: string[];
}

export interface ExecutionPlan {
  planId: string;
  title: string;
  summary: string;
  diagramType: DiagramDomainType;
  layoutDirection: AutoLayoutDirection;
  executionMode?: 'diagram' | 'chart' | 'tool_plan';
  chartSpec?: {
    kind: ChartKind;
    title: string;
    csvData: string;
    wrapInFrame?: boolean;
  };
  toolActions?: Array<{ tool: string; args: Record<string, unknown> }>;
  customReplyText?: string;
  sections: ExecutionPlanSection[];
  nodes: ExecutionPlanNode[];
  edges: ExecutionPlanEdge[];
  generationOrder: string[];
  requirementCoverage: Record<string, string[]>;
  expectedOutcomeDescription: string;
  warnings: string[];
}

export interface ComponentSelectionCandidate {
  nodeRef: string;
  matchStrategy: 'smart_block' | 'native_shape' | 'sticky_note' | 'template_member' | 'adapted_html';
  shapeId?: string;
  elementType: ElementType;
  category?: SmartCategoryId;
  compatibilityScore: number;
  reason: string;
  missingCapabilities: string[];
  defaultWidth: number;
  defaultHeight: number;
  selectedProps: Record<string, unknown>;
}

export interface ComponentSelectionReport {
  selections: Record<string, ComponentSelectionCandidate>;
  nativeSatisfiedCount: number;
  needsAdaptationRefs: string[];
  templateMatchId?: string;
  catalogSearchedCount: number;
}

export interface ComponentAdaptationSpec {
  nodeRef: string;
  adaptationMode: 'props_only' | 'style_override' | 'html_css_widget' | 'custom_card';
  shapeId?: string;
  propsPatch: Record<string, unknown>;
  stylePatch?: {
    strokeColor?: string;
    backgroundColor?: string;
    fillStyle?: FillStyle;
    strokeStyle?: StrokeStyle;
    fontSize?: number;
    fontFamily?: FontFamily;
    roundness?: boolean;
  };
  customHtml?: string;
  customCss?: string;
  recommendedSize?: { width: number; height: number };
  sanitized: boolean;
  validated: boolean;
  validationIssues: string[];
}

export interface ComponentAdaptationReport {
  skipped: boolean;
  skipReason?: string;
  adaptations: Record<string, ComponentAdaptationSpec>;
  customGeneratedCount: number;
  allValidated: boolean;
}

export interface PlanAuditIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  kind:
    | 'missing_requirement'
    | 'dangling_edge'
    | 'duplicate_node'
    | 'duplicate_edge'
    | 'redundant_element'
    | 'missing_section'
    | 'cycle_warning'
    | 'unlabeled_edge';
  message: string;
  affectedRefs: string[];
  autoFixed: boolean;
}

export interface PlanReEvaluationReport {
  optimizedPlan: ExecutionPlan;
  issuesFound: PlanAuditIssue[];
  addedNodes: string[];
  removedNodes: string[];
  repairedEdges: string[];
  requirementsCoveredRatio: number;
  readyForDesign: boolean;
}

export interface DesignSystemTokens {
  paletteId: string;
  paletteName: string;
  themeMode: ThemeMode;
  backgroundCanvas: string;
  surfacePrimary: string;
  surfaceSecondary: string;
  surfaceAccent: string;
  textPrimary: string;
  textSecondary: string;
  strokePrimary: string;
  strokeAccent: string;
  frameStroke: string;
  frameFill: string;
  edgePrimary: string;
  edgeAsync: string;
  edgeError: string;
  fontFamily: FontFamily;
  titleFontSize: number;
  bodyFontSize: number;
  edgeFontSize: number;
  roughness: number;
  fillStyle: FillStyle;
  gridUnit: number;
  nodeGapX: number;
  nodeGapY: number;
  framePadding: number;
}

export interface PlannedNodeGeometry {
  ref: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  fontFamily: FontFamily;
  fontSize: number;
  roundness: boolean;
  contrastRatio: number;
}

export interface PlannedEdgeRouteHint {
  ref: string;
  fromRef: string;
  toRef: string;
  fromSide: 'top' | 'right' | 'bottom' | 'left';
  toSide: 'top' | 'right' | 'bottom' | 'left';
  elbowed: boolean;
  dashed: boolean;
  strokeColor: string;
  laneOffset: number;
}

export interface PlannedSectionFrame {
  sectionId: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  backgroundColor: string;
}

export interface VisualDesignSpec {
  tokens: DesignSystemTokens;
  nodes: Record<string, PlannedNodeGeometry>;
  edges: Record<string, PlannedEdgeRouteHint>;
  frames: PlannedSectionFrame[];
  anchorOrigin: Point;
  totalEstimatedBounds: BoundingBox;
  minContrastRatio: number;
}

export interface GenerationBatchResult {
  refToElementId: Record<string, string>;
  sectionToFrameId: Record<string, string>;
  edgeRefToElementId: Record<string, string>;
  createdElementIds: string[];
  updatedElementIds: string[];
  deletedElementIds: string[];
  batchedOperationCount: number;
  renderCyclesTriggeredOnVisibleCanvas: 0;
}

export interface StructuralIssue {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  kind:
    | 'missing_planned_node'
    | 'missing_planned_edge'
    | 'broken_binding'
    | 'orphan_connector'
    | 'duplicate_node'
    | 'duplicate_edge'
    | 'invalid_frame_ref'
    | 'bidirectional_binding_mismatch'
    | 'empty_label'
    | 'preserved_element_mutated'
    | 'missing_requirement'
    | 'reverse_flow_cycle'
    | 'unframed_node'
    | 'disconnected_subgraph'
    | 'zero_generated_nodes'
    | 'tool_plan_zero_effect';
  elementId?: string;
  ref?: string;
  message: string;
}

export interface StructuralValidationReport {
  passed: boolean;
  score: number;
  nodeCount: number;
  edgeCount: number;
  frameCount: number;
  boundEdgeRatio: number;
  issues: StructuralIssue[];
}

export interface VisualIssue {
  id: string;
  severity: 'critical' | 'major' | 'minor';
  kind:
    | 'element_overlap'
    | 'text_clipped'
    | 'text_overflow'
    | 'low_contrast'
    | 'edge_crosses_node'
    | 'frame_overflow'
    | 'frame_header_collision'
    | 'alignment_jitter'
    | 'spacing_imbalance'
    | 'inconsistent_sizing'
    | 'offscreen_empty_render'
    | 'html_css_invalid'
    | 'degenerate_bounds';
  elementId: string;
  secondaryElementId?: string;
  message: string;
  suggestedFix?: string;
  metrics?: Record<string, number>;
}

export interface VisualInspectionMetrics {
  activeGeneratedCount: number;
  overlapPairCount: number;
  clippedTextCount: number;
  lowContrastCount: number;
  edgeNodeCrossingCount: number;
  frameOverflowCount: number;
  alignmentDriftPx: number;
  sizeVarianceScore: number;
  whitespaceRatio: number;
  pixelCoverageRatio: number;
  renderedOffscreen: boolean;
  offscreenWidth: number;
  offscreenHeight: number;
  renderDurationMs: number;
  edgeEdgeCrossingCount?: number;
  canvasBalanceScore?: number;
}

export interface VisualInspectionReport {
  passed: boolean;
  visualScore: number;
  metrics: VisualInspectionMetrics;
  issues: VisualIssue[];
}

export type CorrectionActionKind =
  | 'resize_to_fit_text'
  | 'resolve_overlap'
  | 'fix_contrast'
  | 'repair_binding'
  | 'reroute_connector'
  | 'normalize_label'
  | 'expand_frame'
  | 'remove_redundant'
  | 'align_siblings'
  | 'fix_html_css'
  | 'create_missing_element'
  | 'create_missing_edge'
  | 'separate_parallel_edges'
  | 'fix_reverse_flow';

export interface CorrectionAction {
  id: string;
  priority: number;
  severity: 'critical' | 'major' | 'minor';
  kind: CorrectionActionKind;
  targetElementId?: string;
  secondaryElementId?: string;
  ref?: string;
  reason: string;
  params: Record<string, unknown>;
}

export interface CorrectionPlan {
  passNumber: number;
  actions: CorrectionAction[];
  criticalCount: number;
  majorCount: number;
  minorCount: number;
  terminologyFixes: Array<{ elementId: string; before: string; after: string }>;
}

export interface CorrectionExecutionReport {
  passNumber: number;
  executedActions: number;
  skippedActions: number;
  modifiedElementIds: string[];
  removedElementIds: string[];
  createdElementIds: string[];
  preservedIntegrityOk: boolean;
  notes: string[];
}

export interface VerificationReport {
  passed: boolean;
  structuralReport: StructuralValidationReport;
  visualReport: VisualInspectionReport;
  intentAlignmentScore: number;
  overallScore: number;
  remainingCriticalCount: number;
  remainingMajorCount: number;
  correctionPassesCompleted: number;
  summary: string;
}

export type RequirementTrackStatus = 'completed' | 'incomplete' | 'modified' | 'failed';

export interface TrackedRequirementState {
  requirementId: string;
  description: string;
  status: RequirementTrackStatus;
  fulfilledByElementIds: string[];
  notes?: string;
}

export interface OptimizationDirective {
  id: string;
  kind:
    | 'global_align'
    | 'normalize_sibling_sizes'
    | 'optimize_edge_routing'
    | 'separate_parallel_edges'
    | 'rebalance_spacing'
    | 'tighten_frames'
    | 'fit_to_destination';
  targetIds: string[];
  alreadySucceeded: boolean;
  reason: string;
}

export interface ExecutionPlanUpdateReport {
  updatedPlan: ExecutionPlan;
  requirementStatuses: TrackedRequirementState[];
  completedCount: number;
  incompleteCount: number;
  modifiedCount: number;
  failedCount: number;
  discrepancies: string[];
  optimizationDirectives: OptimizationDirective[];
}

export interface LayoutOptimizationReport {
  appliedDirectives: string[];
  alignedCount: number;
  resizedToMatchCount: number;
  reroutedEdgesCount: number;
  crossingCountBefore: number;
  crossingCountAfter: number;
  overlapsRemaining: number;
  finalGeneratedBounds: BoundingBox | null;
  fitsDestinationNaturally: boolean;
}

export interface ConcurrentChangeReport {
  hasChanges: boolean;
  hasConflict: boolean;
  addedByUserIds: string[];
  modifiedByUserIds: string[];
  deletedByUserIds: string[];
  conflictingIds: string[];
  summary: string;
}

export type AiWorkTier = 'instant' | 'smart' | 'advanced' | 'autonomous';

export type PipelineAdaptiveMode = 'auto' | 'fast' | 'smart' | 'deep' | AiWorkTier;

export interface PipelineLlmTelemetry {
  llmCallCount: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  providerReportedUsage: boolean;
  llmAssistedStageNumbers: number[];
}

export interface VisionCritiqueSummary {
  usedMultimodalLlm: boolean;
  hasCapturedScreenshot: boolean;
  aestheticScore: number;
  visualHierarchyScore: number;
  promptAlignmentScore: number;
  whitespaceBalanceScore: number;
  overallCriticScore: number;
  strengths: string[];
  issues: string[];
  critiqueText: string;
}

export interface FinalDeliveryResult {
  success: boolean;
  cancelled: boolean;
  error?: string;
  runId: string;
  replyText: string;
  summary: string;
  committedToVisibleCanvas: boolean;
  registeredSingleUndoStep: boolean;
  disposedStaging: boolean;
  concurrentCheck: ConcurrentChangeReport;
  executedMode?: 'fast' | 'smart' | 'deep';
  executedTier?: AiWorkTier;
  telemetry?: PipelineLlmTelemetry;
  visionCritique?: VisionCritiqueSummary;
  finalElements?: BaseElement[];
  finalSelectedIds?: string[];
  finalCamera?: CameraState;
  finalTheme?: ThemeMode;
  finalTool?: ToolId;
  intent?: IntentAnalysisResult;
  context?: CanvasContextAnalysis;
  plan?: ExecutionPlan;
  selectionReport?: ComponentSelectionReport;
  adaptationReport?: ComponentAdaptationReport;
  reEvaluation?: PlanReEvaluationReport;
  designSpec?: VisualDesignSpec;
  generationResult?: GenerationBatchResult;
  verification?: VerificationReport;
  planUpdate?: ExecutionPlanUpdateReport;
  layoutOptimization?: LayoutOptimizationReport;
  stages: PipelineStageInfo[];
  durationMs: number;
  modelUsed: string;
}

export interface VisibleCanvasStateInput {
  elements: BaseElement[];
  files: Record<string, BinaryFileData>;
  selectedIds: string[];
  camera: CameraState;
  viewportWidth: number;
  viewportHeight: number;
  theme: ThemeMode;
  activeTool?: ToolId;
  revision?: number;
}

export interface PipelineRunOptions {
  prompt: string;
  visibleState: VisibleCanvasStateInput;
  historyTurns?: Array<{ role: 'user' | 'assistant'; text: string }>;
  modelId?: string;
  useOffline?: boolean;
  /** When true (UI Puter-only mode), requires live window.puter.ai calls and never falls back silently to offline/deterministic generation. */
  requirePuterAi?: boolean;
  wrapInFrame?: boolean;
  autoFocusViewport?: boolean;
  maxCorrectionLoops?: number;
  pipelineMode?: PipelineAdaptiveMode;
  enableVisionCritic?: boolean;
  disableOllamaRescue?: boolean;
  signal?: AbortSignal;
  getLiveVisibleState?: () => VisibleCanvasStateInput;
  onProgress?: (event: PipelineProgressEvent) => void;
}

export interface KnowledgeNodeSpec {
  ref: string;
  title: string;
  subtitle?: string;
  shapeId: string;
  layer: number;
  role: 'ingress' | 'compute' | 'data' | 'async' | 'security' | 'ai' | 'ui' | 'decision' | 'actor';
  protocol?: string;
  port?: number;
  props?: Record<string, unknown>;
}

export interface KnowledgeEdgeSpec {
  from: string;
  to: string;
  label: string;
  dashed?: boolean;
  bidir?: boolean;
  priority?: 'primary' | 'secondary' | 'telemetry';
}

export interface KnowledgeBlueprint {
  id: string;
  title: string;
  domain: DiagramDomainType;
  audience: TargetAudience;
  complexity: PromptComplexity;
  keywords: string[];
  summary: string;
  recommendedThemeId: string;
  layoutDirection: 'LR' | 'TB';
  nodes: KnowledgeNodeSpec[];
  edges: KnowledgeEdgeSpec[];
}
