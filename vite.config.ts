import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_ROOT = path.resolve(__dirname, 'demo');

function collectDemoFiles(dir: string, relBase = ''): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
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
      out.push(...collectDemoFiles(full, rel));
    } else if (entry.isFile() && !entry.name.toLowerCase().endsWith('.aseprite')) {
      out.push(rel);
    }
  }
  return out;
}

function getDemoManifest() {
  const mods: Array<{ id: string; files: string[] }> = [];
  if (fs.existsSync(DEMO_ROOT)) {
    for (const entry of fs.readdirSync(DEMO_ROOT, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const modDir = path.join(DEMO_ROOT, entry.name);
      if (fs.existsSync(path.join(modDir, 'config.ini'))) {
        mods.push({
          id: entry.name,
          files: collectDemoFiles(modDir).sort(),
        });
      }
    }
  }
  return { mods };
}

function demoAssetsPlugin(): Plugin {
  const mimeTypes: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ini': 'text/plain; charset=utf-8',
    '.gml': 'text/plain; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
  };

  return {
    name: 'roa-demo-assets',
    configureServer(server) {
      server.middlewares.use('/demo', (req, res, next) => {
        const rawUrl = (req.url || '/').split('?')[0];
        if (rawUrl === '/manifest.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(getDemoManifest()));
          return;
        }
        const safeRel = decodeURIComponent(rawUrl).replace(/^\/+/, '');
        const fullPath = path.resolve(DEMO_ROOT, safeRel);
        if (!fullPath.startsWith(DEMO_ROOT) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
          next();
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
        fs.createReadStream(fullPath).pipe(res);
      });
    },
    generateBundle() {
      const manifest = getDemoManifest();
      this.emitFile({
        type: 'asset',
        fileName: 'demo/manifest.json',
        source: JSON.stringify(manifest),
      });
      for (const mod of manifest.mods) {
        for (const rel of mod.files) {
          const fullPath = path.join(DEMO_ROOT, mod.id, rel);
          this.emitFile({
            type: 'asset',
            fileName: `demo/${mod.id}/${rel}`,
            source: fs.readFileSync(fullPath),
          });
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), demoAssetsPlugin()],
  server: {
    port: 5173,
    strictPort: false,
    watch: {
      ignored: ['**/docs/**', '**/dist-offline/**', '**/legacy_prototype/**'],
    },
  },
});
