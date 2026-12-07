export interface AstSourceSpan {
  start: number;
  end: number;
}

export interface AstDiagnostic {
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  line: number;
  column: number;
  span?: AstSourceSpan;
}

export interface AstImportDecl {
  source: string;
  specifiers: string[];
  line: number;
}

export interface AstNodeRecord {
  astNodeId: string;
  tagName: string;
  openTagSpan: AstSourceSpan;
  fullSpan: AstSourceSpan;
  className?: string;
  classAttrSpan?: AstSourceSpan;
  classValueSpan?: AstSourceSpan;
  textContent?: string;
  textSpan?: AstSourceSpan;
  attributes: Record<string, string>;
  eventHandlers: Array<{ eventName: string; handlerExpr: string }>;
  depth: number;
  line: number;
}

export interface TsxAstParseResult {
  componentName: string;
  language: 'tsx' | 'html';
  imports: AstImportDecl[];
  exports: string[];
  functions: string[];
  props: Array<{ name: string; rawType?: string }>;
  stateVars: Array<{ name: string; setter: string; initialValue: string }>;
  events: Array<{ eventName: string; handlerExpr: string }>;
  nodes: AstNodeRecord[];
  diagnostics: AstDiagnostic[];
}

const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function computeLineIndex(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLineCol(lineStarts: number[], offset: number): { line: number; column: number } {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  const lineIdx = Math.max(0, hi);
  return {
    line: lineIdx + 1,
    column: offset - lineStarts[lineIdx] + 1,
  };
}

function skipStringOrComment(source: string, i: number): number {
  const ch = source[i];
  const next = source[i + 1];
  if (ch === '/' && next === '/') {
    let j = i + 2;
    while (j < source.length && source[j] !== '\n') j += 1;
    return j;
  }
  if (ch === '/' && next === '*') {
    const end = source.indexOf('*/', i + 2);
    return end === -1 ? source.length : end + 2;
  }
  if (ch === "'" || ch === '"') {
    let j = i + 1;
    while (j < source.length) {
      if (source[j] === '\\') {
        j += 2;
        continue;
      }
      if (source[j] === ch) return j + 1;
      j += 1;
    }
    return source.length;
  }
  if (ch === '`') {
    let j = i + 1;
    while (j < source.length) {
      if (source[j] === '\\') {
        j += 2;
        continue;
      }
      if (source[j] === '$' && source[j + 1] === '{') {
        j = skipBalancedBlock(source, j + 1, '{', '}');
        continue;
      }
      if (source[j] === '`') return j + 1;
      j += 1;
    }
    return source.length;
  }
  return i + 1;
}

function skipBalancedBlock(source: string, openIdx: number, openCh: string, closeCh: string): number {
  let depth = 1;
  let i = openIdx + 1;
  while (i < source.length && depth > 0) {
    const c = source[i];
    if (c === "'" || c === '"' || c === '`' || (c === '/' && (source[i + 1] === '/' || source[i + 1] === '*'))) {
      i = skipStringOrComment(source, i);
      continue;
    }
    if (c === openCh) depth += 1;
    else if (c === closeCh) depth -= 1;
    i += 1;
  }
  return i;
}

function parseTagAttributesSpan(
  source: string,
  attrStart: number,
  attrEnd: number,
): {
  attributes: Record<string, string>;
  className?: string;
  classAttrSpan?: AstSourceSpan;
  classValueSpan?: AstSourceSpan;
  events: Array<{ eventName: string; handlerExpr: string }>;
} {
  const attributes: Record<string, string> = {};
  const events: Array<{ eventName: string; handlerExpr: string }> = [];
  let className: string | undefined;
  let classAttrSpan: AstSourceSpan | undefined;
  let classValueSpan: AstSourceSpan | undefined;

  let i = attrStart;
  while (i < attrEnd) {
    while (i < attrEnd && /\s/.test(source[i])) i += 1;
    if (i >= attrEnd) break;
    if (source[i] === '{' && source.slice(i, i + 4) === '{...') {
      i = skipBalancedBlock(source, i, '{', '}');
      continue;
    }
    const nameStart = i;
    while (i < attrEnd && /[a-zA-Z0-9_:-]/.test(source[i])) i += 1;
    const key = source.slice(nameStart, i);
    if (!key) {
      i += 1;
      continue;
    }

    while (i < attrEnd && /\s/.test(source[i])) i += 1;
    if (source[i] !== '=') {
      attributes[key] = 'true';
      continue;
    }
    i += 1; // skip '='
    while (i < attrEnd && /\s/.test(source[i])) i += 1;

    let val = '';
    let valStart = i;
    let valEnd = i;
    let attrFullEnd = i;

    if (source[i] === '"' || source[i] === "'") {
      valStart = i + 1;
      const nextIdx = skipStringOrComment(source, i);
      valEnd = Math.max(valStart, nextIdx - 1);
      attrFullEnd = nextIdx;
      val = source.slice(valStart, valEnd).trim();
      i = nextIdx;
    } else if (source[i] === '{') {
      valStart = i + 1;
      const nextIdx = skipBalancedBlock(source, i, '{', '}');
      valEnd = Math.max(valStart, nextIdx - 1);
      attrFullEnd = nextIdx;
      val = source.slice(valStart, valEnd).trim();
      if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
        val = val.slice(1, -1);
      }
      i = nextIdx;
    } else {
      valStart = i;
      while (i < attrEnd && !/\s/.test(source[i])) i += 1;
      valEnd = i;
      attrFullEnd = i;
      val = source.slice(valStart, valEnd);
    }

    attributes[key] = val;
    if (key === 'className' || key === 'class') {
      className = val;
      classAttrSpan = { start: nameStart, end: attrFullEnd };
      if (source[valStart - 1] === '"' || source[valStart - 1] === "'") {
        classValueSpan = { start: valStart, end: valEnd };
      }
    }
    if (/^on[A-Z]/.test(key)) {
      events.push({ eventName: key, handlerExpr: val });
    }
  }

  return { attributes, className, classAttrSpan, classValueSpan, events };
}

function isLikelyJsxTagOpen(source: string, ltIdx: number, language: 'tsx' | 'html'): boolean {
  const after = source[ltIdx + 1];
  if (!after) return false;
  if (after === '/' || after === '>') return true;
  if (!/[A-Za-z]/.test(after)) return false;
  if (language === 'html') return true;

  // Distinguish TS generic calls/types like `useState<string>(` or `Array<User>` from JSX `<Component>`
  let k = ltIdx - 1;
  while (k >= 0 && /\s/.test(source[k])) k -= 1;
  if (k >= 0) {
    const prev = source[k];
    // After an identifier or closing `)` or `]`, `<T>` is a TypeScript generic unless preceded by `return`, `=>`, `?`, `:`, `(`, `,`, `=`, `&`, `|`, `{`
    if (/[A-Za-z0-9_$\])]/.test(prev)) {
      // Check keyword before `<`
      let wordEnd = k + 1;
      let wordStart = k;
      while (wordStart >= 0 && /[A-Za-z0-9_$]/.test(source[wordStart])) wordStart -= 1;
      const word = source.slice(wordStart + 1, wordEnd);
      if (word !== 'return' && word !== 'await' && word !== 'yield' && word !== 'else' && word !== 'case') {
        return false;
      }
    }
  }
  return true;
}

/**
 * Stateful recursive-descent TypeScript/TSX/HTML AST parser with balanced
 * braces, strings, comments, generic discrimination, and syntax diagnostics.
 */
export function parseTsxAst(source: string, language: 'tsx' | 'html' = 'tsx'): TsxAstParseResult {
  const lineStarts = computeLineIndex(source);
  const diagnostics: AstDiagnostic[] = [];
  const imports: AstImportDecl[] = [];
  const exports: string[] = [];
  const functions: string[] = [];
  const props: Array<{ name: string; rawType?: string }> = [];
  const stateVars: Array<{ name: string; setter: string; initialValue: string }> = [];

  // 1. Extract top-level imports, exports, functions, props interfaces, and hooks accurately
  const importRe = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?/g;
  let im: RegExpExecArray | null;
  while ((im = importRe.exec(source)) !== null) {
    const specs = im[1]
      .replace(/[{}*]/g, ' ')
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => Boolean(s) && s !== 'type' && s !== 'as');
    imports.push({
      source: im[2],
      specifiers: specs,
      line: offsetToLineCol(lineStarts, im.index).line,
    });
  }

  const fnRe = /(export\s+(?:default\s+)?)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)|(?:(export\s+)?const\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>)/g;
  let fm: RegExpExecArray | null;
  while ((fm = fnRe.exec(source)) !== null) {
    const name = fm[2] ?? fm[4];
    const isExp = Boolean(fm[1] ?? fm[3]);
    if (name && !functions.includes(name)) functions.push(name);
    if (isExp && name && !exports.includes(name)) exports.push(name);
  }

  const compMatch = source.match(
    /(?:export\s+(?:default\s+)?)?(?:function|const)\s+([A-Z][A-Za-z0-9_]*)/,
  );
  const componentName = compMatch ? compMatch[1] : language === 'html' ? 'HtmlView' : 'Component';

  const interfaceMatch = source.match(/(?:interface|type)\s+[A-Za-z0-9_]*Props\s*=?\s*\{([\s\S]*?)\}/);
  if (interfaceMatch) {
    for (const line of interfaceMatch[1].split(/\r?\n|;/)) {
      const pm = line.trim().match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*\??\s*:\s*(.+)$/);
      if (pm) {
        props.push({ name: pm[1], rawType: pm[2].trim() });
      }
    }
  }

  const stateRe = /const\s*\[\s*([a-zA-Z0-9_]+)\s*,\s*([a-zA-Z0-9_]+)\s*\]\s*=\s*(?:React\.)?useState(?:<[^>]+>)?\(([^)]*)\)/g;
  let sm: RegExpExecArray | null;
  while ((sm = stateRe.exec(source)) !== null) {
    stateVars.push({
      name: sm[1],
      setter: sm[2],
      initialValue: sm[3].trim(),
    });
  }

  // 2. Validate global brace/paren/bracket balance & string termination for diagnostics
  const braceStack: Array<{ ch: string; offset: number }> = [];
  let scanIdx = 0;
  while (scanIdx < source.length) {
    const ch = source[scanIdx];
    if (ch === '/' && source[scanIdx + 1] === '/') {
      scanIdx = skipStringOrComment(source, scanIdx);
      continue;
    }
    if (ch === '/' && source[scanIdx + 1] === '*') {
      const end = source.indexOf('*/', scanIdx + 2);
      if (end === -1) {
        const pos = offsetToLineCol(lineStarts, scanIdx);
        diagnostics.push({
          severity: 'error',
          code: 'AST_UNCLOSED_COMMENT',
          message: 'Niezamknięty komentarz blokowy /* ... */.',
          line: pos.line,
          column: pos.column,
        });
        break;
      }
      scanIdx = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const next = skipStringOrComment(source, scanIdx);
      if (next >= source.length && source[source.length - 1] !== ch) {
        const pos = offsetToLineCol(lineStarts, scanIdx);
        diagnostics.push({
          severity: 'error',
          code: 'AST_UNTERMINATED_STRING',
          message: `Niezamknięty literał tekstowy (${ch}).`,
          line: pos.line,
          column: pos.column,
        });
      }
      scanIdx = next;
      continue;
    }
    if (ch === '{' || ch === '(' || ch === '[') {
      braceStack.push({ ch, offset: scanIdx });
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const expected = ch === '}' ? '{' : ch === ')' ? '(' : '[';
      const top = braceStack[braceStack.length - 1];
      if (!top || top.ch !== expected) {
        const pos = offsetToLineCol(lineStarts, scanIdx);
        diagnostics.push({
          severity: 'error',
          code: 'AST_UNMATCHED_BRACKET',
          message: `Nieoczekiwany znak "${ch}".`,
          line: pos.line,
          column: pos.column,
        });
      } else {
        braceStack.pop();
      }
    }
    scanIdx += 1;
  }
  for (const leftover of braceStack) {
    const pos = offsetToLineCol(lineStarts, leftover.offset);
    diagnostics.push({
      severity: 'error',
      code: 'AST_UNCLOSED_BRACKET',
      message: `Niezamknięty nawias "${leftover.ch}".`,
      line: pos.line,
      column: pos.column,
    });
  }

  // 3. Stateful JSX/HTML AST scanner (properly ignores {...} expressions, strings, comments, TS generics)
  const nodes: AstNodeRecord[] = [];
  const openStack: Array<{ node: AstNodeRecord; closeEndSearchStart: number }> = [];
  let nodeSeq = 0;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];

    // Inside JSX expression containers or code blocks, strings/comments can safely skip
    if (ch === "'" || ch === '"' || ch === '`' || (ch === '/' && (source[i + 1] === '/' || source[i + 1] === '*'))) {
      i = skipStringOrComment(source, i);
      continue;
    }

    if (ch !== '<' || !isLikelyJsxTagOpen(source, i, language)) {
      i += 1;
      continue;
    }

    // HTML comment <!-- ... -->
    if (source.startsWith('<!--', i)) {
      const cEnd = source.indexOf('-->', i + 4);
      i = cEnd === -1 ? source.length : cEnd + 3;
      continue;
    }

    const tagStart = i;
    const isClose = source[i + 1] === '/';
    let p = isClose ? i + 2 : i + 1;

    // Fragment <> or </>
    if (source[p] === '>') {
      p += 1;
      i = p;
      continue;
    }

    const nameStart = p;
    while (p < source.length && /[A-Za-z0-9._-]/.test(source[p])) p += 1;
    const tagName = source.slice(nameStart, p);
    if (!tagName) {
      i += 1;
      continue;
    }

    const attrStart = p;
    let isSelfClose = false;
    let foundTagEnd = false;

    while (p < source.length) {
      const c = source[p];
      if (c === "'" || c === '"' || c === '`') {
        p = skipStringOrComment(source, p);
        continue;
      }
      if (c === '{') {
        p = skipBalancedBlock(source, p, '{', '}');
        continue;
      }
      if (c === '/' && source[p + 1] === '>') {
        isSelfClose = true;
        p += 2;
        foundTagEnd = true;
        break;
      }
      if (c === '>') {
        p += 1;
        foundTagEnd = true;
        break;
      }
      p += 1;
    }

    if (!foundTagEnd) {
      const pos = offsetToLineCol(lineStarts, tagStart);
      diagnostics.push({
        severity: 'error',
        code: 'AST_UNCLOSED_TAG_OPEN',
        message: `Niezamknięty znacznik <${tagName}>.`,
        line: pos.line,
        column: pos.column,
      });
      break;
    }

    const tagEnd = p;
    const attrEnd = isSelfClose ? tagEnd - 2 : tagEnd - 1;

    if (isClose) {
      let matched = false;
      for (let s = openStack.length - 1; s >= 0; s -= 1) {
        if (openStack[s].node.tagName === tagName) {
          matched = true;
          const popped = openStack.splice(s, 1)[0];
          popped.node.fullSpan.end = tagEnd;
          const inner = source.slice(popped.closeEndSearchStart, tagStart);
          if (inner && !/<[A-Za-z]/.test(inner)) {
            const trimmed = inner.trim();
            if (trimmed) {
              const leadingWs = inner.indexOf(trimmed);
              popped.node.textContent = trimmed;
              popped.node.textSpan = {
                start: popped.closeEndSearchStart + leadingWs,
                end: popped.closeEndSearchStart + leadingWs + trimmed.length,
              };
            }
          }
          break;
        }
      }
      if (!matched) {
        const pos = offsetToLineCol(lineStarts, tagStart);
        diagnostics.push({
          severity: 'error',
          code: 'AST_UNEXPECTED_CLOSING_TAG',
          message: `Nieoczekiwany znacznik zamykający </${tagName}>.`,
          line: pos.line,
          column: pos.column,
        });
      }
      i = tagEnd;
      continue;
    }

    nodeSeq += 1;
    const parsedAttrs = parseTagAttributesSpan(source, attrStart, attrEnd);
    const idAttr = parsedAttrs.attributes['data-canvas-id'] || parsedAttrs.attributes.id;
    const astNodeId = idAttr || `ast_${tagName}_${nodeSeq}`;
    const pos = offsetToLineCol(lineStarts, tagStart);

    const node: AstNodeRecord = {
      astNodeId,
      tagName,
      openTagSpan: { start: tagStart, end: tagEnd },
      fullSpan: { start: tagStart, end: tagEnd },
      className: parsedAttrs.className,
      classAttrSpan: parsedAttrs.classAttrSpan,
      classValueSpan: parsedAttrs.classValueSpan,
      attributes: parsedAttrs.attributes,
      eventHandlers: parsedAttrs.events,
      depth: openStack.length,
      line: pos.line,
    };
    nodes.push(node);

    const isVoid = isSelfClose || VOID_HTML_TAGS.has(tagName.toLowerCase());
    if (!isVoid) {
      openStack.push({ node, closeEndSearchStart: tagEnd });
    }
    i = tagEnd;
  }

  for (const unclosed of openStack) {
    diagnostics.push({
      severity: 'warning',
      code: 'AST_UNCLOSED_ELEMENT',
      message: `Brak znacznika zamykającego </${unclosed.node.tagName}>.`,
      line: unclosed.node.line,
      column: 1,
    });
  }

  const allEvents = nodes.flatMap((n) => n.eventHandlers);
  return {
    componentName,
    language,
    imports,
    exports,
    functions,
    props,
    stateVars,
    events: allEvents,
    nodes,
    diagnostics,
  };
}
