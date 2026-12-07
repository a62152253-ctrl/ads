import type { BaseElement, ElementType } from './types';

export interface ElementSchemaDescriptor {
  type: ElementType;
  label: string;
  supportsFill: boolean;
  supportsText: boolean;
  supportsTypography: boolean;
  supportsArrowheads: boolean;
  supportsRoundness: boolean;
  supportsSides: boolean;
  supportsCustomKind: boolean;
  supportsRoughness: boolean;
}

const DEFAULT_SCHEMAS: ElementSchemaDescriptor[] = [
  { type: 'rectangle', label: 'Prostokąt', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: true, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'diamond', label: 'Romb', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'ellipse', label: 'Elipsa', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'triangle', label: 'Trójkąt', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'polygon', label: 'Wielokąt', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: true, supportsCustomKind: false, supportsRoughness: true },
  { type: 'star', label: 'Gwiazda', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: true, supportsCustomKind: false, supportsRoughness: true },
  { type: 'arc', label: 'Łuk / Wycinek', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'callout', label: 'Dymek', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: true, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'custom', label: 'Custom', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: true, supportsRoughness: true },
  { type: 'line', label: 'Linia', supportsFill: false, supportsText: true, supportsTypography: false, supportsArrowheads: true, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'arrow', label: 'Strzałka', supportsFill: false, supportsText: true, supportsTypography: false, supportsArrowheads: true, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: true },
  { type: 'bezier', label: 'Krzywa Béziera', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: true, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'freedraw', label: 'Odręczne', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'pencil', label: 'Ołówek', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'pen', label: 'Pióro', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'brush', label: 'Pędzel', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'marker', label: 'Zakreślacz', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'calligraphy', label: 'Kaligrafia', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'spray', label: 'Aerograf', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'text', label: 'Tekst', supportsFill: false, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'image', label: 'Obraz', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: true, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'frame', label: 'Frame', supportsFill: true, supportsText: true, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'note', label: 'Notatka', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'step', label: 'Stempel kroku', supportsFill: true, supportsText: true, supportsTypography: true, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'tape', label: 'Taśma Spoiler', supportsFill: true, supportsText: true, supportsTypography: false, supportsArrowheads: false, supportsRoundness: false, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'redact', label: 'Blur / Redact', supportsFill: false, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: true, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
  { type: 'embeddable', label: 'Embed', supportsFill: true, supportsText: false, supportsTypography: false, supportsArrowheads: false, supportsRoundness: true, supportsSides: false, supportsCustomKind: false, supportsRoughness: false },
];

export class ElementRegistry {
  private schemas = new Map<ElementType, ElementSchemaDescriptor>();

  constructor() {
    for (const schema of DEFAULT_SCHEMAS) {
      this.schemas.set(schema.type, schema);
    }
  }

  register(descriptor: ElementSchemaDescriptor): void {
    this.schemas.set(descriptor.type, descriptor);
  }

  get(type: ElementType): ElementSchemaDescriptor | undefined {
    return this.schemas.get(type);
  }

  getAll(): ElementSchemaDescriptor[] {
    return Array.from(this.schemas.values());
  }

  isValidElement(el: BaseElement): boolean {
    return (
      typeof el.id === 'string' &&
      el.id.length > 0 &&
      this.schemas.has(el.type) &&
      Number.isFinite(el.x) &&
      Number.isFinite(el.y) &&
      Number.isFinite(el.width) &&
      Number.isFinite(el.height)
    );
  }

  sanitizeElement(el: BaseElement): BaseElement {
    return {
      ...el,
      opacity: Math.max(0, Math.min(100, Number(el.opacity ?? 100))),
      strokeWidth: Math.max(0.5, Math.min(32, Number(el.strokeWidth ?? 2))),
      roughness: Math.max(0, Math.min(3, Number(el.roughness ?? 1))),
      angle: Number.isFinite(el.angle) ? el.angle : 0,
      polygonSides:
        el.polygonSides !== undefined
          ? Math.max(3, Math.min(12, Math.round(el.polygonSides)))
          : undefined,
      fontSize:
        el.fontSize !== undefined
          ? Math.max(8, Math.min(128, Math.round(el.fontSize)))
          : undefined,
      startAngle:
        el.startAngle !== undefined
          ? Math.max(-360, Math.min(360, Number(el.startAngle)))
          : undefined,
      endAngle:
        el.endAngle !== undefined
          ? Math.max(-360, Math.min(720, Number(el.endAngle)))
          : undefined,
    };
  }
}
