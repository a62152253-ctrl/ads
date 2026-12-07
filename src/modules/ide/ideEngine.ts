import type {
  IdeGitCommit,
  IdeProjectData,
  IdeProjectFile,
} from '../../core/objects/WorkspaceObjects';
import { makeLocalId } from '../../core/objects/WorkspaceObjects';
import { buildSandboxedHtmlDocument } from '../../canvas/smart/sanitizer';
import { extractJsonBlock, repairAndParseJsonObject } from '../../canvas/ai/puterAiClient';
import { runRealModuleAiCompletion } from '../../core/ai/realModuleAi';
import { redactSensitiveTextForAi } from '../../core/permissions/AiPrivacyGuard';
import { parseTsxAst, type AstDiagnostic } from '../../code/TsxAstParser';

export interface IdeProjectDiagnostic extends AstDiagnostic {
  filePath: string;
}

export interface IdeAiPatchProposal {
  summary: string;
  fileUpdates: Array<{
    path: string;
    language: IdeProjectFile['language'];
    before: string;
    after: string;
    isNew: boolean;
  }>;
  usedLlm: boolean;
}

export function createDefaultIdeProjectData(title = 'Studio IDE App'): IdeProjectData {
  const now = Date.now();
  const appTsx = `import React from 'react';
import { Dashboard } from './Dashboard';

export default function App() {
  return (
    <div className="app-shell">
      <Dashboard title="${title.replace(/"/g, '')}" />
    </div>
  );
}
`;

  const dashboardTsx = `import React, { useState } from 'react';

interface DashboardProps {
  title: string;
}

export function Dashboard({ title }: DashboardProps) {
  const [count, setCount] = useState<number>(3);

  return (
    <section className="card">
      <h1>{title}</h1>
      <p>Podłącz źródła planu (Note / Database / Canvas) w lewym panelu, aby generować kod zgodny ze specyfikacją.</p>
      <div className="kpi-row">
        <span className="badge">Moduły aktywne: {count}</span>
        <button className="btn-primary" onClick={() => setCount(count + 1)}>
          Dodaj moduł
        </button>
      </div>
    </section>
  );
}
`;

  const styleCss = `.app-shell {
  font-family: Inter, system-ui, sans-serif;
  background: #0b0d17;
  color: #f8fafc;
  min-height: 100vh;
  padding: 24px;
}
.card {
  max-width: 640px;
  margin: 0 auto;
  background: #131627;
  border: 1px solid rgba(129, 140, 248, 0.35);
  border-radius: 16px;
  padding: 20px;
}
.kpi-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 16px;
}
.badge {
  background: rgba(99, 102, 241, 0.2);
  color: #c7d2fe;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.btn-primary {
  background: #6366f1;
  color: #ffffff;
  border: none;
  padding: 8px 14px;
  border-radius: 10px;
  font-weight: 600;
  cursor: pointer;
}
`;

  const indexHtml = `<div class="app-shell">
  <section class="card">
    <h1>${title.replace(/</g, '&lt;')}</h1>
    <p>Środowisko Excali Studio IDE · Gotowe do podglądu i testów.</p>
    <div class="kpi-row">
      <span class="badge">Live Sandboxed Preview</span>
      <button class="btn-primary">Uruchom akcję</button>
    </div>
  </section>
</div>
`;

  return {
    files: {
      'src/App.tsx': { path: 'src/App.tsx', language: 'tsx', content: appTsx, updatedAt: now },
      'src/Dashboard.tsx': { path: 'src/Dashboard.tsx', language: 'tsx', content: dashboardTsx, updatedAt: now },
      'src/style.css': { path: 'src/style.css', language: 'css', content: styleCss, updatedAt: now },
      'index.html': { path: 'index.html', language: 'html', content: indexHtml, updatedAt: now },
    },
    activeFilePath: 'src/App.tsx',
    attachedPlanIds: [],
    runtimeTarget: 'react',
    commits: [
      {
        id: makeLocalId('git'),
        message: 'Initial Studio IDE scaffold',
        author: 'System',
        createdAt: new Date().toISOString(),
        filesSnapshot: {
          'src/App.tsx': appTsx,
          'src/Dashboard.tsx': dashboardTsx,
          'src/style.css': styleCss,
          'index.html': indexHtml,
        },
      },
    ],
    terminalLogs: ['[IDE] Projekt zainicjalizowany pomyślnie (TSX AST Parser gotowy).'],
    linkedCanvasId: null,
  };
}

export function analyzeIdeProjectDiagnostics(
  files: Record<string, IdeProjectFile>,
): IdeProjectDiagnostic[] {
  const diagnostics: IdeProjectDiagnostic[] = [];
  for (const file of Object.values(files)) {
    if (file.language === 'tsx' || file.language === 'ts' || file.language === 'html') {
      const ast = parseTsxAst(file.content, file.language === 'html' ? 'html' : 'tsx');
      for (const d of ast.diagnostics) {
        diagnostics.push({ ...d, filePath: file.path });
      }
    } else if (file.language === 'json') {
      try {
        JSON.parse(file.content);
      } catch (err) {
        diagnostics.push({
          filePath: file.path,
          severity: 'error',
          code: 'JSON_PARSE_ERROR',
          message: err instanceof Error ? err.message : 'Nieprawidłowy format JSON.',
          line: 1,
          column: 1,
        });
      }
    }
  }
  return diagnostics;
}

function extractRenderableMarkupFromTsx(source: string): string {
  const returnMatch = source.match(/return\s*\(\s*([\s\S]*?)\s*\)\s*;?/);
  let jsx = returnMatch ? returnMatch[1] : '';
  if (!jsx) {
    const firstTag = source.indexOf('<');
    const lastTag = source.lastIndexOf('>');
    if (firstTag >= 0 && lastTag > firstTag) {
      jsx = source.slice(firstTag, lastTag + 1);
    }
  }
  if (!jsx) return '<div class="card"><h2>Brak znaczników JSX do renderowania</h2></div>';

  return jsx
    .replace(/\bclassName=/g, 'class=')
    .replace(/\bon[A-Z][A-Za-z0-9]*=\{[^}]*\}/g, '')
    .replace(/\{([A-Za-z0-9_.]+)\}/g, '<span class="badge">$1</span>');
}

export function buildIsolatedIdeRuntimePreview(data: IdeProjectData): {
  srcDoc: string;
  diagnostics: IdeProjectDiagnostic[];
  logs: string[];
} {
  const diagnostics = analyzeIdeProjectDiagnostics(data.files);
  const cssFiles = Object.values(data.files)
    .filter((f) => f.language === 'css')
    .map((f) => f.content)
    .join('\n');

  const active = data.files[data.activeFilePath];
  let htmlBody = data.files['index.html']?.content ?? '';

  if (active && active.language === 'html') {
    htmlBody = active.content;
  } else if (active && active.language === 'tsx') {
    htmlBody = extractRenderableMarkupFromTsx(active.content);
  } else {
    const firstTsx = Object.values(data.files).find((f) => f.language === 'tsx' && f.path !== 'src/App.tsx') ??
      data.files['src/App.tsx'];
    if (firstTsx && data.runtimeTarget === 'react') {
      htmlBody = extractRenderableMarkupFromTsx(firstTsx.content);
    }
  }

  const errors = diagnostics.filter((d) => d.severity === 'error');
  const logs = [
    `[${new Date().toLocaleTimeString()}] Run (${data.runtimeTarget}): przeskanowano ${Object.keys(data.files).length} plików.`,
    ...(errors.length > 0
      ? errors.map((e) => `[ERROR] ${e.filePath}:${e.line}:${e.column} — ${e.message}`)
      : ['[OK] 0 błędów składniowych AST · Sandboxed preview odświeżony.']),
  ];

  return {
    srcDoc: buildSandboxedHtmlDocument({
      title: 'IDE Sandboxed Runtime',
      html: htmlBody,
      css: cssFiles,
    }),
    diagnostics,
    logs,
  };
}

export function createIdeGitCommit(
  data: IdeProjectData,
  message: string,
  author = 'Developer',
): IdeProjectData {
  const snapshot: Record<string, string> = {};
  for (const [k, f] of Object.entries(data.files)) {
    snapshot[k] = f.content;
  }
  const commit: IdeGitCommit = {
    id: makeLocalId('git'),
    message: message.trim() || `Snapshot (${Object.keys(snapshot).length} plików)`,
    author,
    createdAt: new Date().toISOString(),
    filesSnapshot: snapshot,
  };
  return {
    ...data,
    commits: [commit, ...(data.commits ?? [])].slice(0, 40),
    terminalLogs: [
      `[GIT] Committed ${commit.id}: "${commit.message}"`,
      ...(data.terminalLogs ?? []),
    ].slice(0, 60),
  };
}

export async function generateIdeCodePatchWithAi(options: {
  prompt: string;
  data: IdeProjectData;
  planContextText: string;
  preferOnline?: boolean;
  signal?: AbortSignal;
}): Promise<IdeAiPatchProposal> {
  const safePrompt = redactSensitiveTextForAi(options.prompt).sanitized;
  const safeContext = redactSensitiveTextForAi(options.planContextText).sanitized;
  const activeFile = options.data.files[options.data.activeFilePath] ?? Object.values(options.data.files)[0];

  if (options.preferOnline) {
    const filesListing = Object.values(options.data.files)
      .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 1400)}`)
      .join('\n\n');

    const aiRes = await runRealModuleAiCompletion([
      {
        role: 'system',
        content:
          'Jesteś AI Developerem w Excali Studio IDE i MASZ PEŁNY DOSTĘP DO EDYCJI PLIKÓW PROJEKTU. Zwróć JSON: {"summary":"...","files":[{"path":"src/...","language":"tsx|ts|css|html|json","content":"..."}]}. Jeśli podasz blok ```tsx/html/css```, zostanie wdrożony do aktywnego pliku.',
      },
      {
        role: 'user',
        content:
          (safeContext ? `PODPIĘTY PLAN / KONTEKST:\n${safeContext}\n\n` : '') +
          `OBECNE PLIKI PROJEKTU:\n${filesListing}\n\nPOLECENIE: ${safePrompt}`,
      },
    ], { signal: options.signal });

    if (!aiRes.ok) {
      throw new Error(aiRes.error || 'Nie udało się połączyć z AI.');
    }

    const parsed = (aiRes.parsedJson ??
      repairAndParseJsonObject(aiRes.text) ??
      extractJsonBlock(aiRes.text)) as {
      summary?: string;
      files?: Array<{ path?: string; language?: string; content?: string }>;
    } | null;

    if (parsed && Array.isArray(parsed.files) && parsed.files.length > 0) {
      const updates = parsed.files
        .filter((f) => Boolean(f.path && typeof f.content === 'string'))
        .map((f) => {
          const p = f.path!.trim();
          const existing = options.data.files[p];
          const lang = (f.language as IdeProjectFile['language']) || existing?.language || 'tsx';
          return {
            path: p,
            language: lang,
            before: existing?.content ?? '',
            after: f.content!,
            isNew: !existing,
          };
        });
      if (updates.length > 0) {
        return {
          summary: parsed.summary || 'Zmiany wdrożone przez AI Developer',
          fileUpdates: updates,
          usedLlm: true,
        };
      }
    }

    const codeMatch = aiRes.text.match(/```(tsx|ts|jsx|js|css|html)?\s*\n([\s\S]*?)```/i);
    const extractedCode = codeMatch ? codeMatch[2].trim() : aiRes.text.trim();
    if (extractedCode) {
      const targetPath = activeFile?.path ?? 'src/App.tsx';
      return {
        summary: `AI (${aiRes.modelUsed || 'LLM'}) zaktualizowało ${targetPath}`,
        usedLlm: true,
        fileUpdates: [
          {
            path: targetPath,
            language: (codeMatch?.[1] as IdeProjectFile['language']) || activeFile?.language || 'tsx',
            before: activeFile?.content ?? '',
            after: extractedCode,
            isNew: !activeFile,
          },
        ],
      };
    }
  }

  const targetPath = activeFile?.path ?? 'src/FeatureFromPlan.tsx';
  const before = activeFile?.content ?? '';
  const planHeader = safeContext
    ? `// Zaimplementowano zgodnie z podpiętym planem (${safeContext.split('\n')[0]?.slice(0, 60) ?? 'Workspace'})`
    : `// Wygenerowano dla: ${safePrompt}`;
  const generatedCode = `${planHeader}
import React, { useState } from 'react';

export function PlannedFeatureView() {
  const [status, setStatus] = useState<'ready' | 'running' | 'done'>('ready');

  return (
    <section className="card">
      <h2>${safePrompt.replace(/[<>{}]/g, '').slice(0, 64)}</h2>
      <p>Stan wykonania: {status}</p>
      <div className="kpi-row">
        <span className="badge">Zgodne z planem Workspace</span>
        <button className="btn-primary" onClick={() => setStatus('done')}>
          Zatwierdź etap
        </button>
      </div>
    </section>
  );
}
`;

  return {
    summary: `Lokalna propozycja dla ${targetPath}`,
    usedLlm: false,
    fileUpdates: [
      {
        path: targetPath,
        language: activeFile?.language ?? 'tsx',
        before,
        after: before ? `${before.trimEnd()}\n\n${generatedCode}` : generatedCode,
        isNew: !activeFile,
      },
    ],
  };
}
