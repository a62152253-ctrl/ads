import { useMemo } from 'react';
import type { BaseElement, CameraState } from '../core/types';
import { normalizeRect } from '../geometry/Bounds';
import {
  buildSandboxedWidgetSrcDoc,
  getFrontendCodePayload,
} from '../smart/codeBridge';

interface SandboxedHtmlCardProps {
  element: BaseElement;
  camera: CameraState;
  html: string;
  css: string;
}

/**
 * Renders custom/AI HTML+CSS inside an isolated opaque-origin sandboxed iframe
 * (`sandbox=""` with no scripts, no same-origin access, and a strict CSP).
 */
function SandboxedHtmlCard({ element, camera, html, css }: SandboxedHtmlCardProps) {
  const srcDoc = useMemo(
    () => buildSandboxedWidgetSrcDoc(html, css, element.name || element.text || `Widget ${element.id}`),
    [html, css, element.id, element.name, element.text],
  );

  const box = normalizeRect(element.x, element.y, element.width, element.height);
  const screenX = box.x * camera.zoom + camera.scrollX;
  const screenY = box.y * camera.zoom + camera.scrollY;
  const w = Math.max(20, box.width);
  const h = Math.max(20, box.height);
  const alpha = Math.max(0.05, Math.min(1, (element.opacity ?? 100) / 100));
  const angleRad = element.angle || 0;

  return (
    <iframe
      title={`Widget ${element.id}`}
      sandbox=""
      srcDoc={srcDoc}
      scrolling="no"
      referrerPolicy="no-referrer"
      style={{
        position: 'absolute',
        left: screenX,
        top: screenY,
        width: w,
        height: h,
        border: 'none',
        background: 'transparent',
        transformOrigin: '0 0',
        transform: `scale(${camera.zoom}) translate(${w / 2}px, ${h / 2}px) rotate(${angleRad}rad) translate(${-w / 2}px, ${-h / 2}px)`,
        opacity: alpha,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    />
  );
}

interface LiveHtmlOverlayProps {
  elements: BaseElement[];
  camera: CameraState;
}

export function LiveHtmlOverlay({ elements, camera }: LiveHtmlOverlayProps) {
  const htmlElements = elements.filter((el) => {
    if (el.isDeleted) return false;
    const payload = getFrontendCodePayload(el);
    return Boolean(payload?.enabled);
  });

  if (htmlElements.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
      {htmlElements.map((el) => {
        const payload = getFrontendCodePayload(el)!;
        return (
          <SandboxedHtmlCard
            key={el.id}
            element={el}
            camera={camera}
            html={payload.html}
            css={payload.css}
          />
        );
      })}
    </div>
  );
}
