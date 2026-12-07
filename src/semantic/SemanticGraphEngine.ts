import type { BaseElement } from '../canvas/core/types';
import { bumpElementVersion, deepCloneElement } from '../canvas/elements/BaseElement';
import { getSmartBlockPayload } from '../canvas/smart/types';
import { updateSmartElementProps } from '../canvas/smart/coreRegistry';
import type {
  DatabaseDocumentData,
  IdeProjectData,
  KeepDocumentData,
  NoteDocumentData,
  ProjectDocumentData,
  WorkspaceObject,
  WorkspaceRelation,
} from '../core/objects/WorkspaceObjects';
import { parseTsxAst } from '../code/TsxAstParser';
import type {
  ImpactAnalysisReport,
  ImpactedNodeDetail,
  PropagationUpdate,
  SemanticCategory,
  SemanticEdge,
  SemanticNode,
  SemanticRelationType,
  SemanticTypeSchema,
  SemanticValidationIssue,
} from './SemanticTypes';

function classifyElementToSemantic(el: BaseElement): {
  category: SemanticCategory;
  type: string;
  label: string;
  properties: Record<string, unknown>;
} {
  const smart = getSmartBlockPayload(el);
  const label = String(smart?.props?.title ?? el.text ?? el.name ?? el.id).trim() || el.type;
  const hay = `${smart?.shapeId ?? ''} ${label} ${el.type}`.toLowerCase();

  if (smart?.shapeId.startsWith('erd.') || /table|schema|postgres|mysql|sqlite/.test(hay)) {
    const columnsText = String(smart?.props?.columnsText ?? '');
    const columns = columnsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      category: 'database',
      type: 'Table',
      label,
      properties: {
        shapeId: smart?.shapeId,
        columns,
        columnsText,
      },
    };
  }

  if (/api\.|endpoint|gateway|graphql|openapi|rest|route|\/api\//.test(hay)) {
    return {
      category: 'api',
      type: /gateway/.test(hay) ? 'Gateway' : 'Endpoint',
      label,
      properties: {
        shapeId: smart?.shapeId,
        subtitle: smart?.props?.subtitle,
        fields: smart?.props?.columnsText ?? '',
      },
    };
  }

  if (smart?.shapeId.startsWith('ui.') || /screen|card|form|button|modal|widget|dashboard/.test(hay)) {
    return {
      category: 'ui_ux',
      type: /form/.test(hay) ? 'Form' : /screen/.test(hay) ? 'Screen' : 'UIWidget',
      label,
      properties: {
        shapeId: smart?.shapeId,
        subtitle: smart?.props?.subtitle,
        fields: smart?.props?.columnsText ?? '',
      },
    };
  }

  if (/k8s|docker|cluster|balancer|cdn|storage|s3|container|redis|vault/.test(hay)) {
    return {
      category: 'infrastructure',
      type: 'Cluster',
      label,
      properties: { shapeId: smart?.shapeId },
    };
  }

  if (smart?.shapeId.startsWith('flow.') || el.type === 'diamond') {
    return {
      category: 'logic',
      type: el.type === 'diamond' ? 'Condition' : 'Transition',
      label,
      properties: { shapeId: smart?.shapeId },
    };
  }

  if (el.type === 'note') {
    return {
      category: 'knowledge',
      type: 'Note',
      label,
      properties: { text: el.text ?? '' },
    };
  }

  if (/kpi|metric|goal|actor|risk|business|process/.test(hay)) {
    return {
      category: 'business',
      type: /actor/.test(hay) ? 'Actor' : 'Process',
      label,
      properties: { shapeId: smart?.shapeId },
    };
  }

  return {
    category: 'software',
    type: smart ? 'Service' : el.type === 'frame' ? 'Module' : 'Component',
    label,
    properties: {
      shapeId: smart?.shapeId,
      subtitle: smart?.props?.subtitle,
      fields: smart?.props?.columnsText ?? '',
    },
  };
}

function inferRelationFromArrow(el: BaseElement, src?: SemanticNode, dst?: SemanticNode): SemanticRelationType {
  const txt = `${el.text ?? ''} ${el.name ?? ''}`.toLowerCase();
  if (/write|insert|update|mutate|save|zapis/.test(txt)) return 'writes_to';
  if (/read|select|query|fetch|odczyt/.test(txt)) return 'reads_from';
  if (/trigger|emit|event|wyzw/.test(txt)) return 'triggers';
  if (/impl|implement/.test(txt)) return 'implements';
  if (/extend|dziedzic/.test(txt)) return 'extends';
  if (/transform|map|convert/.test(txt)) return 'transforms';
  if (/call|invoke|http|grpc|rpc/.test(txt)) return 'calls';
  if (/ref|fk|foreign/.test(txt)) return 'references';
  if (dst?.category === 'database' && src?.category === 'api') return 'reads_from';
  if (dst?.category === 'api' && src?.category === 'ui_ux') return 'calls';
  return 'depends_on';
}

export class SemanticGraphEngine {
  private nodes = new Map<string, SemanticNode>();
  private edges = new Map<string, SemanticEdge>();
  private elementToNodeId = new Map<string, string>();
  private customSchemas = new Map<string, SemanticTypeSchema>();

  registerCustomTypeSchema(schema: SemanticTypeSchema): void {
    this.customSchemas.set(schema.type, schema);
  }

  getCustomSchemas(): SemanticTypeSchema[] {
    return Array.from(this.customSchemas.values());
  }

  upsertNode(input: {
    id?: string;
    category: SemanticCategory;
    type: string;
    label: string;
    properties?: Record<string, unknown>;
    visualElementIds?: string[];
  }): SemanticNode {
    const now = Date.now();
    const id = input.id ?? `sem_node_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const existing = this.nodes.get(id);
    const visualIds = Array.from(
      new Set([...(existing?.visualElementIds ?? []), ...(input.visualElementIds ?? [])]),
    );
    const node: SemanticNode = {
      id,
      category: input.category,
      type: input.type,
      label: input.label,
      properties: { ...(existing?.properties ?? {}), ...(input.properties ?? {}) },
      visualElementIds: visualIds,
      version: (existing?.version ?? 0) + 1,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.nodes.set(id, node);
    for (const vid of visualIds) {
      this.elementToNodeId.set(vid, id);
    }
    return node;
  }

  linkVisualElement(nodeId: string, elementId: string): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;
    if (!node.visualElementIds.includes(elementId)) {
      node.visualElementIds.push(elementId);
      node.version += 1;
      node.updatedAt = Date.now();
    }
    this.elementToNodeId.set(elementId, nodeId);
    return true;
  }

  removeNode(nodeId: string): boolean {
    const node = this.nodes.get(nodeId);
    if (!node) return false;
    for (const vid of node.visualElementIds) {
      if (this.elementToNodeId.get(vid) === nodeId) {
        this.elementToNodeId.delete(vid);
      }
    }
    this.nodes.delete(nodeId);
    for (const [edgeId, edge] of this.edges) {
      if (edge.sourceNodeId === nodeId || edge.targetNodeId === nodeId) {
        this.edges.delete(edgeId);
      }
    }
    return true;
  }

  connect(input: {
    id?: string;
    sourceNodeId: string;
    targetNodeId: string;
    relation: SemanticRelationType;
    label?: string;
    properties?: Record<string, unknown>;
    visualElementIds?: string[];
  }): SemanticEdge {
    const id =
      input.id ??
      `sem_edge_${input.sourceNodeId}_${input.relation}_${input.targetNodeId}`;
    const existing = this.edges.get(id);
    const edge: SemanticEdge = {
      id,
      relation: input.relation,
      sourceNodeId: input.sourceNodeId,
      targetNodeId: input.targetNodeId,
      label: input.label ?? existing?.label,
      properties: { ...(existing?.properties ?? {}), ...(input.properties ?? {}) },
      visualElementIds: Array.from(
        new Set([...(existing?.visualElementIds ?? []), ...(input.visualElementIds ?? [])]),
      ),
      version: (existing?.version ?? 0) + 1,
    };
    this.edges.set(id, edge);
    return edge;
  }

  disconnect(edgeId: string): boolean {
    return this.edges.delete(edgeId);
  }

  getNode(nodeId: string): SemanticNode | undefined {
    return this.nodes.get(nodeId);
  }

  getNodeByElementId(elementId: string): SemanticNode | undefined {
    const nid = this.elementToNodeId.get(elementId);
    return nid ? this.nodes.get(nid) : undefined;
  }

  getAllNodes(): SemanticNode[] {
    return Array.from(this.nodes.values());
  }

  getAllEdges(): SemanticEdge[] {
    return Array.from(this.edges.values());
  }

  syncFromScene(elements: BaseElement[]): { nodesCount: number; edgesCount: number } {
    const active = elements.filter((e) => !e.isDeleted);
    const nonEdges = active.filter((e) => e.type !== 'arrow' && e.type !== 'line');

    for (const el of nonEdges) {
      const existingNode = this.getNodeByElementId(el.id);
      const classified = classifyElementToSemantic(el);
      if (existingNode) {
        existingNode.label = classified.label;
        existingNode.properties = {
          ...existingNode.properties,
          ...classified.properties,
        };
        existingNode.updatedAt = Date.now();
      } else {
        this.upsertNode({
          id: `sem_${el.id}`,
          category: classified.category,
          type: classified.type,
          label: classified.label,
          properties: classified.properties,
          visualElementIds: [el.id],
        });
      }
    }

    // Build structural frame containment & connector edges
    for (const el of nonEdges) {
      if (el.frameId) {
        const frameNode = this.getNodeByElementId(el.frameId);
        const childNode = this.getNodeByElementId(el.id);
        if (frameNode && childNode && frameNode.id !== childNode.id) {
          this.connect({
            sourceNodeId: frameNode.id,
            targetNodeId: childNode.id,
            relation: 'contains',
          });
        }
      }
    }

    for (const edgeEl of active) {
      if (edgeEl.type !== 'arrow' && edgeEl.type !== 'line') continue;
      const fromElId = edgeEl.startBinding?.elementId;
      const toElId = edgeEl.endBinding?.elementId;
      if (!fromElId || !toElId) continue;
      const srcNode = this.getNodeByElementId(fromElId);
      const dstNode = this.getNodeByElementId(toElId);
      if (!srcNode || !dstNode || srcNode.id === dstNode.id) continue;

      const rel = inferRelationFromArrow(edgeEl, srcNode, dstNode);
      this.connect({
        id: `sem_edge_${edgeEl.id}`,
        sourceNodeId: srcNode.id,
        targetNodeId: dstNode.id,
        relation: rel,
        label: edgeEl.text || undefined,
        visualElementIds: [edgeEl.id],
      });
    }

    return { nodesCount: this.nodes.size, edgesCount: this.edges.size };
  }

  /**
   * Computes downstream & upstream impact when a semantic node (e.g. a Database Table) changes.
   */
  analyzeImpact(rootNodeId: string, changedKeys: string[] = ['schema']): ImpactAnalysisReport | null {
    const root = this.nodes.get(rootNodeId);
    if (!root) return null;

    const visited = new Set<string>([rootNodeId]);
    const queue: Array<{ nodeId: string; hop: number }> = [{ nodeId: rootNodeId, hop: 0 }];
    const impactedNodes: ImpactedNodeDetail[] = [];

    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const edge of this.edges.values()) {
        // Propagate BOTH along outgoing dependencies AND incoming readers/callers/referencers
        let neighborId: string | null = null;
        if (edge.sourceNodeId === current.nodeId) {
          neighborId = edge.targetNodeId;
        } else if (edge.targetNodeId === current.nodeId) {
          neighborId = edge.sourceNodeId;
        }
        if (!neighborId || visited.has(neighborId)) continue;

        const neighbor = this.nodes.get(neighborId);
        if (!neighbor) continue;
        visited.add(neighborId);

        const nextHop = current.hop + 1;
        const severity: ImpactedNodeDetail['impactSeverity'] =
          edge.relation === 'reads_from' ||
          edge.relation === 'writes_to' ||
          edge.relation === 'implements' ||
          edge.relation === 'calls'
            ? nextHop === 1
              ? 'breaking'
              : 'warning'
            : 'info';

        const suggestedAction =
          neighbor.category === 'api'
            ? `Zaktualizuj kontrakt API/DTO dla "${neighbor.label}".`
            : neighbor.category === 'ui_ux'
              ? `Dostosuj pola formularza/widoku "${neighbor.label}".`
              : neighbor.category === 'database'
                ? `Sprawdź relację FK/migrację w tabeli "${neighbor.label}".`
                : `Zweryfikuj zależność w elemencie "${neighbor.label}".`;

        impactedNodes.push({
          node: neighbor,
          hopDistance: nextHop,
          viaRelation: edge.relation,
          impactSeverity: severity,
          reason: `${neighbor.label} (${neighbor.category}) powiązany relacją "${edge.relation}"`,
          suggestedAction,
        });

        if (nextHop < 4) {
          queue.push({ nodeId: neighborId, hop: nextHop });
        }
      }
    }

    const visualIds = new Set<string>(root.visualElementIds);
    const categoriesSet = new Set<SemanticCategory>();
    for (const item of impactedNodes) {
      categoriesSet.add(item.node.category);
      item.node.visualElementIds.forEach((vid) => visualIds.add(vid));
    }

    return {
      rootNodeId,
      rootLabel: root.label,
      changedKeys,
      impactedNodes,
      totalAffectedVisualElements: visualIds.size,
      categoriesImpacted: Array.from(categoriesSet),
      summary:
        impactedNodes.length === 0
          ? `Brak wykrytych powiązanych węzłów dla "${root.label}".`
          : `Zmiana w "${root.label}" wpływa na ${impactedNodes.length} węzłów (${Array.from(categoriesSet).join(', ')}).`,
    };
  }

  /**
   * Propagates semantic updates (e.g. added/renamed fields or renamed entity) across linked
   * API/DTO/UI elements and returns an updated canvas element array ready for ONE transactional commit.
   */
  propagateChangeToElements(options: {
    elements: BaseElement[];
    rootNodeId: string;
    addedField?: string;
    renamedLabel?: string;
    onlyCategories?: SemanticCategory[];
  }): {
    nextElements: BaseElement[];
    updates: PropagationUpdate[];
    report: ImpactAnalysisReport | null;
  } {
    const report = this.analyzeImpact(options.rootNodeId, [
      options.addedField ? `field:${options.addedField}` : 'label',
    ]);
    const root = this.nodes.get(options.rootNodeId);
    if (!root || !report) {
      return { nextElements: options.elements, updates: [], report };
    }

    if (options.renamedLabel) {
      root.label = options.renamedLabel;
      root.version += 1;
    }
    if (options.addedField) {
      const cols = Array.isArray(root.properties.columns)
        ? [...(root.properties.columns as string[])]
        : [];
      if (!cols.includes(options.addedField)) {
        cols.push(options.addedField);
      }
      root.properties.columns = cols;
      root.properties.columnsText = cols.join('\n');
      root.version += 1;
    }

    const targets: SemanticNode[] = [root];
    for (const imp of report.impactedNodes) {
      if (
        !options.onlyCategories ||
        options.onlyCategories.includes(imp.node.category)
      ) {
        if (
          imp.node.category === 'api' ||
          imp.node.category === 'ui_ux' ||
          imp.node.category === 'software' ||
          imp.node.category === 'database'
        ) {
          targets.push(imp.node);
        }
      }
    }

    const targetByElementId = new Map<string, SemanticNode>();
    for (const node of targets) {
      for (const vid of node.visualElementIds) {
        targetByElementId.set(vid, node);
      }
    }

    const updates: PropagationUpdate[] = [];
    const nextElements = options.elements.map((el) => {
      if (el.isDeleted || el.locked) return el;
      const semNode = targetByElementId.get(el.id);
      if (!semNode) return el;

      const smart = getSmartBlockPayload(el);
      let updatedEl = deepCloneElement(el);

      if (semNode.id === root.id && options.renamedLabel) {
        if (smart) {
          updatedEl = updateSmartElementProps(updatedEl, { title: options.renamedLabel });
        } else {
          updatedEl = bumpElementVersion({ ...updatedEl, text: options.renamedLabel });
        }
        updates.push({
          elementId: el.id,
          nodeId: semNode.id,
          description: `Zmieniono nazwę głównego węzła na "${options.renamedLabel}"`,
          nextText: options.renamedLabel,
        });
      }

      if (options.addedField) {
        if (smart) {
          const prevCols = String(smart.props.columnsText ?? '').trim();
          const lines = prevCols ? prevCols.split(/\r?\n/) : [];
          if (!lines.some((l) => l.includes(options.addedField!))) {
            const fieldLine =
              semNode.id === root.id
                ? options.addedField
                : `${options.addedField} (sync <- ${root.label})`;
            const nextColsText = [...lines, fieldLine].join('\n');
            updatedEl = updateSmartElementProps(updatedEl, {
              columnsText: nextColsText,
            });
            semNode.properties.columnsText = nextColsText;
            updates.push({
              elementId: el.id,
              nodeId: semNode.id,
              description: `Zpropagowano pole "${options.addedField}" do ${semNode.category}:${semNode.label}`,
              nextColumnsText: nextColsText,
            });
          }
        } else if (semNode.id !== root.id) {
          const curText = (updatedEl.text ?? semNode.label).trim();
          if (!curText.includes(options.addedField)) {
            const nextText = `${curText}\n+ ${options.addedField}`;
            updatedEl = bumpElementVersion({ ...updatedEl, text: nextText });
            updates.push({
              elementId: el.id,
              nodeId: semNode.id,
              description: `Dopisano zsynchronizowane pole "${options.addedField}" w "${semNode.label}"`,
              nextText,
            });
          }
        }
      }

      return updatedEl;
    });

    return { nextElements, updates, report };
  }

  detectCycles(
    relations: SemanticRelationType[] = ['depends_on', 'extends', 'contains'],
  ): string[][] {
    const relSet = new Set(relations);
    const adj = new Map<string, string[]>();
    for (const n of this.nodes.keys()) adj.set(n, []);
    for (const e of this.edges.values()) {
      if (relSet.has(e.relation)) {
        const list = adj.get(e.sourceNodeId);
        if (list) list.push(e.targetNodeId);
      }
    }

    const state = new Map<string, 0 | 1 | 2>();
    const stack: string[] = [];
    const cycles: string[][] = [];

    const dfs = (u: string) => {
      state.set(u, 1);
      stack.push(u);
      for (const v of adj.get(u) ?? []) {
        const st = state.get(v) ?? 0;
        if (st === 1) {
          const startIdx = stack.indexOf(v);
          cycles.push([...stack.slice(startIdx), v]);
        } else if (st === 0) {
          dfs(v);
        }
      }
      stack.pop();
      state.set(u, 2);
    };

    for (const id of this.nodes.keys()) {
      if ((state.get(id) ?? 0) === 0) dfs(id);
    }
    return cycles;
  }

  validateGraph(activeElements?: BaseElement[]): SemanticValidationIssue[] {
    const issues: SemanticValidationIssue[] = [];
    const activeIds = activeElements
      ? new Set(activeElements.filter((e) => !e.isDeleted).map((e) => e.id))
      : null;

    // Duplicate names within same category
    const seenByCat = new Map<string, string>();
    for (const node of this.nodes.values()) {
      const key = `${node.category}:${node.label.toLowerCase()}`;
      if (seenByCat.has(key)) {
        issues.push({
          id: `dup_${node.id}`,
          severity: 'warning',
          nodeId: node.id,
          code: 'duplicate_name',
          message: `Zduplikowana nazwa węzła "${node.label}" w kategorii ${node.category}.`,
        });
      } else {
        seenByCat.set(key, node.id);
      }

      const customSchema = this.customSchemas.get(node.type);
      if (customSchema?.requiredProperties) {
        for (const reqProp of customSchema.requiredProperties) {
          if (node.properties[reqProp] === undefined || node.properties[reqProp] === '') {
            issues.push({
              id: `req_${node.id}_${reqProp}`,
              severity: 'error',
              nodeId: node.id,
              code: 'missing_required_property',
              message: `Węzeł "${node.label}" (${node.type}) wymaga właściwości "${reqProp}".`,
            });
          }
        }
      }

      if (activeIds) {
        const missingVisuals = node.visualElementIds.filter((vid) => !activeIds.has(vid));
        if (missingVisuals.length > 0 && missingVisuals.length === node.visualElementIds.length) {
          issues.push({
            id: `orphan_${node.id}`,
            severity: 'info',
            nodeId: node.id,
            code: 'orphan_visual_link',
            message: `Węzeł semantyczny "${node.label}" odwołuje się do usuniętych elementów wizualnych.`,
          });
        }
      }
    }

    for (const edge of this.edges.values()) {
      if (!this.nodes.has(edge.sourceNodeId) || !this.nodes.has(edge.targetNodeId)) {
        issues.push({
          id: `dangling_${edge.id}`,
          severity: 'error',
          edgeId: edge.id,
          code: 'dangling_edge',
          message: `Krawędź semantyczna "${edge.id}" (${edge.relation}) wskazuje nieistniejący węzeł.`,
        });
      }
    }

    for (const cycle of this.detectCycles()) {
      issues.push({
        id: `cycle_${cycle.join('_')}`,
        severity: 'warning',
        code: 'cycle_detected',
        message: `Wykryto cykl zależności: ${cycle.map((id) => this.nodes.get(id)?.label ?? id).join(' -> ')}.`,
      });
    }

    return issues;
  }

  queryNodes(filter?: {
    category?: SemanticCategory;
    type?: string;
    searchText?: string;
  }): SemanticNode[] {
    const q = filter?.searchText?.trim().toLowerCase() ?? '';
    return Array.from(this.nodes.values()).filter((n) => {
      if (filter?.category && n.category !== filter.category) return false;
      if (filter?.type && n.type !== filter.type) return false;
      if (q && !`${n.label} ${n.type} ${n.category} ${JSON.stringify(n.properties)}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }

  serializeForAi(): string {
    const lines = [
      `Semantic Graph (${this.nodes.size} nodes, ${this.edges.size} edges):`,
      ...Array.from(this.nodes.values()).map(
        (n) => `- [${n.category}/${n.type}] ${n.label} (id=${n.id}, visual=${n.visualElementIds.length})`,
      ),
      ...Array.from(this.edges.values()).map((e) => {
        const src = this.nodes.get(e.sourceNodeId)?.label ?? e.sourceNodeId;
        const dst = this.nodes.get(e.targetNodeId)?.label ?? e.targetNodeId;
        return `- ${src} --(${e.relation})--> ${dst}`;
      }),
    ];
    return lines.join('\n');
  }

  /**
   * Synchronizes all Workspace modules (Notes + blocks, Databases + columns,
   * IDE files + AST components, Keep cards, Projects, Canvases, and explicit relations)
   * into the unified Semantic Graph for cross-module Impact Analysis.
   */
  syncFromWorkspaceObjects(
    objects: WorkspaceObject[],
    relations: WorkspaceRelation[] = [],
  ): { nodeCount: number; edgeCount: number } {
    for (const obj of objects) {
      const nodeId = `ws_${obj.id}`;
      if (obj.kind === 'note') {
        const note = obj.data as NoteDocumentData;
        const blocks = Array.isArray(note?.blocks) ? note.blocks : [];
        this.upsertNode({
          id: nodeId,
          category: 'knowledge',
          type: 'NoteDocument',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            kind: 'note',
            blockCount: blocks.length,
            adrCount: blocks.filter((b) => b.type === 'decision_adr').length,
          },
        });
        for (const blk of blocks) {
          if (blk.type === 'decision_adr' || blk.type === 'mermaid' || blk.type === 'metric_kpi') {
            const blkNodeId = `ws_blk_${blk.id}`;
            this.upsertNode({
              id: blkNodeId,
              category: blk.type === 'metric_kpi' ? 'business' : 'knowledge',
              type: blk.type === 'decision_adr' ? 'ADR' : blk.type === 'metric_kpi' ? 'KPI' : 'Mermaid',
              label: blk.content.slice(0, 64) || blk.type,
              properties: { parentNoteId: obj.id, blockType: blk.type },
            });
            this.connect({
              sourceNodeId: nodeId,
              targetNodeId: blkNodeId,
              relation: 'contains',
            });
          }
          if (blk.type === 'embed_canvas' && blk.config?.canvasId) {
            this.connect({
              sourceNodeId: nodeId,
              targetNodeId: `ws_${blk.config.canvasId}`,
              relation: 'references',
            });
          }
          if (blk.type === 'embed_database' && blk.config?.databaseId) {
            this.connect({
              sourceNodeId: nodeId,
              targetNodeId: `ws_${blk.config.databaseId}`,
              relation: 'references',
            });
          }
        }
        for (const planId of note?.documentConfig?.attachedPlanIds ?? []) {
          this.connect({
            sourceNodeId: `ws_${planId}`,
            targetNodeId: nodeId,
            relation: 'references',
          });
        }
      } else if (obj.kind === 'database') {
        const db = obj.data as DatabaseDocumentData;
        const props = Array.isArray(db?.properties) ? db.properties : [];
        this.upsertNode({
          id: nodeId,
          category: 'database',
          type: 'Table',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            kind: 'database',
            columns: props.map((p) => `${p.name}: ${p.type}`),
            recordCount: Array.isArray(db?.records) ? db.records.length : 0,
          },
        });
      } else if (obj.kind === 'ide') {
        const ide = obj.data as IdeProjectData;
        const files = Object.values(ide?.files ?? {});
        this.upsertNode({
          id: nodeId,
          category: 'software',
          type: 'IdeProject',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            kind: 'ide',
            fileCount: files.length,
          },
        });
        for (const file of files) {
          const fileNodeId = `ws_file_${obj.id}_${file.path}`;
          const ast =
            file.language === 'tsx' || file.language === 'ts' || file.language === 'html'
              ? parseTsxAst(file.content, file.language === 'html' ? 'html' : 'tsx')
              : null;
          this.upsertNode({
            id: fileNodeId,
            category: file.language === 'tsx' || file.language === 'html' ? 'ui_ux' : 'software',
            type: 'CodeFile',
            label: file.path,
            properties: {
              projectId: obj.id,
              language: file.language,
              componentName: ast?.componentName,
              exports: ast?.exports ?? [],
            },
          });
          this.connect({
            sourceNodeId: nodeId,
            targetNodeId: fileNodeId,
            relation: 'contains',
          });
        }
        for (const planId of ide?.attachedPlanIds ?? []) {
          this.connect({
            sourceNodeId: `ws_${planId}`,
            targetNodeId: nodeId,
            relation: 'implements',
          });
        }
      } else if (obj.kind === 'keep') {
        const keep = obj.data as KeepDocumentData;
        this.upsertNode({
          id: nodeId,
          category: 'knowledge',
          type: 'KeepBoard',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            itemCount: Array.isArray(keep?.items) ? keep.items.length : 0,
          },
        });
      } else if (obj.kind === 'project') {
        const proj = obj.data as ProjectDocumentData;
        this.upsertNode({
          id: nodeId,
          category: 'business',
          type: 'Project',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            status: proj?.status ?? 'active',
            goal: proj?.goal ?? '',
          },
        });
      } else if (obj.kind === 'canvas') {
        this.upsertNode({
          id: nodeId,
          category: 'ui_ux',
          type: 'CanvasBoard',
          label: obj.title,
          properties: {
            workspaceId: obj.id,
            kind: 'canvas',
          },
        });
      }

      if (obj.projectId) {
        this.connect({
          sourceNodeId: `ws_${obj.projectId}`,
          targetNodeId: nodeId,
          relation: 'contains',
        });
      }
    }

    for (const rel of relations) {
      const semRel: SemanticRelationType =
        rel.relationType === 'plan_for'
          ? 'implements'
          : rel.relationType === 'generated_from' || rel.relationType === 'derived_from'
            ? 'transforms'
            : rel.relationType === 'contains'
              ? 'contains'
              : 'references';
      this.connect({
        sourceNodeId: `ws_${rel.sourceId}`,
        targetNodeId: `ws_${rel.targetId}`,
        relation: semRel,
        label: rel.relationType,
      });
    }

    return { nodeCount: this.nodes.size, edgeCount: this.edges.size };
  }
}
