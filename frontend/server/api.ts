// Routes /api requests to the Airtable repository. Shared by Vercel functions (api/) and the Vite dev server.
import { createAirtableRepository, HttpError } from './airtable';
import type { AirtableEnv } from './airtable';

export async function handleApi(request: Request, env: AirtableEnv): Promise<Response> {
  try {
    const repo = createAirtableRepository(env);
    const url = new URL(request.url);
    const [resource, id, ...rest] = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const method = request.method;
    if (resource === 'programs' && id === 'preview' && !rest.length && method === 'POST') return Response.json(await repo.previewProgram(await request.json()));
    if (resource === 'programs' && !id) {
      if (method === 'GET') return Response.json(await repo.listPrograms());
      if (method === 'POST') return Response.json(await repo.createProgram(await request.json()), { status: 201 });
    }
    if (resource === 'tasks' && !id && method === 'GET') return Response.json(await repo.listTasks(url.searchParams.get('ownerId') ?? undefined));
    if (resource === 'tasks' && id && !rest.length) {
      const taskId = decodeURIComponent(id);
      if (method === 'GET') return Response.json(await repo.getTask(taskId));
      if (method === 'PATCH') {
        const { status, actorId, note } = await request.json();
        return Response.json(await repo.updateTaskStatus(taskId, status, actorId, note));
      }
    }
    return Response.json({ error: 'Not found.' }, { status: 404 });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e instanceof SyntaxError ? 400 : 500;
    if (status >= 500) console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : 'Unexpected error.' }, { status });
  }
}
