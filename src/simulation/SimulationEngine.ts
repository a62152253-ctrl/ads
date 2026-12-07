import type { BaseElement } from '../canvas/core/types';
import { evaluateSafeExpression } from './SafeExpressionEvaluator';

export type SimulationMode =
  | 'data_flow'
  | 'state_machine'
  | 'algorithm'
  | 'digital_logic'
  | 'network'
  | 'business_process'
  | 'ui_flow'
  | 'database'
  | 'event_driven'
  | 'system_load';

export const SIMULATION_MODES: Array<{
  id: SimulationMode;
  label: string;
  isAnalyticalModel: boolean;
  disclaimer?: string;
}> = [
  { id: 'data_flow', label: 'Data Flow', isAnalyticalModel: false },
  { id: 'state_machine', label: 'State Machine', isAnalyticalModel: false },
  { id: 'algorithm', label: 'Algorithm Trace', isAnalyticalModel: false },
  { id: 'digital_logic', label: 'Digital Logic Gates', isAnalyticalModel: false },
  {
    id: 'network',
    label: 'Network Latency Model',
    isAnalyticalModel: true,
    disclaimer: 'Model matematyczny kolejkowania M/M/1 (nie jest pomiarem rzeczywistej infrastruktury).',
  },
  { id: 'business_process', label: 'Business Process', isAnalyticalModel: false },
  { id: 'ui_flow', label: 'UI Flow Prototype', isAnalyticalModel: false },
  { id: 'database', label: 'Database Query Cost', isAnalyticalModel: true, disclaimer: 'Szacunkowy model kosztu zapytań i złączeń.' },
  { id: 'event_driven', label: 'Event Bus / PubSub', isAnalyticalModel: false },
  {
    id: 'system_load',
    label: 'System Load Model',
    isAnalyticalModel: true,
    disclaimer: 'Analityczny model obciążenia i saturacji RPS (symulacja deterministyczna).',
  },
];

export interface SimulationNode {
  id: string;
  elementId: string;
  label: string;
  kind: 'source' | 'process' | 'decision' | 'sink' | 'logic_gate' | 'state' | 'screen' | 'table';
  gateType?: 'AND' | 'OR' | 'NOT' | 'XOR' | 'NAND';
  conditionExpr?: string;
  latencyMs: number;
  capacityRps: number;
  signalValue?: boolean;
  visitedCount: number;
}

export interface SimulationEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  label: string;
  guardExpr?: string;
  weightMs: number;
}

export interface SimulationEvent {
  id: string;
  stepIndex: number;
  virtualTimeMs: number;
  nodeId: string;
  edgeId?: string;
  fromNodeId?: string;
  eventType: 'enter' | 'transform' | 'branch' | 'signal' | 'emit' | 'complete' | 'error';
  payload: Record<string, unknown>;
  message: string;
}

export interface SimulationSnapshot {
  stepIndex: number;
  virtualTimeMs: number;
  activeNodeIds: string[];
  activeEdgeIds: string[];
  variables: Record<string, unknown>;
  queueSize: number;
  status: 'idle' | 'running' | 'paused_breakpoint' | 'completed' | 'error';
  lastMessage: string;
  metrics: {
    eventsProcessed: number;
    estimatedTotalLatencyMs: number;
    maxUtilizationRatio: number;
    errorCount: number;
  };
}

export class SimulationEngine {
  private mode: SimulationMode = 'data_flow';
  private nodes = new Map<string, SimulationNode>();
  private edges: SimulationEdge[] = [];
  private breakpoints = new Set<string>();
  private queue: Array<{ nodeId: string; edgeId?: string; fromNodeId?: string; scheduledAtMs: number; payload: Record<string, unknown> }> = [];
  private variables: Record<string, unknown> = {};
  private history: SimulationSnapshot[] = [];
  private timelineEvents: SimulationEvent[] = [];
  private virtualTimeMs = 0;
  private stepIndex = 0;
  private maxSteps = 250;
  private status: SimulationSnapshot['status'] = 'idle';
  private totalLatencyMs = 0;
  private maxUtilRatio = 0;
  private errorCount = 0;

  setMode(mode: SimulationMode): void {
    this.mode = mode;
  }

  getMode(): SimulationMode {
    return this.mode;
  }

  getModeMeta() {
    return SIMULATION_MODES.find((m) => m.id === this.mode)!;
  }

  toggleBreakpoint(nodeId: string): boolean {
    if (this.breakpoints.has(nodeId)) {
      this.breakpoints.delete(nodeId);
      return false;
    }
    this.breakpoints.add(nodeId);
    return true;
  }

  getBreakpoints(): string[] {
    return Array.from(this.breakpoints);
  }

  compileFromElements(elements: BaseElement[], initialVars: Record<string, unknown> = {}): {
    nodeCount: number;
    edgeCount: number;
  } {
    this.nodes.clear();
    this.edges = [];
    this.queue = [];
    this.history = [];
    this.timelineEvents = [];
    this.virtualTimeMs = 0;
    this.stepIndex = 0;
    this.totalLatencyMs = 0;
    this.maxUtilRatio = 0;
    this.errorCount = 0;
    this.status = 'idle';
    this.variables = {
      rps: 120,
      count: 0,
      valid: true,
      signalA: true,
      signalB: false,
      ...initialVars,
    };

    const active = elements.filter((e) => !e.isDeleted);
    const nonEdges = active.filter((e) => e.type !== 'arrow' && e.type !== 'line' && e.type !== 'frame');
    const edgeEls = active.filter((e) => e.type === 'arrow' || e.type === 'line');

    const outgoingCount = new Map<string, number>();
    const incomingCount = new Map<string, number>();

    for (const edge of edgeEls) {
      const fromId = edge.startBinding?.elementId;
      const toId = edge.endBinding?.elementId;
      if (!fromId || !toId) continue;
      outgoingCount.set(fromId, (outgoingCount.get(fromId) ?? 0) + 1);
      incomingCount.set(toId, (incomingCount.get(toId) ?? 0) + 1);
      this.edges.push({
        id: edge.id,
        fromNodeId: fromId,
        toNodeId: toId,
        label: edge.text || '',
        guardExpr:
          (edge.customData as Record<string, unknown> | undefined)?.guardExpr as string | undefined,
        weightMs: edge.strokeStyle === 'dashed' ? 35 : 15,
      });
    }

    for (const el of nonEdges) {
      const label = (el.text || el.name || el.type || el.id).trim();
      const upper = label.toUpperCase();
      let gateType: SimulationNode['gateType'];
      if (/\bNAND\b/.test(upper)) gateType = 'NAND';
      else if (/\bXOR\b/.test(upper)) gateType = 'XOR';
      else if (/\bAND\b/.test(upper)) gateType = 'AND';
      else if (/\bOR\b/.test(upper)) gateType = 'OR';
      else if (/\bNOT\b/.test(upper)) gateType = 'NOT';

      const inDeg = incomingCount.get(el.id) ?? 0;
      const outDeg = outgoingCount.get(el.id) ?? 0;
      const kind: SimulationNode['kind'] = gateType
        ? 'logic_gate'
        : el.type === 'diamond'
          ? 'decision'
          : inDeg === 0
            ? 'source'
            : outDeg === 0
              ? 'sink'
              : 'process';

      const customSim = (el.customData as Record<string, unknown> | undefined)?.simulation as
        | { conditionExpr?: string; latencyMs?: number; capacityRps?: number; signalValue?: boolean }
        | undefined;

      this.nodes.set(el.id, {
        id: el.id,
        elementId: el.id,
        label,
        kind,
        gateType,
        conditionExpr: customSim?.conditionExpr,
        latencyMs: customSim?.latencyMs ?? (el.type === 'diamond' ? 5 : 20),
        capacityRps: customSim?.capacityRps ?? 250,
        signalValue: customSim?.signalValue ?? (inDeg === 0 ? Boolean(this.variables.signalA) : false),
        visitedCount: 0,
      });
    }

    // Seed source nodes into initial event queue deterministically
    const sources = Array.from(this.nodes.values()).filter((n) => n.kind === 'source');
    const roots = sources.length > 0 ? sources : Array.from(this.nodes.values()).slice(0, 1);
    for (const root of roots) {
      this.queue.push({
        nodeId: root.id,
        scheduledAtMs: 0,
        payload: { ...this.variables },
      });
    }

    if (this.nodes.size > 0) {
      this.recordSnapshot([], [], 'Zainicjowano graf symulacji.');
    }

    return { nodeCount: this.nodes.size, edgeCount: this.edges.length };
  }

  private recordSnapshot(activeNodeIds: string[], activeEdgeIds: string[], lastMessage: string): void {
    this.history.push({
      stepIndex: this.stepIndex,
      virtualTimeMs: this.virtualTimeMs,
      activeNodeIds,
      activeEdgeIds,
      variables: structuredCloneSafe(this.variables),
      queueSize: this.queue.length,
      status: this.status,
      lastMessage,
      metrics: {
        eventsProcessed: this.stepIndex,
        estimatedTotalLatencyMs: this.totalLatencyMs,
        maxUtilizationRatio: Number(this.maxUtilRatio.toFixed(3)),
        errorCount: this.errorCount,
      },
    });
  }

  getCurrentSnapshot(): SimulationSnapshot {
    return (
      this.history[this.history.length - 1] ?? {
        stepIndex: 0,
        virtualTimeMs: 0,
        activeNodeIds: [],
        activeEdgeIds: [],
        variables: {},
        queueSize: 0,
        status: 'idle',
        lastMessage: 'Brak uruchomionej symulacji.',
        metrics: {
          eventsProcessed: 0,
          estimatedTotalLatencyMs: 0,
          maxUtilizationRatio: 0,
          errorCount: 0,
        },
      }
    );
  }

  getTimelineEvents(): SimulationEvent[] {
    return [...this.timelineEvents];
  }

  stepForward(ignoreBreakpointOnce = false): SimulationSnapshot {
    if (this.queue.length === 0 || this.stepIndex >= this.maxSteps) {
      this.status = 'completed';
      this.recordSnapshot([], [], 'Symulacja zakończona.');
      return this.getCurrentSnapshot();
    }

    // Deterministic priority by earliest virtual timestamp
    this.queue.sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);
    const nextItem = this.queue[0];
    if (!ignoreBreakpointOnce && this.breakpoints.has(nextItem.nodeId) && this.status !== 'paused_breakpoint') {
      this.status = 'paused_breakpoint';
      this.recordSnapshot([nextItem.nodeId], nextItem.edgeId ? [nextItem.edgeId] : [], `Zatrzymano na breakpointcie: ${this.nodes.get(nextItem.nodeId)?.label ?? nextItem.nodeId}`);
      return this.getCurrentSnapshot();
    }

    this.queue.shift();
    this.stepIndex += 1;
    this.virtualTimeMs = Math.max(this.virtualTimeMs, nextItem.scheduledAtMs);
    this.status = 'running';

    const node = this.nodes.get(nextItem.nodeId);
    if (!node) {
      return this.getCurrentSnapshot();
    }

    node.visitedCount += 1;
    this.variables.count = Number(this.variables.count ?? 0) + 1;
    this.variables.currentNode = node.label;

    let eventType: SimulationEvent['eventType'] = 'enter';
    let branchResult = true;
    let message = `Odwiedzono węzeł "${node.label}" (t=${this.virtualTimeMs}ms)`;

    // Mode-specific deterministic logic
    if (this.mode === 'digital_logic' && node.gateType) {
      const incomingEdges = this.edges.filter((e) => e.toNodeId === node.id);
      const inputs = incomingEdges.map((e) => Boolean(this.nodes.get(e.fromNodeId)?.signalValue));
      const a = inputs[0] ?? Boolean(this.variables.signalA);
      const b = inputs[1] ?? Boolean(this.variables.signalB);
      let outSignal = false;
      if (node.gateType === 'AND') outSignal = inputs.length > 0 ? inputs.every(Boolean) : a && b;
      else if (node.gateType === 'OR') outSignal = inputs.some(Boolean) || a || b;
      else if (node.gateType === 'NOT') outSignal = !a;
      else if (node.gateType === 'XOR') outSignal = Boolean(a) !== Boolean(b);
      else if (node.gateType === 'NAND') outSignal = !(inputs.length > 0 ? inputs.every(Boolean) : a && b);
      node.signalValue = outSignal;
      this.variables[`gate_${node.label}`] = outSignal;
      eventType = 'signal';
      message = `Bramka ${node.gateType} "${node.label}" -> ${outSignal ? 'HIGH (1)' : 'LOW (0)'}`;
    } else if (this.mode === 'network' || this.mode === 'system_load') {
      const rps = Math.max(1, Number(this.variables.rps ?? 120));
      const rho = Math.min(0.99, rps / Math.max(1, node.capacityRps));
      const modelLatency = Math.round(node.latencyMs / Math.max(0.05, 1 - rho));
      this.totalLatencyMs += modelLatency;
      this.maxUtilRatio = Math.max(this.maxUtilRatio, rps / Math.max(1, node.capacityRps));
      this.variables.lastNodeLatencyMs = modelLatency;
      this.variables.saturationPercent = Math.round(rho * 100);
      message = `Model ${this.mode === 'network' ? 'sieci' : 'obciążenia'} "${node.label}": ρ=${Math.round(rho * 100)}%, opóźnienie=${modelLatency}ms`;
    } else {
      this.totalLatencyMs += node.latencyMs;
      if (node.conditionExpr) {
        try {
          branchResult = Boolean(evaluateSafeExpression(node.conditionExpr, this.variables));
          this.variables.lastCondition = branchResult;
          eventType = 'branch';
        } catch (err) {
          this.errorCount += 1;
          eventType = 'error';
          message = `Błąd warunku "${node.label}": ${err instanceof Error ? err.message : String(err)}`;
        }
      }
    }

    const outgoing = this.edges.filter((e) => e.fromNodeId === node.id);
    const activeEdgeIds: string[] = [];

    for (const edge of outgoing) {
      if (edge.guardExpr) {
        try {
          const ok = Boolean(evaluateSafeExpression(edge.guardExpr, this.variables));
          if (!ok) continue;
        } catch {
          this.errorCount += 1;
          continue;
        }
      } else if (node.kind === 'decision' && edge.label) {
        const isYesEdge = /^(tak|yes|true|1)$/i.test(edge.label.trim());
        const isNoEdge = /^(nie|no|false|0)$/i.test(edge.label.trim());
        if (isYesEdge && !branchResult) continue;
        if (isNoEdge && branchResult) continue;
      }

      if (node.visitedCount <= 5) {
        activeEdgeIds.push(edge.id);
        this.queue.push({
          nodeId: edge.toNodeId,
          edgeId: edge.id,
          fromNodeId: node.id,
          scheduledAtMs: this.virtualTimeMs + node.latencyMs + edge.weightMs,
          payload: { ...nextItem.payload, from: node.label },
        });
      }
    }

    this.timelineEvents.push({
      id: `sim_ev_${this.stepIndex}`,
      stepIndex: this.stepIndex,
      virtualTimeMs: this.virtualTimeMs,
      nodeId: node.id,
      edgeId: nextItem.edgeId,
      fromNodeId: nextItem.fromNodeId,
      eventType,
      payload: structuredCloneSafe(this.variables),
      message,
    });

    if (this.queue.length === 0) {
      this.status = 'completed';
    }

    this.recordSnapshot([node.id], activeEdgeIds, message);
    return this.getCurrentSnapshot();
  }

  stepBack(): SimulationSnapshot | null {
    if (this.history.length <= 1) return null;
    this.history.pop();
    const prev = this.history[this.history.length - 1];
    this.stepIndex = prev.stepIndex;
    this.virtualTimeMs = prev.virtualTimeMs;
    this.variables = structuredCloneSafe(prev.variables);
    this.status = prev.status;
    this.timelineEvents = this.timelineEvents.filter((e) => e.stepIndex <= prev.stepIndex);
    return prev;
  }

  runToCompletion(maxSteps = 50): SimulationSnapshot {
    let steps = 0;
    while (this.queue.length > 0 && steps < maxSteps) {
      const snap = this.stepForward(steps === 0);
      steps += 1;
      if (snap.status === 'paused_breakpoint' || snap.status === 'completed' || snap.status === 'error') {
        break;
      }
    }
    return this.getCurrentSnapshot();
  }

  exportTimelineJson(): string {
    return JSON.stringify(
      {
        mode: this.mode,
        meta: this.getModeMeta(),
        finalMetrics: this.getCurrentSnapshot().metrics,
        events: this.timelineEvents,
      },
      null,
      2,
    );
  }

  exportTimelineCsv(): string {
    const rows = ['step,virtualTimeMs,nodeId,edgeId,eventType,message'];
    for (const ev of this.timelineEvents) {
      const safeMsg = `"${ev.message.replace(/"/g, '""')}"`;
      rows.push(`${ev.stepIndex},${ev.virtualTimeMs},${ev.nodeId},${ev.edgeId ?? ''},${ev.eventType},${safeMsg}`);
    }
    return rows.join('\n');
  }
}

function structuredCloneSafe<T>(v: T): T {
  if (v === null || v === undefined || typeof v !== 'object') return v;
  return JSON.parse(JSON.stringify(v)) as T;
}
