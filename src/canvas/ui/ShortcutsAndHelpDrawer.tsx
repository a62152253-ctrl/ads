import { useMemo, useState } from 'react';
import type { ThemeMode } from '../core/types';

interface ShortcutsAndHelpDrawerProps {
  open: boolean;
  theme: ThemeMode;
  onClose: () => void;
}

interface ShortcutItem {
  category: string;
  keys: string;
  description: string;
}

const SHORTCUT_ITEMS: ShortcutItem[] = [
  { category: 'Narzędzia', keys: 'V / 1', description: 'Narzędzie Zaznaczania (Select)' },
  { category: 'Narzędzia', keys: 'H', description: 'Rączka do przesuwania płótna (Pan)' },
  { category: 'Narzędzia', keys: 'R / D / O', description: 'Prostokąt / Romb / Elipsa' },
  { category: 'Narzędzia', keys: 'A / L', description: 'Strzałka (Arrow) / Linia (Line)' },
  { category: 'Narzędzia', keys: 'P / T / N', description: 'Pióro / Tekst / Karteczka (Sticky Note)' },
  { category: 'Narzędzia', keys: 'F / E / K', description: 'Ramka (Frame) / Gumka / Nóż (Split)' },
  { category: 'Mindmap & AI', keys: 'Tab', description: 'Dodaj połączoną podgałąź Mindmapy od zaznaczonego węzła' },
  { category: 'Mindmap & AI', keys: 'Shift + Tab', description: 'Dodaj równorzędną gałąź Mindmapy' },
  { category: 'Mindmap & AI', keys: 'Ctrl + K', description: 'Paleta poleceń (Command Palette)' },
  { category: 'Edycja', keys: 'Ctrl + Z / Ctrl + Y', description: 'Cofnij / Ponów (Atomowy Undo dla AI Staging)' },
  { category: 'Edycja', keys: 'Ctrl + D', description: 'Duplikuj zaznaczenie (Step & Repeat)' },
  { category: 'Edycja', keys: 'Ctrl + G / Shift+G', description: 'Grupuj / Rozgrupuj zaznaczone elementy' },
  { category: 'Edycja', keys: 'Shift + Drag', description: 'Zachowaj proporcje 1:1 / Kąt 15° przy rysowaniu' },
  { category: 'Widok', keys: 'Ctrl + 0 / Shift+1', description: 'Reset Zoomu 100% / Dopasuj widok do zawartości' },
  { category: 'Widok', keys: 'Delete / Backspace', description: 'Usuń zaznaczone elementy i wyczyść powiązania' },
];

export function ShortcutsAndHelpDrawer({
  open,
  theme,
  onClose,
}: ShortcutsAndHelpDrawerProps) {
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return SHORTCUT_ITEMS;
    return SHORTCUT_ITEMS.filter(
      (s) =>
        s.category.toLowerCase().includes(q) ||
        s.keys.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    );
  }, [filter]);

  if (!open) return null;

  const isDark = theme === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[82vh] w-full max-w-xl flex-col rounded-2xl border p-5 shadow-2xl ${
          isDark
            ? 'border-slate-700 bg-slate-900 text-slate-100'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="mb-3 flex items-center justify-between border-b border-slate-400/20 pb-2.5">
          <div>
            <h2 className="text-base font-bold">Skróty Klawiszowe & Gestury</h2>
            <p className="text-xs opacity-65">Szybka praca na tablicy i z 16-etapowym Agentem AI</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm opacity-70 hover:bg-slate-500/15 hover:opacity-100"
          >
            ✕
          </button>
        </div>

        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filtruj skróty np. Mindmap, Undo, Ramka..."
          className="mb-3 w-full rounded-xl border border-slate-400/35 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-[#6965db]"
        />

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs">
          {filtered.map((item, idx) => (
            <div
              key={`${item.keys}_${idx}`}
              className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 ${
                isDark ? 'border-slate-800 bg-slate-800/50' : 'border-slate-100 bg-slate-50'
              }`}
            >
              <div className="min-w-0">
                <span className="mr-2 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-bold text-indigo-400">
                  {item.category}
                </span>
                <span className="font-medium">{item.description}</span>
              </div>
              <kbd
                className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
