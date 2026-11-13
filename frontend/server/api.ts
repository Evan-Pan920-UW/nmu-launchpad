// Routes /api requests to the Airtable repository. Shared by Vercel functions (api/) and the Vite dev server.
import { createAirtableRepository, HttpError } from './airtable';
import type { AirtableEnv } from './airtable';

export async function handleApi(request: Request, env: AirtableEnv): Promise<Response> {
  try {
    const repo = createAirtableRepository(env);
    const url = new URL(request.url);
    const [resource, id, sub, ...rest] = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const route = `${request.method} ${[resource, id && (id === 'preview' ? 'preview' : ':id'), sub].filter(Boolean).join('/')}`;
    if (rest.length) return notFound();
    // actorId is the acting user's email, sent by the client until real sign-in exists.
    const body = () => request.json();
    switch (route) {
      case 'POST programs/preview': return Response.json(await repo.previewProgram(await body()));
      case 'GET programs': return Response.json(await repo.listPrograms());
      case 'POST programs': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.createProgram(input, actorId), { status: 201 });
      }
      case 'POST programs/:id/notes': {
        const { text, actorId } = await body();
        return Response.json(await repo.addProgramNote(id, text, actorId), { status: 201 });
      }
      case 'GET tasks': return Response.json(await repo.listTasks(url.searchParams.get('ownerId') ?? undefined));
      case 'GET tasks/:id': return Response.json(await repo.getTask(id));
      case 'PATCH tasks/:id': {
        const { status, actorId, note } = await body();
        return Response.json(await repo.updateTaskStatus(id, status, actorId, note));
      }
      case 'PATCH tasks/:id/assignment': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.updateTaskAssignment(id, input, actorId));
      }
      case 'GET workspace': return Response.json(await repo.getWorkspace());
      case 'POST blockers': {
        const { taskId, reason, details, actorId } = await body();
        return Response.json(await repo.reportBlocker(taskId, reason, details, actorId), { status: 201 });
      }
      case 'PATCH blockers/:id': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.resolveBlocker(id, input, actorId));
      }
      case 'PUT settings': {
        const { actorId, ...settings } = await body();
        return Response.json(await repo.saveSettings(settings, actorId));
      }
    }
    return notFound();
  } catch (e) {
    const status = e instanceof HttpError ? e.status : e instanceof SyntaxError ? 400 : 500;
    if (status >= 500) console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : 'Unexpected error.' }, { status });
  }
}

const notFound = () => Response.json({ error: 'Not found.' }, { status: 404 });
