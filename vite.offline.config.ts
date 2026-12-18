import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, 'demo');

function collectDemoPayload() {
  const mods: Array<{ id: string; files: Record<string, string> }> = [];
  if (!fs.existsSync(DEMO_ROOT)) return { mods };

  const walk = (dir: string, relBase: string, out: Record<string, string>) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        entry.name === 'anims' ||
        entry.name === 'sounds'
      ) {
        continue;
      }
      const full = path.join(dir, entry.name);
      const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel, out);
      } else if (entry.isFile() && !entry.name.toLowerCase().endsWith('.aseprite')) {
        out[rel] = fs.readFileSync(full).toString('base64');
      }
    }
  };

  for (const entry of fs.readdirSync(DEMO_ROOT, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const modDir = path.join(DEMO_ROOT, entry.name);
    if (fs.existsSync(path.join(modDir, 'config.ini'))) {
      const files: Record<string, string> = {};
      walk(modDir, '', files);
      mods.push({ id: entry.name, files });
    }
  }
  return { mods };
}

/**
 * Bundles the entire app (CSS + classic IIFE JS + built-in open-source demo character)
 * into a single standalone `ROA-Frame-Viewer.html` that opens cleanly via double-click (`file://`)
 * with ZERO server, ZERO internet, ZERO Node.js, and ZERO browser plugins.
 */
function singleFileOfflinePlugin(): Plugin {
  return {
    name: 'roa-single-file-offline',
    enforce: 'post',
    generateBundle(_options, bundle) {
      let jsCode = '';
      let cssCode = '';

      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) {
          jsCode += chunk.code;
          delete bundle[fileName];
        } else if (chunk.type === 'asset' && fileName.endsWith('.css')) {
          cssCode += typeof chunk.source === 'string' ? chunk.source : Buffer.from(chunk.source).toString('utf-8');
          delete bundle[fileName];
        } else if (fileName === 'index.html') {
          delete bundle[fileName];
        }
      }

      const demoJson = JSON.stringify(collectDemoPayload()).replace(/<\//g, '<\\/');
      const safeJs = jsCode.replace(/<\/script/gi, '<\\/script');
      const safeCss = cssCode.replace(/<\/style/gi, '<\\/style');

      const iconPath = path.resolve(__dirname, 'src', 'assets', 'brand-icon.png');
      const faviconTag = fs.existsSync(iconPath)
        ? `\n    <link rel="icon" type="image/png" href="data:image/png;base64,${fs.readFileSync(iconPath).toString('base64')}" />`
        : '';

      const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ROA Frame Viewer — by Nanami</title>${faviconTag}
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>window.__ROA_EMBEDDED_DEMO__ = ${demoJson};</script>
    <script>${safeJs}</script>
  </body>
</html>
`;

      this.emitFile({
        type: 'asset',
        fileName: 'ROA-Frame-Viewer.html',
        source: html,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), singleFileOfflinePlugin()],
  build: {
    outDir: 'dist-offline',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      output: {
        format: 'iife',
        inlineDynamicImports: true,
        entryFileNames: 'bundle.js',
      },
    },
  },
});
