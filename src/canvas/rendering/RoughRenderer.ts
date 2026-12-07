import type {
  FillStyle,
  Point,
  StrokeStyle,
} from '../core/types';

function createRng(seed: number): () => number {
  let state = (seed | 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) | 0;
    return ((state >>> 0) % 10000) / 10000;
  };
}

function jitter(rng: () => number, amount: number): number {
  return (rng() - 0.5) * 2 * amount;
}

export function applyStrokeDash(
  ctx: CanvasRenderingContext2D,
  style: StrokeStyle,
  strokeWidth: number,
): void {
  if (style === 'dashed') {
    ctx.setLineDash([Math.max(8, strokeWidth * 3.2), Math.max(6, strokeWidth * 2.4)]);
  } else if (style === 'dotted') {
    ctx.setLineDash([Math.max(1.5, strokeWidth * 0.7), Math.max(4.5, strokeWidth * 2.1)]);
  } else {
    ctx.setLineDash([]);
  }
}

/**
 * Rough.js-inspired dual-pass cubic Bezier stroke generator with seeded determinism.
 */
export function sketchLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
  roughness: number,
): void {
  if (roughness <= 0.05) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    return;
  }

  const rng = createRng(seed);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;

  const rough = Math.min(2.4, roughness);
  const offset = Math.min(len * 0.018, 2.2) * rough;
  const bow = Math.min(len * 0.025, 3.6) * rough;
  const diverge = (rng() - 0.5) * 0.14;

  const passes = rough >= 1.5 ? 2 : 2;
  for (let pass = 0; pass < passes; pass++) {
    const c1x = x1 + dx * (0.28 + diverge) + jitter(rng, bow);
    const c1y = y1 + dy * (0.28 + diverge) + jitter(rng, bow);
    const c2x = x1 + dx * (0.72 - diverge) + jitter(rng, bow);
    const c2y = y1 + dy * (0.72 - diverge) + jitter(rng, bow);

    ctx.beginPath();
    ctx.moveTo(x1 + jitter(rng, offset), y1 + jitter(rng, offset));
    ctx.bezierCurveTo(
      c1x,
      c1y,
      c2x,
      c2y,
      x2 + jitter(rng, offset),
      y2 + jitter(rng, offset),
    );
    ctx.stroke();
  }
}

export function sketchRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  seed: number,
  roughness: number,
): void {
  const r = Math.min(radius, w / 2, h / 2);
  if (r <= 1) {
    sketchLine(ctx, x, y, x + w, y, seed + 1, roughness);
    sketchLine(ctx, x + w, y, x + w, y + h, seed + 2, roughness);
    sketchLine(ctx, x + w, y + h, x, y + h, seed + 3, roughness);
    sketchLine(ctx, x, y + h, x, y, seed + 4, roughness);
    return;
  }

  // Sketchy straight segments + smooth rough arcs at corners
  sketchLine(ctx, x + r, y, x + w - r, y, seed + 1, roughness);
  sketchLine(ctx, x + w, y + r, x + w, y + h - r, seed + 2, roughness);
  sketchLine(ctx, x + w - r, y + h, x + r, y + h, seed + 3, roughness);
  sketchLine(ctx, x, y + h - r, x, y + r, seed + 4, roughness);

  const rng = createRng(seed + 10);
  const passes = roughness > 0 ? 2 : 1;
  const jitterAmt = roughness * 0.9;
  for (let p = 0; p < passes; p++) {
    const j = () => jitter(rng, jitterAmt);
    ctx.beginPath();
    ctx.moveTo(x + w - r + j(), y + j());
    ctx.quadraticCurveTo(x + w + j(), y + j(), x + w + j(), y + r + j());
    ctx.moveTo(x + w + j(), y + h - r + j());
    ctx.quadraticCurveTo(x + w + j(), y + h + j(), x + w - r + j(), y + h + j());
    ctx.moveTo(x + r + j(), y + h + j());
    ctx.quadraticCurveTo(x + j(), y + h + j(), x + j(), y + h - r + j());
    ctx.moveTo(x + j(), y + r + j());
    ctx.quadraticCurveTo(x + j(), y + j(), x + r + j(), y + j());
    ctx.stroke();
  }
}

export function fillPolygonPattern(
  ctx: CanvasRenderingContext2D,
  vertices: Point[],
  backgroundColor: string,
  fillStyle: FillStyle,
  strokeWidth: number,
  seed: number,
  roughness: number,
): void {
  if (
    fillStyle === 'none' ||
    !backgroundColor ||
    backgroundColor === 'transparent'
  ) {
    return;
  }

  if (fillStyle === 'solid') {
    ctx.save();
    ctx.fillStyle = backgroundColor;
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
      ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let i = 1; i < vertices.length; i++) {
    ctx.lineTo(vertices[i].x, vertices[i].y);
  }
  ctx.closePath();
  ctx.clip();

  ctx.strokeStyle = backgroundColor;
  ctx.lineWidth = Math.max(1, strokeWidth * 0.72);
  ctx.setLineDash([]);
  const gap = Math.max(7, strokeWidth * 3.6);
  const diag = maxY - minY;

  for (let x = minX - diag; x < maxX + diag; x += gap) {
    sketchLine(ctx, x, minY, x + diag, maxY, seed + Math.round(x), roughness * 0.55);
  }

  if (fillStyle === 'cross-hatch') {
    for (let x = minX - diag; x < maxX + diag; x += gap) {
      sketchLine(ctx, x + diag, minY, x, maxY, seed + Math.round(x) + 199, roughness * 0.55);
    }
  }

  ctx.restore();
}

export function drawRoughPolygon(
  ctx: CanvasRenderingContext2D,
  vertices: Point[],
  backgroundColor: string,
  fillStyle: FillStyle,
  strokeWidth: number,
  seed: number,
  roughness: number,
): void {
  if (vertices.length < 2) return;
  fillPolygonPattern(
    ctx,
    vertices,
    backgroundColor,
    fillStyle,
    strokeWidth,
    seed,
    roughness,
  );
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    sketchLine(ctx, a.x, a.y, b.x, b.y, seed + i * 37, roughness);
  }
}

export function drawRoughEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  backgroundColor: string,
  fillStyle: FillStyle,
  strokeWidth: number,
  seed: number,
  roughness: number,
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.max(1, w / 2);
  const ry = Math.max(1, h / 2);

  if (roughness <= 0.05) {
    if (fillStyle === 'solid' && backgroundColor && backgroundColor !== 'transparent') {
      ctx.save();
      ctx.fillStyle = backgroundColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (ctx.strokeStyle && ctx.strokeStyle !== 'transparent' && strokeWidth > 0) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    return;
  }

  if (fillStyle !== 'none' && backgroundColor && backgroundColor !== 'transparent') {
    const polyPts: Point[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      polyPts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
    }
    fillPolygonPattern(
      ctx,
      polyPts,
      backgroundColor,
      fillStyle,
      strokeWidth,
      seed,
      roughness,
    );
  }

  // Organic Rough.js-style closed Catmull-Rom / quadratic spline around ellipse
  const rng = createRng(seed);
  const steps = 18;
  const passes = 2;
  const radialJitter = Math.min(rx, ry, 28) * 0.045 * roughness;

  for (let pass = 0; pass < passes; pass++) {
    const pts: Point[] = [];
    const startAngle = pass * 0.25;
    for (let i = 0; i < steps; i++) {
      const theta = startAngle + (i / steps) * Math.PI * 2;
      const rScale = 1 + jitter(rng, 0.035 * roughness);
      pts.push({
        x: cx + rx * rScale * Math.cos(theta) + jitter(rng, radialJitter),
        y: cy + ry * rScale * Math.sin(theta) + jitter(rng, radialJitter),
      });
    }

    ctx.beginPath();
    const firstMidX = (pts[steps - 1].x + pts[0].x) / 2;
    const firstMidY = (pts[steps - 1].y + pts[0].y) / 2;
    ctx.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < steps; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % steps];
      ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
    }
    ctx.stroke();
  }
}

/**
 * Generates a tapered variable-width stroke polygon (perfect-freehand style)
 * modulated by pointer pressure and segment velocity.
 */
export function drawVariableWidthStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  baseSize: number,
  color: string,
): void {
  if (points.length === 0) return;
  if (points.length === 1) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, baseSize / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  const leftPts: Point[] = [];
  const rightPts: Point[] = [];
  let prevRadius = baseSize * 0.45;

  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];

    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const velocityFactor = Math.max(0.45, Math.min(1.15, 1.1 - dist * 0.015));
    const pressureFactor =
      curr.pressure && curr.pressure !== 0.5 ? 0.5 + curr.pressure : velocityFactor;

    const taperStart = Math.min(1, (i + 1) / 4);
    const taperEnd = Math.min(1, (points.length - i) / 4);
    const targetR =
      (baseSize * 0.55) * pressureFactor * Math.min(taperStart, taperEnd);
    const r = prevRadius * 0.5 + targetR * 0.5;
    prevRadius = r;

    leftPts.push({ x: curr.x + nx * r, y: curr.y + ny * r });
    rightPts.push({ x: curr.x - nx * r, y: curr.y - ny * r });
  }

  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y);
  for (let i = 1; i < leftPts.length; i++) {
    const midX = (leftPts[i - 1].x + leftPts[i].x) / 2;
    const midY = (leftPts[i - 1].y + leftPts[i].y) / 2;
    ctx.quadraticCurveTo(leftPts[i - 1].x, leftPts[i - 1].y, midX, midY);
  }
  const lastLeft = leftPts[leftPts.length - 1];
  ctx.lineTo(lastLeft.x, lastLeft.y);

  for (let i = rightPts.length - 1; i > 0; i--) {
    const midX = (rightPts[i].x + rightPts[i - 1].x) / 2;
    const midY = (rightPts[i].y + rightPts[i - 1].y) / 2;
    ctx.quadraticCurveTo(rightPts[i].x, rightPts[i].y, midX, midY);
  }
  ctx.lineTo(rightPts[0].x, rightPts[0].y);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
