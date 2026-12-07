import { useEffect, useState, type KeyboardEvent } from 'react';
import { formatPuterError, runPuterAiChatDetailed } from '../ai/puterAiClient';
import type { BaseElement, ThemeMode } from '../core/types';
import {
  buildStandaloneWidgetDocument,
  formatCssSimple,
  FRONTEND_CSS_PRESETS,
  FRONTEND_HTML_WIDGETS,
  generateElementFrontendCode,
  getFrontendCodePayload,
  validateWidgetAccessibility,
  type FrontendCodePayload,
} from '../smart/codeBridge';
import { evaluateSmartBlock, registerCustomCodeBlock } from '../smart/coreRegistry';
import { getCustomComponentArchetypesList } from '../ai/customComponentStudio';

interface CodeEditorDrawerProps {
  open: boolean;
  element: BaseElement | null;
  theme: ThemeMode;
  onClose: () => void;
  onUpdateCode: (id: string, patch: Partial<FrontendCodePayload>) => void;
  onResizeElement?: (id: string, width: number, height: number) => void;
}

type CodeViewMode = 'split' | 'html' | 'css' | 'preview';

export function CodeEditorDrawer({
  open,
  element,
  theme,
  onClose,
  onUpdateCode,
  onResizeElement,
}: CodeEditorDrawerProps) {
  const [viewMode, setViewMode] = useState<CodeViewMode>('split');
  const [htmlDraft, setHtmlDraft] = useState('');
  const [cssDraft, setCssDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedToCatalog, setSavedToCatalog] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !element) return;
    const generated = generateElementFrontendCode(element);
    setHtmlDraft(generated.html);
    setCssDraft(generated.css);
  }, [open, element?.id]);

  if (!open || !element) return null;

  const isDark = theme === 'dark';
  const payload = getFrontendCodePayload(element);
  const isLiveHtml = Boolean(payload?.enabled);
  const smartEval = evaluateSmartBlock(element);
  const title = smartEval?.manifest.title ?? (element.text || element.type);

  const commitLive = (nextHtml: string, nextCss: string) => {
    setHtmlDraft(nextHtml);
    setCssDraft(nextCss);
    onUpdateCode(element.id, {
      enabled: true,
      html: nextHtml,
      css: nextCss,
    });
  };

  const handleRegenerateFromBlock = () => {
    const fresh = generateElementFrontendCode({
      ...element,
      customData: {
        ...(element.customData ?? {}),
        frontendCode: undefined,
      },
    });
    commitLive(fresh.html, fresh.css);
  };

  const handleResetToCanvas = () => {
    onUpdateCode(element.id, {
      enabled: false,
      html: htmlDraft,
      css: cssDraft,
    });
  };

  const handleCopyBundle = async () => {
    try {
      await navigator.clipboard.writeText(`<style>\n${cssDraft}\n</style>\n${htmlDraft}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const handleDownloadHtml = () => {
    const doc = buildStandaloneWidgetDocument(title, htmlDraft, cssDraft);
    const blob = new Blob([doc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/gi, '-') || 'widget'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAiRedesign = async () => {
    const prompt = aiPrompt.trim() || 'Ulepsz ten komponent HTML+CSS w nowoczesnym stylu SaaS';
    setAiError(null);
    setAiLoading(true);
    try {
      const { text } = await runPuterAiChatDetailed(
        [
          {
            role: 'system',
            content:
              'Jesteś projektantem UI Frontend HTML+CSS. Zwróć WYŁĄCZNY blok JSON w formacie {"html":"...","css":"..."} bez skryptów JS i bez zewnętrznych plików. Szerokość i wysokość 100%.',
          },
          {
            role: 'user',
            content: `Element "${title}" (${Math.round(element.width)}x${Math.round(element.height)}px).\nObecny HTML:\n${htmlDraft}\n\nObecny CSS:\n${cssDraft}\n\nPolecenie użytkownika: ${prompt}`,
          },
        ],
        'auto',
      );
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const parsed = JSON.parse(fenced ? fenced[1].trim() : text.trim()) as {
        html?: string;
        css?: string;
      };
      if (parsed.html || parsed.css) {
        commitLive(parsed.html ?? htmlDraft, parsed.css ?? cssDraft);
        setAiPrompt('');
      } else {
        setAiError('AI nie zwróciło pól html/css.');
      }
    } catch (err) {
      setAiError(formatPuterError(err));
    } finally {
      setAiLoading(false);
    }
  };

  const handleTextareaKeyDown = (
    e: KeyboardEvent<HTMLTextAreaElement>,
    kind: 'html' | 'css',
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const val = target.value;
      const next = val.slice(0, start) + '  ' + val.slice(end);
      if (kind === 'html') commitLive(next, cssDraft);
      else commitLive(htmlDraft, next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const editorCls = isDark
    ? 'w-full flex-1 resize-none rounded-xl border border-slate-700 bg-[#11131a] p-2.5 font-mono text-[11px] leading-relaxed text-slate-100 outline-none focus:border-[#6965db]'
    : 'w-full flex-1 resize-none rounded-xl border border-slate-300 bg-slate-950 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100 outline-none focus:border-[#6965db]';

  return (
    <aside
      className={`absolute top-16 right-3 z-30 flex h-[calc(100vh-6.2rem)] w-[430px] max-w-[94vw] flex-col rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${
        isDark
          ? 'border-[#363640] bg-[#1b1b22]/96 text-slate-100'
          : 'border-slate-200 bg-white/96 text-slate-800'
      }`}
    >
      {/* Header */}
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="rounded-md bg-[#6965db]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#6965db]">
              {'</> HTML + CSS'}
            </span>
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                isLiveHtml
                  ? 'bg-emerald-500/15 text-emerald-600'
                  : 'bg-slate-500/15 opacity-70'
              }`}
            >
              {isLiveHtml ? 'Live DOM ✓' : 'Wygenerowany kod'}
            </span>
          </div>
          <h2 className="mt-1 truncate text-sm font-bold">{title}</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Zamknij edytor kodu (Esc)"
          className="rounded-lg px-2 py-1 text-xs opacity-65 hover:bg-slate-500/15 hover:opacity-100"
        >
          ✕
        </button>
      </div>

      {/* Controls row */}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <div
          className={`flex rounded-lg p-0.5 text-[11px] font-semibold ${
            isDark ? 'bg-[#121217]' : 'bg-slate-100'
          }`}
        >
          {(['split', 'html', 'css', 'preview'] as CodeViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`rounded-md px-2 py-1 uppercase transition-colors ${
                viewMode === m
                  ? 'bg-[#6965db] text-white'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleRegenerateFromBlock}
          className="rounded-lg border border-slate-400/40 px-2 py-1 text-[11px] font-medium hover:bg-slate-500/10"
          title="Wygeneruj kod na nowo na podstawie aktualnych opcji bloku"
        >
          ↻ Z bloku
        </button>

        {isLiveHtml && (
          <button
            type="button"
            onClick={handleResetToCanvas}
            className="rounded-lg border border-amber-400/50 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-600 hover:bg-amber-500/20"
            title="Przywróć rysowanie wektorowe Canvas zamiast własnego HTML/CSS"
          >
            Canvas
          </button>
        )}

        <button
          type="button"
          onClick={() => commitLive(htmlDraft, formatCssSimple(cssDraft))}
          className="rounded-lg border border-slate-400/40 px-2 py-1 text-[11px] font-medium hover:bg-slate-500/10"
          title="Sformatuj wcięcia CSS"
        >
          Formatuj CSS
        </button>

        <button
          type="button"
          onClick={handleDownloadHtml}
          className="rounded-lg border border-slate-400/40 px-2 py-1 text-[11px] font-medium hover:bg-slate-500/10"
          title="Pobierz gotowy samodzielny plik .html"
        >
          .html
        </button>

        <button
          type="button"
          onClick={() => {
            commitLive(htmlDraft, cssDraft);
            registerCustomCodeBlock({
              title: title || 'Custom Element',
              width: element.width,
              height: element.height,
              html: htmlDraft,
              css: cssDraft,
            });
            setSavedToCatalog(true);
            setTimeout(() => setSavedToCatalog(false), 1800);
          }}
          className="rounded-lg border border-indigo-400/40 bg-indigo-500/10 px-2 py-1 text-[11px] font-semibold text-[#6965db] hover:bg-indigo-500/20"
          title="Zapisz ten komponent HTML+CSS jako nowy blok wielokrotnego użytku w katalogu"
        >
          {savedToCatalog ? '✓ W Katalogu' : '⭐ Do Katalogu'}
        </button>

        <button
          type="button"
          onClick={() => void handleCopyBundle()}
          className="ml-auto rounded-lg bg-[#6965db] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5753d0]"
        >
          {copied ? '✓ Skopiowano' : 'Kopiuj kod'}
        </button>
      </div>

      {/* 1-click ready HTML+CSS Component Widgets */}
      <div className="mb-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        <span className="shrink-0 text-[10px] font-semibold opacity-60">Widżety:</span>
        {FRONTEND_HTML_WIDGETS.map((w) => (
          <button
            key={w.id}
            type="button"
            onClick={() => {
              commitLive(w.html, w.css);
              if (w.recommendedSize && onResizeElement) {
                onResizeElement(element.id, w.recommendedSize.width, w.recommendedSize.height);
              }
            }}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              isDark
                ? 'bg-indigo-950/70 text-indigo-200 hover:bg-[#6965db] hover:text-white'
                : 'bg-indigo-50 text-indigo-700 hover:bg-[#6965db] hover:text-white'
            }`}
          >
            {w.label ?? w.name ?? w.id}
          </button>
        ))}
      </div>

      {/* 1-click Custom Studio Archetypes (od zera w HTML+CSS) */}
      <div className="mb-1.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        <span className="shrink-0 text-[10px] font-semibold opacity-60">Studio AI:</span>
        {getCustomComponentArchetypesList(theme).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              commitLive(item.spec.html, item.spec.css);
              if (onResizeElement) {
                onResizeElement(element.id, item.spec.size.width, item.spec.size.height);
              }
            }}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              isDark
                ? 'bg-emerald-950/60 text-emerald-200 hover:bg-emerald-600 hover:text-white'
                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white'
            }`}
          >
            ✨ {item.label}
          </button>
        ))}
      </div>

      {/* 1-click CSS theme snippets */}
      <div className="mb-2.5 flex items-center gap-1 overflow-x-auto pb-0.5">
        <span className="shrink-0 text-[10px] font-semibold opacity-60">CSS:</span>
        {FRONTEND_CSS_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => commitLive(htmlDraft, `${cssDraft.trimEnd()}\n${preset.snippet}`)}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              isDark
                ? 'bg-slate-800 text-slate-200 hover:bg-[#6965db] hover:text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-[#6965db] hover:text-white'
            }`}
          >
            + {preset.label}
          </button>
        ))}
      </div>

      {/* Live Split / Single Code Editors + Safe Sandbox Preview */}
      <div className="mb-1.5 flex items-center justify-between text-[10px]">
        {(() => {
          const check = validateWidgetAccessibility(htmlDraft, cssDraft);
          return check.valid ? (
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-500">
              ✓ HTML/CSS zsanityzowany i czytelny
            </span>
          ) : (
            <span className="rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-500">
              ⚠ {check.warnings[0]}
            </span>
          );
        })()}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        {viewMode === 'preview' && (
          <iframe
            title="Live Widget Sandbox Preview"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={buildStandaloneWidgetDocument('Podgląd komponentu', htmlDraft, cssDraft)}
            className="h-full w-full flex-1 rounded-xl border border-slate-400/30 bg-white"
          />
        )}
        {(viewMode === 'split' || viewMode === 'html') && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              <span className="text-amber-500">HTML Markup</span>
              <span className="text-[10px] opacity-55">
                {htmlDraft.split('\n').length} linii
              </span>
            </div>
            <textarea
              spellCheck={false}
              value={htmlDraft}
              onChange={(e) => commitLive(e.target.value, cssDraft)}
              onKeyDown={(e) => handleTextareaKeyDown(e, 'html')}
              className={editorCls}
            />
          </div>
        )}

        {(viewMode === 'split' || viewMode === 'css') && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              <span className="text-sky-500">CSS Styles</span>
              <span className="text-[10px] opacity-55">
                Shadow DOM (izolowany)
              </span>
            </div>
            <textarea
              spellCheck={false}
              value={cssDraft}
              onChange={(e) => commitLive(htmlDraft, e.target.value)}
              onKeyDown={(e) => handleTextareaKeyDown(e, 'css')}
              className={editorCls}
            />
          </div>
        )}
      </div>

      {/* Puter AI Code Copilot bar */}
      <div className="mt-2 flex items-center gap-1.5">
        <input
          type="text"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !aiLoading) {
              e.preventDefault();
              void handleAiRedesign();
            }
          }}
          placeholder="✨ Napisz do AI np. ciemny glassmorphism i badge Live..."
          className="min-w-0 flex-1 rounded-lg border border-slate-400/40 bg-transparent px-2.5 py-1 text-[11px] outline-none focus:border-[#6965db]"
        />
        <button
          type="button"
          disabled={aiLoading}
          onClick={() => void handleAiRedesign()}
          className="shrink-0 rounded-lg bg-[#6965db] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#5753d0] disabled:opacity-50"
        >
          {aiLoading ? 'AI...' : '✨ Zmień AI'}
        </button>
      </div>
      {aiError && <p className="mt-1 text-[10px] text-rose-500">{aiError}</p>}

      <p className="mt-1.5 text-[10px] opacity-60">
        Każda zmiana aktualizuje blok na żywo. Kliknięcie 2× innego elementu przełącza jego kod.
      </p>
    </aside>
  );
}
