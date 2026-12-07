import type { BaseElement, ThemeMode } from '../../canvas/core/types';

export type WorkspaceObjectKind =
  | 'project'
  | 'note'
  | 'database'
  | 'canvas'
  | 'ide'
  | 'keep';

export type WorkspaceRelationType =
  | 'references'
  | 'plan_for'
  | 'generated_from'
  | 'contains'
  | 'derived_from'
  | 'syncs_with';

export type NoteBlockType =
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'paragraph'
  | 'bullet_list'
  | 'numbered_list'
  | 'todo_list'
  | 'toggle'
  | 'quote'
  | 'callout'
  | 'code'
  | 'divider'
  | 'table'
  | 'kanban'
  | 'swot'
  | 'decision_adr'
  | 'metric_kpi'
  | 'timeline'
  | 'pros_cons'
  | 'mermaid'
  | 'embed_canvas'
  | 'embed_database'
  | 'image'
  | 'bookmark'
  | 'ai_summary';

export interface NoteBlockConfig {
  align?: 'left' | 'center' | 'right';
  accentColor?: string;
  backgroundColor?: string;
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'idea' | 'neutral';
  priority?: 'P0' | 'P1' | 'P2';
  tags?: string[];
  collapsed?: boolean;
  language?: string;
  filename?: string;
  showLineNumbers?: boolean;
  dividerStyle?: 'solid' | 'dashed' | 'gradient';
  compact?: boolean;
  striped?: boolean;
  widthPct?: number;
  icon?: string;
  author?: string;
  adrStatus?: 'proposed' | 'accepted' | 'deprecated' | 'superseded';
  metricUnit?: string;
  metricTrend?: 'up' | 'down' | 'flat';
  listStart?: number;
  hideCompleted?: boolean;
  canvasId?: string;
  databaseId?: string;
}

export interface NoteBlock {
  id: string;
  type: NoteBlockType;
  content: string;
  data?: Record<string, unknown>;
  config: NoteBlockConfig;
  updatedAt?: number;
}

export interface NoteDocumentData {
  blocks: NoteBlock[];
  documentConfig: {
    width: 'narrow' | 'wide' | 'full';
    fontStyle: 'sans' | 'serif' | 'mono';
    coverColor?: string;
    showOutline?: boolean;
    attachedPlanIds?: string[];
  };
  linkedCanvasId?: string | null;
}

export type DatabasePropertyType =
  | 'title'
  | 'text'
  | 'number'
  | 'currency'
  | 'percent'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'priority'
  | 'checkbox'
  | 'date'
  | 'date_range'
  | 'url'
  | 'email'
  | 'phone'
  | 'person'
  | 'rating'
  | 'slider'
  | 'duration'
  | 'relation'
  | 'rollup'
  | 'formula'
  | 'json'
  | 'created_time'
  | 'updated_time';

export interface DatabaseSelectOption {
  id: string;
  label: string;
  color: string;
}

export interface DatabasePropertySchema {
  id: string;
  name: string;
  type: DatabasePropertyType;
  width?: number;
  visible?: boolean;
  options?: DatabaseSelectOption[];
  currencyCode?: string;
  precision?: number;
  formulaExpression?: string;
  relationDatabaseId?: string;
  rollupTargetPropertyId?: string;
  rollupAggregation?: 'count' | 'sum' | 'avg';
  description?: string;
}

export type DatabaseCellValue =
  | string
  | number
  | boolean
  | string[]
  | { start: string; end: string }
  | null;

export interface DatabaseRecord {
  id: string;
  values: Record<string, DatabaseCellValue>;
  color?: string;
  createdAt: string;
  updatedAt: string;
}

export type DatabaseViewType = 'table' | 'kanban' | 'gallery' | 'calendar' | 'timeline';

export interface DatabaseViewFilter {
  propertyId: string;
  operator: 'contains' | 'equals' | 'not_equals' | 'is_true' | 'is_false' | 'gt' | 'lt';
  value: string;
}

export interface DatabaseViewConfig {
  id: string;
  name: string;
  type: DatabaseViewType;
  groupByPropertyId?: string;
  datePropertyId?: string;
  sortBy?: { propertyId: string; direction: 'asc' | 'desc' } | null;
  filters?: DatabaseViewFilter[];
  hiddenPropertyIds?: string[];
}

export interface DatabaseDocumentData {
  properties: DatabasePropertySchema[];
  records: DatabaseRecord[];
  views: DatabaseViewConfig[];
  activeViewId: string;
  attachedPlanIds?: string[];
  linkedCanvasId?: string | null;
}

export type KeepItemKind = 'note' | 'checklist' | 'snippet' | 'link';

export interface KeepChecklistEntry {
  id: string;
  text: string;
  done: boolean;
}

export interface KeepItem {
  id: string;
  kind: KeepItemKind;
  title: string;
  body: string;
  checklist: KeepChecklistEntry[];
  url?: string;
  codeLanguage?: string;
  color: string;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  convertedTargets?: Array<{ kind: WorkspaceObjectKind; objectId: string; label: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface KeepDocumentData {
  items: KeepItem[];
}

export interface IdeProjectFile {
  path: string;
  language: 'tsx' | 'ts' | 'css' | 'html' | 'json' | 'md';
  content: string;
  updatedAt: number;
}

export interface IdeGitCommit {
  id: string;
  message: string;
  author: string;
  createdAt: string;
  filesSnapshot: Record<string, string>;
}

export interface IdeProjectData {
  files: Record<string, IdeProjectFile>;
  activeFilePath: string;
  attachedPlanIds: string[];
  runtimeTarget: 'react' | 'html';
  commits: IdeGitCommit[];
  terminalLogs: string[];
  linkedCanvasId?: string | null;
}

export interface ProjectDocumentData {
  status: 'planning' | 'active' | 'review' | 'done';
  goal: string;
  owner?: string;
  dueDate?: string;
  attachedPlanIds: string[];
  checklist: Array<{ id: string; text: string; done: boolean }>;
}

export interface CanvasRefData {
  canvasId: string;
  boardTheme: ThemeMode;
  elementCount: number;
  previewElements?: BaseElement[];
}

export type WorkspaceObjectData =
  | NoteDocumentData
  | DatabaseDocumentData
  | KeepDocumentData
  | IdeProjectData
  | ProjectDocumentData
  | CanvasRefData
  | Record<string, unknown>;

export interface WorkspaceObjectStats {
  blockCount?: number;
  propertyCount?: number;
  recordCount?: number;
  fileCount?: number;
  planCount?: number;
  itemCount?: number;
  elementCount?: number;
}

export interface WorkspaceObjectSummary {
  id: string;
  projectId: string | null;
  kind: WorkspaceObjectKind;
  title: string;
  description: string;
  icon: string;
  color: string;
  tags: string[];
  linkedCanvasId: string | null;
  isPinned: boolean;
  isArchived: boolean;
  version: number;
  stats: WorkspaceObjectStats;
  updatedAt: string;
  createdAt: string;
  /** Non-null when backed directly by legacy `canvases` table or localBoardsService */
  legacyCanvasId?: string;
  previewElements?: BaseElement[];
  boardTheme?: ThemeMode;
}

export interface WorkspaceObject<TData = WorkspaceObjectData> extends WorkspaceObjectSummary {
  data: TData;
}

export interface WorkspaceObjectVersion {
  id: string;
  objectId: string;
  version: number;
  title: string;
  summary: string;
  data: WorkspaceObjectData;
  createdAt: string;
}

export interface WorkspaceRelation {
  id: string;
  sourceId: string;
  targetId: string;
  relationType: WorkspaceRelationType;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const WORKSPACE_KIND_META: Record<
  WorkspaceObjectKind,
  { label: string; badge: string; icon: string; accent: string }
> = {
  project: { label: 'Projekt', badge: 'Project', icon: '🗂', accent: 'from-violet-500/20 to-indigo-500/10 border-violet-400/35 text-violet-300' },
  note: { label: 'Notatka', badge: 'Note', icon: '📝', accent: 'from-amber-500/20 to-yellow-500/10 border-amber-400/35 text-amber-300' },
  database: { label: 'Baza danych', badge: 'Database', icon: '🗄', accent: 'from-emerald-500/20 to-teal-500/10 border-emerald-400/35 text-emerald-300' },
  canvas: { label: 'Canvas', badge: 'Canvas', icon: '🎨', accent: 'from-sky-500/20 to-indigo-500/10 border-sky-400/35 text-sky-300' },
  ide: { label: 'Studio IDE', badge: 'IDE', icon: '💻', accent: 'from-fuchsia-500/20 to-purple-500/10 border-fuchsia-400/35 text-fuchsia-300' },
  keep: { label: 'Keep', badge: 'Keep', icon: '📌', accent: 'from-rose-500/20 to-orange-500/10 border-rose-400/35 text-rose-300' },
};
