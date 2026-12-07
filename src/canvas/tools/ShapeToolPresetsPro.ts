import type { BaseElement } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { buildConnectedArrow } from '../connectors/ArrowEngine';
import { getElementBounds } from '../geometry/Bounds';
import { createSmartElement, evaluateSmartBlock } from '../smart/coreRegistry';

export interface QuickPresetBlueprint {
  id: string;
  label: string;
  category: 'diagram' | 'wireframe' | 'planning' | 'annotation';
  description: string;
  build: (originX: number, originY: number) => BaseElement[];
}

function connectTwo(
  source: BaseElement,
  target: BaseElement,
  label?: string,
  dashed = false,
): BaseElement {
  return buildConnectedArrow(source, target, {
    label,
    dashed,
    elbowed: true,
    strokeColor: dashed ? '#64748b' : '#4f46e5',
    strokeWidth: 1.75,
  });
}

function buildFourQuadrantMatrix(
  originX: number,
  originY: number,
  title: string,
  quadrants: [
    { title: string; bg: string; stroke: string; note: string },
    { title: string; bg: string; stroke: string; note: string },
    { title: string; bg: string; stroke: string; note: string },
    { title: string; bg: string; stroke: string; note: string },
  ],
): BaseElement[] {
  const frameW = 680;
  const frameH = 480;
  const cellW = 310;
  const cellH = 200;
  const gap = 24;
  const result: BaseElement[] = [
    createElement({
      type: 'frame',
      x: originX,
      y: originY,
      width: frameW,
      height: frameH,
      name: title,
      text: title,
    }),
  ];
  const frameId = result[0].id;

  quadrants.forEach((q, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const qx = originX + 18 + col * (cellW + gap);
    const qy = originY + 46 + row * (cellH + gap);
    result.push(
      createElement({
        type: 'rectangle',
        x: qx,
        y: qy,
        width: cellW,
        height: cellH,
        backgroundColor: q.bg,
        strokeColor: q.stroke,
        roundness: true,
        frameId,
        text: `${q.title}\n\n${q.note}`,
        fontSize: 13,
      }),
    );
  });

  return result;
}

function buildThreeTierWireframe(originX: number, originY: number, appTitle: string): BaseElement[] {
  const frame = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: 720,
    height: 460,
    name: `Wireframe: ${appTitle}`,
    text: `Wireframe: ${appTitle}`,
  });
  const nav = createElement({
    type: 'rectangle',
    x: originX + 20,
    y: originY + 44,
    width: 680,
    height: 50,
    backgroundColor: '#1e293b',
    strokeColor: '#0f172a',
    roundness: true,
    frameId: frame.id,
    text: `${appTitle}   |   Dashboard   Analytics   Settings   [ Profil ]`,
    fontSize: 13,
  });
  const sidebar = createElement({
    type: 'rectangle',
    x: originX + 20,
    y: originY + 110,
    width: 170,
    height: 326,
    backgroundColor: '#f1f5f9',
    strokeColor: '#94a3b8',
    roundness: true,
    frameId: frame.id,
    text: 'Nawigacja\n• Przegląd\n• Zlecenia\n• Metryki\n• Zespół',
    fontSize: 12,
  });
  const kpi1 = createSmartElement('kpi.stat_card', originX + 210, originY + 110, {
    width: 225,
    height: 100,
    props: { title: 'Aktywni użytkownicy', value: '12 480', delta: '+18.4%' },
  });
  kpi1.frameId = frame.id;
  const kpi2 = createSmartElement('kpi.stat_card', originX + 455, originY + 110, {
    width: 245,
    height: 100,
    props: { title: 'Konwersja', value: '4.92%', delta: '+0.6%' },
  });
  kpi2.frameId = frame.id;
  const mainChart = createElement({
    type: 'rectangle',
    x: originX + 210,
    y: originY + 230,
    width: 490,
    height: 206,
    backgroundColor: '#ffffff',
    strokeColor: '#cbd5e1',
    roundness: true,
    frameId: frame.id,
    text: 'Główny obszar wykresu / tabeli danych',
    fontSize: 14,
  });
  return [frame, nav, sidebar, kpi1, kpi2, mainChart];
}

function buildLinearPipeline(
  originX: number,
  originY: number,
  title: string,
  steps: Array<{ shapeId: string; title: string; subtitle?: string }>,
): BaseElement[] {
  const created: BaseElement[] = [];
  const stepW = 200;
  const stepH = 92;
  const gap = 58;
  const totalW = steps.length * stepW + Math.max(0, steps.length - 1) * gap + 48;
  const frame = createElement({
    type: 'frame',
    x: originX,
    y: originY,
    width: totalW,
    height: 200,
    name: title,
    text: title,
  });
  created.push(frame);

  const nodes: BaseElement[] = [];
  steps.forEach((s, i) => {
    const node = createSmartElement(s.shapeId, originX + 24 + i * (stepW + gap), originY + 62, {
      width: stepW,
      height: stepH,
      props: {
        title: s.title,
        ...(s.subtitle ? { subtitle: s.subtitle, description: s.subtitle } : {}),
      },
    });
    node.frameId = frame.id;
    nodes.push(node);
    created.push(node);
  });

  for (let i = 0; i < nodes.length - 1; i++) {
    const edge = connectTwo(nodes[i], nodes[i + 1]);
    edge.frameId = frame.id;
    created.push(edge);
  }
  return created;
}

export const QUICK_SHAPE_PRESET_BLUEPRINTS: QuickPresetBlueprint[] = [
  {
    id: 'preset.swot_matrix',
    label: 'Macierz SWOT 2×2',
    category: 'planning',
    description: 'Klasyczna macierz strategiczna Strengths / Weaknesses / Opportunities / Threats.',
    build: (x, y) =>
      buildFourQuadrantMatrix(x, y, 'Analiza SWOT', [
        { title: 'Mocne strony (S)', bg: '#dcfce7', stroke: '#16a34a', note: '• Szybki produkt\n• Doświadczony zespół' },
        { title: 'Słabe strony (W)', bg: '#fef3c7', stroke: '#d97706', note: '• Dług techniczny\n• Mały budżet' },
        { title: 'Szanse (O)', bg: '#dbeafe', stroke: '#2563eb', note: '• Nowe rynki UE\n• Automatyzacja AI' },
        { title: 'Zagrożenia (T)', bg: '#fee2e2', stroke: '#dc2626', note: '• Konkurencja\n• Regulacje RODO/NIS2' },
      ]),
  },
  {
    id: 'preset.eisenhower_matrix',
    label: 'Macierz Eisenhowera',
    category: 'planning',
    description: 'Priorytetyzacja zadań wg Pilności i Ważności.',
    build: (x, y) =>
      buildFourQuadrantMatrix(x, y, 'Matryca Priorytetów', [
        { title: 'Zrób teraz (Pilne + Ważne)', bg: '#fee2e2', stroke: '#dc2626', note: '• Incydent produkcyjny\n• Deadline klienta' },
        { title: 'Zaplanuj (Niepilne + Ważne)', bg: '#dbeafe', stroke: '#2563eb', note: '• Strategia Q3\n• Refaktoring rdzenia' },
        { title: 'Deleguj (Pilne + Mniej ważne)', bg: '#fef3c7', stroke: '#d97706', note: '• Spotkania statusowe\n• Rutynowe tickety' },
        { title: 'Usuń (Niepilne + Mniej ważne)', bg: '#f1f5f9', stroke: '#64748b', note: '• Rozpraszacze\n• Niskowartościowe raporty' },
      ]),
  },
  {
    id: 'preset.saas_dashboard_wireframe',
    label: 'Makieta SaaS Dashboard',
    category: 'wireframe',
    description: 'Gotowy szkielet ekranu z topbarem, sidebarem, 2 KPI i obszarem wykresu.',
    build: (x, y) => buildThreeTierWireframe(x, y, 'Platforma Analityczna'),
  },
  {
    id: 'preset.cicd_pipeline',
    label: 'Pipeline CI/CD (4 kroki)',
    category: 'diagram',
    description: 'Szybki liniowy przepływ Commit -> Test -> Build Docker -> Deploy Prod.',
    build: (x, y) =>
      buildLinearPipeline(x, y, 'Pipeline CI/CD', [
        { shapeId: 'cloud.gateway', title: 'Git Push', subtitle: 'PR + Code Review' },
        { shapeId: 'flow.decision_check', title: 'Testy + Lint', subtitle: 'Unit & E2E' },
        { shapeId: 'cloud.service', title: 'Build Container', subtitle: 'Artifact Registry' },
        { shapeId: 'cloud.k8s', title: 'Deploy Production', subtitle: 'Blue/Green Rollout' },
      ]),
  },
  {
    id: 'preset.user_funnel',
    label: 'Lejek Konwersji (4 etapy)',
    category: 'diagram',
    description: 'Etapy akwizycji i aktywacji użytkownika w produkcie.',
    build: (x, y) =>
      buildLinearPipeline(x, y, 'Lejek Produktowy', [
        { shapeId: 'kpi.stat_card', title: 'Odwiedziny', subtitle: '100% ruchu' },
        { shapeId: 'kpi.stat_card', title: 'Rejestracja', subtitle: '22% konwersji' },
        { shapeId: 'kpi.stat_card', title: 'Aktywacja AI', subtitle: '11% w dzień 1' },
        { shapeId: 'kpi.stat_card', title: 'Płatny plan', subtitle: '4.5% MRR' },
      ]),
  },
  {
    id: 'preset.callout_annotations',
    label: 'Zestaw Adnotacji Review',
    category: 'annotation',
    description: '3 kolorowe etykiety recenzenckie (Bloker, Sugestia, Zatwierdzono).',
    build: (x, y) => [
      createElement({
        type: 'note',
        x,
        y,
        width: 210,
        height: 110,
        backgroundColor: '#fecaca',
        text: '⛔ BLOKER:\nDodać walidację JWT przed zapisem.',
      }),
      createElement({
        type: 'note',
        x: x + 230,
        y,
        width: 210,
        height: 110,
        backgroundColor: '#fef08a',
        text: '💡 SUGESTIA:\nRozważ cache Redis dla zapytań KPI.',
      }),
      createElement({
        type: 'note',
        x: x + 460,
        y,
        width: 210,
        height: 110,
        backgroundColor: '#bbf7d0',
        text: '✅ OK:\nArchitektura i kontrakty zatwierdzone.',
      }),
    ],
  },
];

/**
 * Generates an N-row × M-column smart card matrix centered cleanly from an origin point.
 */
export function generateSmartGridMatrix(
  originX: number,
  originY: number,
  rows: number,
  cols: number,
  options: {
    cellWidth?: number;
    cellHeight?: number;
    gapX?: number;
    gapY?: number;
    shapeId?: string;
    frameTitle?: string;
  } = {},
): BaseElement[] {
  const cellW = options.cellWidth ?? 190;
  const cellH = options.cellHeight ?? 96;
  const gapX = options.gapX ?? 24;
  const gapY = options.gapY ?? 24;
  const safeRows = Math.max(1, Math.min(8, rows));
  const safeCols = Math.max(1, Math.min(8, cols));
  const created: BaseElement[] = [];
  let frameId: string | undefined;

  if (options.frameTitle) {
    const frame = createElement({
      type: 'frame',
      x: originX,
      y: originY,
      width: 48 + safeCols * cellW + (safeCols - 1) * gapX,
      height: 70 + safeRows * cellH + (safeRows - 1) * gapY,
      name: options.frameTitle,
      text: options.frameTitle,
    });
    frameId = frame.id;
    created.push(frame);
  }

  for (let r = 0; r < safeRows; r++) {
    for (let c = 0; c < safeCols; c++) {
      const cx = originX + (frameId ? 24 : 0) + c * (cellW + gapX);
      const cy = originY + (frameId ? 48 : 0) + r * (cellH + gapY);
      const el = options.shapeId
        ? createSmartElement(options.shapeId, cx, cy, {
            width: cellW,
            height: cellH,
            props: { title: `Krok ${r + 1}.${c + 1}` },
          })
        : createElement({
            type: 'rectangle',
            x: cx,
            y: cy,
            width: cellW,
            height: cellH,
            backgroundColor: '#ffffff',
            strokeColor: '#4f46e5',
            roundness: true,
            text: `Element ${r + 1}.${c + 1}`,
          });
      if (frameId) el.frameId = frameId;
      created.push(el);
    }
  }
  return created;
}

/**
 * Duplicates a selected element or Smart Block as a directional linked branch (up/down/left/right).
 */
export function spawnDirectionalLinkedBranch(
  anchor: BaseElement,
  direction: 'right' | 'down' | 'left' | 'up',
  gap = 72,
): { node: BaseElement; connector: BaseElement } {
  const b = getElementBounds(anchor);
  const offset = {
    right: { dx: b.width + gap, dy: 0 },
    left: { dx: -(b.width + gap), dy: 0 },
    down: { dx: 0, dy: b.height + gap },
    up: { dx: 0, dy: -(b.height + gap) },
  }[direction];

  const nx = b.x + offset.dx;
  const ny = b.y + offset.dy;
  const smart = evaluateSmartBlock(anchor);

  const node = smart
    ? createSmartElement(smart.manifest.id, nx, ny, {
        width: b.width,
        height: b.height,
        props: { ...smart.instance.props, title: `${String(smart.instance.props.title ?? 'Węzeł')} (cd.)` },
      })
    : createElement({
        type: anchor.type === 'frame' || anchor.type === 'arrow' || anchor.type === 'line' ? 'rectangle' : anchor.type,
        x: nx,
        y: ny,
        width: b.width,
        height: b.height,
        backgroundColor: anchor.backgroundColor,
        strokeColor: anchor.strokeColor,
        roundness: anchor.roundness,
        text: 'Nowa gałąź',
      });

  if (anchor.frameId) node.frameId = anchor.frameId;
  const connector = connectTwo(anchor, node);
  if (anchor.frameId) connector.frameId = anchor.frameId;
  return { node, connector };
}
