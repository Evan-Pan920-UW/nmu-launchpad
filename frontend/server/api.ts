import type { CalendarEnv } from './calendar.js';
// Routes /api requests to the Airtable repository. Shared by Vercel functions (api/) and the Vite dev server.
import { createAirtableRepository, HttpError } from './airtable.js';
import type { AirtableEnv } from './airtable.js';
import { AuthError, corsHeaders, getViewer } from './auth.js';
import type { AuthEnv, Viewer } from './auth.js';
import type { Task } from '../src/data/demo.js';
import type { WorkspaceState } from '../src/data/workspace.js';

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
    const signedIn = await getViewer(request, env);
    const repo = createAirtableRepository(env);
    // ...and be an active member in Airtable Users (or listed in ADMIN_EMAILS).
    const viewer = await repo.authorizeViewer(signedIn);
    const url = new URL(request.url);
    if (url.pathname.replace(/\/+$/, '') === '/api/me') {
      if (request.method !== 'GET') return notFound();
      return Response.json(viewer);
    }
    const [resource, id, sub, ...rest] = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const route = `${request.method} ${[resource, id && (id === 'preview' ? 'preview' : ':id'), sub].filter(Boolean).join('/')}`;
    if (rest.length) return notFound();
    // Admin-only changes.
    if (['POST programs', 'POST programs/preview', 'PATCH programs/:id/day1', 'PUT settings', 'PATCH tasks/:id/assignment'].includes(route) && !viewer.isAdmin) {
      return Response.json({ error: 'Only admins can do this.' }, { status: 403 });
    }
    // External partners only see tasks shared with them (or assigned to them) and cannot add notes or handle blockers.
    const partner = viewer.access === 'External partner';
    if (partner && ['POST programs/:id/notes', 'POST blockers', 'PATCH blockers/:id'].includes(route)) {
      return Response.json({ error: 'External partners cannot do this.' }, { status: 403 });
    }
    const canSee = (task: Task) => !partner || viewer.sharedTaskIds?.includes(task.id) || task.ownerId.toLowerCase() === viewer.email;
    // The acting user is always the signed-in user; any actorId sent by the client is ignored.
    const actorId = viewer.email;
    const body = async () => ({ ...(await request.json()), actorId });
    switch (route) {
      case 'POST programs/preview': return Response.json(await repo.previewProgram(await request.json()));
      case 'GET programs': {
        const programs = await repo.listPrograms();
        if (!partner) return Response.json(programs);
        const visible = new Set((await repo.listTasks()).filter(canSee).map(t => t.programId));
        return Response.json(programs.filter(p => visible.has(p.id)));
      }
      case 'POST programs': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.createProgram(input, actorId), { status: 201 });
      }
      case 'PATCH programs/:id/day1': {
        const { day1, actorId } = await body();
        return Response.json(await repo.updateProgramDay1(id, day1, actorId));
      }
      case 'POST programs/:id/notes': {
        const { text, actorId } = await body();
        return Response.json(await repo.addProgramNote(id, text, actorId), { status: 201 });
      }
      case 'GET tasks': return Response.json((await repo.listTasks(url.searchParams.get('ownerId') ?? undefined)).filter(canSee));
      case 'GET tasks/:id': {
        const task = await repo.getTask(id);
        if (!canSee(task)) throw new HttpError(404, 'Task not found.');
        return Response.json(task);
      }
      case 'PATCH tasks/:id': {
        const { status, actorId, note } = await body();
        return Response.json(await repo.updateTaskStatus(id, status, actorId, note, viewer.isAdmin));
      }
      case 'POST tasks/:id': {
        if (!corsHeaders(request, env)['Access-Control-Allow-Origin']) throw new HttpError(403, 'Calendar connection origin is not allowed.');
        const { code } = await body();
        return Response.json(await repo.connectTaskCalendar(id, viewer.email, code));
      }
      case 'PATCH tasks/:id/assignment': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.updateTaskAssignment(id, input, actorId));
      }
      case 'GET workspace': {
        const state = await repo.getWorkspace();
        return Response.json(partner ? partnerWorkspace(state, (await repo.listTasks()).filter(canSee), viewer) : state);
      }
      case 'POST blockers': {
        const { taskId, reason, details, actorId } = await body();
        return Response.json(await repo.reportBlocker(taskId, reason, details, actorId, viewer.isAdmin), { status: 201 });
      }
      case 'PATCH blockers/:id': {
        const { actorId, ...input } = await body();
        return Response.json(await repo.resolveBlocker(id, input, actorId, viewer.isAdmin));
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

// What an external partner may see of the workspace: blockers and history of their visible tasks, the names of
// those tasks' owners, and no notes, templates, rules or other users' access details.
function partnerWorkspace(state: WorkspaceState, tasks: Task[], viewer: Viewer): WorkspaceState {
  const taskIds = new Set(tasks.map(t => t.id));
  const owners = new Set([viewer.email, ...tasks.map(t => t.ownerId.toLowerCase())]);
  const history = state.history.filter(e => e.taskId && taskIds.has(e.taskId));
  return {
    blockers: state.blockers.filter(b => taskIds.has(b.taskId)),
    history,
    alerts: [],
    programNotes: [],
    settings: {
      ...state.settings,
      templates: { YMCA: [], 'Non-YMCA': [] },
      rules: [],
      users: state.settings.users
        .filter(u => owners.has(u.email.toLowerCase()))
        .map(u => u.email.toLowerCase() === viewer.email ? u : { ...u, access: '', sharedTaskIds: [] }),
    },
  };
}

const notFound = () => Response.json({ error: 'Not found.' }, { status: 404 });
