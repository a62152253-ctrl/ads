import type { BaseElement, Point, StyleDefaults } from '../core/types';
import { createElement } from '../elements/ElementFactory';

export type ChartKind =
  | 'bar'
  | 'line'
  | 'pie'
  | 'area'
  | 'donut'
  | 'radar'
  | 'funnel'
  | 'stacked_bar';

const SERIES_COLORS = ['#1971c2', '#2f9e44', '#f08c00', '#7950f2', '#e03131'];
const SERIES_FILLS = ['#a5d8ff', '#b2f2bb', '#ffec99', '#e5dbff', '#ffc9c9'];

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 3).join('\n');
  if (sample.includes('\t')) return '\t';
  if (sample.includes(';')) return ';';
  return ',';
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseNumericCell(raw: string, delimiter: string): number {
  const cleaned = delimiter !== ',' ? raw.replace(/\s+/g, '').replace(',', '.') : raw.replace(/\s+/g, '');
  if (cleaned === '') return Number.NaN;
  return Number(cleaned);
}

/**
 * Deterministic CSV/TSV chart generator (no AI required).
 * Supports Bar (single or multi-series), Line, and Pie/Breakdown charts with gridlines and legend.
 */
export function importChartFromDelimitedData(
  raw: string,
  kind: ChartKind = 'bar',
  originX = 140,
  originY = 140,
  defaults?: Partial<StyleDefaults>,
): { elements: BaseElement[]; error?: string } {
  const rawLines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const delimiter = detectDelimiter(rawLines);
  const rows = rawLines.map((l) => parseDelimitedLine(l, delimiter));

  if (rows.length < 2) {
    return {
      elements: [],
      error: 'Podaj co najmniej 2 wiersze danych (np. "Miesiąc,Sprzedaż\\nSty,120\\nLut,180").',
    };
  }

  const hasHeader = Number.isNaN(parseNumericCell(rows[0][1] ?? '', delimiter));
  const headerRow = hasHeader ? rows[0] : ['Kategoria', 'Wartość'];
  const dataRows = rows.filter((r, idx) =>
    idx === 0 && hasHeader
      ? false
      : r.length >= 2 && !Number.isNaN(parseNumericCell(r[1] ?? '', delimiter)),
  );

  if (dataRows.length === 0) {
    return {
      elements: [],
      error: 'Druga kolumna musi zawierać wartości liczbowe.',
    };
  }

  const seriesCount = Math.max(
    1,
    Math.min(
      4,
      dataRows[0]
        .slice(1)
        .filter((c) => !Number.isNaN(parseNumericCell(c, delimiter))).length,
    ),
  );

  const elements: BaseElement[] = [];

  // Title
  const titleText =
    seriesCount === 1
      ? headerRow[1] || 'Wykres'
      : `${headerRow[0]} (${headerRow.slice(1, 1 + seriesCount).join(' / ')})`;

  elements.push(
    createElement(
      {
        type: 'text',
        x: originX,
        y: originY - 38,
        text: titleText,
        fontSize: 22,
        strokeColor: '#0f172a',
      },
      defaults,
    ),
  );

  if (kind === 'pie') {
    const values = dataRows.map((r) => Math.max(0, parseNumericCell(r[1] ?? '0', delimiter) || 0));
    const sum = values.reduce((a, b) => a + b, 0) || 1;
    const totalW = 360;
    const barH = 34;

    dataRows.forEach((row, idx) => {
      const val = values[idx];
      const pct = Math.round((val / sum) * 100);
      const y = originY + idx * (barH + 14);
      const fillW = Math.max(12, (val / sum) * totalW);

      elements.push(
        createElement(
          {
            type: 'rectangle',
            x: originX,
            y,
            width: totalW,
            height: barH,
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
            width: fillW,
            height: barH,
            roundness: true,
            strokeColor: SERIES_COLORS[idx % SERIES_COLORS.length],
            backgroundColor: SERIES_FILLS[idx % SERIES_FILLS.length],
            fillStyle: 'solid',
          },
          defaults,
        ),
      );

      elements.push(
        createElement(
          {
            type: 'text',
            x: originX + totalW + 16,
            y: y + 6,
            text: `${row[0]}: ${val} (${pct}%)`,
            fontSize: 16,
            strokeColor: '#1e293b',
          },
          defaults,
        ),
      );
    });

    return { elements };
  }

  if (kind === 'donut') {
    const values = dataRows.map((r) => Math.max(0, parseNumericCell(r[1] ?? '0', delimiter) || 0));
    const sum = values.reduce((a, b) => a + b, 0) || 1;
    const totalW = 360;
    let cursorX = originX;
    elements.push(
      createElement(
        {
          type: 'rectangle',
          x: originX,
          y: originY,
          width: totalW + 20,
          height: 56,
          roundness: true,
          strokeColor: '#cbd5e1',
          backgroundColor: '#ffffff',
          fillStyle: 'solid',
        },
        defaults,
      ),
    );
    dataRows.forEach((row, idx) => {
      const val = values[idx];
      const segW = Math.max(14, (val / sum) * totalW);
      const pct = Math.round((val / sum) * 100);
      elements.push(
        createElement(
          {
            type: 'rectangle',
            x: cursorX + 10,
            y: originY + 10,
            width: Math.max(8, segW - 4),
            height: 36,
            roundness: true,
            strokeColor: SERIES_COLORS[idx % SERIES_COLORS.length],
            backgroundColor: SERIES_FILLS[idx % SERIES_FILLS.length],
            fillStyle: 'solid',
            text: pct >= 12 ? `${pct}%` : undefined,
          },
          defaults,
        ),
      );
      cursorX += segW;
      elements.push(
        createElement(
          {
            type: 'text',
            x: originX + (idx % 2) * 195,
            y: originY + 72 + Math.floor(idx / 2) * 28,
            text: `● ${row[0]}: ${val} (${pct}%)`,
            fontSize: 13,
            strokeColor: SERIES_COLORS[idx % SERIES_COLORS.length],
          },
          defaults,
        ),
      );
    });
    return { elements };
  }

  if (kind === 'funnel') {
    const values = dataRows.map((r) => Math.max(0, parseNumericCell(r[1] ?? '0', delimiter) || 0));
    const topVal = Math.max(1, values[0] ?? Math.max(...values, 1));
    const maxW = 380;
    const stepH = 44;
    dataRows.forEach((row, idx) => {
      const val = values[idx];
      const w = Math.max(84, (val / topVal) * maxW);
      const x = originX + (maxW - w) / 2;
      const y = originY + idx * (stepH + 10);
      const pct = Math.round((val / topVal) * 100);
      elements.push(
        createElement(
          {
            type: 'rectangle',
            x,
            y,
            width: w,
            height: stepH,
            roundness: true,
            strokeColor: SERIES_COLORS[idx % SERIES_COLORS.length],
            backgroundColor: SERIES_FILLS[idx % SERIES_FILLS.length],
            fillStyle: 'solid',
            text: `${row[0]} · ${val} (${pct}%)`,
          },
          defaults,
        ),
      );
    });
    return { elements };
  }

  if (kind === 'radar') {
    const values = dataRows.map((r) => Math.max(0, parseNumericCell(r[1] ?? '0', delimiter) || 0));
    const maxRVal = Math.max(1, ...values);
    const cx = originX + 180;
    const cy = originY + 150;
    const maxRadius = 115;
    for (const ratio of [0.33, 0.66, 1]) {
      const r = maxRadius * ratio;
      elements.push(
        createElement(
          {
            type: 'ellipse',
            x: cx - r,
            y: cy - r,
            width: r * 2,
            height: r * 2,
            strokeColor: '#cbd5e1',
            backgroundColor: 'transparent',
            strokeStyle: 'dashed',
          },
          defaults,
        ),
      );
    }
    const polyPts: Point[] = [];
    dataRows.forEach((row, idx) => {
      const angle = (2 * Math.PI * idx) / dataRows.length - Math.PI / 2;
      const r = (values[idx] / maxRVal) * maxRadius;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      polyPts.push({ x: px, y: py });
      const lx = cx + Math.cos(angle) * (maxRadius + 24);
      const ly = cy + Math.sin(angle) * (maxRadius + 16);
      elements.push(
        createElement(
          {
            type: 'text',
            x: lx - 28,
            y: ly - 10,
            text: `${row[0]} (${values[idx]})`,
            fontSize: 12,
            strokeColor: '#334155',
          },
          defaults,
        ),
      );
    });
    if (polyPts.length >= 3) {
      const closed = [...polyPts, polyPts[0]];
      const start = closed[0];
      elements.push(
        createElement(
          {
            type: 'line',
            x: start.x,
            y: start.y,
            width: 1,
            height: 1,
            points: closed.map((p) => ({ x: p.x - start.x, y: p.y - start.y })),
            strokeColor: SERIES_COLORS[0],
            strokeWidth: 3,
          },
          defaults,
        ),
      );
    }
    return { elements };
  }

  let maxVal = 1;
  for (const r of dataRows) {
    for (let s = 0; s < seriesCount; s++) {
      const v = parseNumericCell(r[1 + s] ?? '0', delimiter);
      if (!Number.isNaN(v) && v > maxVal) maxVal = v;
    }
  }

  const chartW = Math.max(360, dataRows.length * (seriesCount > 1 ? 104 : 80));
  const chartH = 240;

  // Horizontal dashed gridlines & Y ticks
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const gy = originY + chartH - (i / steps) * chartH;
    const tickVal = Math.round((i / steps) * maxVal);

    if (i > 0) {
      elements.push(
        createElement(
          {
            type: 'line',
            x: originX,
            y: gy,
            width: chartW,
            height: 0,
            points: [
              { x: 0, y: 0 },
              { x: chartW, y: 0 },
            ],
            strokeStyle: 'dashed',
            strokeColor: '#cbd5e1',
            strokeWidth: 1,
          },
          defaults,
        ),
      );
    }

    elements.push(
      createElement(
        {
          type: 'text',
          x: originX - 48,
          y: gy - 10,
          text: String(tickVal),
          fontSize: 13,
          strokeColor: '#64748b',
        },
        defaults,
      ),
    );
  }

  // Main axes
  elements.push(
    createElement(
      {
        type: 'line',
        x: originX,
        y: originY,
        width: 0,
        height: chartH,
        points: [
          { x: 0, y: 0 },
          { x: 0, y: chartH },
        ],
        strokeColor: '#334155',
      },
      defaults,
    ),
  );
  elements.push(
    createElement(
      {
        type: 'line',
        x: originX,
        y: originY + chartH,
        width: chartW,
        height: 0,
        points: [
          { x: 0, y: 0 },
          { x: chartW, y: 0 },
        ],
        strokeColor: '#334155',
      },
      defaults,
    ),
  );

  const slotW = chartW / dataRows.length;
  const lineSeriesPoints: Point[][] = Array.from({ length: seriesCount }, () => []);

  dataRows.forEach((row, idx) => {
    const label = row[0] || `#${idx + 1}`;
    const slotX = originX + idx * slotW;
    const innerPad = 12;
    const availW = Math.max(20, slotW - innerPad * 2);
    const barW = Math.max(12, availW / seriesCount - 4);

    for (let s = 0; s < seriesCount; s++) {
      const parsed = parseNumericCell(row[1 + s] ?? '0', delimiter);
      const val = Number.isNaN(parsed) ? 0 : parsed;
      const barH = Math.max(6, (Math.max(0, val) / maxVal) * (chartH - 16));
      const bx = slotX + innerPad + s * (barW + 4);
      const by = originY + chartH - barH;

      if (kind === 'bar' || kind === 'stacked_bar') {
        const stackedBaseY =
          kind === 'stacked_bar'
            ? originY +
              chartH -
              dataRows[idx]
                .slice(1, 1 + s)
                .reduce((acc, cell) => acc + (Math.max(0, parseNumericCell(cell, delimiter) || 0) / Math.max(1, maxVal * seriesCount)) * (chartH - 16), 0)
            : originY + chartH;
        const stackedBarH =
          kind === 'stacked_bar'
            ? Math.max(4, (Math.max(0, val) / Math.max(1, maxVal * seriesCount)) * (chartH - 16))
            : barH;
        const rectX = kind === 'stacked_bar' ? slotX + innerPad : bx;
        const rectW = kind === 'stacked_bar' ? availW : barW;
        const rectY = kind === 'stacked_bar' ? stackedBaseY - stackedBarH : by;
        elements.push(
          createElement(
            {
              type: 'rectangle',
              x: rectX,
              y: rectY,
              width: rectW,
              height: stackedBarH,
              strokeColor: SERIES_COLORS[(seriesCount > 1 ? s : idx) % SERIES_COLORS.length],
              backgroundColor: SERIES_FILLS[(seriesCount > 1 ? s : idx) % SERIES_FILLS.length],
              fillStyle: 'hachure',
              roundness: true,
            },
            defaults,
          ),
        );
        elements.push(
          createElement(
            {
              type: 'text',
              x: rectX + 2,
              y: rectY - 18,
              text: String(val),
              fontSize: 12,
              strokeColor: '#0f172a',
            },
            defaults,
          ),
        );
      } else {
        const px = slotX + slotW / 2;
        const py = by;
        lineSeriesPoints[s].push({ x: px, y: py });
        if (kind === 'area') {
          elements.push(
            createElement(
              {
                type: 'rectangle',
                x: px - slotW * 0.35,
                y: py,
                width: Math.max(10, slotW * 0.7),
                height: Math.max(4, originY + chartH - py),
                strokeColor: 'transparent',
                backgroundColor: SERIES_FILLS[s % SERIES_FILLS.length],
                fillStyle: 'solid',
                opacity: 42,
              },
              defaults,
            ),
          );
        }
        elements.push(
          createElement(
            {
              type: 'ellipse',
              x: px - 6,
              y: py - 6,
              width: 12,
              height: 12,
              strokeColor: SERIES_COLORS[s % SERIES_COLORS.length],
              backgroundColor: SERIES_FILLS[s % SERIES_FILLS.length],
              fillStyle: 'solid',
            },
            defaults,
          ),
        );
        elements.push(
          createElement(
            {
              type: 'text',
              x: px - 10,
              y: py - 24,
              text: String(val),
              fontSize: 12,
              strokeColor: '#0f172a',
            },
            defaults,
          ),
        );
      }
    }

    elements.push(
      createElement(
        {
          type: 'text',
          x: slotX + innerPad,
          y: originY + chartH + 10,
          text: label,
          fontSize: 14,
          strokeColor: '#334155',
        },
        defaults,
      ),
    );
  });

  if (kind === 'line' || kind === 'area') {
    lineSeriesPoints.forEach((pts, s) => {
      if (pts.length < 2) return;
      const start = pts[0];
      const last = pts[pts.length - 1];
      elements.push(
        createElement(
          {
            type: 'line',
            x: start.x,
            y: start.y,
            width: last.x - start.x,
            height: last.y - start.y,
            points: pts.map((p) => ({ x: p.x - start.x, y: p.y - start.y })),
            strokeColor: SERIES_COLORS[s % SERIES_COLORS.length],
            strokeWidth: 3,
          },
          defaults,
        ),
      );
    });
  }

  if (seriesCount > 1) {
    headerRow.slice(1, 1 + seriesCount).forEach((name, s) => {
      const lx = originX + s * 130;
      const ly = originY + chartH + 46;
      elements.push(
        createElement(
          {
            type: 'rectangle',
            x: lx,
            y: ly,
            width: 14,
            height: 14,
            strokeColor: SERIES_COLORS[s % SERIES_COLORS.length],
            backgroundColor: SERIES_FILLS[s % SERIES_FILLS.length],
            fillStyle: 'solid',
          },
          defaults,
        ),
      );
      elements.push(
        createElement(
          {
            type: 'text',
            x: lx + 20,
            y: ly - 2,
            text: name,
            fontSize: 13,
            strokeColor: '#334155',
          },
          defaults,
        ),
      );
    });
  }

  return { elements };
}
