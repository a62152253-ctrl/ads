import type { BaseElement, FillStyle, FontFamily, StrokeStyle, TextAlign } from '../core/types';

export type SmartCategoryId =
  | 'flow'
  | 'architecture'
  | 'erd'
  | 'ui_saas'
  | 'uml_c4'
  | 'security_devops'
  | 'annotations';

export interface SmartCategoryMeta {
  id: SmartCategoryId;
  label: string;
  shortLabel: string;
  accent: string;
}

export const SMART_CATEGORIES: SmartCategoryMeta[] = [
  { id: 'flow', label: 'Flowchart i Procesy', shortLabel: 'Flow', accent: '#f08c00' },
  { id: 'architecture', label: 'Architektura i Cloud', shortLabel: 'Cloud', accent: '#1971c2' },
  { id: 'erd', label: 'Bazy Danych / ERD', shortLabel: 'ERD', accent: '#0ca678' },
  { id: 'ui_saas', label: 'UI Web i SaaS', shortLabel: 'UI / SaaS', accent: '#6965db' },
  { id: 'uml_c4', label: 'UML, C4 i DDD', shortLabel: 'UML / C4', accent: '#364fc7' },
  { id: 'security_devops', label: 'Security i DevOps', shortLabel: 'Sec/Ops', accent: '#e03131' },
  { id: 'annotations', label: 'Adnotacje i Layout', shortLabel: 'Layout', accent: '#495057' },
];

export interface TextSlot {
  id: string;
  propKey: string;
  label: string;
  defaultText: string;
  multiline?: boolean;
}

export interface PortDefinition {
  id: string;
  side: 'top' | 'right' | 'bottom' | 'left';
  /** Normalized 0..100 coordinates within element bounds */
  x: number;
  y: number;
  label?: string;
}

export interface HandleDefinition {
  id: string;
  propKey: string;
  axis: 'x' | 'y';
  min: number;
  max: number;
}

export interface PropOption {
  label: string;
  value: string;
}

export type PropFieldType =
  | 'string'
  | 'multiline'
  | 'number'
  | 'boolean'
  | 'select'
  | 'multiselect'
  | 'color';

export interface PropSchema {
  key: string;
  type: PropFieldType;
  label: string;
  defaultValue: string | number | boolean | string[];
  options?: PropOption[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

export type SmartBlockKind = 'shape' | 'template' | 'connector' | 'container';

export interface ShapeManifest {
  id: string;
  version: number;
  category: SmartCategoryId;
  title: string;
  description: string;
  tags: string[];
  isMvp?: boolean;
  kind: SmartBlockKind;
  defaultSize: { width: number; height: number };
  minSize: { width: number; height: number };
  defaultStyle?: {
    strokeColor?: string;
    backgroundColor?: string;
    fillStyle?: FillStyle;
    strokeWidth?: number;
    strokeStyle?: StrokeStyle;
    roughness?: number;
    roundness?: boolean;
    fontFamily?: FontFamily;
    fontSize?: number;
  };
  resizable: boolean;
  rotatable: boolean;
  textSlots?: TextSlot[];
  ports: PortDefinition[];
  handles?: HandleDefinition[];
  propsSchema: PropSchema[];
  renderer: string;
  /** Default props baked into renderer & instance creation (kept separate from schema overrides) */
  defaultProps?: Record<string, unknown>;
  /** Custom AI/user-created block created via Code Edit */
  isCustomAi?: boolean;
  defaultFrontendCode?: {
    enabled: boolean;
    html: string;
    css: string;
  };
}

export interface ShapeInstanceStyle {
  strokeColor: string;
  backgroundColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeStyle: StrokeStyle;
  roughness: number;
  opacity: number;
  roundness: boolean;
  fontSize: number;
  fontFamily: FontFamily;
  textAlign: TextAlign;
}

export interface ShapeInstance {
  id: string;
  shapeId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  style: ShapeInstanceStyle;
  props: Record<string, unknown>;
  boundText?: string;
  seed: number;
  version: number;
}

export type SmartIconName =
  | 'server'
  | 'db'
  | 'cloud'
  | 'lock'
  | 'shield'
  | 'user'
  | 'key'
  | 'bell'
  | 'mail'
  | 'code'
  | 'git'
  | 'cpu'
  | 'globe'
  | 'check'
  | 'warn'
  | 'error'
  | 'clock'
  | 'bolt'
  | 'chart'
  | 'layers'
  | 'doc'
  | 'table'
  | 'queue'
  | 'webhook'
  | 'card'
  | 'container'
  | 'activity'
  | 'split'
  | 'merge'
  | 'upload'
  | 'edit'
  | 'star'
  | 'plug';

export type RenderPrimitive =
  | {
      type: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      stroke?: string;
      fill?: string;
      fillStyle?: FillStyle;
      strokeWidth?: number;
      strokeStyle?: StrokeStyle;
      opacity?: number;
    }
  | {
      type: 'ellipse';
      x: number;
      y: number;
      w: number;
      h: number;
      stroke?: string;
      fill?: string;
      fillStyle?: FillStyle;
      strokeWidth?: number;
      strokeStyle?: StrokeStyle;
    }
  | {
      type: 'diamond';
      x: number;
      y: number;
      w: number;
      h: number;
      stroke?: string;
      fill?: string;
      fillStyle?: FillStyle;
      strokeWidth?: number;
    }
  | {
      type: 'polygon';
      points: [number, number][];
      stroke?: string;
      fill?: string;
      fillStyle?: FillStyle;
      strokeWidth?: number;
      strokeStyle?: StrokeStyle;
    }
  | {
      type: 'line';
      points: [number, number][];
      stroke?: string;
      strokeWidth?: number;
      strokeStyle?: StrokeStyle;
      arrowEnd?: boolean;
      arrowStart?: boolean;
    }
  | {
      type: 'path';
      d: string;
      stroke?: string;
      fill?: string;
      strokeWidth?: number;
      strokeStyle?: StrokeStyle;
    }
  | {
      type: 'text';
      x: number;
      y: number;
      w?: number;
      text: string;
      align?: TextAlign;
      fontSize?: number;
      fontFamily?: FontFamily;
      color?: string;
      bold?: boolean;
      maxLines?: number;
      maxHeight?: number;
    }
  | {
      type: 'badge';
      x: number;
      y: number;
      w: number;
      h: number;
      text: string;
      bg: string;
      fg: string;
      border?: string;
      fontSize?: number;
    }
  | {
      type: 'icon';
      x: number;
      y: number;
      name: SmartIconName;
      size: number;
      color?: string;
    };

export interface EvaluatedPort {
  id: string;
  x: number;
  y: number;
  side: 'top' | 'right' | 'bottom' | 'left';
  label?: string;
}

export interface ShapeRendererResult {
  primitives: RenderPrimitive[];
  ports: EvaluatedPort[];
  textBounds?: { x: number; y: number; w: number; h: number };
  hitBounds: { x: number; y: number; w: number; h: number };
}

export interface SmartBlockPayload {
  shapeId: string;
  version: number;
  props: Record<string, unknown>;
}

export interface SmartTemplateNodeSpec {
  ref: string;
  shapeId: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  props?: Record<string, unknown>;
  style?: ShapeManifest['defaultStyle'];
}

export interface SmartTemplateEdgeSpec {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  elbowed?: boolean;
}

export interface SmartTemplateManifest {
  id: string;
  title: string;
  description: string;
  category: SmartCategoryId;
  tags: string[];
  nodes: SmartTemplateNodeSpec[];
  edges: SmartTemplateEdgeSpec[];
}

export function getSmartBlockPayload(el: BaseElement | null | undefined): SmartBlockPayload | null {
  if (!el || !el.customData || typeof el.customData !== 'object') return null;
  const raw = (el.customData as { smartBlock?: unknown }).smartBlock;
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.shapeId !== 'string' || !rec.shapeId) return null;
  return {
    shapeId: rec.shapeId,
    version: typeof rec.version === 'number' ? rec.version : 1,
    props: rec.props && typeof rec.props === 'object' ? (rec.props as Record<string, unknown>) : {},
  };
}

export function isSmartBlockElement(el: BaseElement | null | undefined): boolean {
  return getSmartBlockPayload(el) !== null;
}
