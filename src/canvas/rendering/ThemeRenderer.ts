import type { CameraState, GridStyle, ThemeMode } from '../core/types';

export interface ThemePalette {
  background: string;
  gridDot: string;
  selectionStroke: string;
  selectionFill: string;
  frameHeaderBg: string;
  frameHeaderText: string;
  snapGuide: string;
}

export function getThemePalette(theme: ThemeMode): ThemePalette {
  if (theme === 'dark') {
    return {
      background: '#101116',
      gridDot: '#262936',
      selectionStroke: '#818cf8',
      selectionFill: 'rgba(129, 140, 248, 0.14)',
      frameHeaderBg: '#313442',
      frameHeaderText: '#f8fafc',
      snapGuide: '#fb7185',
    };
  }
  return {
    background: '#fcfcfd',
    gridDot: '#dbe2ec',
    selectionStroke: '#6965db',
    selectionFill: 'rgba(105, 101, 219, 0.09)',
    frameHeaderBg: '#475569',
    frameHeaderText: '#ffffff',
    snapGuide: '#ef4444',
  };
}

export function renderSceneBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: CameraState,
  theme: ThemeMode,
  gridEnabled: boolean,
  gridSize: number,
  gridStyle: GridStyle = 'dots',
): void {
  const palette = getThemePalette(theme);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  if (!gridEnabled) return;

  const step = gridSize * camera.zoom;
  if (step < 8) return;

  const offsetX = ((camera.scrollX % step) + step) % step;
  const offsetY = ((camera.scrollY % step) + step) % step;

  if (gridStyle === 'lines') {
    ctx.save();
    ctx.strokeStyle = palette.gridDot;
    ctx.lineWidth = 1;
    for (let gx = offsetX; gx < width; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, height);
      ctx.stroke();
    }
    for (let gy = offsetY; gy < height; gy += step) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(width, gy);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (gridStyle === 'isometric') {
    ctx.save();
    ctx.strokeStyle = palette.gridDot;
    ctx.lineWidth = 1;
    const tan30 = Math.tan(Math.PI / 6);
    const isoStep = step * 1.6;
    const spanY = width * tan30;
    for (let y = -spanY; y < height + spanY; y += isoStep) {
      ctx.beginPath();
      ctx.moveTo(0, y + (offsetY % isoStep));
      ctx.lineTo(width, y + (offsetY % isoStep) + width * tan30);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, y + (offsetY % isoStep) + width * tan30);
      ctx.lineTo(width, y + (offsetY % isoStep));
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.fillStyle = palette.gridDot;
  for (let gx = offsetX; gx < width; gx += step) {
    for (let gy = offsetY; gy < height; gy += step) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }
}
