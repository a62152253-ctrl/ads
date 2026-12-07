import { buildConnectedArrow } from '../connectors/ArrowEngine';
import { autoLayoutElements } from '../connectors/AutoLayoutEngine';
import { validateAndRepairBindings } from '../connectors/BindingValidator';
import type { BaseElement, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';
import { getGroupBounds } from '../geometry/Bounds';
import { createSmartElement } from '../smart/coreRegistry';
import { getSmartBlockPayload } from '../smart/types';

/**
 * Parses SQL DDL (`CREATE TABLE ...`) statements into an auto-laid-out ER Diagram with PK/FK relations.
 */
export function importSqlDdlToErdElements(
  sqlDdl: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; tableCount: number; relationCount: number; error?: string } {
  const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`|"|)?([A-Za-z0-9_.]+)(?:`|"|)?\s*\(([\s\S]*?)\)\s*;/gi;
  const tables: Array<{
    name: string;
    columns: string[];
    fkTargets: Array<{ fromCol: string; refTable: string }>;
  }> = [];

  let match: RegExpExecArray | null = null;
  while ((match = createRegex.exec(sqlDdl)) !== null) {
    const rawName = match[1].replace(/^public\./i, '');
    const body = match[2];
    const lines = body.split(/,\s*\n|,(?![^()]*\))/).map((l) => l.trim()).filter(Boolean);
    const cols: string[] = [];
    const fkTargets: Array<{ fromCol: string; refTable: string }> = [];

    for (const line of lines) {
      const refMatch = line.match(/FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([A-Za-z0-9_.]+)/i);
      if (refMatch) {
        fkTargets.push({
          fromCol: refMatch[1].replace(/[`"\s]/g, ''),
          refTable: refMatch[2].replace(/^public\.|[`"]/gi, ''),
        });
        continue;
      }
      if (/^(PRIMARY|UNIQUE|CONSTRAINT|INDEX|KEY|CHECK)\b/i.test(line)) continue;
      const inlineRef = line.match(/^([`"]?\w+[`"]?)\s+([A-Za-z0-9_()]+)[\s\S]*REFERENCES\s+([A-Za-z0-9_.]+)/i);
      if (inlineRef) {
        const colName = inlineRef[1].replace(/[`"]/g, '');
        const colType = inlineRef[2];
        const refTbl = inlineRef[3].replace(/^public\.|[`"]/gi, '');
        cols.push(`FK ${colName} : ${colType}`);
        fkTargets.push({ fromCol: colName, refTable: refTbl });
        continue;
      }
      const colMatch = line.match(/^[`"]?(\w+)[`"]?\s+([A-Za-z0-9_()]+)/);
      if (colMatch) {
        const prefix = /PRIMARY\s+KEY/i.test(line) ? 'PK ' : /id$/i.test(colMatch[1]) && colMatch[1] !== 'id' ? 'FK ' : '';
        cols.push(`${prefix}${colMatch[1]} : ${colMatch[2]}`);
      }
    }

    tables.push({
      name: rawName,
      columns: cols.slice(0, 12),
      fkTargets,
    });
  }

  if (tables.length === 0) {
    return {
      elements: [],
      tableCount: 0,
      relationCount: 0,
      error: 'Nie wykryto bloków CREATE TABLE (...); w podanym kodzie SQL.',
    };
  }

  const tableEls = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  tables.forEach((tbl, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const el = createSmartElement('erd.users', originX + col * 300, originY + row * 240, {
      title: tbl.name,
      columnsText: tbl.columns.join('\n') || 'PK id : uuid',
      showTypes: true,
    });
    tableEls.set(tbl.name.toLowerCase(), el);
    elements.push(el);
  });

  let relationCount = 0;
  tables.forEach((tbl) => {
    const srcEl = tableEls.get(tbl.name.toLowerCase());
    if (!srcEl) return;
    tbl.fkTargets.forEach((fk) => {
      const dstEl = tableEls.get(fk.refTable.toLowerCase());
      if (dstEl && dstEl.id !== srcEl.id) {
        relationCount++;
        elements.push(
          buildConnectedArrow(srcEl, dstEl, {
            label: fk.fromCol,
            defaults,
          }),
        );
      }
    });
  });

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 88,
    gapY: 64,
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
        name: `SQL Schema (${tables.length} tabel)`,
        strokeColor: '#1e3a8a',
        backgroundColor: 'rgba(30, 58, 138, 0.04)',
      },
      defaults,
    );
    laid.forEach((e) => {
      e.frameId = frame.id;
    });
    return { elements: [frame, ...laid], tableCount: tables.length, relationCount };
  }

  return { elements: laid, tableCount: tables.length, relationCount };
}

/**
 * Exports all ERD tables on canvas cleanly into executable PostgreSQL `CREATE TABLE` DDL statements!
 */
export function exportErdElementsToSqlDdl(elements: BaseElement[]): string {
  const active = elements.filter((e) => !e.isDeleted);
  const erdNodes = active.filter((e) => getSmartBlockPayload(e)?.shapeId?.startsWith('erd.'));
  if (erdNodes.length === 0) {
    return '-- Brak tabel ERD na tablicy do wyeksportowania.';
  }

  const blocks: string[] = [];
  for (const node of erdNodes) {
    const smart = getSmartBlockPayload(node);
    const tableName = String(smart?.props?.title ?? node.text ?? 'table_name')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    const colLines = String(smart?.props?.columnsText ?? 'PK id : uuid')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const defs = colLines.map((line, idx) => {
      const isPk = /^PK\b/i.test(line) || (idx === 0 && /\bid\b/i.test(line));
      const clean = line.replace(/^(PK|FK)\s+/i, '');
      const [colRaw, typeRaw] = clean.split(/[:\s]+/).filter(Boolean);
      const colName = (colRaw || `col_${idx + 1}`).replace(/[^a-z0-9_]/gi, '_');
      const sqlType = (typeRaw || 'TEXT').toUpperCase();
      return `  ${colName} ${sqlType}${isPk ? ' PRIMARY KEY' : ''}`;
    });

    blocks.push(`CREATE TABLE IF NOT EXISTS ${tableName} (\n${defs.join(',\n')}\n);`);
  }

  return blocks.join('\n\n');
}

/**
 * Parses TypeScript interfaces/types into an interactive UML Class Diagram on canvas.
 */
export function importTypeScriptInterfacesToUml(
  tsCode: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; interfaceCount: number; error?: string } {
  const ifaceRegex = /(?:export\s+)?interface\s+([A-Za-z0-9_]+)(?:\s+extends\s+([A-Za-z0-9_,\s]+))?\s*\{([\s\S]*?)\}/g;
  const specs: Array<{ name: string; extendsList: string[]; fields: string[] }> = [];
  let match: RegExpExecArray | null = null;

  while ((match = ifaceRegex.exec(tsCode)) !== null) {
    const fields = match[3]
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/;$/, ''))
      .filter((l) => l && !l.startsWith('//') && !l.startsWith('/*'));
    specs.push({
      name: match[1],
      extendsList: match[2] ? match[2].split(',').map((s) => s.trim()).filter(Boolean) : [],
      fields: fields.slice(0, 10),
    });
  }

  if (specs.length === 0) {
    return {
      elements: [],
      interfaceCount: 0,
      error: 'Nie wykryto definicji `interface Name { ... }` w kodzie TypeScript.',
    };
  }

  const byName = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  specs.forEach((sp, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const card = createSmartElement('uml.interface', originX + col * 290, originY + row * 240, {
      title: sp.name,
      stereotype: 'interface',
      fieldsText: sp.fields.join('\n') || 'id: string',
    });
    byName.set(sp.name, card);
    elements.push(card);
  });

  specs.forEach((sp) => {
    const child = byName.get(sp.name);
    if (!child) return;
    sp.extendsList.forEach((parentName) => {
      const parent = byName.get(parentName);
      if (parent && parent.id !== child.id) {
        elements.push(
          buildConnectedArrow(child, parent, {
            label: 'extends',
            dashed: true,
            defaults,
          }),
        );
      }
    });
  });

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 80,
    gapY: 60,
  });
  return { elements: laid, interfaceCount: specs.length };
}

/**
 * Parses a Docker Compose YAML snippet into connected microservice/database Smart Blocks.
 */
export function importDockerComposeToElements(
  yamlText: string,
  originX = 120,
  originY = 120,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; serviceCount: number; error?: string } {
  const lines = yamlText.split(/\r?\n/);
  const services: Array<{ name: string; image: string; dependsOn: string[] }> = [];
  let inServices = false;
  let current: { name: string; image: string; dependsOn: string[] } | null = null;
  let readingDeps = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/^services\s*:/i.test(trimmed)) {
      inServices = true;
      continue;
    }
    if (!inServices) continue;

    if (/^[a-z0-9_-]+\s*:$/i.test(raw) && !raw.startsWith(' ')) {
      inServices = false;
      continue;
    }

    const svcMatch = raw.match(/^\s{2}([a-zA-Z0-9_-]+)\s*:/);
    if (svcMatch) {
      current = { name: svcMatch[1], image: '', dependsOn: [] };
      services.push(current);
      readingDeps = false;
      continue;
    }

    if (!current) continue;
    const imgMatch = trimmed.match(/^image\s*:\s*(.+)$/);
    if (imgMatch) {
      current.image = imgMatch[1].replace(/['"]/g, '');
      readingDeps = false;
      continue;
    }
    if (/^depends_on\s*:/i.test(trimmed)) {
      readingDeps = true;
      continue;
    }
    if (readingDeps && trimmed.startsWith('-')) {
      current.dependsOn.push(trimmed.replace(/^-\s*/, '').trim());
    } else if (!trimmed.startsWith('-')) {
      readingDeps = false;
    }
  }

  if (services.length === 0) {
    return {
      elements: [],
      serviceCount: 0,
      error: 'Nie wykryto sekcji `services:` z kontenerami Docker Compose.',
    };
  }

  const cardByName = new Map<string, BaseElement>();
  const elements: BaseElement[] = [];

  services.forEach((svc, idx) => {
    const lower = `${svc.name} ${svc.image}`.toLowerCase();
    const shapeId = /postgres|mysql|mongo|mariadb|sqlite/.test(lower)
      ? 'arch.relational_db'
      : /redis|memcached/.test(lower)
        ? 'arch.cache'
        : /kafka|rabbit|nats|broker/.test(lower)
          ? 'arch.kafka_topic'
          : /nginx|traefik|envoy|caddy|gateway/.test(lower)
            ? 'arch.api_gateway'
            : 'arch.microservice';
    const card = createSmartElement(shapeId, originX + (idx % 3) * 260, originY + Math.floor(idx / 3) * 160, {
      title: svc.name,
      subtitle: svc.image || 'Docker Container',
    });
    cardByName.set(svc.name, card);
    elements.push(card);
  });

  services.forEach((svc) => {
    const fromEl = cardByName.get(svc.name);
    if (!fromEl) return;
    svc.dependsOn.forEach((dep) => {
      const toEl = cardByName.get(dep);
      if (toEl) {
        elements.push(
          buildConnectedArrow(fromEl, toEl, { label: 'depends_on', defaults }),
        );
      }
    });
  });

  const laid = autoLayoutElements(validateAndRepairBindings(elements), undefined, {
    direction: 'LR',
    gapX: 84,
    gapY: 64,
  });
  return { elements: laid, serviceCount: services.length };
}
