export type SemanticCategory =
  | 'software'
  | 'database'
  | 'api'
  | 'infrastructure'
  | 'ui_ux'
  | 'business'
  | 'knowledge'
  | 'logic'
  | 'custom';

export type SemanticRelationType =
  | 'depends_on'
  | 'calls'
  | 'contains'
  | 'implements'
  | 'extends'
  | 'reads_from'
  | 'writes_to'
  | 'triggers'
  | 'references'
  | 'transforms';

export const SEMANTIC_CATEGORIES: SemanticCategory[] = [
  'software',
  'database',
  'api',
  'infrastructure',
  'ui_ux',
  'business',
  'knowledge',
  'logic',
];

export const SEMANTIC_RELATIONS: SemanticRelationType[] = [
  'depends_on',
  'calls',
  'contains',
  'implements',
  'extends',
  'reads_from',
  'writes_to',
  'triggers',
  'references',
  'transforms',
];

export interface SemanticColumnDef {
  name: string;
  type: string;
  nullable?: boolean;
  primaryKey?: boolean;
  foreignKey?: string;
}

export interface SemanticNode {
  id: string;
  category: SemanticCategory;
  type: string;
  label: string;
  properties: Record<string, unknown>;
  visualElementIds: string[];
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface SemanticEdge {
  id: string;
  relation: SemanticRelationType;
  sourceNodeId: string;
  targetNodeId: string;
  label?: string;
  properties: Record<string, unknown>;
  visualElementIds: string[];
  version: number;
}

export interface SemanticTypeSchema {
  type: string;
  category: SemanticCategory;
  requiredProperties?: string[];
  allowedRelations?: SemanticRelationType[];
  description?: string;
}

export interface SemanticValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  nodeId?: string;
  edgeId?: string;
  code:
    | 'dangling_edge'
    | 'cycle_detected'
    | 'missing_required_property'
    | 'duplicate_name'
    | 'orphan_visual_link'
    | 'schema_mismatch';
  message: string;
}

export interface ImpactedNodeDetail {
  node: SemanticNode;
  hopDistance: number;
  viaRelation: SemanticRelationType;
  impactSeverity: 'breaking' | 'warning' | 'info';
  reason: string;
  suggestedAction: string;
}

export interface ImpactAnalysisReport {
  rootNodeId: string;
  rootLabel: string;
  changedKeys: string[];
  impactedNodes: ImpactedNodeDetail[];
  totalAffectedVisualElements: number;
  categoriesImpacted: SemanticCategory[];
  summary: string;
}

export interface PropagationUpdate {
  elementId: string;
  nodeId: string;
  description: string;
  nextColumnsText?: string;
  nextText?: string;
  nextSubtitle?: string;
  nextProps?: Record<string, unknown>;
}
