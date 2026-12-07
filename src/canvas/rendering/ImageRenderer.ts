import type { BaseElement, BinaryFileData } from '../core/types';
import { normalizeRect } from '../geometry/Bounds';

const htmlImageCache = new Map<string, HTMLImageElement>();

export function getOrLoadImage(
  file: BinaryFileData,
  onLoad?: () => void,
): HTMLImageElement | null {
  const existing = htmlImageCache.get(file.dataURL);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }

  const img = new Image();
  img.onload = () => {
    onLoad?.();
  };
  img.src = file.dataURL;
  htmlImageCache.set(file.dataURL, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function traceRoundedImageClip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function renderImageElement(
  ctx: CanvasRenderingContext2D,
  el: BaseElement,
  files: Record<string, BinaryFileData>,
  onLoad?: () => void,
): void {
  const box = normalizeRect(el.x, el.y, el.width, el.height);
  const file = el.fileId ? files[el.fileId] : undefined;
  const img = file ? getOrLoadImage(file, onLoad) : null;

  ctx.save();
  const shape = el.cropShape ?? (el.roundness ? 'rounded' : 'rect');
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(
      box.x + box.width / 2,
      box.y + box.height / 2,
      Math.max(1, box.width / 2),
      Math.max(1, box.height / 2),
      0,
      0,
      Math.PI * 2,
    );
    ctx.clip();
  } else if (shape === 'hex') {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const rx = box.width / 2;
    const ry = box.height / 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 3;
      const px = cx + rx * Math.cos(a);
      const py = cy + ry * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.clip();
  } else if (shape === 'rounded' || el.roundness) {
    traceRoundedImageClip(ctx, box.x, box.y, box.width, box.height, 16);
    ctx.clip();
  }

  if (!img) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.fillStyle = '#64748b';
    ctx.font = '12px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Obraz', box.x + box.width / 2, box.y + box.height / 2);
    ctx.restore();
    return;
  }

  if (el.crop) {
    ctx.drawImage(
      img,
      el.crop.x,
      el.crop.y,
      el.crop.width,
      el.crop.height,
      box.x,
      box.y,
      box.width,
      box.height,
    );
  } else {
    ctx.drawImage(img, box.x, box.y, box.width, box.height);
  }
  ctx.restore();
}
