import type { BaseElement, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { createLinearElement } from '../elements/LinearElement';
import { getGroupBounds } from '../geometry/Bounds';
import { createSmartElement } from '../smart/coreRegistry';
import { buildConnectedArrow } from './ArrowEngine';

export interface SequenceStepInput {
  fromActor: string;
  toActor: string;
  message: string;
  kind?: 'sync' | 'async' | 'reply';
}

export interface ClassSpecInput {
  name: string;
  stereotype?: 'entity' | 'service' | 'interface' | 'dto';
  attributes: string[];
  methods: string[];
  extendsName?: string;
}

export interface StateNodeSpec {
  id: string;
  label: string;
  kind?: 'initial' | 'normal' | 'terminal';
}

export interface StateTransitionSpec {
  from: string;
  to: string;
  trigger: string;
}

/**
 * Interactive builder for UML Sequence Diagrams with crisp actors, dashed lifelines, activation bars, and call arrows.
 */
export function buildSequenceDiagramScene(
  originX: number,
  originY: number,
  title: string,
  actors: string[],
  steps: SequenceStepInput[],
  defaults?: Partial<StyleDefaults>,
): BaseElement[] {
  const uniqueActors = actors.length > 0 ? actors : ['Client', 'API Gateway', 'Service', 'Postgres'];
  const colSpacing = 228;
  const boxW = 152;
  const boxH = 52;
  const rowGap = 62;
  const lifelineH = Math.max(220, (steps.length + 1) * rowGap + 24);
  const elements: BaseElement[] = [];
  const centerXByActor = new Map<string, number>();

  uniqueActors.forEach((actor, idx) => {
    const ax = originX + idx * colSpacing;
    const cx = ax + boxW / 2;
    centerXByActor.set(actor, cx);
    elements.push(
      createElement(
        {
          type: 'rectangle',
          x: ax,
          y: originY + 48,
          width: boxW,
          height: boxH,
          roundness: true,
          strokeColor: idx === 0 ? '#0369a1' : '#4338ca',
          backgroundColor: idx === 0 ? '#e0f2fe' : '#e0e7ff',
          fillStyle: 'solid',
          text: actor,
        },
        defaults,
      ),
    );
    elements.push(
      createElement(
        {
          type: 'line',
          x: cx,
          y: originY + 48 + boxH,
          width: 0,
          height: lifelineH,
          points: [
            { x: 0, y: 0 },
            { x: 0, y: lifelineH },
          ],
          strokeStyle: 'dashed',
          strokeColor: '#94a3b8',
        },
        defaults,
      ),
    );
  });

  steps.forEach((st, idx) => {
    const x1 = centerXByActor.get(st.fromActor) ?? originX + boxW / 2;
    const x2 = centerXByActor.get(st.toActor) ?? originX + colSpacing + boxW / 2;
    const y = originY + 48 + boxH + 44 + idx * rowGap;
    const arrow = createLinearElement(
      'arrow',
      { x: x1, y },
      {
        strokeStyle: st.kind === 'reply' || st.kind === 'async' ? 'dashed' : 'solid',
        strokeColor: st.kind === 'reply' ? '#047857' : '#1e293b',
        endArrowhead: 'arrow',
        text: `${idx + 1}. ${st.message}`,
      },
      defaults,
    );
    arrow.points = [
      { x: 0, y: 0 },
      { x: x2 - x1, y: 0 },
    ];
    arrow.width = x2 - x1;
    elements.push(arrow);
  });

  const bounds = getGroupBounds(elements);
  if (bounds) {
    const frame = createElement(
      {
        type: 'frame',
        x: Math.round(bounds.x - 28),
        y: Math.round(originY),
        width: Math.round(bounds.width + 56),
        height: Math.round(bounds.height + 78),
        name: title || 'Sequence Diagram',
        strokeColor: '#4338ca',
        backgroundColor: 'rgba(67, 56, 202, 0.03)',
      },
      defaults,
    );
    const id = frame.id;
    elements.forEach((e) => {
      e.frameId = id;
    });
    elements.unshift(frame);
  }

  return elements;
}

/**
 * Interactive builder for UML Class Diagrams with methods, attributes, inheritance connectors, and framing.
 */
export function buildClassDiagramScene(
  originX: number,
  originY: number,
  title: string,
  classes: ClassSpecInput[],
  defaults?: Partial<StyleDefaults>,
): BaseElement[] {
  const cols = Math.min(3, Math.max(1, classes.length));
  const elements: BaseElement[] = [];
  const cardByName = new Map<string, BaseElement>();

  classes.forEach((cls, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = originX + col * 286;
    const y = originY + 52 + row * 235;
    const block = createSmartElement('uml.class', x, y, {
      title: cls.name,
      stereotype: cls.stereotype ?? 'entity',
      fieldsText: cls.attributes.join('\n') || 'id: UUID\ncreatedAt: Date',
      methodsText: cls.methods.join('\n') || 'save(): Promise<void>',
    });
    elements.push(block);
    cardByName.set(cls.name, block);
  });

  classes.forEach((cls) => {
    if (!cls.extendsName) return;
    const child = cardByName.get(cls.name);
    const parent = cardByName.get(cls.extendsName);
    if (child && parent) {
      elements.push(
        buildConnectedArrow(child, parent, {
          label: 'extends',
          dashed: true,
          defaults,
        }),
      );
    }
  });

  const bounds = getGroupBounds(elements);
  if (bounds) {
    const frame = createElement(
      {
        type: 'frame',
        x: Math.round(bounds.x - 28),
        y: Math.round(originY),
        width: Math.round(bounds.width + 56),
        height: Math.round(bounds.height + 84),
        name: title || 'Domain Class Model',
        strokeColor: '#7c3aed',
        backgroundColor: 'rgba(124, 58, 237, 0.04)',
      },
      defaults,
    );
    elements.forEach((e) => {
      e.frameId = frame.id;
    });
    elements.unshift(frame);
  }

  return elements;
}

/**
 * Interactive builder for Finite State Machines (Order lifecycle, Agent loop, Job state).
 */
export function buildStateMachineScene(
  originX: number,
  originY: number,
  title: string,
  states: StateNodeSpec[],
  transitions: StateTransitionSpec[],
  defaults?: Partial<StyleDefaults>,
): BaseElement[] {
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(states.length))));
  const nodeById = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  states.forEach((st, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = originX + col * 240;
    const y = originY + 52 + row * 146;
    const shapeId =
      st.kind === 'initial'
        ? 'flow.start'
        : st.kind === 'terminal'
          ? 'flow.end'
          : 'uml.state_lifecycle';
    const el = createSmartElement(shapeId, x, y, {
      title: st.label,
      subtitle: st.kind === 'initial' ? 'Initial State' : st.kind === 'terminal' ? 'Terminal' : 'Active State',
    });
    nodeById.set(st.id, el);
    elements.push(el);
  });

  transitions.forEach((tr) => {
    const fromEl = nodeById.get(tr.from);
    const toEl = nodeById.get(tr.to);
    if (fromEl && toEl) {
      elements.push(
        buildConnectedArrow(fromEl, toEl, {
          label: tr.trigger,
          defaults,
        }),
      );
    }
  });

  const bounds = getGroupBounds(elements);
  if (bounds) {
    const frame = createElement(
      {
        type: 'frame',
        x: Math.round(bounds.x - 28),
        y: Math.round(originY),
        width: Math.round(bounds.width + 56),
        height: Math.round(bounds.height + 80),
        name: title || 'State Machine',
        strokeColor: '#0284c7',
        backgroundColor: 'rgba(2, 132, 199, 0.04)',
      },
      defaults,
    );
    elements.forEach((e) => {
      e.frameId = frame.id;
    });
    elements.unshift(frame);
  }

  return elements;
}

/**
 * Interactive C4 Container Architecture Generator.
 */
export function buildC4ContainerScene(
  originX: number,
  originY: number,
  systemName: string,
  defaults?: Partial<StyleDefaults>,
): BaseElement[] {
  const actor = createSmartElement('c4.person', originX, originY + 120, {
    title: 'End User',
    subtitle: 'Browser / Mobile Client',
  });
  const web = createSmartElement('c4.web_app', originX + 260, originY + 40, {
    title: `${systemName} Web SPA`,
    subtitle: 'React 19 · TypeScript · TLS',
  });
  const api = createSmartElement('c4.api_container', originX + 550, originY + 40, {
    title: `${systemName} API`,
    subtitle: 'REST + WebSocket Server',
  });
  const worker = createSmartElement('arch.worker', originX + 550, originY + 210, {
    title: 'Background Worker',
    subtitle: 'Jobs · Webhooks · Exports',
  });
  const db = createSmartElement('arch.relational_db', originX + 840, originY + 40, {
    title: 'Primary Database',
    subtitle: 'PostgreSQL 16 + WAL',
  });

  const edges = [
    buildConnectedArrow(actor, web, { label: 'HTTPS', defaults }),
    buildConnectedArrow(web, api, { label: 'JSON / REST', defaults }),
    buildConnectedArrow(api, db, { label: 'SQL (Pooled)', defaults }),
    buildConnectedArrow(api, worker, { label: 'Enqueue Job', dashed: true, defaults }),
    buildConnectedArrow(worker, db, { label: 'Update State', dashed: true, defaults }),
  ];

  const all = [actor, web, api, worker, db, ...edges];
  const bounds = getGroupBounds(all);
  if (bounds) {
    const frame = createElement(
      {
        type: 'frame',
        x: Math.round(bounds.x - 28),
        y: Math.round(bounds.y - 52),
        width: Math.round(bounds.width + 56),
        height: Math.round(bounds.height + 84),
        name: `C4 Container: ${systemName}`,
        strokeColor: '#0f766e',
        backgroundColor: 'rgba(15, 118, 110, 0.04)',
      },
      defaults,
    );
    all.forEach((e) => {
      e.frameId = frame.id;
    });
    return [frame, ...all];
  }
  return all;
}
