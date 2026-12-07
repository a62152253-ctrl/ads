import type { ToolId } from '../core/types';

export const TOOL_SHORTCUTS: Record<string, ToolId> = {
  v: 'select',
  q: 'lasso',
  h: 'hand',
  z: 'zoom',
  r: 'rectangle',
  d: 'diamond',
  o: 'ellipse',
  g: 'triangle',
  y: 'polygon',
  s: 'star',
  u: 'arc',
  j: 'callout',
  c: 'custom',
  a: 'arrow',
  l: 'line',
  b: 'bezier',
  '1': 'pencil',
  '2': 'pen',
  '3': 'brush',
  '4': 'marker',
  '5': 'calligraphy',
  '6': 'spray',
  p: 'freedraw',
  t: 'text',
  i: 'image',
  e: 'eraser',
  x: 'knife',
  f: 'frame',
  n: 'note',
  '7': 'tape',
  '8': 'step',
  '9': 'redact',
  '0': 'bucket',
  w: 'measure',
  m: 'embeddable',
  k: 'laser',
};

const SHIFT_TOOL_SHORTCUTS: Record<string, ToolId> = {
  a: 'connector',
  i: 'eyedropper',
  p: 'painter',
  c: 'crop',
  s: 'screenshot',
};

export function resolveShortcutAction(event: KeyboardEvent): string | null {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (mod && (key === '=' || key === '+')) return 'ZOOM_IN';
  if (mod && key === '-') return 'ZOOM_OUT';
  if (mod && key === '0') return 'ZOOM_RESET';
  if (mod && key === '1') return 'FIT_TO_CONTENT';
  if (mod && key === 'z') return event.shiftKey ? 'REDO' : 'UNDO';
  if (mod && key === 'y') return 'REDO';
  if (mod && key === 'a') return 'SELECT_ALL';
  if (mod && key === 'c') return 'COPY';
  if (mod && key === 'x') return 'CUT';
  if (mod && key === 'v') return 'PASTE';
  if (mod && key === 'd') return 'DUPLICATE';
  if (mod && key === 'g') return event.shiftKey ? 'UNGROUP' : 'GROUP';
  if (mod && key === 'k') return 'OPEN_COMMAND_PALETTE';
  if (mod && key === 'f') return 'OPEN_COMMAND_PALETTE';
  if (mod && key === 's') return 'SAVE_SCENE';
  if (mod && event.altKey && key === 'c') return 'COPY_STYLE';
  if (mod && event.altKey && key === 'v') return 'PASTE_STYLE';

  if (event.key === 'Delete' || event.key === 'Backspace') return 'DELETE_SELECTED';
  if (event.key === 'Escape') return 'ESCAPE';
  if (event.key === ']') return 'BRING_FORWARD';
  if (event.key === '[') return 'SEND_BACKWARD';

  if (!mod && !event.altKey) {
    if (event.key === 'ArrowUp') return event.shiftKey ? 'NUDGE_FAST_UP' : 'NUDGE_UP';
    if (event.key === 'ArrowDown') return event.shiftKey ? 'NUDGE_FAST_DOWN' : 'NUDGE_DOWN';
    if (event.key === 'ArrowLeft') return event.shiftKey ? 'NUDGE_FAST_LEFT' : 'NUDGE_LEFT';
    if (event.key === 'ArrowRight') return event.shiftKey ? 'NUDGE_FAST_RIGHT' : 'NUDGE_RIGHT';
  }

  if (mod || event.altKey) return null;

  if (event.shiftKey) {
    if (event.key === '!' || key === '1') return 'FIT_TO_CONTENT';
    const shiftTool = SHIFT_TOOL_SHORTCUTS[key];
    return shiftTool ? `TOOL:${shiftTool}` : null;
  }

  const toolId = TOOL_SHORTCUTS[key];
  return toolId ? `TOOL:${toolId}` : null;
}
