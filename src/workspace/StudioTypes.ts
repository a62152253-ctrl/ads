export type StudioModeId =
  | 'draw'
  | 'design'
  | 'code'
  | 'graph'
  | 'simulate'
  | 'workflow'
  | 'history'
  | 'ai'
  | 'plugins';

export interface StudioModeMeta {
  id: StudioModeId;
  label: string;
  icon: string;
  hint: string;
}

export const STUDIO_MODES: StudioModeMeta[] = [
  { id: 'draw', label: 'Draw', icon: '✏️', hint: 'Klasyczna tablica i szkicowanie' },
  { id: 'design', label: 'Design', icon: '🎨', hint: 'Figma Auto-Layout, Constraints i Tokeny' },
  { id: 'code', label: 'Code', icon: '💻', hint: 'Dwukierunkowy edytor React/HTML/CSS AST' },
  { id: 'graph', label: 'Graph', icon: '🕸️', hint: 'Graf semantyczny i Impact Analysis' },
  { id: 'simulate', label: 'Simulate', icon: '▶️', hint: '10 silników symulacji z Time-Travel' },
  { id: 'workflow', label: 'Workflow', icon: '⚡', hint: 'Wizualna automatyzacja i bramki AI' },
  { id: 'history', label: 'History', icon: '🌿', hint: 'Git-like gałęzie, 3-way merge i diff' },
  { id: 'ai', label: 'AI', icon: '🤖', hint: 'Copilot, Pamięć Semantyczna i Benchmark' },
  { id: 'plugins', label: 'Plugins', icon: '🧩', hint: 'Bezpieczny Sandbox SDK i Marketplace' },
];
