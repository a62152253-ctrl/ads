import type { BaseElement } from '../canvas/core/types';
import {
  applySurgicalVisualPatchToCode,
  exportCanvasElementsToHtmlCss,
  exportCanvasElementsToReactTsx,
  importCodeToCanvasBindings,
  parseCodeToAstSummary,
  simpleHash,
  syncCodeEditsToCanvasElements,
  type CodeBinding,
  type CodeConflict,
  type CodeSyncMode,
  type ParsedComponentSummary,
} from './CodeAstEngine';

export interface VirtualCodeFile {
  path: string;
  language: 'tsx' | 'html' | 'css' | 'json';
  content: string;
  updatedAt: number;
}

export class VirtualProjectManager {
  private files = new Map<string, VirtualCodeFile>();
  private bindings = new Map<string, CodeBinding>();
  private activeFilePath = 'src/GeneratedCanvasView.tsx';

  constructor(initialElements: BaseElement[] = []) {
    const initialTsx = exportCanvasElementsToReactTsx(initialElements);
    this.setFile(this.activeFilePath, initialTsx, 'tsx');
  }

  setFile(path: string, content: string, language: VirtualCodeFile['language'] = 'tsx'): VirtualCodeFile {
    const file: VirtualCodeFile = {
      path,
      language,
      content,
      updatedAt: Date.now(),
    };
    this.files.set(path, file);
    return file;
  }

  getFile(path = this.activeFilePath): VirtualCodeFile | undefined {
    return this.files.get(path);
  }

  listFiles(): VirtualCodeFile[] {
    return Array.from(this.files.values());
  }

  getActiveFilePath(): string {
    return this.activeFilePath;
  }

  setActiveFilePath(path: string): void {
    if (this.files.has(path)) {
      this.activeFilePath = path;
    }
  }

  listBindings(): CodeBinding[] {
    return Array.from(this.bindings.values());
  }

  setBindingSyncMode(bindingId: string, syncMode: CodeSyncMode): boolean {
    const b = this.bindings.get(bindingId);
    if (!b) return false;
    b.syncMode = syncMode;
    return true;
  }

  importSource(options: {
    filePath: string;
    source: string;
    language?: 'tsx' | 'html';
    originX?: number;
    originY?: number;
  }): {
    elements: BaseElement[];
    bindings: CodeBinding[];
    ast: ParsedComponentSummary;
  } {
    const lang = options.language ?? (options.filePath.endsWith('.html') ? 'html' : 'tsx');
    this.setFile(options.filePath, options.source, lang);
    this.activeFilePath = options.filePath;
    const res = importCodeToCanvasBindings({
      source: options.source,
      filePath: options.filePath,
      language: lang,
      originX: options.originX,
      originY: options.originY,
    });
    for (const b of res.bindings) {
      this.bindings.set(b.bindingId, b);
    }
    return res;
  }

  syncVisualElementToCode(element: BaseElement): {
    updatedFiles: string[];
    conflicts: CodeConflict[];
  } {
    const updatedFiles: string[] = [];
    const conflicts: CodeConflict[] = [];

    for (const binding of this.bindings.values()) {
      if (binding.elementId !== element.id || binding.syncMode !== 'bidirectional') continue;
      const file = this.files.get(binding.filePath);
      if (!file) continue;

      const curCodeHash = simpleHash(file.content);
      const curVisualHash = simpleHash(
        JSON.stringify({
          x: element.x,
          y: element.y,
          width: element.width,
          height: element.height,
          text: element.text,
          backgroundColor: element.backgroundColor,
          strokeColor: element.strokeColor,
          cornerRadius: element.cornerRadius,
        }),
      );

      if (
        curCodeHash !== binding.lastSyncedCodeHash &&
        curVisualHash !== binding.lastSyncedVisualHash
      ) {
        conflicts.push({
          bindingId: binding.bindingId,
          elementId: element.id,
          astNodeId: binding.astNodeId,
          filePath: binding.filePath,
          reason: 'concurrent_code_and_design_edit',
        });
        continue;
      }

      const patchRes = applySurgicalVisualPatchToCode({
        source: file.content,
        astNodeId: binding.astNodeId,
        element,
        language: file.language === 'html' ? 'html' : 'tsx',
      });
      if (patchRes.patched) {
        this.setFile(file.path, patchRes.nextSource, file.language);
        binding.lastSyncedCodeHash = simpleHash(patchRes.nextSource);
        binding.lastSyncedVisualHash = curVisualHash;
        updatedFiles.push(file.path);
      }
    }

    return { updatedFiles, conflicts };
  }

  syncActiveFileToElements(elements: BaseElement[]): {
    nextElements: BaseElement[];
    updatedIds: string[];
  } {
    const file = this.files.get(this.activeFilePath);
    if (!file) return { nextElements: elements, updatedIds: [] };
    return syncCodeEditsToCanvasElements({
      source: file.content,
      filePath: file.path,
      elements,
      bindings: this.listBindings(),
      language: file.language === 'html' ? 'html' : 'tsx',
    });
  }

  inspectActiveAst(): ParsedComponentSummary | null {
    const file = this.files.get(this.activeFilePath);
    if (!file || (file.language !== 'tsx' && file.language !== 'html')) return null;
    return parseCodeToAstSummary(file.content, file.language);
  }

  exportProjectSnapshot(elements: BaseElement[]): {
    tsx: string;
    html: string;
    css: string;
    tokensJson: string;
  } {
    const tsx = exportCanvasElementsToReactTsx(elements);
    const { html, css } = exportCanvasElementsToHtmlCss(elements);
    const colors = Array.from(
      new Set(
        elements
          .filter((e) => !e.isDeleted)
          .flatMap((e) => [e.backgroundColor, e.strokeColor].filter(Boolean)),
      ),
    );
    const tokensJson = JSON.stringify({ colors }, null, 2);
    return { tsx, html, css, tokensJson };
  }
}
