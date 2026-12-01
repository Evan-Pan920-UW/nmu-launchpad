import type { CalendarEnv } from './calendar.js';
// Routes /api requests to the Airtable repository. Shared by Vercel functions (api/) and the Vite dev server.
import { createAirtableRepository, HttpError } from './airtable.js';
import type { AirtableEnv } from './airtable.js';
import { AuthError, corsHeaders, getViewer } from './auth.js';
import type { AuthEnv } from './auth.js';

export async function handleApi(request: Request, env: AirtableEnv & AuthEnv & CalendarEnv): Promise<Response> {
  const cors = corsHeaders(request, env);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const response = await handleRoute(request, env);
  for (const [key, value] of Object.entries(cors)) response.headers.set(key, value);
  return response;
}

async function handleRoute(request: Request, env: AirtableEnv & AuthEnv & CalendarEnv): Promise<Response> {
  try {
    // Every request must come from a signed-in Firebase user.
    const viewer = await getViewer(request, env);
    const url = new URL(request.url);
    if (url.pathname.replace(/\/+$/, '') === '/api/me') {
      if (request.method !== 'GET') return notFound();
      return Response.json(viewer);
    }
    const repo = createAirtableRepository(env);
    const [resource, id, sub, ...rest] = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const route = `${request.method} ${[resource, id && (id === 'preview' ? 'preview' : ':id'), sub].filter(Boolean).join('/')}`;
    if (rest.length) return notFound();
    // Admin-only changes.
    if (['POST programs', 'POST programs/preview', 'PATCH programs/:id/day1', 'PUT settings', 'PATCH tasks/:id/assignment'].includes(route) && !viewer.isAdmin) {
      return Response.json({ error: 'Only admins can do this.' }, { status: 403 });
    }
    // The acting user is always the signed-in user; any actorId sent by the client is ignored.
    const actorId = viewer.email;
    const body = async () => ({ ...(await request.json()), actorId });
    switch (route) {
      case 'POST programs/preview': return Response.json(await repo.previewProgram(await request.json()));
      case 'GET programs': return Response.json(await repo.listPrograms());
      case 'POST programs': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.createProgram(input, actorId), { status: 201 });
      }
      case 'PATCH programs/:id/day1': {
        const { day1 } = await body();
        await repo.updateProgramDay1(id, day1);
        return Response.json({ day1 });
      }
      case 'POST programs/:id/notes': {
        const { text, actorId } = await body();
        return Response.json(await repo.addProgramNote(id, text, actorId), { status: 201 });
      }
      case 'GET tasks': return Response.json(await repo.listTasks(url.searchParams.get('ownerId') ?? undefined));
      case 'GET tasks/:id': return Response.json(await repo.getTask(id));
      case 'PATCH tasks/:id': {
        const { status, actorId, note } = await body();
        return Response.json(await repo.updateTaskStatus(id, status, actorId, note, viewer.isAdmin));
      }
      case 'POST tasks/:id/calendar': {
        const origin = request.headers.get('Origin') ?? '';
        if (!corsHeaders(request, env)['Access-Control-Allow-Origin']) throw new HttpError(403, 'Calendar connection origin is not allowed.');
        const { code } = await body();
        return Response.json(await repo.connectTaskCalendar(id, viewer.email, code, origin));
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
    const status = e instanceof HttpError || e instanceof AuthError ? e.status : e instanceof SyntaxError ? 400 : 500;
    if (status >= 500) console.error(e);
    return Response.json({ error: e instanceof Error ? e.message : 'Unexpected error.' }, { status });
  }
}

const notFound = () => Response.json({ error: 'Not found.' }, { status: 404 });
