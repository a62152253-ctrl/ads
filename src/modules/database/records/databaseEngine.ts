import type { BaseElement } from '../../../canvas/core/types';
import { createElement } from '../../../canvas/elements/ElementFactory';
import type {
  DatabaseCellValue,
  DatabaseDocumentData,
  DatabasePropertySchema,
  DatabaseRecord,
  DatabaseViewConfig,
  WorkspaceObject,
} from '../../../core/objects/WorkspaceObjects';
import { evaluateSafeExpression } from '../../../simulation/SafeExpressionEvaluator';

function toSafeIdentifier(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Evaluates a Database `formula` property safely using the sandboxed AST evaluator.
 */
export function evaluateFormulaCell(
  schema: DatabasePropertySchema,
  record: DatabaseRecord,
  properties: DatabasePropertySchema[],
): string | number | boolean {
  const expr = (schema.formulaExpression ?? '').trim();
  if (!expr) return '';

  const vars: Record<string, unknown> = {};
  for (const prop of properties) {
    if (prop.id === schema.id) continue;
    const raw = record.values[prop.id];
    const ident = toSafeIdentifier(prop.name);
    if (ident) vars[ident] = raw;
    vars[prop.id] = raw;
  }

  try {
    const out = evaluateSafeExpression(expr, vars);
    if (typeof out === 'number') {
      return Number.isFinite(out) ? Number(out.toFixed(schema.precision ?? 2)) : 0;
    }
    if (typeof out === 'boolean' || typeof out === 'string') return out;
    return String(out ?? '');
  } catch (err) {
    return err instanceof Error ? `#ERR: ${err.message}` : '#ERR';
  }
}

/**
 * Computes a Rollup value over linked Workspace objects (or Databases).
 */
export function evaluateRollupCell(
  schema: DatabasePropertySchema,
  record: DatabaseRecord,
  properties: DatabasePropertySchema[],
  allObjects: WorkspaceObject[],
): number {
  const relationProp = properties.find((p) => p.type === 'relation');
  const rawLinks = relationProp ? record.values[relationProp.id] : [];
  const linkedIds = Array.isArray(rawLinks) ? rawLinks.map(String) : [];

  if (linkedIds.length === 0) return 0;
  if ((schema.rollupAggregation ?? 'count') === 'count') {
    return linkedIds.length;
  }

  const objMap = new Map<string, WorkspaceObject>(allObjects.map((o) => [o.id, o]));
  let sum = 0;
  let count = 0;
  for (const id of linkedIds) {
    const target = objMap.get(id);
    if (!target) continue;
    if (target.kind === 'database') {
      const db = target.data as DatabaseDocumentData;
      const num = db?.records?.length ?? 0;
      sum += num;
      count += 1;
    } else {
      sum += 1;
      count += 1;
    }
  }
  if (schema.rollupAggregation === 'avg') {
    return count > 0 ? Number((sum / count).toFixed(2)) : 0;
  }
  return sum;
}

export function resolveEffectiveCellValue(
  prop: DatabasePropertySchema,
  record: DatabaseRecord,
  properties: DatabasePropertySchema[],
  allObjects: WorkspaceObject[] = [],
): DatabaseCellValue {
  if (prop.type === 'formula') {
    return evaluateFormulaCell(prop, record, properties);
  }
  if (prop.type === 'rollup') {
    return evaluateRollupCell(prop, record, properties, allObjects);
  }
  if (prop.type === 'created_time') {
    return (record.values[prop.id] as string) || record.createdAt;
  }
  if (prop.type === 'updated_time') {
    return (record.values[prop.id] as string) || record.updatedAt;
  }
  return record.values[prop.id] ?? null;
}

export function formatCellDisplay(prop: DatabasePropertySchema, val: DatabaseCellValue): string {
  if (val === null || val === undefined) return '';
  if (prop.type === 'checkbox') return val ? '✓' : '—';
  if (prop.type === 'currency') {
    const num = Number(val) || 0;
    return `${num.toLocaleString('pl-PL')} ${prop.currencyCode ?? 'PLN'}`;
  }
  if (prop.type === 'percent' || prop.type === 'slider') return `${Number(val) || 0}%`;
  if (prop.type === 'duration') return `${Number(val) || 0} min`;
  if (prop.type === 'rating') return '★'.repeat(Math.max(0, Math.min(5, Number(val) || 0)));
  if (prop.type === 'date_range' && typeof val === 'object' && !Array.isArray(val)) {
    return `${val.start || '?'} → ${val.end || '?'}`;
  }
  if (Array.isArray(val)) return val.join(', ');
  return String(val);
}

export function filterAndSortRecords(
  records: DatabaseRecord[],
  view: DatabaseViewConfig | undefined,
  properties: DatabasePropertySchema[],
  searchQuery = '',
): DatabaseRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const filters = view?.filters ?? [];

  let list = records.filter((rec) => {
    if (q) {
      const hay = properties
        .map((p) => formatCellDisplay(p, resolveEffectiveCellValue(p, rec, properties)))
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    for (const f of filters) {
      const prop = properties.find((p) => p.id === f.propertyId);
      if (!prop) continue;
      const val = resolveEffectiveCellValue(prop, rec, properties);
      const str = formatCellDisplay(prop, val).toLowerCase();
      const target = f.value.toLowerCase();

      if (f.operator === 'is_true' && !val) return false;
      if (f.operator === 'is_false' && Boolean(val)) return false;
      if (f.operator === 'contains' && !str.includes(target)) return false;
      if (f.operator === 'equals' && String(val ?? '').toLowerCase() !== target) return false;
      if (f.operator === 'not_equals' && String(val ?? '').toLowerCase() === target) return false;
      if (f.operator === 'gt' && !(Number(val) > Number(f.value))) return false;
      if (f.operator === 'lt' && !(Number(val) < Number(f.value))) return false;
    }

    return true;
  });

  if (view?.sortBy) {
    const sortProp = properties.find((p) => p.id === view.sortBy?.propertyId);
    if (sortProp) {
      const dir = view.sortBy.direction === 'desc' ? -1 : 1;
      list = [...list].sort((a, b) => {
        const va = resolveEffectiveCellValue(sortProp, a, properties);
        const vb = resolveEffectiveCellValue(sortProp, b, properties);
        if (typeof va === 'number' && typeof vb === 'number') {
          return (va - vb) * dir;
        }
        return formatCellDisplay(sortProp, va).localeCompare(formatCellDisplay(sortProp, vb), 'pl') * dir;
      });
    }
  }

  return list;
}

export function computePropertySummary(
  records: DatabaseRecord[],
  prop: DatabasePropertySchema,
  properties: DatabasePropertySchema[],
): string {
  if (records.length === 0) return '0';
  if (prop.type === 'number' || prop.type === 'currency' || prop.type === 'duration' || prop.type === 'formula' || prop.type === 'rollup') {
    const nums = records
      .map((r) => Number(resolveEffectiveCellValue(prop, r, properties)))
      .filter((n) => Number.isFinite(n));
    const sum = nums.reduce((s, n) => s + n, 0);
    if (prop.type === 'currency') return `Σ ${sum.toLocaleString('pl-PL')} ${prop.currencyCode ?? 'PLN'}`;
    return `Σ ${Number(sum.toFixed(2))}`;
  }
  if (prop.type === 'percent' || prop.type === 'slider' || prop.type === 'rating') {
    const nums = records
      .map((r) => Number(resolveEffectiveCellValue(prop, r, properties)))
      .filter((n) => Number.isFinite(n));
    const avg = nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0;
    return `śr. ${avg.toFixed(1)}${prop.type === 'rating' ? '★' : '%'}`;
  }
  if (prop.type === 'checkbox') {
    const checked = records.filter((r) => Boolean(r.values[prop.id])).length;
    return `${checked}/${records.length} ✓`;
  }
  return `${records.length} rek.`;
}

export function exportDatabaseToCsv(data: DatabaseDocumentData): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = data.properties.map((p) => esc(p.name)).join(',');
  const rows = data.records.map((rec) =>
    data.properties
      .map((p) => esc(formatCellDisplay(p, resolveEffectiveCellValue(p, rec, data.properties))))
      .join(','),
  );
  return [header, ...rows].join('\n');
}

export function convertDatabaseToCanvasElements(
  title: string,
  data: DatabaseDocumentData,
): BaseElement[] {
  const elements: BaseElement[] = [];
  const statusProp = data.properties.find((p) => p.type === 'status' || p.type === 'select');
  const titleProp = data.properties.find((p) => p.type === 'title') ?? data.properties[0];

  if (statusProp && statusProp.options?.length) {
    statusProp.options.forEach((opt, colIdx) => {
      const colRecords = data.records.filter((r) => String(r.values[statusProp.id] ?? '') === opt.id);
      const frame = createElement({
        type: 'frame',
        x: 80 + colIdx * 280,
        y: 90,
        width: 260,
        height: Math.max(240, 80 + colRecords.length * 110),
        name: `${opt.label} (${colRecords.length})`,
        text: opt.label,
        strokeColor: opt.color,
      });
      elements.push(frame);
      colRecords.forEach((rec, rIdx) => {
        const label = titleProp ? String(rec.values[titleProp.id] ?? 'Rekord') : 'Rekord';
        elements.push(
          createElement({
            type: 'note',
            x: frame.x + 16,
            y: frame.y + 48 + rIdx * 102,
            width: 228,
            height: 88,
            frameId: frame.id,
            backgroundColor: '#fef08a',
            strokeColor: opt.color,
            text: `✅ ZADANIE: ${label}`,
          }),
        );
      });
    });
    return elements;
  }

  const schemaText = data.properties.map((p) => `${p.name}: ${p.type}`).join('\n');
  elements.push(
    createElement({
      type: 'rectangle',
      x: 120,
      y: 120,
      width: 340,
      height: Math.max(160, 60 + data.properties.length * 24),
      backgroundColor: '#ecfdf5',
      strokeColor: '#059669',
      text: `🗄 ${title}\n${schemaText}`,
    }),
  );
  return elements;
}
