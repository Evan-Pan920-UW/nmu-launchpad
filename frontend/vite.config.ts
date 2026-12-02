import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import { handleApi } from './server/api';

// Serves the same /api routes as the Vercel functions during `npm run dev`, so the Airtable token stays server-side.
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'nmu-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk);
          const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
          const request = new Request(new URL(req.url, 'http://localhost'), {
            method: req.method, headers: { 'content-type': req.headers['content-type'] ?? 'application/json', authorization: req.headers.authorization ?? '', origin: req.headers.origin ?? '' }, body: hasBody ? Buffer.concat(chunks) : undefined,
          });
          const response = await handleApi(request, env);
          res.statusCode = response.status;
          response.headers.forEach((value, key) => res.setHeader(key, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (e) { next(e); }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({ plugins: [devApi(loadEnv(mode, process.cwd(), ''))] }));
