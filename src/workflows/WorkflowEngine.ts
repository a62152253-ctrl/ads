import type { BaseElement } from '../canvas/core/types';
import { deepCloneElement } from '../canvas/elements/BaseElement';
import { autoLayoutElements } from '../canvas/connectors/AutoLayoutEngine';
import { applyDesignThemeToElements } from '../canvas/smart/coreRegistry';
import { evaluateSafeExpression } from '../simulation/SafeExpressionEvaluator';

export type WorkflowNodeCategory =
  | 'triggers'
  | 'ai'
  | 'canvas'
  | 'logic'
  | 'data'
  | 'code'
  | 'semantic'
  | 'simulation'
  | 'integrations'
  | 'versioning'
  | 'export'
  | 'control';

export const WORKFLOW_CATEGORIES: WorkflowNodeCategory[] = [
  'triggers',
  'ai',
  'canvas',
  'logic',
  'data',
  'code',
  'semantic',
  'simulation',
  'integrations',
  'versioning',
  'export',
  'control',
];

export interface WorkflowNode {
  id: string;
  category: WorkflowNodeCategory;
  kind: string;
  title: string;
  config: Record<string, unknown>;
  maxRetries?: number;
  timeoutMs?: number;
}

export interface WorkflowConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  branchLabel?: 'true' | 'false' | 'parallel' | 'default';
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  connections: WorkflowConnection[];
  maxAiCalls?: number;
}

export interface WorkflowLogEntry {
  nodeId: string;
  nodeTitle: string;
  category: WorkflowNodeCategory;
  status: 'ok' | 'paused_approval' | 'skipped' | 'error';
  durationMs: number;
  message: string;
}

export interface WorkflowExecution {
  executionId: string;
  workflowId: string;
  status: 'running' | 'paused_approval' | 'completed' | 'cancelled' | 'failed';
  pendingApprovalNodeId?: string;
  executedNodeIds: string[];
  aiCallsUsed: number;
  contextData: Record<string, unknown>;
  elements: BaseElement[];
  logs: WorkflowLogEntry[];
  startedAt: number;
  endedAt?: number;
  error?: string;
}

export const BUILTIN_WORKFLOW_TEMPLATES: WorkflowDefinition[] = [
  {
    id: 'wf_auto_polish_and_commit',
    name: 'Auto-Organize + Contrast Audit + Snapshot',
    description: 'Porządkuje układ tablicy, sprawdza zasady i przygotowuje bezpieczny commit.',
    maxAiCalls: 3,
    nodes: [
      { id: 'n1', category: 'triggers', kind: 'manual', title: 'Start ręczny', config: {} },
      { id: 'n2', category: 'canvas', kind: 'auto_layout', title: 'Auto-Layout LR', config: { direction: 'LR' } },
      { id: 'n3', category: 'control', kind: 'approval_gate', title: 'Zatwierdzenie użytkownika', config: {} },
      { id: 'n4', category: 'canvas', kind: 'apply_theme', title: 'Motyw Indigo Pro', config: { themeId: 'indigo_pro' } },
      { id: 'n5', category: 'versioning', kind: 'create_commit', title: 'Commit VCS', config: { message: 'Workflow Auto-Polish' } },
    ],
    connections: [
      { id: 'c1', fromNodeId: 'n1', toNodeId: 'n2' },
      { id: 'c2', fromNodeId: 'n2', toNodeId: 'n3' },
      { id: 'c3', fromNodeId: 'n3', toNodeId: 'n4' },
      { id: 'c4', fromNodeId: 'n4', toNodeId: 'n5' },
    ],
  },
  {
    id: 'wf_parallel_export',
    name: 'Równoległy eksport React + Analiza Grafu',
    description: 'Uruchamia dwie gałęzie równolegle: ekstrakcję tokenów/TSX oraz walidację grafu semantycznego.',
    maxAiCalls: 2,
    nodes: [
      { id: 'p1', category: 'triggers', kind: 'manual', title: 'Trigger', config: {} },
      { id: 'p2', category: 'control', kind: 'parallel_split', title: 'Rozdzielenie równoległe', config: {} },
      { id: 'p3', category: 'code', kind: 'export_react', title: 'Eksport TSX Summary', config: {} },
      { id: 'p4', category: 'semantic', kind: 'sync_semantic_graph', title: 'Skan Semantyczny', config: {} },
      { id: 'p5', category: 'export', kind: 'export_markdown_report', title: 'Raport zbiorczy', config: {} },
    ],
    connections: [
      { id: 'pc1', fromNodeId: 'p1', toNodeId: 'p2' },
      { id: 'pc2', fromNodeId: 'p2', toNodeId: 'p3', branchLabel: 'parallel' },
      { id: 'pc3', fromNodeId: 'p2', toNodeId: 'p4', branchLabel: 'parallel' },
      { id: 'pc4', fromNodeId: 'p3', toNodeId: 'p5' },
      { id: 'pc5', fromNodeId: 'p4', toNodeId: 'p5' },
    ],
  },
];

export class WorkflowEngine {
  private executions = new Map<string, WorkflowExecution>();

  async executeWorkflow(
    definition: WorkflowDefinition,
    initialElements: BaseElement[],
    options?: {
      initialContext?: Record<string, unknown>;
      resumeExecution?: WorkflowExecution;
      approvalGranted?: boolean;
      onAiSummarize?: (elements: BaseElement[], prompt: string) => Promise<string>;
      onCommit?: (message: string, elements: BaseElement[]) => void;
    },
  ): Promise<WorkflowExecution> {
    const exec: WorkflowExecution = options?.resumeExecution
      ? {
          ...options.resumeExecution,
          status: 'running',
        }
      : {
          executionId: `wf_exec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          workflowId: definition.id,
          status: 'running',
          executedNodeIds: [],
          aiCallsUsed: 0,
          contextData: { ...(options?.initialContext ?? {}) },
          elements: initialElements.map(deepCloneElement),
          logs: [],
          startedAt: Date.now(),
        };

    this.executions.set(exec.executionId, exec);
    const nodeMap = new Map(definition.nodes.map((n) => [n.id, n]));
    const inDegree = new Map<string, number>();
    definition.nodes.forEach((n) => inDegree.set(n.id, 0));
    definition.connections.forEach((c) => {
      inDegree.set(c.toNodeId, (inDegree.get(c.toNodeId) ?? 0) + 1);
    });

    let queue: string[] = [];
    if (options?.resumeExecution && exec.pendingApprovalNodeId) {
      if (!options.approvalGranted) {
        exec.status = 'cancelled';
        exec.endedAt = Date.now();
        exec.logs.push({
          nodeId: exec.pendingApprovalNodeId,
          nodeTitle: nodeMap.get(exec.pendingApprovalNodeId)?.title ?? 'Approval Gate',
          category: 'control',
          status: 'error',
          durationMs: 0,
          message: 'Workflow odrzucony przez użytkownika na bramce zatwierdzenia.',
        });
        return exec;
      }
      const resumedId = exec.pendingApprovalNodeId;
      exec.pendingApprovalNodeId = undefined;
      exec.executedNodeIds.push(resumedId);
      exec.logs.push({
        nodeId: resumedId,
        nodeTitle: nodeMap.get(resumedId)?.title ?? 'Approval Gate',
        category: 'control',
        status: 'ok',
        durationMs: 1,
        message: 'Zatwierdzono ręcznie — wznowiono wykonanie.',
      });
      queue = definition.connections
        .filter((c) => c.fromNodeId === resumedId)
        .map((c) => c.toNodeId);
    } else {
      queue = definition.nodes
        .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
        .map((n) => n.id);
    }

    const maxAiCalls = definition.maxAiCalls ?? 5;
    const executedSet = new Set(exec.executedNodeIds);

    const runSingleNode = async (nodeId: string): Promise<string[]> => {
      const node = nodeMap.get(nodeId);
      if (!node) return [];
      const t0 = Date.now();

      // Approval Gate pauses execution cleanly!
      if (node.category === 'control' && node.kind === 'approval_gate') {
        exec.status = 'paused_approval';
        exec.pendingApprovalNodeId = node.id;
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'paused_approval',
          durationMs: Date.now() - t0,
          message: `Oczekiwanie na zatwierdzenie użytkownika (${node.title}).`,
        });
        return [];
      }

      if (node.category === 'canvas' && node.kind === 'auto_layout') {
        const dir = (node.config.direction as 'LR' | 'TD' | undefined) ?? 'LR';
        exec.elements = autoLayoutElements(exec.elements, undefined, { direction: dir });
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: Math.max(1, Date.now() - t0),
          message: `Zastosowano Auto-Layout (${dir}) dla ${exec.elements.filter((e) => !e.isDeleted).length} elementów.`,
        });
      } else if (node.category === 'canvas' && node.kind === 'apply_theme') {
        const themeId = String(node.config.themeId ?? 'indigo_pro');
        exec.elements = applyDesignThemeToElements(exec.elements, themeId);
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: Math.max(1, Date.now() - t0),
          message: `Zastosowano motyw "${themeId}".`,
        });
      } else if (node.category === 'logic' && node.kind === 'condition') {
        const expr = String(node.config.expression ?? 'true');
        const result = Boolean(
          evaluateSafeExpression(expr, {
            elementCount: exec.elements.filter((e) => !e.isDeleted).length,
            ...exec.contextData,
          }),
        );
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: 1,
          message: `Warunek (${expr}) => ${result}`,
        });
        executedSet.add(node.id);
        exec.executedNodeIds.push(node.id);
        const label = result ? 'true' : 'false';
        return definition.connections
          .filter((c) => c.fromNodeId === node.id && (c.branchLabel === label || !c.branchLabel))
          .map((c) => c.toNodeId);
      } else if (node.category === 'ai') {
        if (exec.aiCallsUsed >= maxAiCalls) {
          throw new Error(`Przekroczono limit wywołań AI (${maxAiCalls}) dla workflow.`);
        }
        exec.aiCallsUsed += 1;
        const summary = options?.onAiSummarize
          ? await options.onAiSummarize(exec.elements, String(node.config.prompt ?? node.title))
          : `Podsumowanie AI dla ${exec.elements.filter((e) => !e.isDeleted).length} el.`;
        exec.contextData.lastAiOutput = summary;
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: Math.max(1, Date.now() - t0),
          message: summary,
        });
      } else if (node.category === 'code' && node.kind === 'export_react') {
        exec.contextData.codeActiveNodes = exec.elements.filter((e) => !e.isDeleted).length;
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: 1,
          message: `Wyeksportowano strukturę kodu (${exec.contextData.codeActiveNodes} komponentów).`,
        });
      } else if (node.category === 'semantic') {
        exec.contextData.semanticScanned = exec.elements.filter((e) => !e.isDeleted).length;
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: 1,
          message: `Zeskanowano graf semantyczny (${exec.contextData.semanticScanned} węzłów).`,
        });
      } else if (node.category === 'versioning' && node.kind === 'create_commit') {
        const msg = String(node.config.message ?? `Workflow ${definition.name}`);
        options?.onCommit?.(msg, exec.elements);
        exec.contextData.committedMessage = msg;
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: 1,
          message: `Zapisano commit VCS: "${msg}"`,
        });
      } else {
        exec.logs.push({
          nodeId: node.id,
          nodeTitle: node.title,
          category: node.category,
          status: 'ok',
          durationMs: 1,
          message: `Wykonano krok "${node.title}" (${node.category}/${node.kind}).`,
        });
      }

      executedSet.add(node.id);
      exec.executedNodeIds.push(node.id);
      return definition.connections
        .filter((c) => c.fromNodeId === node.id)
        .map((c) => c.toNodeId);
    };

    try {
      while (queue.length > 0 && exec.status === 'running') {
        const batch = Array.from(new Set(queue)).filter((id) => !executedSet.has(id));
        if (batch.length === 0) break;
        const nextBatches = await Promise.all(batch.map((id) => runSingleNode(id)));
        if (exec.status !== 'running') break;
        const nextSet = new Set<string>();
        for (const list of nextBatches) {
          for (const nextId of list) {
            // Respect join dependencies: run once all parents ran or first branch ready
            const parents = definition.connections
              .filter((c) => c.toNodeId === nextId)
              .map((c) => c.fromNodeId);
            if (parents.every((p) => executedSet.has(p))) {
              nextSet.add(nextId);
            }
          }
        }
        queue = Array.from(nextSet);
      }

      if (exec.status === 'running') {
        exec.status = 'completed';
        exec.endedAt = Date.now();
      }
    } catch (err) {
      exec.status = 'failed';
      exec.endedAt = Date.now();
      exec.error = err instanceof Error ? err.message : String(err);
    }

    return exec;
  }

  getExecution(id: string): WorkflowExecution | undefined {
    return this.executions.get(id);
  }
}
