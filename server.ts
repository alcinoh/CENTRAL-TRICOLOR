import 'dotenv/config';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './src/server/createApp';

// Load .env.local if present without overwriting existing process.env secrets
dotenv.config({ path: '.env.local', override: false });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function resolveProjectRoot(): string {
  // Works both when running from root (server.ts) and compiled dist-server/server.mjs
  if (fs.existsSync(path.resolve(__dirname, 'dist')) || fs.existsSync(path.resolve(__dirname, 'package.json'))) {
    return __dirname;
  }
  return path.resolve(__dirname, '..');
}

async function startServer() {
  const projectRoot = resolveProjectRoot();
  const app = createApiApp({ isProduction });

  if (isProduction) {
    const distDir = path.resolve(projectRoot, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    if (fs.existsSync(distDir) && fs.existsSync(indexHtmlPath)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(indexHtmlPath);
      });
    } else {
      // API-only BFF hosting mode when static frontend build is omitted
      app.get('/', (_req, res) => {
        res.status(200).json({
          service: 'CENTRAL TRICOLOR BFF',
          status: 'ok',
        });
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    const publicAssetsDir = path.resolve(projectRoot, 'public/assets');
    if (!fs.existsSync(publicAssetsDir)) {
      fs.mkdirSync(publicAssetsDir, { recursive: true });
    }
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`CENTRAL TRICOLOR server listening on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down CENTRAL TRICOLOR server...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8_000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start CENTRAL TRICOLOR server:', err instanceof Error ? err.message : 'unknown error');
  process.exit(1);
});

