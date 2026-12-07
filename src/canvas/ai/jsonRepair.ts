/**
 * Pure JSON/LLM output parsing helpers with zero dependencies on AI clients or Canvas tools.
 */

export function stripReasoningThinkTags(rawText: string): string {
  const closedStripped = rawText
    .replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '')
    .trim();
  // Handle unclosed <think>/<thought> truncated near max_tokens
  if (/^<(?:think|thought)>/i.test(closedStripped) || /<(?:think|thought)>/i.test(closedStripped)) {
    const jsonFenceMatch = closedStripped.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (jsonFenceMatch) return jsonFenceMatch[0].trim();
    const withoutOpenTag = closedStripped.replace(/<(?:think|thought)>[\s\S]*$/gi, '').trim();
    if (withoutOpenTag) return withoutOpenTag;
    const objIdx = closedStripped.indexOf('{');
    if (objIdx !== -1) return closedStripped.slice(objIdx).trim();
    return '';
  }
  return closedStripped;
}

export function unwrapStructuredJsonPayload(raw: unknown): Record<string, unknown> | null {
  if (Array.isArray(raw)) {
    return raw.length > 0 ? { action: 'tool_plan', toolActions: raw } : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  for (const wrapperKey of ['response', 'result', 'output', 'data', 'plan', 'payload', 'canvas']) {
    const inner = obj[wrapperKey];
    if (
      inner &&
      typeof inner === 'object' &&
      !Array.isArray(inner) &&
      !obj.action &&
      !Array.isArray(obj.nodes) &&
      !Array.isArray(obj.toolActions) &&
      !Array.isArray(obj.tool_calls) &&
      !Array.isArray(obj.notes)
    ) {
      return inner as Record<string, unknown>;
    }
  }
  return obj;
}

export function extractJsonBlock(rawText: string): unknown | null {
  const trimmed = stripReasoningThinkTags(rawText);
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstObj = candidate.indexOf('{');
    const lastObj = candidate.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(candidate.slice(firstObj, lastObj + 1));
      } catch {
        // continue
      }
    }
    const firstArr = candidate.indexOf('[');
    const lastArr = candidate.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      try {
        return JSON.parse(candidate.slice(firstArr, lastArr + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function repairAndParseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = stripReasoningThinkTags(raw);
  const blockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  let src = (blockMatch ? blockMatch[1] : trimmed).trim();
  const first = src.indexOf('{');
  const last = src.lastIndexOf('}');
  if (first >= 0 && last > first) {
    src = src.slice(first, last + 1);
  }
  try {
    const parsed = JSON.parse(src);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // Repair common LLM JSON formatting glitches (trailing commas, smart quotes)
    const repaired = src
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'");
    try {
      const parsed = JSON.parse(repaired);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      // Attempt to close truncated trailing brackets/braces from compact models
      let inStr = false;
      let escaped = false;
      const stack: string[] = [];
      for (let i = 0; i < repaired.length; i += 1) {
        const ch = repaired[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\' && inStr) {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inStr = !inStr;
          continue;
        }
        if (inStr) continue;
        if (ch === '{') stack.push('}');
        else if (ch === '[') stack.push(']');
        else if ((ch === '}' || ch === ']') && stack[stack.length - 1] === ch) {
          stack.pop();
        }
      }
      if (stack.length > 0 && !inStr) {
        const closed = `${repaired.replace(/,\s*$/, '')}${stack.reverse().join('')}`;
        try {
          const parsedClosed = JSON.parse(closed);
          return parsedClosed && typeof parsedClosed === 'object' && !Array.isArray(parsedClosed)
            ? (parsedClosed as Record<string, unknown>)
            : null;
        } catch {
          return null;
        }
      }
      return null;
    }
  }
}
