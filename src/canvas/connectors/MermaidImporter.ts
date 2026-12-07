import type { BaseElement, ElementType, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { boundsCenter, getElementBounds, getGroupBounds } from '../geometry/Bounds';
import { getSmartBlockPayload } from '../smart/types';
import { buildConnectedArrow } from './ArrowEngine';

interface ParsedNode {
  id: string;
  label: string;
  shape: ElementType;
  roundness?: boolean;
  subgraph?: string;
}

interface ParsedEdge {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  thick?: boolean;
}

function parseNodeToken(raw: string, subgraph?: string): ParsedNode {
  const trimmed = raw.trim();

  const dbMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\[\((.+?)\)\]$/);
  if (dbMatch) {
    return {
      id: dbMatch[1],
      label: dbMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'ellipse',
      subgraph,
    };
  }

  const stadiumMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\(\[(.+?)\]\)$/);
  if (stadiumMatch) {
    return {
      id: stadiumMatch[1],
      label: stadiumMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'rectangle',
      roundness: true,
      subgraph,
    };
  }

  const circleMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\(\((.+?)\)\)$/);
  if (circleMatch) {
    return {
      id: circleMatch[1],
      label: circleMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'ellipse',
      subgraph,
    };
  }

  const diamondMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\{(.+?)\}$/);
  if (diamondMatch) {
    return {
      id: diamondMatch[1],
      label: diamondMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'diamond',
      subgraph,
    };
  }

  const rectMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\[(.+?)\]$/);
  if (rectMatch) {
    return {
      id: rectMatch[1],
      label: rectMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'rectangle',
      subgraph,
    };
  }

  const roundMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*\((.+?)\)$/);
  if (roundMatch) {
    return {
      id: roundMatch[1],
      label: roundMatch[2].replace(/^["']|["']$/g, ''),
      shape: 'rectangle',
      roundness: true,
      subgraph,
    };
  }

  const idOnly = trimmed.replace(/[^A-Za-z0-9_-]/g, '') || trimmed;
  return { id: idOnly, label: idOnly, shape: 'rectangle', subgraph };
}

function parseSequenceDiagram(
  lines: string[],
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const participants: Array<{ id: string; label: string }> = [];
  const participantSet = new Set<string>();
  const messages: Array<{
    from: string;
    to: string;
    label: string;
    dashed: boolean;
  }> = [];
  const notes: Array<{ target: string; text: string }> = [];

  const ensureParticipant = (id: string, label?: string) => {
    const clean = id.trim();
    if (!clean) return;
    if (!participantSet.has(clean)) {
      participantSet.add(clean);
      participants.push({ id: clean, label: label || clean });
    } else if (label) {
      const found = participants.find((p) => p.id === clean);
      if (found) found.label = label;
    }
  };

  for (const line of lines.slice(1)) {
    const pMatch = line.match(
      /^(?:participant|actor)\s+([A-Za-z0-9_-]+)(?:\s+as\s+(.+))?$/i,
    );
    if (pMatch) {
      ensureParticipant(pMatch[1], pMatch[2]?.trim());
      continue;
    }

    const noteMatch = line.match(
      /^Note\s+(?:over|right of|left of)\s+([A-Za-z0-9_,-]+)\s*:\s*(.+)$/i,
    );
    if (noteMatch) {
      const target = noteMatch[1].split(',')[0].trim();
      ensureParticipant(target);
      notes.push({ target, text: noteMatch[2].trim() });
      continue;
    }

    const msgMatch = line.match(
      /^([A-Za-z0-9_-]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_-]+)\s*:\s*(.+)$/,
    );
    if (msgMatch) {
      ensureParticipant(msgMatch[1]);
      ensureParticipant(msgMatch[3]);
      messages.push({
        from: msgMatch[1],
        to: msgMatch[3],
        label: msgMatch[4].trim(),
        dashed: msgMatch[2].startsWith('--'),
      });
    }
  }

  if (participants.length === 0) {
    return {
      elements: [],
      error: 'Brak uczestników lub komunikatów w sequenceDiagram.',
    };
  }

  const colW = 220;
  const boxW = 144;
  const boxH = 54;
  const rowGap = 64;
  const lifelineHeight = Math.max(220, (messages.length + notes.length + 1) * rowGap);
  const elements: BaseElement[] = [];
  const xById = new Map<string, number>();

  participants.forEach((p, idx) => {
    const x = originX + idx * colW;
    const centerX = x + boxW / 2;
    xById.set(p.id, centerX);

    elements.push(
      createElement(
        {
          type: 'rectangle',
          x,
          y: originY,
          width: boxW,
          height: boxH,
          roundness: true,
          backgroundColor: '#e0edfe',
          fillStyle: 'solid',
          strokeColor: '#1971c2',
          text: p.label,
        },
        defaults,
      ),
    );

    elements.push(
      createElement(
        {
          type: 'line',
          x: centerX,
          y: originY + boxH,
          width: 0,
          height: lifelineHeight,
          points: [
            { x: 0, y: 0 },
            { x: 0, y: lifelineHeight },
          ],
          strokeStyle: 'dashed',
          strokeColor: '#94a3b8',
        },
        defaults,
      ),
    );
  });

  let curY = originY + boxH + 46;
  for (const msg of messages) {
    const x1 = xById.get(msg.from) ?? originX;
    const x2 = xById.get(msg.to) ?? originX + colW;
    elements.push(
      createElement(
        {
          type: 'arrow',
          x: x1,
          y: curY,
          width: x2 - x1,
          height: 0,
          points: [
            { x: 0, y: 0 },
            { x: x2 - x1, y: 0 },
          ],
          strokeStyle: msg.dashed ? 'dashed' : 'solid',
          strokeColor: '#1e293b',
          text: msg.label,
        },
        defaults,
      ),
    );
    curY += rowGap;
  }

  for (const n of notes) {
    const cx = xById.get(n.target) ?? originX;
    elements.push(
      createElement(
        {
          type: 'note',
          x: cx - 80,
          y: curY - 24,
          width: 160,
          height: 74,
          text: n.text,
        },
        defaults,
      ),
    );
    curY += rowGap;
  }

  return { elements };
}

function parseClassOrStateDiagram(
  lines: string[],
  kind: 'class' | 'state',
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const nodes = new Map<string, ParsedNode>();
  const edges: ParsedEdge[] = [];

  const ensureNode = (id: string, label?: string, shape: ElementType = 'rectangle') => {
    const clean = id === '[*]' ? 'StartEnd' : id.trim();
    if (!clean) return clean;
    if (!nodes.has(clean)) {
      nodes.set(clean, {
        id: clean,
        label: id === '[*]' ? '●' : label || clean,
        shape: id === '[*]' ? 'ellipse' : shape,
        roundness: kind === 'state',
      });
    } else if (label) {
      const existing = nodes.get(clean)!;
      existing.label = label;
    }
    return clean;
  };

  let activeClass: string | null = null;
  const classMembers = new Map<string, string[]>();

  for (const line of lines.slice(1)) {
    if (kind === 'class') {
      const clsOpen = line.match(/^class\s+([A-Za-z0-9_-]+)\s*(\{)?$/i);
      if (clsOpen) {
        const cname = ensureNode(clsOpen[1]);
        if (!classMembers.has(cname)) classMembers.set(cname, []);
        if (clsOpen[2] === '{') {
          activeClass = cname;
        }
        continue;
      }
      if (line === '}') {
        activeClass = null;
        continue;
      }
      if (activeClass) {
        classMembers.get(activeClass)?.push(line);
        continue;
      }

      const rel = line.match(
        /^([A-Za-z0-9_-]+)\s*(<\|--|--\|>|\*--|o--|-->|<--|\.\.>|--)\s*([A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/,
      );
      if (rel) {
        const from = ensureNode(rel[1]);
        const to = ensureNode(rel[3]);
        edges.push({
          from,
          to,
          label: rel[4]?.trim(),
          dashed: rel[2].includes('..'),
        });
      }
    } else {
      const stateDesc = line.match(/^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_-]+)$/i);
      if (stateDesc) {
        ensureNode(stateDesc[2], stateDesc[1]);
        continue;
      }
      const trans = line.match(
        /^(\[\*\]|[A-Za-z0-9_-]+)\s*(-->|->)\s*(\[\*\]|[A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/,
      );
      if (trans) {
        const from = ensureNode(trans[1]);
        const to = ensureNode(trans[3]);
        edges.push({ from, to, label: trans[4]?.trim() });
      }
    }
  }

  if (nodes.size === 0) {
    return { elements: [], error: 'Nie znaleziono żadnych klas ani stanów.' };
  }

  const shapeElements: BaseElement[] = [];
  const nodeMap = new Map<string, BaseElement>();
  let idx = 0;
  for (const n of nodes.values()) {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const members = classMembers.get(n.id);
    const text =
      members && members.length > 0
        ? `${n.label}\n────────\n${members.slice(0, 4).join('\n')}`
        : n.label;
    const el = createElement(
      {
        type: n.shape,
        x: originX + col * 240,
        y: originY + row * 160,
        width: n.label === '●' ? 48 : 176,
        height: n.label === '●' ? 48 : members && members.length > 0 ? 112 : 74,
        roundness: n.roundness ?? false,
        backgroundColor: n.label === '●' ? '#1e293b' : '#f1f5f9',
        fillStyle: 'solid',
        strokeColor: '#334155',
        text,
        fontSize: members && members.length > 0 ? 14 : 18,
      },
      defaults,
    );
    shapeElements.push(el);
    nodeMap.set(n.id, el);
    idx++;
  }

  const arrows: BaseElement[] = [];
  for (const edge of edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const arrow = buildConnectedArrow(
      shapeElements,
      boundsCenter(getElementBounds(a)),
      boundsCenter(getElementBounds(b)),
      { strokeColor: '#475569', label: edge.label },
    );
    if (edge.dashed) arrow.strokeStyle = 'dashed';
    arrows.push(arrow);
  }

  return { elements: [...shapeElements, ...arrows] };
}

function parseErDiagram(
  lines: string[],
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const entities = new Map<string, string[]>();
  const relations: Array<{ from: string; to: string; cardinality: string; label?: string }> = [];
  let activeEntity: string | null = null;

  const ensureEntity = (name: string) => {
    if (!entities.has(name)) entities.set(name, []);
  };

  for (const line of lines.slice(1)) {
    if (activeEntity) {
      if (line.startsWith('}')) {
        activeEntity = null;
        continue;
      }
      entities.get(activeEntity)!.push(line.replace(/\s+/g, ' ').trim());
      continue;
    }

    const blockStart = line.match(/^([A-Za-z0-9_-]+)\s*\{$/);
    if (blockStart) {
      activeEntity = blockStart[1];
      ensureEntity(activeEntity);
      continue;
    }

    const relMatch = line.match(
      /^([A-Za-z0-9_-]+)\s+([|o}][|o{.-]{2,}[|o{])\s+([A-Za-z0-9_-]+)(?:\s*:\s*(.+))?$/,
    );
    if (relMatch) {
      const from = relMatch[1];
      const relSym = relMatch[2];
      const to = relMatch[3];
      const label = (relMatch[4] ?? '').replace(/^["']|["']$/g, '').trim();
      ensureEntity(from);
      ensureEntity(to);
      const manyLeft = relSym.startsWith('}') || relSym.startsWith('{');
      const manyRight = relSym.endsWith('{') || relSym.endsWith('}');
      const card = manyLeft && manyRight ? 'M:N' : (manyLeft || manyRight) ? '1:N' : '1:1';
      relations.push({
        from,
        to,
        cardinality: card,
        label: label ? `${card} ${label}` : card,
      });
    }
  }

  if (entities.size === 0) {
    return { elements: [], error: 'Nie znaleziono encji w diagramie erDiagram.' };
  }

  const shapeElements: BaseElement[] = [];
  const entityMap = new Map<string, BaseElement>();
  const names = Array.from(entities.keys());
  const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(names.length))));

  names.forEach((name, idx) => {
    const colsArr = entities.get(name) ?? [];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const height = Math.min(240, 88 + colsArr.slice(0, 6).length * 20);
    const body =
      colsArr.length > 0
        ? `${name}\n────────\n${colsArr.slice(0, 6).join('\n')}`
        : `${name}\n────────\nid PK`;
    const el = createElement(
      {
        type: 'rectangle',
        x: originX + col * 265,
        y: originY + row * 215,
        width: 224,
        height,
        roundness: true,
        backgroundColor: '#f8fafc',
        fillStyle: 'solid',
        strokeColor: '#0f766e',
        text: body,
        fontSize: 13,
        fontFamily: 'cascadia',
      },
      defaults,
    );
    shapeElements.push(el);
    entityMap.set(name, el);
  });

  const arrows: BaseElement[] = [];
  for (const rel of relations) {
    const a = entityMap.get(rel.from);
    const b = entityMap.get(rel.to);
    if (!a || !b) continue;
    arrows.push(
      buildConnectedArrow(
        shapeElements,
        boundsCenter(getElementBounds(a)),
        boundsCenter(getElementBounds(b)),
        { strokeColor: '#0f766e', label: rel.label },
      ),
    );
  }

  return { elements: [...shapeElements, ...arrows] };
}

function parseMindmapDiagram(
  rawSource: string,
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const rawLines = rawSource
    .split(/\r?\n/)
    .map((l) => l.replace(/\t/g, '  '))
    .filter((l) => l.trim() !== '' && !l.trim().startsWith('%%'));

  const nodes: Array<{
    id: string;
    label: string;
    depth: number;
    parentId?: string;
    branchIdx: number;
  }> = [];

  const stack: Array<{ id: string; indent: number; branchIdx: number }> = [];
  let topBranchCount = 0;

  for (const line of rawLines.slice(1)) {
    const indent = line.search(/\S/);
    const clean = line
      .trim()
      .replace(/^root\s*\(\((.+?)\)\)$/i, '$1')
      .replace(/^[\(\[\{]+(.+?)[\)\]\}]+$/, '$1')
      .trim();
    if (!clean) continue;

    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1];
    let branchIdx = parent ? parent.branchIdx : 0;
    if (stack.length === 1) {
      branchIdx = topBranchCount;
      topBranchCount += 1;
    }

    const id = `mm_${nodes.length + 1}`;
    nodes.push({
      id,
      label: clean,
      depth: stack.length,
      parentId: parent?.id,
      branchIdx,
    });
    stack.push({ id, indent, branchIdx });
  }

  if (nodes.length === 0) {
    return { elements: [], error: 'Nie znaleziono gałęzi w diagramie mindmap.' };
  }

  const branchColors = [
    { bg: '#dbeafe', stroke: '#1d4ed8' },
    { bg: '#dcfce7', stroke: '#15803d' },
    { bg: '#fef3c7', stroke: '#b45309' },
    { bg: '#f3e8ff', stroke: '#7e22ce' },
    { bg: '#ffe4e6', stroke: '#be123c' },
  ];

  const depthSlots = new Map<number, number>();
  const shapeElements: BaseElement[] = [];
  const elById = new Map<string, BaseElement>();

  for (const node of nodes) {
    const rowIdx = depthSlots.get(node.depth) ?? 0;
    depthSlots.set(node.depth, rowIdx + 1);
    const pal = node.depth === 0
      ? { bg: '#ede9fe', stroke: '#6965db' }
      : branchColors[node.branchIdx % branchColors.length];
    const x = originX + node.depth * 240;
    const y = originY + rowIdx * 96;
    const el = createElement(
      {
        type: node.depth === 0 ? 'ellipse' : 'rectangle',
        x,
        y,
        width: node.depth === 0 ? 196 : 176,
        height: node.depth === 0 ? 84 : 62,
        roundness: true,
        backgroundColor: pal.bg,
        strokeColor: pal.stroke,
        fillStyle: 'solid',
        text: node.label,
        fontSize: node.depth === 0 ? 18 : 15,
      },
      defaults,
    );
    shapeElements.push(el);
    elById.set(node.id, el);
  }

  const arrows: BaseElement[] = [];
  for (const node of nodes) {
    if (!node.parentId) continue;
    const parentEl = elById.get(node.parentId);
    const childEl = elById.get(node.id);
    if (!parentEl || !childEl) continue;
    arrows.push(
      buildConnectedArrow(
        shapeElements,
        boundsCenter(getElementBounds(parentEl)),
        boundsCenter(getElementBounds(childEl)),
        { strokeColor: childEl.strokeColor, elbowed: true },
      ),
    );
  }

  return { elements: [...shapeElements, ...arrows] };
}

/**
 * Deterministic Mermaid parser (no AI required).
 * Supports flowchart/graph (TD/LR/subgraphs), sequenceDiagram, stateDiagram-v2, classDiagram, erDiagram, and mindmap.
 */
export function importMermaidToElements(
  source: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('%%'));

  if (lines.length === 0) {
    return { elements: [], error: 'Kod Mermaid jest pusty.' };
  }

  const firstLower = lines[0].toLowerCase();
  if (firstLower.startsWith('sequencediagram')) {
    return parseSequenceDiagram(lines, originX, originY, defaults);
  }
  if (firstLower.startsWith('classdiagram')) {
    return parseClassOrStateDiagram(lines, 'class', originX, originY, defaults);
  }
  if (firstLower.startsWith('statediagram')) {
    return parseClassOrStateDiagram(lines, 'state', originX, originY, defaults);
  }
  if (firstLower.startsWith('erdiagram')) {
    return parseErDiagram(lines, originX, originY, defaults);
  }
  if (firstLower.startsWith('mindmap')) {
    return parseMindmapDiagram(source, originX, originY, defaults);
  }
  if (firstLower.startsWith('gantt')) {
    return parseGanttDiagram(lines, originX, originY, defaults);
  }
  if (firstLower.startsWith('pie')) {
    return parseMermaidPieDiagram(lines, originX, originY, defaults);
  }
  if (firstLower.startsWith('journey')) {
    return parseUserJourneyDiagram(lines, originX, originY, defaults);
  }

  let direction: 'TD' | 'LR' = 'TD';
  const header = lines[0].match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i);
  if (header) {
    const dir = header[1].toUpperCase();
    direction = dir === 'LR' || dir === 'RL' ? 'LR' : 'TD';
    lines.shift();
  }

  const nodes = new Map<string, ParsedNode>();
  const edges: ParsedEdge[] = [];
  const subgraphStack: string[] = [];

  const registerNode = (parsed: ParsedNode) => {
    const existing = nodes.get(parsed.id);
    if (!existing) {
      nodes.set(parsed.id, parsed);
    } else {
      nodes.set(parsed.id, {
        ...existing,
        ...(parsed.label !== parsed.id
          ? {
              label: parsed.label,
              shape: parsed.shape,
              roundness: parsed.roundness,
            }
          : {}),
        subgraph: existing.subgraph ?? parsed.subgraph,
      });
    }
  };

  for (const line of lines) {
    const subMatch = line.match(/^subgraph\s+(?:[^\[]*\[)?(.+?)\]?$/i);
    if (subMatch) {
      subgraphStack.push(subMatch[1].replace(/^["']|["']$/g, '').trim());
      continue;
    }
    if (/^end\b/i.test(line)) {
      subgraphStack.pop();
      continue;
    }
    if (/^(style|classDef|class|linkStyle|direction)\b/i.test(line)) {
      continue;
    }

    const currentSubgraph = subgraphStack[subgraphStack.length - 1];
    const edgeMatch = line.match(
      /^(.+?)\s*(-->|-.->|==>|--\s+([^->]+?)\s+-->|-->\|([^|]+)\||-\.\s+([^.]+?)\s+\.->|==\s+([^=]+?)\s+==>)\s*(.+)$/,
    );
    if (edgeMatch) {
      const leftList = edgeMatch[1].split('&');
      const rightList = edgeMatch[7].split('&');
      const op = edgeMatch[2];
      const label =
        (edgeMatch[3] || edgeMatch[4] || edgeMatch[5] || edgeMatch[6] || '').trim() ||
        undefined;

      for (const lRaw of leftList) {
        const left = parseNodeToken(lRaw, currentSubgraph);
        registerNode(left);
        for (const rRaw of rightList) {
          const right = parseNodeToken(rRaw, currentSubgraph);
          registerNode(right);
          edges.push({
            from: left.id,
            to: right.id,
            label,
            dashed: op.includes('.'),
            thick: op.includes('='),
          });
        }
      }
    } else {
      const single = parseNodeToken(line, currentSubgraph);
      if (single.id) registerNode(single);
    }
  }

  if (nodes.size === 0) {
    return {
      elements: [],
      error: 'Nie rozpoznano żadnych węzłów Mermaid (np. A[Frontend] --> B[API]).',
    };
  }

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const id of nodes.keys()) {
    inDegree.set(id, 0);
    adj.set(id, []);
  }
  for (const edge of edges) {
    adj.get(edge.from)?.push(edge.to);
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
  }

  const layerMap = new Map<string, number>();
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(id);
      layerMap.set(id, 0);
    }
  }
  if (queue.length === 0) {
    const first = nodes.keys().next().value;
    if (first) {
      queue.push(first);
      layerMap.set(first, 0);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLayer = layerMap.get(cur) ?? 0;
    for (const next of adj.get(cur) ?? []) {
      const nextLayer = curLayer + 1;
      if ((layerMap.get(next) ?? -1) < nextLayer && nextLayer < nodes.size + 2) {
        layerMap.set(next, nextLayer);
        queue.push(next);
      }
    }
  }

  for (const id of nodes.keys()) {
    if (!layerMap.has(id)) layerMap.set(id, 0);
  }

  const layers = new Map<number, ParsedNode[]>();
  for (const node of nodes.values()) {
    const l = layerMap.get(node.id) ?? 0;
    const list = layers.get(l) ?? [];
    list.push(node);
    layers.set(l, list);
  }

  const shapeElements: BaseElement[] = [];
  const nodeElementMap = new Map<string, BaseElement>();
  const subgraphNodes = new Map<string, BaseElement[]>();

  const nodeW = 164;
  const nodeH = 74;
  const gapX = 240;
  const gapY = 148;

  const maxSlots = Math.max(
    1,
    ...Array.from(layers.values()).map((arr) => arr.length),
  );

  for (const [layerIdx, layerNodes] of layers.entries()) {
    const slotOffset = (maxSlots - layerNodes.length) / 2;
    layerNodes.forEach((node, slotIdx) => {
      const centeredSlot = slotIdx + slotOffset;
      const x =
        direction === 'LR'
          ? originX + layerIdx * gapX
          : originX + centeredSlot * gapX;
      const y =
        direction === 'LR'
          ? originY + centeredSlot * gapY
          : originY + layerIdx * gapY;

      const el = createElement(
        {
          type: node.shape,
          x,
          y,
          width: node.shape === 'diamond' ? 156 : nodeW,
          height: node.shape === 'diamond' ? 98 : nodeH,
          roundness: node.roundness ?? node.shape === 'rectangle',
          backgroundColor:
            node.shape === 'diamond'
              ? '#ffec99'
              : node.shape === 'ellipse'
                ? '#b2f2bb'
                : '#e0edfe',
          fillStyle: 'solid',
          strokeColor:
            node.shape === 'diamond'
              ? '#f08c00'
              : node.shape === 'ellipse'
                ? '#2f9e44'
                : '#1971c2',
          text: node.label,
        },
        defaults,
      );
      shapeElements.push(el);
      nodeElementMap.set(node.id, el);

      if (node.subgraph) {
        const list = subgraphNodes.get(node.subgraph) ?? [];
        list.push(el);
        subgraphNodes.set(node.subgraph, list);
      }
    });
  }

  const frameElements: BaseElement[] = [];
  for (const [subTitle, subEls] of subgraphNodes.entries()) {
    const box = getGroupBounds(subEls);
    if (!box) continue;
    frameElements.push(
      createElement({
        type: 'frame',
        x: box.x - 24,
        y: box.y - 36,
        width: box.width + 48,
        height: box.height + 60,
        name: subTitle,
        text: subTitle,
      }),
    );
  }

  const arrowElements: BaseElement[] = [];
  for (const edge of edges) {
    const fromEl = nodeElementMap.get(edge.from);
    const toEl = nodeElementMap.get(edge.to);
    if (!fromEl || !toEl) continue;
    const startCenter = boundsCenter(getElementBounds(fromEl));
    const endCenter = boundsCenter(getElementBounds(toEl));
    const arrow = buildConnectedArrow(shapeElements, startCenter, endCenter, {
      strokeColor: '#334155',
      strokeWidth: edge.thick ? 3.5 : 2,
      label: edge.label,
    });
    if (edge.dashed) {
      arrow.strokeStyle = 'dashed';
    }
    arrowElements.push(arrow);
  }

  return { elements: [...frameElements, ...shapeElements, ...arrowElements] };
}

/**
 * Converts active board shapes, Smart Blocks, frames, and bound arrows back into valid Mermaid flowchart syntax.
 */
export function exportSceneToMermaid(
  elements: BaseElement[],
  direction: 'TD' | 'LR' = 'LR',
): string {
  const active = elements.filter((el) => !el.isDeleted);
  const shapes = active.filter(
    (el) => el.type !== 'arrow' && el.type !== 'line' && el.type !== 'bezier' && el.type !== 'frame',
  );
  if (shapes.length === 0) {
    return `flowchart ${direction}\n  Empty[Pusta tablica]`;
  }

  const aliasOf = new Map<string, string>();
  shapes.forEach((el, idx) => {
    aliasOf.set(el.id, `N${idx + 1}`);
  });

  const cleanLabel = (raw: string) =>
    raw.replace(/["[\](){}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);

  const nodeDecl = (el: BaseElement) => {
    const alias = aliasOf.get(el.id)!;
    const smart = getSmartBlockPayload(el);
    const label = cleanLabel(
      String(smart?.props?.title ?? el.text ?? el.name ?? el.type),
    ) || alias;
    if (el.type === 'diamond') return `${alias}{"${label}"}`;
    if (el.type === 'ellipse') return `${alias}(("${label}"))`;
    return `${alias}["${label}"]`;
  };

  const outLines: string[] = [`flowchart ${direction}`];
  const frames = active.filter((el) => el.type === 'frame');
  const declared = new Set<string>();

  for (const frame of frames) {
    const children = shapes.filter((s) => s.frameId === frame.id);
    if (children.length === 0) continue;
    const title = cleanLabel(frame.name || frame.text || 'Sekcja') || 'Sekcja';
    outLines.push(`  subgraph "${title}"`);
    for (const child of children) {
      outLines.push(`    ${nodeDecl(child)}`);
      declared.add(child.id);
    }
    outLines.push('  end');
  }

  for (const el of shapes) {
    if (!declared.has(el.id)) {
      outLines.push(`  ${nodeDecl(el)}`);
    }
  }

  const connectors = active.filter((el) => el.type === 'arrow' || el.type === 'line');
  for (const conn of connectors) {
    const fromAlias = conn.startBinding?.elementId ? aliasOf.get(conn.startBinding.elementId) : undefined;
    const toAlias = conn.endBinding?.elementId ? aliasOf.get(conn.endBinding.elementId) : undefined;
    if (!fromAlias || !toAlias) continue;
    const op = conn.strokeStyle === 'dashed' ? '-.->' : '-->';
    const label = conn.text ? cleanLabel(conn.text) : '';
    if (label) {
      outLines.push(`  ${fromAlias} ${op}|"${label}"| ${toAlias}`);
    } else {
      outLines.push(`  ${fromAlias} ${op} ${toAlias}`);
    }
  }

  return outLines.join('\n');
}

function parseGanttDiagram(
  lines: string[],
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const elements: BaseElement[] = [];
  let title = 'Gantt Roadmap';
  let currentSection = 'Ogólne';
  const tasks: Array<{ section: string; label: string; durationDays: number; startOffset: number; status: string }> = [];
  let cursorOffset = 0;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const titleMatch = line.match(/^title\s+(.+)$/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
      continue;
    }
    if (/^(dateFormat|axisFormat|excludes|todayMarker)\b/i.test(line)) continue;
    const secMatch = line.match(/^section\s+(.+)$/i);
    if (secMatch) {
      currentSection = secMatch[1].trim();
      continue;
    }
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const label = line.slice(0, colonIdx).trim();
      const spec = line.slice(colonIdx + 1).trim();
      const parts = spec.split(',').map((p) => p.trim());
      const durToken = parts.find((p) => /^\d+[dwmh]?$/i.test(p)) ?? '4d';
      const durNum = Math.max(1, parseInt(durToken, 10) || 4);
      const status = parts.find((p) => /^(done|active|crit|milestone)$/i.test(p))?.toLowerCase() ?? 'normal';
      tasks.push({
        section: currentSection,
        label,
        durationDays: durNum,
        startOffset: cursorOffset,
        status,
      });
      cursorOffset += Math.max(1, Math.round(durNum * 0.65));
    }
  }

  if (tasks.length === 0) {
    return { elements: [], error: 'Nie znaleziono zadań w diagramie Gantt (użyj "Zadanie :crit, 5d").' };
  }

  const pxPerUnit = 28;
  const rowH = 44;
  const labelColW = 190;
  const maxSpan = Math.max(16, ...tasks.map((t) => t.startOffset + t.durationDays));
  const totalW = labelColW + maxSpan * pxPerUnit + 48;
  const totalH = tasks.length * (rowH + 12) + 84;

  const frame = createElement(
    {
      type: 'frame',
      x: originX,
      y: originY,
      width: totalW,
      height: totalH,
      name: title,
      strokeColor: '#4f46e5',
      backgroundColor: 'rgba(79, 70, 229, 0.04)',
    },
    defaults,
  );
  elements.push(frame);

  tasks.forEach((task, idx) => {
    const ry = originY + 56 + idx * (rowH + 12);
    elements.push(
      createElement(
        {
          type: 'text',
          x: originX + 16,
          y: ry + 11,
          text: `${task.section}: ${task.label}`.slice(0, 28),
          fontSize: 13,
          strokeColor: '#1e293b',
          frameId: frame.id,
        },
        defaults,
      ),
    );
    const barColor =
      task.status === 'crit'
        ? { stroke: '#e11d48', bg: '#ffe4e6' }
        : task.status === 'done'
          ? { stroke: '#15803d', bg: '#dcfce7' }
          : task.status === 'active'
            ? { stroke: '#1971c2', bg: '#dbeafe' }
            : { stroke: '#6366f1', bg: '#e0e7ff' };
    elements.push(
      createElement(
        {
          type: 'rectangle',
          x: originX + labelColW + task.startOffset * pxPerUnit,
          y: ry,
          width: Math.max(46, task.durationDays * pxPerUnit),
          height: rowH,
          roundness: true,
          strokeColor: barColor.stroke,
          backgroundColor: barColor.bg,
          fillStyle: 'solid',
          text: `${task.durationDays}d`,
          frameId: frame.id,
        },
        defaults,
      ),
    );
  });

  return { elements };
}

function parseMermaidPieDiagram(
  lines: string[],
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  let title = 'Podział danych';
  const items: Array<{ label: string; value: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const tMatch = lines[i].match(/title\s+(.+)$/i);
    if (tMatch) title = tMatch[1].trim();
    const rowMatch = lines[i].match(/^"([^"]+)"\s*:\s*([0-9]+(?:\.[0-9]+)?)/);
    if (rowMatch) {
      items.push({ label: rowMatch[1], value: Number(rowMatch[2]) });
    }
  }
  if (items.length === 0) {
    return { elements: [], error: 'Nie znaleziono wierszy pie (np. "Backend" : 45).' };
  }
  const palette = [
    ['#1971c2', '#a5d8ff'],
    ['#2f9e44', '#b2f2bb'],
    ['#f08c00', '#ffec99'],
    ['#7950f2', '#e5dbff'],
    ['#e03131', '#ffc9c9'],
  ];
  const sum = items.reduce((s, x) => s + x.value, 0) || 1;
  const elements: BaseElement[] = [
    createElement(
      {
        type: 'text',
        x: originX,
        y: originY - 34,
        text: title,
        fontSize: 20,
        strokeColor: '#0f172a',
      },
      defaults,
    ),
  ];
  items.forEach((it, idx) => {
    const y = originY + idx * 46;
    const pct = Math.round((it.value / sum) * 100);
    const [stroke, bg] = palette[idx % palette.length];
    elements.push(
      createElement(
        {
          type: 'rectangle',
          x: originX,
          y,
          width: 340,
          height: 32,
          roundness: true,
          strokeColor: '#cbd5e1',
          backgroundColor: '#f8fafc',
          fillStyle: 'solid',
        },
        defaults,
      ),
    );
    elements.push(
      createElement(
        {
          type: 'rectangle',
          x: originX,
          y,
          width: Math.max(18, (it.value / sum) * 340),
          height: 32,
          roundness: true,
          strokeColor: stroke,
          backgroundColor: bg,
          fillStyle: 'solid',
        },
        defaults,
      ),
    );
    elements.push(
      createElement(
        {
          type: 'text',
          x: originX + 356,
          y: y + 5,
          text: `${it.label}: ${it.value} (${pct}%)`,
          fontSize: 14,
          strokeColor: '#1e293b',
        },
        defaults,
      ),
    );
  });
  return { elements };
}

function parseUserJourneyDiagram(
  lines: string[],
  originX: number,
  originY: number,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  let title = 'User Journey';
  let currentSec = 'Kroki';
  const steps: Array<{ section: string; label: string; score: number }> = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) {
      title = tm[1].trim();
      continue;
    }
    const sm = line.match(/^section\s+(.+)$/i);
    if (sm) {
      currentSec = sm[1].trim();
      continue;
    }
    const stepMatch = line.match(/^([^:]+):\s*(\d+)/);
    if (stepMatch) {
      steps.push({
        section: currentSec,
        label: stepMatch[1].trim(),
        score: Math.max(1, Math.min(5, Number(stepMatch[2]))),
      });
    }
  }
  if (steps.length === 0) {
    return { elements: [], error: 'Nie znaleziono kroków w journey (np. Logowanie: 5: Użytkownik).' };
  }
  const elements: BaseElement[] = [];
  const cards: BaseElement[] = [];
  steps.forEach((st, idx) => {
    const scorePalette =
      st.score >= 4
        ? { stroke: '#15803d', bg: '#dcfce7' }
        : st.score === 3
          ? { stroke: '#d97706', bg: '#fef3c7' }
          : { stroke: '#e11d48', bg: '#ffe4e6' };
    const card = createElement(
      {
        type: 'rectangle',
        x: originX + idx * 224,
        y: originY + (5 - st.score) * 26,
        width: 192,
        height: 92,
        roundness: true,
        strokeColor: scorePalette.stroke,
        backgroundColor: scorePalette.bg,
        fillStyle: 'solid',
        text: `${st.label}\n(${st.section} · ${st.score}/5)`,
      },
      defaults,
    );
    cards.push(card);
    elements.push(card);
  });
  for (let i = 0; i < cards.length - 1; i++) {
    elements.push(
      buildConnectedArrow(cards[i], cards[i + 1], { defaults }),
    );
  }
  const box = getGroupBounds(cards);
  if (box) {
    elements.unshift(
      createElement(
        {
          type: 'frame',
          x: box.x - 24,
          y: box.y - 44,
          width: box.width + 48,
          height: box.height + 68,
          name: title,
          strokeColor: '#0284c7',
          backgroundColor: 'rgba(2, 132, 199, 0.04)',
        },
        defaults,
      ),
    );
  }
  return { elements };
}

export function exportSceneToMermaidExtended(
  elements: BaseElement[],
  direction: 'TD' | 'LR' = 'LR',
): string {
  const active = elements.filter((el) => !el.isDeleted);
  const erdTables = active.filter((el) => getSmartBlockPayload(el)?.shapeId === 'erd.table');
  if (erdTables.length >= 2 && erdTables.length >= active.filter((e) => e.type !== 'arrow' && e.type !== 'frame').length * 0.5) {
    const out = ['erDiagram'];
    const names = new Map<string, string>();
    for (const tbl of erdTables) {
      const smart = getSmartBlockPayload(tbl);
      const rawName = String(smart?.props?.title ?? 'ENTITY').replace(/[^A-Za-z0-9_]/g, '_').toUpperCase();
      names.set(tbl.id, rawName || 'ENTITY');
      out.push(`  ${rawName} {`);
      const cols = String(smart?.props?.columnsText ?? 'id uuid PK').split(/\r?\n/).filter(Boolean);
      for (const col of cols.slice(0, 12)) {
        const cleanCol = col.trim().replace(/\s+/g, ' ');
        const parts = cleanCol.split(/[:\s]+/);
        out.push(`    ${parts[1] || 'string'} ${parts[0] || 'col'}`);
      }
      out.push('  }');
    }
    for (const edge of active) {
      if (edge.type !== 'arrow') continue;
      const from = edge.startBinding?.elementId ? names.get(edge.startBinding.elementId) : undefined;
      const to = edge.endBinding?.elementId ? names.get(edge.endBinding.elementId) : undefined;
      if (from && to) {
        out.push(`  ${from} ||--o{ ${to} : "${(edge.text || 'rel').replace(/"/g, '')}"`);
      }
    }
    return out.join('\n');
  }
  return exportSceneToMermaid(elements, direction);
}
