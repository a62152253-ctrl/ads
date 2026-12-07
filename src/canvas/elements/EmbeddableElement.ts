import type {
  BaseElement,
  ElementInput,
  StyleDefaults,
} from '../core/types';
import { createBaseElementProps } from './BaseElement';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

export function sanitizeEmbedUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null;

    if (
      (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'youtube.com') &&
      parsed.searchParams.has('v')
    ) {
      const videoId = parsed.searchParams.get('v');
      return `https://www.youtube.com/embed/${videoId}`;
    }

    if (parsed.hostname === 'youtu.be') {
      const id = parsed.pathname.replace(/^\//, '');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }

    return parsed.href;
  } catch {
    return null;
  }
}

export function createEmbeddableElement(
  input: ElementInput,
  defaults?: Partial<StyleDefaults>,
): BaseElement {
  const base = createBaseElementProps(input, defaults);
  const sanitized = input.url ? sanitizeEmbedUrl(input.url) : null;
  return {
    ...base,
    url: sanitized ?? input.url ?? 'https://example.com',
    width: input.width ?? 360,
    height: input.height ?? 240,
    backgroundColor: input.backgroundColor ?? '#f8fafc',
    fillStyle: 'solid',
  };
}
