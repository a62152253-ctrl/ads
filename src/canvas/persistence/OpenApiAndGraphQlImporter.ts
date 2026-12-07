import { buildConnectedArrow } from '../connectors/ArrowEngine';
import { autoLayoutElements } from '../connectors/AutoLayoutEngine';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import type { BaseElement, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';
import { createSmartElement } from '../smart/coreRegistry';

/**
 * Parses a Prisma `schema.prisma` definition (`model X { ... }`) into a relational ER diagram with @relation arrows.
 */
export function importPrismaSchemaToErd(
  prismaSource: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; modelCount: number; error?: string } {
  const modelRe = /model\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
  const models: Array<{ name: string; fields: string[]; relations: string[] }> = [];
  const modelNames = new Set<string>();

  let m: RegExpExecArray | null = null;
  while ((m = modelRe.exec(prismaSource)) !== null) {
    modelNames.add(m[1]);
    models.push({ name: m[1], fields: [], relations: [] });
  }

  if (models.length === 0) {
    return {
      elements: [],
      modelCount: 0,
      error: 'Nie wykryto definicji `model Name { ... }` w schemacie Prisma.',
    };
  }

  modelRe.lastIndex = 0;
  let idx = 0;
  while ((m = modelRe.exec(prismaSource)) !== null) {
    const model = models[idx++];
    const lines = m[2]
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('//') && !l.startsWith('@@'));
    for (const line of lines) {
      const tokens = line.split(/\s+/);
      if (tokens.length < 2) continue;
      const fieldName = tokens[0];
      const baseType = tokens[1].replace(/[\[\]?]/g, '');
      if (modelNames.has(baseType)) {
        model.relations.push(baseType);
      } else {
        const prefix = /@id\b/.test(line) ? 'PK ' : /Id$/i.test(fieldName) ? 'FK ' : '';
        model.fields.push(`${prefix}${fieldName} : ${baseType}`);
      }
    }
  }

  const byName = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  models.forEach((mdl, i) => {
    const card = createSmartElement('erd.users', originX + (i % 3) * 300, originY + Math.floor(i / 3) * 240, {
      title: mdl.name,
      columnsText: mdl.fields.slice(0, 10).join('\n') || 'PK id : String',
      showTypes: true,
    });
    byName.set(mdl.name, card);
    elements.push(card);
  });

  models.forEach((mdl) => {
    const src = byName.get(mdl.name);
    if (!src) return;
    mdl.relations.forEach((targetName) => {
      const dst = byName.get(targetName);
      if (dst && dst.id !== src.id) {
        elements.push(buildConnectedArrow(src, dst, { label: 'rel', defaults }));
      }
    });
  });

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 84,
    gapY: 64,
  });
  return { elements: laid, modelCount: models.length };
}

/**
 * Parses GraphQL SDL (`type Query`, `type User`, `input ...`) into connected domain graph blocks.
 */
export function importGraphQlSchemaToElements(
  gqlSource: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; typeCount: number; error?: string } {
  const typeRe = /(?:type|input|interface)\s+([A-Za-z0-9_]+)\s*\{([\s\S]*?)\}/g;
  const types: Array<{ name: string; fields: string[]; refs: string[] }> = [];
  const typeSet = new Set<string>();

  let m: RegExpExecArray | null = null;
  while ((m = typeRe.exec(gqlSource)) !== null) {
    typeSet.add(m[1]);
    types.push({ name: m[1], fields: [], refs: [] });
  }

  if (types.length === 0) {
    return {
      elements: [],
      typeCount: 0,
      error: 'Nie wykryto bloków GraphQL `type Name { ... }`.',
    };
  }

  typeRe.lastIndex = 0;
  let i = 0;
  while ((m = typeRe.exec(gqlSource)) !== null) {
    const t = types[i++];
    const lines = m[2].split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    for (const line of lines) {
      t.fields.push(line.slice(0, 42));
      const colonParts = line.split(':');
      if (colonParts[1]) {
        const cleanRef = colonParts[1].replace(/[!?\s\[\]()]/g, '').trim();
        if (typeSet.has(cleanRef) && !t.refs.includes(cleanRef)) {
          t.refs.push(cleanRef);
        }
      }
    }
  }

  const cardMap = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  types.forEach((tp, idx) => {
    const isRoot = tp.name === 'Query' || tp.name === 'Mutation' || tp.name === 'Subscription';
    const card = createSmartElement(
      isRoot ? 'arch.graphql_federation' : 'uml.class',
      originX + (idx % 3) * 290,
      originY + Math.floor(idx / 3) * 230,
      {
        title: tp.name,
        fieldsText: tp.fields.slice(0, 8).join('\n'),
      },
    );
    cardMap.set(tp.name, card);
    elements.push(card);
  });

  types.forEach((tp) => {
    const src = cardMap.get(tp.name);
    if (!src) return;
    tp.refs.forEach((rName) => {
      const dst = cardMap.get(rName);
      if (dst && dst.id !== src.id) {
        elements.push(buildConnectedArrow(src, dst, { label: 'resolves', defaults }));
      }
    });
  });

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 80,
    gapY: 60,
  });
  return { elements: laid, typeCount: types.length };
}

/**
 * Parses an OpenAPI 3.x / Swagger JSON specification into Gateway + Endpoint Route Architecture Diagram.
 */
export function importOpenApiSpecToElements(
  openApiJson: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; endpointCount: number; error?: string } {
  let parsed: { info?: { title?: string }; paths?: Record<string, Record<string, { summary?: string }>> };
  try {
    parsed = JSON.parse(openApiJson) as typeof parsed;
  } catch {
    return { elements: [], endpointCount: 0, error: 'Nieprawidłowy JSON specyfikacji OpenAPI.' };
  }

  const paths = parsed.paths;
  if (!paths || typeof paths !== 'object') {
    return { elements: [], endpointCount: 0, error: 'Brak sekcji `paths` w dokumencie OpenAPI.' };
  }

  const apiTitle = parsed.info?.title || 'OpenAPI Service';
  const gw = createSmartElement('arch.api_gateway', originX, originY + 120, {
    title: apiTitle,
    subtitle: 'OpenAPI v3 Router',
  });
  const elements: BaseElement[] = [gw];
  let endpointCount = 0;

  const entries = Object.entries(paths).slice(0, 10);
  entries.forEach(([pathStr, methods], idx) => {
    const methodList = Object.keys(methods)
      .filter((k) => ['get', 'post', 'put', 'patch', 'delete'].includes(k.toLowerCase()))
      .map((m) => m.toUpperCase())
      .join(' · ');
    if (!methodList) return;
    endpointCount++;
    const firstMethod = Object.values(methods)[0];
    const card = createSmartElement('arch.microservice', originX + 310, originY + idx * 124, {
      title: pathStr,
      subtitle: `${methodList}${firstMethod?.summary ? ` — ${firstMethod.summary}` : ''}`,
      protocol: 'REST',
    });
    elements.push(card);
    elements.push(buildConnectedArrow(gw, card, { label: methodList.split(' ')[0] || 'HTTP', defaults }));
  });

  if (endpointCount === 0) {
    return { elements: [], endpointCount: 0, error: 'Nie znaleziono operacji HTTP w paths.' };
  }

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 90,
    gapY: 42,
  });
  const bounds = getGroupBounds(laid);
  if (bounds) {
    const frame = createElement(
      {
        type: 'frame',
        x: Math.round(bounds.x - 28),
        y: Math.round(bounds.y - 52),
        width: Math.round(bounds.width + 56),
        height: Math.round(bounds.height + 84),
        name: `${apiTitle} (${endpointCount} endpoints)`,
        strokeColor: '#0369a1',
        backgroundColor: 'rgba(3, 105, 161, 0.04)',
      },
      defaults,
    );
    laid.forEach((e) => {
      e.frameId = frame.id;
    });
    return { elements: [frame, ...laid], endpointCount };
  }

  return { elements: laid, endpointCount };
}
