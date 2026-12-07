import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Initialize DOMPurify backed by JSDOM for Node test runs without polluting globalThis.window
try {
  const [{ JSDOM }, { default: createDOMPurify }] = await Promise.all([
    import('jsdom'),
    import('dompurify'),
  ]);
  const jsdomWindow = new JSDOM('').window;
  const instance =
    typeof createDOMPurify === 'function'
      ? createDOMPurify(jsdomWindow)
      : createDOMPurify;
  if (instance && typeof instance.sanitize === 'function') {
    globalThis.__EXCALI_DOMPURIFY__ = instance;
  }
} catch {
  // Optional in isolated environments without jsdom
}

function resolveTsFile(specifier, parentURL) {
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) {
    return null;
  }
  const parentDir = parentURL
    ? path.dirname(fileURLToPath(parentURL))
    : process.cwd();
  const base = path.resolve(parentDir, specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolvedUrl = resolveTsFile(specifier, context.parentURL);
    if (resolvedUrl) {
      return { url: resolvedUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      const transformed = stripTypeScriptTypes(source, {
        mode: 'transform',
        sourceUrl: url,
      });
      return {
        format: 'module',
        source: transformed,
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});
