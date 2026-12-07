import { useState } from 'react';

type ShowcaseTab = 'arch' | 'code' | 'notes';

const STUDIO_PILLARS = [
  {
    badge: '🎨',
    title: 'Figma 1:1 + 42 Narzędzia',
    desc: 'Auto-Layout, komponenty, krzywe Béziera, pędzle i live Code Edit HTML+CSS.',
  },
  {
    badge: '🧠',
    title: 'AI Pipeline + Groq / Ollama',
    desc: '16-etapowe generowanie diagramów, vision check i lokalny ratunek Ollamą.',
  },
  {
    badge: '🔒',
    title: 'E2EE + WAL + SQLite',
    desc: 'Natychmiastowy zapis WAL w przeglądarce, chmura SQLite i eksport PNG/SVG.',
  },
];

const INSPECTOR_NODES = {
  ui: {
    label: 'Ekran Studio',
    tag: 'HTML+CSS · Figma Auto-Layout',
    detail: '42 narzędzia rysowania, siatka izometryczna, komponenty Smart i podgląd na żywo.',
  },
  gateway: {
    label: 'API Gateway & AI',
    tag: 'Puter / Groq BYOK / Ollama',
    detail: '16-etapowy agent AI w izolowanym Staging Canvas z atomowym zapisem Undo/Redo.',
  },
  critic: {
    label: 'Vision Critic',
    tag: 'Stage 09–12 · 0 kolizji',
    detail: 'Autonomiczna inspekcja nakładania etykiet, kontrastu i automatyczna naprawa tras.',
  },
  db: {
    label: 'Baza danych & WAL',
    tag: 'SQLite + IndexedDB WAL',
    detail: 'Każda zmiana zabezpieczona dziennikiem WAL oraz synchronizacją chmurową.',
  },
} as const;

type NodeKey = keyof typeof INSPECTOR_NODES;

export function AuthShowcase() {
  const [tab, setTab] = useState<ShowcaseTab>('arch');
  const [selectedNode, setSelectedNode] = useState<NodeKey>('gateway');
  const [checkedTasks, setCheckedTasks] = useState<Record<string, boolean>>({
    t1: true,
    t2: false,
    t3: true,
  });

  const activeInfo = INSPECTOR_NODES[selectedNode];

  return (
    <section className="hidden space-y-6 lg:block">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-1.5 text-xs font-semibold text-indigo-300 shadow-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          AI-Native Visual Studio · Infinite Canvas
        </div>
        <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-slate-300">
          555+ bloków · 100+ szablonów
        </span>
      </div>

      <div className="space-y-3">
        <div className="flex items-baseline gap-3">
          <h2
            className="bg-gradient-to-r from-white via-indigo-200 to-violet-300 bg-clip-text text-6xl font-bold tracking-tight text-transparent"
            style={{ fontFamily: '"Caveat", cursive' }}
          >
            ExcaliCanvas
          </h2>
          <span className="rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-widest text-indigo-300">
            Studio 2.0
          </span>
        </div>
        <p className="max-w-lg text-base leading-relaxed text-slate-300/90">
          Projektuj architektury systemów, makiety interfejsów od zera w HTML+CSS oraz bogate tablice notatek na nieskończonym płótnie z autonomicznym AI.
        </p>
      </div>

      {/* Interactive Studio Window Preview */}
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0e101a]/90 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] bg-white/[0.02] px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          </div>

          <div
            role="tablist"
            aria-label="Podgląd możliwości Studio"
            className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#080910]/80 p-0.5 text-[10px]"
          >
            {(
              [
                { id: 'arch', label: 'Architektura AI' },
                { id: 'code', label: 'Code Edit' },
                { id: 'notes', label: 'Kanban & Notatki' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={[
                  'rounded-md px-2.5 py-1 font-semibold transition-all',
                  tab === item.id
                    ? 'bg-[#6965db] text-white shadow'
                    : 'text-slate-400 hover:text-slate-200',
                ].join(' ')}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            60 FPS Canvas
          </span>
        </div>

        <div
          className="p-4"
          style={{
            backgroundImage: 'radial-gradient(rgba(148,163,184,0.12) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          {tab === 'arch' && (
            <div className="space-y-3">
              <svg viewBox="0 0 500 170" className="w-full" fill="none">
                <rect
                  x="10"
                  y="12"
                  width="142"
                  height="146"
                  rx="12"
                  fill="rgba(99,102,241,0.06)"
                  stroke="#6366f1"
                  strokeOpacity="0.45"
                  strokeDasharray="5 4"
                />
                <text x="20" y="27" fill="#a5b4fc" fontSize="9.5" fontWeight="700">
                  FRONTEND &amp; UI
                </text>
                <rect
                  x="174"
                  y="12"
                  width="154"
                  height="146"
                  rx="12"
                  fill="rgba(16,185,129,0.05)"
                  stroke="#10b981"
                  strokeOpacity="0.45"
                  strokeDasharray="5 4"
                />
                <text x="184" y="27" fill="#6ee7b7" fontSize="9.5" fontWeight="700">
                  USŁUGI &amp; AI
                </text>
                <rect
                  x="350"
                  y="12"
                  width="140"
                  height="146"
                  rx="12"
                  fill="rgba(59,130,246,0.06)"
                  stroke="#3b82f6"
                  strokeOpacity="0.45"
                  strokeDasharray="5 4"
                />
                <text x="360" y="27" fill="#93c5fd" fontSize="9.5" fontWeight="700">
                  DANE &amp; WAL
                </text>

                {/* Interactive UI Node */}
                <g
                  className="cursor-pointer"
                  onClick={() => setSelectedNode('ui')}
                >
                  <rect
                    x="22"
                    y="40"
                    width="118"
                    height="98"
                    rx="9"
                    fill="#131626"
                    stroke={selectedNode === 'ui' ? '#c7d2fe' : '#818cf8'}
                    strokeWidth={selectedNode === 'ui' ? 2.2 : 1.4}
                  />
                  <circle cx="33" cy="50" r="2.2" fill="#f43f5e" />
                  <circle cx="41" cy="50" r="2.2" fill="#f59e0b" />
                  <circle cx="49" cy="50" r="2.2" fill="#22c55e" />
                  <text x="30" y="72" fill="#f8fafc" fontSize="11" fontWeight="700">
                    Ekran Studio
                  </text>
                  <rect x="30" y="81" width="100" height="20" rx="5" fill="#1e2238" stroke="#334155" />
                  <text x="36" y="94" fill="#94a3b8" fontSize="8.5">
                    Code Edit · HTML+CSS
                  </text>
                  <rect x="30" y="108" width="100" height="18" rx="5" fill="#4f46e5" />
                  <text x="80" y="120" textAnchor="middle" fill="#ffffff" fontSize="8.5" fontWeight="700">
                    Generuj przez AI
                  </text>
                </g>

                <path d="M142 88 H184" stroke="#94a3b8" strokeWidth="1.5" />
                <path d="M179 84 L185 88 L179 92" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />

                {/* Interactive Gateway Node */}
                <g
                  className="cursor-pointer"
                  onClick={() => setSelectedNode('gateway')}
                >
                  <rect
                    x="187"
                    y="40"
                    width="128"
                    height="46"
                    rx="8"
                    fill="#111a24"
                    stroke={selectedNode === 'gateway' ? '#a7f3d0' : '#34d399'}
                    strokeWidth={selectedNode === 'gateway' ? 2.2 : 1.4}
                  />
                  <text x="197" y="58" fill="#ecfdf5" fontSize="10.5" fontWeight="700">
                    API Gateway
                  </text>
                  <text x="197" y="72" fill="#6ee7b7" fontSize="8.5">
                    Groq / Puter / Ollama
                  </text>
                </g>

                {/* Interactive Critic Node */}
                <g
                  className="cursor-pointer"
                  onClick={() => setSelectedNode('critic')}
                >
                  <rect
                    x="187"
                    y="98"
                    width="128"
                    height="44"
                    rx="8"
                    fill="#16142b"
                    stroke={selectedNode === 'critic' ? '#ddd6fe' : '#a78bfa'}
                    strokeWidth={selectedNode === 'critic' ? 2.2 : 1.4}
                  />
                  <text x="197" y="116" fill="#f5f3ff" fontSize="10.5" fontWeight="700">
                    Vision Critic
                  </text>
                  <text x="197" y="130" fill="#c4b5fd" fontSize="8.5">
                    0 kolizji · Auto-układ
                  </text>
                </g>

                <path d="M317 63 H360" stroke="#94a3b8" strokeWidth="1.5" />
                <path d="M355 59 L361 63 L355 67" stroke="#94a3b8" strokeWidth="1.5" strokeLinecap="round" />

                <rect x="362" y="38" width="116" height="54" rx="8" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.2" />
                <rect x="362" y="38" width="116" height="4" rx="2" fill="#ca8a04" />
                <text x="370" y="57" fill="#713f12" fontSize="8" fontWeight="800">
                  ✅ ZADANIE P0
                </text>
                <text x="370" y="71" fill="#1e293b" fontSize="9.5" fontWeight="700">
                  Checklista MVP
                </text>
                <text x="370" y="84" fill="#475569" fontSize="8">
                  ☑ Gotowe w 1 krok
                </text>

                {/* Interactive DB Node */}
                <g
                  className="cursor-pointer"
                  onClick={() => setSelectedNode('db')}
                >
                  <rect
                    x="362"
                    y="102"
                    width="116"
                    height="40"
                    rx="8"
                    fill="#0f1b2e"
                    stroke={selectedNode === 'db' ? '#bfdbfe' : '#60a5fa'}
                    strokeWidth={selectedNode === 'db' ? 2.2 : 1.4}
                  />
                  <text x="372" y="120" fill="#eff6ff" fontSize="10" fontWeight="700">
                    Baza danych
                  </text>
                  <text x="372" y="133" fill="#93c5fd" fontSize="8.5">
                    SQLite + WAL Sync
                  </text>
                </g>
              </svg>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#080910]/85 px-3.5 py-2 text-[11px]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{activeInfo.label}</span>
                    <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[9.5px] text-indigo-300">
                      {activeInfo.tag}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-slate-400">{activeInfo.detail}</p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-500">Kliknij blok ↑</span>
              </div>
            </div>
          )}

          {tab === 'code' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-[#080910]/95 p-3 font-mono text-[10.5px] leading-relaxed text-slate-300">
                <div className="mb-1.5 flex items-center justify-between text-[9.5px] text-slate-500">
                  <span>widget.tsx / html+css</span>
                  <span className="text-emerald-400">DOMPurify Safe</span>
                </div>
                <pre className="overflow-x-auto text-[10px] text-indigo-200">{`<div class="kpi-card">
  <span class="badge">LIVE</span>
  <h3>Wzrost MRR</h3>
  <strong>+42.8%</strong>
</div>`}</pre>
              </div>
              <div className="flex flex-col justify-between rounded-xl border border-indigo-400/35 bg-gradient-to-br from-[#141830] to-[#0d101f] p-3.5 shadow-lg">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9.5px] font-bold text-emerald-300">
                    ● LIVE PREVIEW
                  </span>
                  <span className="text-[10px] text-slate-400">SVG ForeignObject</span>
                </div>
                <div className="my-2">
                  <div className="text-[11px] font-medium text-slate-400">Wzrost MRR (Q4)</div>
                  <div className="text-2xl font-bold tracking-tight text-white">+42.8%</div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400" />
                </div>
              </div>
            </div>
          )}

          {tab === 'notes' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-amber-500/40 bg-[#fef08a] p-3 text-slate-900 shadow">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900">
                  📌 Checklista Sprintu
                </div>
                <div className="mt-2 space-y-1.5 text-xs font-medium">
                  {[
                    { id: 't1', label: 'Walidacja architektury AI' },
                    { id: 't2', label: 'Eksport PNG 2x + SVG' },
                    { id: 't3', label: 'Szyfrowanie pokoju E2EE' },
                  ].map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() =>
                        setCheckedTasks((prev) => ({
                          ...prev,
                          [task.id]: !prev[task.id],
                        }))
                      }
                      className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left transition hover:bg-amber-300/40"
                    >
                      <span>{checkedTasks[task.id] ? '☑' : '☐'}</span>
                      <span className={checkedTasks[task.id] ? 'line-through opacity-65' : ''}>
                        {task.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col justify-between rounded-xl border border-sky-400/40 bg-[#dbeafe] p-3 text-slate-900 shadow">
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-900">
                    💡 Wniosek Produktowy
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-800">
                    Kliknij zadania obok, aby przetestować notatkę. W Studio masz pełne tagi, kolory i auto-układ Kanban.
                  </p>
                </div>
                <div className="mt-2 flex gap-1.5 text-[10px] font-bold text-sky-800">
                  <span className="rounded bg-sky-300/60 px-1.5 py-0.5">#ux</span>
                  <span className="rounded bg-sky-300/60 px-1.5 py-0.5">#kanban</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {STUDIO_PILLARS.map((item) => (
          <div
            key={item.title}
            className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 backdrop-blur transition-colors hover:border-indigo-400/35 hover:bg-white/[0.04]"
          >
            <div className="mb-1.5 text-base">{item.badge}</div>
            <p className="text-xs font-bold text-white">{item.title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{item.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
