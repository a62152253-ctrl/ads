import { useEffect, useMemo, useRef, useState } from 'react';
import type { EditorMode, ThemeMode, ToolId } from '../core/types';

interface FloatingToolbarProps {
  activeTool: ToolId;
  toolLocked: boolean;
  mode: EditorMode;
  theme: ThemeMode;
  onSelectTool: (tool: ToolId) => void;
  onToggleLock: () => void;
  onChangeMode: (mode: EditorMode) => void;
}

export interface ToolMeta {
  id: ToolId;
  label: string;
  shortcut: string;
  hint?: string;
}

export const ALL_TOOL_GROUPS: Array<{ title: string; items: ToolMeta[] }> = [
  {
    title: 'Nawigacja i zaznaczenie',
    items: [
      { id: 'select', label: 'Zaznacz', shortcut: 'V', hint: 'Zaznaczaj, przesuwaj i skaluj obiekty' },
      { id: 'lasso', label: 'Lasso', shortcut: 'Q', hint: 'Zaznaczanie odręcznym obrysem' },
      { id: 'hand', label: 'Rączka', shortcut: 'H', hint: 'Przesuwaj obszar roboczy' },
      { id: 'zoom', label: 'Lupa', shortcut: 'Z', hint: 'Przybliżaj lub oddalaj (Alt+klik)' },
    ],
  },
  {
    title: 'Kształty i dymki',
    items: [
      { id: 'rectangle', label: 'Prostokąt', shortcut: 'R' },
      { id: 'diamond', label: 'Romb', shortcut: 'D' },
      { id: 'ellipse', label: 'Elipsa', shortcut: 'O' },
      { id: 'triangle', label: 'Trójkąt', shortcut: 'G' },
      { id: 'polygon', label: 'Wielokąt', shortcut: 'Y' },
      { id: 'star', label: 'Gwiazda', shortcut: 'S' },
      { id: 'arc', label: 'Łuk', shortcut: 'U', hint: 'Łuk i wycinek koła' },
      { id: 'callout', label: 'Dymek', shortcut: 'J', hint: 'Dymek z przesuwanym ogonkiem' },
      { id: 'custom', label: 'Kształt', shortcut: 'C', hint: 'Serce, chmura, błyskawica i inne' },
    ],
  },
  {
    title: 'Łączniki i krzywe',
    items: [
      { id: 'arrow', label: 'Strzałka', shortcut: 'A' },
      { id: 'connector', label: 'Łącznik', shortcut: '⇧A', hint: 'Inteligentny łącznik omijający obiekty (Shift+A)' },
      { id: 'line', label: 'Linia', shortcut: 'L' },
      { id: 'bezier', label: 'Bézier', shortcut: 'B', hint: 'Krzywe Béziera (Pióro wektorowe)' },
    ],
  },
  {
    title: 'Rysowanie i pędzle',
    items: [
      { id: 'pencil', label: 'Ołówek', shortcut: '1' },
      { id: 'pen', label: 'Pióro', shortcut: '2' },
      { id: 'brush', label: 'Pędzel', shortcut: '3' },
      { id: 'marker', label: 'Zakreślacz', shortcut: '4' },
      { id: 'calligraphy', label: 'Kaligrafia', shortcut: '5', hint: 'Pióro kaligraficzne ze ściętą stalówką' },
      { id: 'spray', label: 'Aerograf', shortcut: '6', hint: 'Rozpylacz / Spray' },
      { id: 'freedraw', label: 'Pisak', shortcut: 'P', hint: 'Swobodne rysowanie odręczne' },
    ],
  },
  {
    title: 'Treść, adnotacje i maski',
    items: [
      { id: 'text', label: 'Tekst', shortcut: 'T' },
      { id: 'note', label: 'Notatka', shortcut: 'N', hint: 'Karteczka samoprzylepna (Sticky Note)' },
      { id: 'step', label: 'Kroki', shortcut: '8', hint: 'Numerowane stemple kroków (1, 2, 3...)' },
      { id: 'tape', label: 'Spoiler', shortcut: '7', hint: 'Taśma zasłaniająca (odkrywana kliknięciem)' },
      { id: 'redact', label: 'Cenzura', shortcut: '9', hint: 'Mozaika / rozmycie / czarny pasek' },
      { id: 'image', label: 'Obraz', shortcut: 'I', hint: 'Wstaw obraz z dysku' },
      { id: 'crop', label: 'Kadruj', shortcut: '⇧C', hint: 'Kadrowanie obrazu (Shift+C)' },
      { id: 'frame', label: 'Ramka', shortcut: 'F', hint: 'Ramka grupująca (Frame)' },
      { id: 'embeddable', label: 'Embed URL', shortcut: 'M', hint: 'Osadź YouTube lub stronę HTTPS' },
    ],
  },
  {
    title: 'Narzędzia specjalne',
    items: [
      { id: 'eyedropper', label: 'Pipeta', shortcut: '⇧I', hint: 'Próbnik koloru z tablicy (Shift+I)' },
      { id: 'painter', label: 'Malarz', shortcut: '⇧P', hint: 'Malarz formatów / stylów (Shift+P)' },
      { id: 'bucket', label: 'Wiadro', shortcut: '0', hint: 'Szybkie wypełnianie kolorem' },
      { id: 'knife', label: 'Nożyczki', shortcut: 'X', hint: 'Przecinanie kształtów i linii' },
      { id: 'eraser', label: 'Gumka', shortcut: 'E' },
      { id: 'measure', label: 'Miarka', shortcut: 'W', hint: 'Linijka i kątomierz' },
      { id: 'screenshot', label: 'Wycinek', shortcut: '⇧S', hint: 'Zrzut zaznaczonego obszaru do PNG (Shift+S)' },
      { id: 'laser', label: 'Laser', shortcut: 'K', hint: 'Tymczasowy wskaźnik laserowy' },
    ],
  },
];

const TOTAL_TOOL_COUNT = ALL_TOOL_GROUPS.reduce((sum, g) => sum + g.items.length, 0);

export function ToolGlyph({ id }: { id: ToolId }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (id) {
    case 'select':
      return <svg {...props}><path d="M5 3l14 9-7 2-3 7z" /></svg>;
    case 'lasso':
      return <svg {...props}><ellipse cx="12" cy="10" rx="8" ry="6" strokeDasharray="3 2" /><path d="M12 16c0 3 2 5 5 5" /><circle cx="12" cy="16" r="1.5" fill="currentColor" /></svg>;
    case 'hand':
      return <svg {...props}><path d="M18 11V6a2 2 0 0 0-4 0v4" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10V5a2 2 0 0 0-4 0v9" /><path d="M6 14l-1.5-1.5a2 2 0 0 0-2.8 2.8L6.5 20A5 5 0 0 0 10 22h4a6 6 0 0 0 6-6v-5a2 2 0 0 0-4 0" /></svg>;
    case 'zoom':
      return <svg {...props}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /><path d="M11 8v6M8 11h6" /></svg>;
    case 'rectangle':
      return <svg {...props}><rect x="4" y="5" width="16" height="14" rx="2" /></svg>;
    case 'diamond':
      return <svg {...props}><path d="M12 3l9 9-9 9-9-9z" /></svg>;
    case 'ellipse':
      return <svg {...props}><circle cx="12" cy="12" r="8" /></svg>;
    case 'triangle':
      return <svg {...props}><path d="M12 4l9 16H3z" /></svg>;
    case 'polygon':
      return <svg {...props}><path d="M12 3l7.8 4.5v9L12 21l-7.8-4.5v-9z" /></svg>;
    case 'star':
      return <svg {...props}><path d="M12 3l2.7 5.6 6.2.9-4.5 4.3 1.1 6.2L12 17.1 6.5 20l1.1-6.2L3.1 9.5l6.2-.9z" /></svg>;
    case 'arc':
      return <svg {...props}><path d="M12 12L4 12A8 8 0 1 1 18.5 16.5Z" /></svg>;
    case 'callout':
      return <svg {...props}><path d="M4 4h16v12H9l-4 4v-4H4z" /></svg>;
    case 'custom':
      return <svg {...props}><path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" /></svg>;
    case 'arrow':
      return <svg {...props}><path d="M5 19L19 5" /><path d="M10 5h9v9" /></svg>;
    case 'connector':
      return <svg {...props}><rect x="3" y="4" width="5" height="5" rx="1" /><rect x="16" y="15" width="5" height="5" rx="1" /><path d="M8 6.5h4v11h4" /><path d="m14 15.5 2 2-2 2" /></svg>;
    case 'line':
      return <svg {...props}><path d="M5 19L19 5" /></svg>;
    case 'bezier':
      return <svg {...props}><path d="M4 18C4 9 20 15 20 6" /><circle cx="4" cy="18" r="2" /><circle cx="20" cy="6" r="2" /><line x1="4" y1="18" x2="4" y2="9" strokeDasharray="2 2" /><circle cx="4" cy="9" r="1.5" fill="currentColor" /></svg>;
    case 'pencil':
    case 'freedraw':
      return <svg {...props}><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>;
    case 'pen':
      return <svg {...props}><path d="M12 19l7-7 3 3-7 7-3-3z" /><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" /><path d="M2 2l7.5 7.5" /></svg>;
    case 'brush':
      return <svg {...props}><path d="M9.1 11.9 17.2 3.8a2.8 2.8 0 1 1 4 4l-8.1 8.1" /><path d="M7.1 14.9A3 3 0 0 0 4 18c0 1.3-2.5 1.5-2 2 1.1 1.1 2.5 2 4 2a4 4 0 0 0 4-4 3 3 0 0 0-2.9-3.1Z" /></svg>;
    case 'marker':
      return <svg {...props}><path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></svg>;
    case 'calligraphy':
      return <svg {...props}><path d="m14 4 6 6-10 10-7 1 1-7Z" /><path d="m12 6 6 6" /></svg>;
    case 'spray':
      return <svg {...props}><path d="M8 9h6v11H8z" /><path d="M9.5 6h3v3h-3z" /><circle cx="17" cy="5" r="1" fill="currentColor" /><circle cx="20" cy="7" r="1" fill="currentColor" /><circle cx="18" cy="10" r="1" fill="currentColor" /><circle cx="21" cy="4" r="0.8" fill="currentColor" /></svg>;
    case 'text':
      return <svg {...props}><path d="M4 7V4h16v3" /><path d="M12 4v16" /><path d="M9 20h6" /></svg>;
    case 'image':
      return <svg {...props}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5-6 6-2-2-5 5" /></svg>;
    case 'crop':
      return <svg {...props}><path d="M6 2v14a2 2 0 0 0 2 2h14" /><path d="M18 22V8a2 2 0 0 0-2-2H2" /></svg>;
    case 'note':
      return <svg {...props}><path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" /><path d="M15 3v6h6" /></svg>;
    case 'step':
      return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M10 9.5 12 8v8" /></svg>;
    case 'tape':
      return <svg {...props}><rect x="2" y="8" width="20" height="8" rx="1.5" /><path d="M7 8v8M12 8v8M17 8v8" /></svg>;
    case 'redact':
      return <svg {...props}><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 6v12M11 6v12M15 6v12M3 12h18" /></svg>;
    case 'frame':
      return <svg {...props}><line x1="22" y1="6" x2="2" y2="6" /><line x1="22" y1="18" x2="2" y2="18" /><line x1="6" y1="2" x2="6" y2="22" /><line x1="18" y1="2" x2="18" y2="22" /></svg>;
    case 'embeddable':
      return <svg {...props}><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>;
    case 'eraser':
      return <svg {...props}><path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21" /><path d="M22 21H7" /></svg>;
    case 'knife':
      return <svg {...props}><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.12 15.88" /><path d="M14.47 14.48 20 20" /><path d="M8.12 8.12 12 12" /></svg>;
    case 'eyedropper':
      return <svg {...props}><path d="m2 22 1-1h3l9-9" /><path d="M3 21v-3l9-9" /><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" /></svg>;
    case 'painter':
      return <svg {...props}><path d="M18.37 2.63 14 7l-1.59-1.59a2 2 0 0 0-2.82 0L8 7l9 9 1.59-1.59a2 2 0 0 0 0-2.82L17 10l4.37-4.37a2.12 2.12 0 1 0-3-3Z" /><path d="M9 8c-2 3-4 3.5-7 4l8 10c2-1 6-5 6-7" /></svg>;
    case 'bucket':
      return <svg {...props}><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z" /><path d="m5 2 5 5" /><path d="M20.5 14.5s2.5 2.7 2.5 4.2a2.5 2.5 0 0 1-5 0c0-1.5 2.5-4.2 2.5-4.2Z" /></svg>;
    case 'measure':
      return <svg {...props}><path d="M21.3 8.7 8.7 21.3c-1 1-2.5 1-3.4 0l-2.6-2.6c-1-1-1-2.5 0-3.4L15.3 2.7c1-1 2.5-1 3.4 0l2.6 2.6c1 1 1 2.5 0 3.4Z" /><path d="m7.5 10.5 2 2" /><path d="m10.5 7.5 2 2" /><path d="m13.5 4.5 2 2" /></svg>;
    case 'screenshot':
      return <svg {...props}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3M16 20h3a1 1 0 0 0 1-1v-3" /><circle cx="12" cy="12" r="3" /></svg>;
    case 'laser':
      return <svg {...props}><circle cx="12" cy="12" r="2.5" /><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8" /></svg>;
    default:
      return <svg {...props}><circle cx="12" cy="12" r="6" /></svg>;
  }
}

const COMPACT_SLOTS: Array<{ key: string; primary: ToolMeta; group: ToolMeta[] }> = [
  {
    key: 'select',
    primary: ALL_TOOL_GROUPS[0].items[0],
    group: [ALL_TOOL_GROUPS[0].items[0], ALL_TOOL_GROUPS[0].items[1]],
  },
  {
    key: 'hand',
    primary: ALL_TOOL_GROUPS[0].items[2],
    group: [ALL_TOOL_GROUPS[0].items[2], ALL_TOOL_GROUPS[0].items[3]],
  },
  {
    key: 'shapes',
    primary: ALL_TOOL_GROUPS[1].items[0],
    group: ALL_TOOL_GROUPS[1].items,
  },
  {
    key: 'connectors',
    primary: ALL_TOOL_GROUPS[2].items[0],
    group: ALL_TOOL_GROUPS[2].items,
  },
  {
    key: 'brushes',
    primary: ALL_TOOL_GROUPS[3].items[0],
    group: ALL_TOOL_GROUPS[3].items,
  },
  {
    key: 'text',
    primary: ALL_TOOL_GROUPS[4].items[0],
    group: [ALL_TOOL_GROUPS[4].items[0]],
  },
  {
    key: 'blocks',
    primary: ALL_TOOL_GROUPS[4].items[1],
    group: [
      ALL_TOOL_GROUPS[4].items[1],
      ALL_TOOL_GROUPS[4].items[2],
      ALL_TOOL_GROUPS[4].items[3],
      ALL_TOOL_GROUPS[4].items[4],
      ALL_TOOL_GROUPS[4].items[7],
      ALL_TOOL_GROUPS[4].items[8],
    ],
  },
  {
    key: 'media',
    primary: ALL_TOOL_GROUPS[4].items[5],
    group: [ALL_TOOL_GROUPS[4].items[5], ALL_TOOL_GROUPS[4].items[6]],
  },
  {
    key: 'cut',
    primary: ALL_TOOL_GROUPS[5].items[4],
    group: [ALL_TOOL_GROUPS[5].items[4], ALL_TOOL_GROUPS[5].items[3]],
  },
  {
    key: 'paint_utils',
    primary: ALL_TOOL_GROUPS[5].items[0],
    group: [
      ALL_TOOL_GROUPS[5].items[0],
      ALL_TOOL_GROUPS[5].items[1],
      ALL_TOOL_GROUPS[5].items[2],
    ],
  },
  {
    key: 'inspect_utils',
    primary: ALL_TOOL_GROUPS[5].items[5],
    group: [
      ALL_TOOL_GROUPS[5].items[5],
      ALL_TOOL_GROUPS[5].items[6],
      ALL_TOOL_GROUPS[5].items[7],
    ],
  },
];

export function FloatingToolbar({
  activeTool,
  toolLocked,
  mode,
  theme,
  onSelectTool,
  onToggleLock,
  onChangeMode,
}: FloatingToolbarProps) {
  const [openFlyout, setOpenFlyout] = useState<string | null>(null);
  const [showAllDrawer, setShowAllDrawer] = useState(false);
  const [drawerQuery, setDrawerQuery] = useState('');
  const [lastSelectedBySlot, setLastSelectedBySlot] = useState<Record<string, ToolId>>({});
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const drawerSearchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const owner = COMPACT_SLOTS.find((s) => s.group.some((g) => g.id === activeTool));
    if (owner) {
      setLastSelectedBySlot((prev) =>
        prev[owner.key] === activeTool ? prev : { ...prev, [owner.key]: activeTool },
      );
    }
  }, [activeTool]);

  useEffect(() => {
    if (!openFlyout && !showAllDrawer) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpenFlyout(null);
        setShowAllDrawer(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenFlyout(null);
        setShowAllDrawer(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openFlyout, showAllDrawer]);

  useEffect(() => {
    if (showAllDrawer) {
      setDrawerQuery('');
      setTimeout(() => drawerSearchRef.current?.focus(), 0);
    }
  }, [showAllDrawer]);

  const filteredGroups = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    if (!q) return ALL_TOOL_GROUPS;
    return ALL_TOOL_GROUPS.map((grp) => ({
      ...grp,
      items: grp.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.shortcut.toLowerCase().includes(q) ||
          (item.hint ?? '').toLowerCase().includes(q),
      ),
    })).filter((grp) => grp.items.length > 0);
  }, [drawerQuery]);

  const isDark = theme === 'dark';

  if (mode === 'zen') {
    return (
      <div
        className={`absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-xl border px-3.5 py-1.5 shadow-md backdrop-blur ${
          isDark
            ? 'border-[#3a3a45] bg-[#232329]/95 text-slate-100'
            : 'border-[#e5e7eb] bg-white/95 text-slate-800'
        }`}
      >
        <button
          type="button"
          onClick={() => onChangeMode('edit')}
          className="text-xs font-semibold text-[#6965db] hover:underline"
        >
          Wyjdź z trybu Zen
        </button>
      </div>
    );
  }

  const surfaceCls = isDark
    ? 'border-white/[0.09] bg-[#18181f]/88 text-[#e4e4ec] shadow-[0_14px_38px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)]'
    : 'border-slate-200/80 bg-white/86 text-[#18181b] shadow-[0_8px_30px_-6px_rgba(15,23,42,0.12),0_0_0_1px_rgba(15,23,42,0.04)]';

  const dividerCls = isDark ? 'bg-white/[0.08]' : 'bg-slate-200/80';

  return (
    <div
      ref={wrapperRef}
      className="absolute top-14 left-1/2 z-40 flex max-w-[96vw] -translate-x-1/2 flex-col items-center gap-2 2xl:top-3"
    >
      <div
        role="toolbar"
        aria-label="Narzędzia ExcaliCanvas"
        className={`relative flex flex-wrap items-center justify-center gap-0.5 rounded-2xl border px-1.5 py-1 backdrop-blur-xl ${surfaceCls}`}
      >
        {/* Tool Lock */}
        <button
          type="button"
          onClick={onToggleLock}
          title="Blokada narzędzia (Tool Lock)"
          aria-pressed={toolLocked}
          className={[
            'flex h-8 w-8 items-center justify-center rounded-lg transition-colors',
            toolLocked
              ? 'bg-[#6965db] text-white'
              : isDark
                ? 'text-slate-400 hover:bg-[#2e2e36]'
                : 'text-slate-500 hover:bg-[#f1f0ff]',
          ].join(' ')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d={toolLocked ? 'M7 11V7a5 5 0 0 1 10 0v4' : 'M7 11V7a5 5 0 0 1 9.9-1'} />
          </svg>
        </button>

        {mode === 'edit' &&
          COMPACT_SLOTS.map((slot) => {
            const rememberedId = lastSelectedBySlot[slot.key];
            const activeItem =
              slot.group.find((g) => g.id === activeTool) ??
              slot.group.find((g) => g.id === rememberedId) ??
              slot.primary;
            const isSlotActive = slot.group.some((g) => g.id === activeTool);
            const hasMore = slot.group.length > 1;
            const flyoutOpen = openFlyout === slot.key;

            return (
              <div key={slot.key} className="relative flex items-center">
                <div className={`mx-0.5 h-5 w-px ${dividerCls}`} />
                <button
                  type="button"
                  title={`${activeItem.label} (${activeItem.shortcut})${hasMore ? ' — kliknij ponownie lub strzałkę, aby rozwinąć grupę' : ''}`}
                  aria-label={activeItem.label}
                  aria-pressed={isSlotActive}
                  onClick={() => {
                    onSelectTool(activeItem.id);
                    if (hasMore && isSlotActive) {
                      setOpenFlyout(flyoutOpen ? null : slot.key);
                    } else {
                      setOpenFlyout(null);
                    }
                  }}
                  className={[
                    'relative flex h-8 items-center justify-center rounded-xl transition-all duration-150 active:scale-95',
                    hasMore ? 'w-10 pr-2' : 'w-8',
                    isSlotActive
                      ? isDark
                        ? 'bg-[#6965db] text-white shadow-[0_2px_10px_rgba(105,101,219,0.42)]'
                        : 'bg-[#6965db] text-white shadow-[0_2px_8px_rgba(105,101,219,0.34)]'
                      : isDark
                        ? 'text-[#d4d4dc] hover:bg-white/[0.08]'
                        : 'text-[#27272a] hover:bg-slate-900/[0.05]',
                  ].join(' ')}
                >
                  <ToolGlyph id={activeItem.id} />
                  {hasMore && (
                    <span
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenFlyout(flyoutOpen ? null : slot.key);
                      }}
                      title="Więcej narzędzi w tej grupie"
                      className="absolute right-0.5 bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded opacity-70 hover:bg-black/10 hover:opacity-100"
                    >
                      <svg width="8" height="8" viewBox="0 0 12 12" fill="currentColor">
                        <path d="M3 4l3 4 3-4z" />
                      </svg>
                    </span>
                  )}
                </button>

                {hasMore && flyoutOpen && (
                  <div
                    className={`animate-studio-pop absolute top-11 left-0 z-50 min-w-[216px] rounded-2xl border p-1.5 backdrop-blur-xl ${surfaceCls}`}
                  >
                    {slot.group.map((sub) => {
                      const subActive = activeTool === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            onSelectTool(sub.id);
                            setOpenFlyout(null);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                            subActive
                              ? isDark
                                ? 'bg-[#403e6a] text-[#e0dfff]'
                                : 'bg-[#e0dfff] text-[#4338ca]'
                              : isDark
                                ? 'hover:bg-[#2e2e36]'
                                : 'hover:bg-[#f4f4f7]'
                          }`}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <ToolGlyph id={sub.id} />
                            {sub.label}
                          </span>
                          <kbd className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] opacity-75">
                            {sub.shortcut}
                          </kbd>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

        {mode === 'edit' && (
          <>
            <div className={`mx-1 h-5 w-px ${dividerCls}`} />
            <button
              type="button"
              onClick={() => {
                setShowAllDrawer((v) => !v);
                setOpenFlyout(null);
              }}
              aria-pressed={showAllDrawer}
              title={`Pokaż wszystkie narzędzia (${TOTAL_TOOL_COUNT})`}
              className={[
                'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors',
                showAllDrawer
                  ? isDark
                    ? 'bg-[#403e6a] text-[#e0dfff]'
                    : 'bg-[#e0dfff] text-[#4338ca]'
                  : isDark
                    ? 'text-slate-300 hover:bg-[#2e2e36]'
                    : 'text-slate-600 hover:bg-[#f4f4f7]',
              ].join(' ')}
            >
              <span>Więcej</span>
              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] leading-none">
                {TOTAL_TOOL_COUNT}
              </span>
            </button>
          </>
        )}

        <div className={`mx-1 h-5 w-px ${dividerCls}`} />

        {/* Compact mode pills */}
        <div className={`flex items-center rounded-lg p-0.5 ${isDark ? 'bg-[#18181d]' : 'bg-[#f4f4f7]'}`}>
          {(['edit', 'view', 'zen'] as EditorMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMode(m)}
              className={[
                'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                mode === m
                  ? isDark
                    ? 'bg-[#403e6a] text-[#e0dfff]'
                    : 'bg-white text-[#4338ca] shadow-sm'
                  : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 hover:text-slate-900',
              ].join(' ')}
            >
              {m === 'edit' ? 'Edycja' : m === 'view' ? 'Podgląd' : 'Zen'}
            </button>
          ))}
        </div>
      </div>

      {/* Expandable Full Tool Palette Drawer */}
      {mode === 'edit' && showAllDrawer && (
        <div
          className={`animate-studio-pop w-[920px] max-w-[95vw] rounded-2xl border p-4 shadow-2xl backdrop-blur-xl ${surfaceCls}`}
        >
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-400/20 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-tight">Wszystkie narzędzia</span>
              <span className="rounded-full bg-[#6965db]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6965db]">
                {TOTAL_TOOL_COUNT}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={drawerSearchRef}
                type="text"
                value={drawerQuery}
                onChange={(e) => setDrawerQuery(e.target.value)}
                placeholder="Filtruj narzędzia lub skrót..."
                className={`w-56 rounded-lg border px-2.5 py-1 text-xs outline-none focus:border-[#6965db] ${
                  isDark
                    ? 'border-[#363640] bg-[#18181d] text-slate-100 placeholder:text-slate-500'
                    : 'border-slate-200 bg-slate-50 text-slate-800 placeholder:text-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowAllDrawer(false)}
                aria-label="Zamknij panel narzędzi"
                className="rounded-lg px-2 py-1 text-xs opacity-60 hover:bg-slate-500/10 hover:opacity-100"
              >
                ✕
              </button>
            </div>
          </div>

          {filteredGroups.length === 0 ? (
            <p className="py-6 text-center text-xs opacity-60">
              Brak narzędzi pasujących do „{drawerQuery}”.
            </p>
          ) : (
            <div className="grid max-h-[65vh] grid-cols-1 gap-x-5 gap-y-4 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGroups.map((grp) => (
                <div key={grp.title} className="space-y-1.5">
                  <p className="px-1 text-[10px] font-bold uppercase tracking-wider opacity-55">
                    {grp.title}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {grp.items.map((item) => {
                      const active = activeTool === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={item.hint ? `${item.label} — ${item.hint}` : `${item.label} (${item.shortcut})`}
                          onClick={() => {
                            onSelectTool(item.id);
                            setShowAllDrawer(false);
                          }}
                          className={`group flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-all ${
                            active
                              ? isDark
                                ? 'bg-[#403e6a] text-[#e0dfff] ring-1 ring-[#6965db] shadow-sm'
                                : 'bg-[#e0dfff] text-[#4338ca] ring-1 ring-[#a5a1f5] shadow-sm'
                              : isDark
                                ? 'bg-[#2a2a32]/50 hover:bg-[#32323c]'
                                : 'bg-slate-50/70 hover:bg-[#f1f0ff]/80'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2 font-medium">
                            <span className="shrink-0 opacity-85 group-hover:opacity-100">
                              <ToolGlyph id={item.id} />
                            </span>
                            <span className="whitespace-nowrap">{item.label}</span>
                          </span>
                          <kbd
                            className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                              active
                                ? 'bg-[#6965db]/20 font-semibold'
                                : isDark
                                  ? 'bg-slate-800 text-slate-400'
                                  : 'bg-white text-slate-500 ring-1 ring-slate-200/80'
                            }`}
                          >
                            {item.shortcut}
                          </kbd>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
