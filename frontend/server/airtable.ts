// Server-only Airtable repository. Never import this from browser code: it reads the Airtable token.
// Follows NMU's base structure: Template List → Steps (Days, Roles, Dependancies) define a timeline;
// Region → Site → Session is a project ("program" in the app); Work is one Step for one Session.
import { addDays, statuses, validateInput } from '../src/data/demo';
import type { Program, ProgramInput, Status, Task } from '../src/data/demo';

export type AirtableEnv = { AIRTABLE_TOKEN?: string; AIRTABLE_BASE_ID?: string };
type AirtableRecord = { id: string; fields: Record<string, unknown> };

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const text = (value: unknown) => typeof value === 'string' ? value : '';
const ids = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const first = (value: unknown) => ids(value)[0] ?? '';
const byId = (records: AirtableRecord[]) => new Map(records.map(r => [r.id, r]));
const quote = (value: string) => `'${value.replace(/['\\]/g, '\\$&')}'`;
const usDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
// Notes are one multiline Airtable field; a blank line separates entries.
const splitNotes = (value: unknown) => text(value).split('\n\n').map(n => n.trim()).filter(Boolean);
// App site types ↔ NMU Template List names.
const templateNames: Record<Program['siteType'], string> = { YMCA: 'YMCA', 'Non-YMCA': 'NonYMCA' };

export function createAirtableRepository(env: AirtableEnv) {
  const { AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: baseId } = env;
  if (!token || !baseId) throw new HttpError(500, 'Airtable is not configured on the server (AIRTABLE_TOKEN, AIRTABLE_BASE_ID).');

  async function airtable(path: string, method = 'GET', body?: unknown) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`https://api.airtable.com/v0/${baseId}/${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
      });
      // Airtable allows 5 requests per second per base; back off and retry when throttled.
      if (res.status === 429 && attempt <= 3) { await new Promise(r => setTimeout(r, 1000 * attempt)); continue; }
      const data = await res.json();
      if (res.ok) return data;
      // Airtable reports an unknown record ID as 403 INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND.
      const notFound = res.status === 404 || data.error?.type === 'INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND';
      throw new HttpError(notFound ? 404 : 502, `Airtable error: ${data.error?.message ?? data.error?.type ?? res.status}`);
    }
  }
  async function list(table: string, params: Record<string, string> = {}) {
    const records: AirtableRecord[] = [];
    let offset = '';
    do {
      const query = new URLSearchParams({ ...params, ...(offset && { offset }) });
      const page = await airtable(`${encodeURIComponent(table)}?${query}`);
      records.push(...page.records);
      offset = page.offset ?? '';
    } while (offset);
    return records;
  }
  async function create(table: string, records: Record<string, unknown>[]) {
    const created: AirtableRecord[] = [];
    for (let i = 0; i < records.length; i += 10) {
      created.push(...(await airtable(encodeURIComponent(table), 'POST', { typecast: true, records: records.slice(i, i + 10).map(fields => ({ fields })) })).records);
    }
    return created;
  }

  async function loadTasks() {
    const [work, steps, users] = await Promise.all([list('Work', { 'sort[0][field]': 'Due Date' }), list('Steps'), list('Users')]);
    const stepMap = byId(steps);
    const userMap = byId(users);
    // Work for the same session, keyed by step, resolves step-level Dependancies to task IDs.
    const workBySessionStep = new Map(work.map(w => [`${first(w.fields.Session)}:${first(w.fields.Steps)}`, w.id]));
    return work.map((w): Task => {
      const step = stepMap.get(first(w.fields.Steps));
      const sessionId = first(w.fields.Session);
      return {
        id: w.id, name: text(step?.fields['Short Description']), programId: sessionId, dueDate: text(w.fields['Due Date']),
        status: statuses.includes(w.fields.Status as Status) ? w.fields.Status as Status : 'Not Started',
        ownerId: text(userMap.get(first(w.fields.Assignee))?.fields['Email Address']),
        description: text(step?.fields['Long Description']), offsetDays: -Number(step?.fields.Days ?? 0),
        dependencyIds: ids(step?.fields.Dependancies).map(id => workBySessionStep.get(`${sessionId}:${id}`)).filter((id): id is string => !!id),
        notes: splitNotes(w.fields.Notes),
      };
    });
  }

  function cleanInput(input: ProgramInput): ProgramInput {
    const clean = { name: String(input?.name ?? '').trim(), location: String(input?.location ?? '').trim(), day1: String(input?.day1 ?? ''), siteType: input?.siteType };
    try { validateInput(clean); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); }
    return clean;
  }
  // The template's steps in order, each with its role and the first active user holding that role.
  async function loadPlan(siteType: Program['siteType']) {
    const [templates, steps, roles, users] = await Promise.all([list('Template List'), list('Steps'), list('Roles'), list('Users')]);
    const templateName = templateNames[siteType];
    const template = templates.find(t => text(t.fields['List Name (Unique)']) === templateName);
    if (!template) throw new HttpError(400, `Template List has no "${templateName}" template.`);
    const roleMap = byId(roles);
    const plan = steps.filter(s => ids(s.fields.Template).includes(template.id))
      .sort((a, b) => Number(a.fields.Order ?? 0) - Number(b.fields.Order ?? 0))
      .map(step => {
        const roleId = first(step.fields.Roles);
        const user = users.find(u => u.fields.Status === 'Active' && ids(u.fields.Roles).includes(roleId));
        return { step, role: text(roleMap.get(roleId)?.fields['Role Name']), user };
      });
    if (!plan.length) throw new HttpError(400, `The "${templateName}" template has no steps.`);
    return { template, plan };
  }
  type Plan = Awaited<ReturnType<typeof loadPlan>>['plan'];
  function timeline(plan: Plan, day1: string, programId: string, idOf: (index: number) => string): Task[] {
    const index = new Map(plan.map(({ step }, i) => [step.id, i]));
    return plan.map(({ step, role, user }, i) => ({
      id: idOf(i), name: text(step.fields['Short Description']), programId, dueDate: addDays(day1, -Number(step.fields.Days ?? 0)), status: 'Not Started',
      ownerId: text(user?.fields['Email Address']), role, description: text(step.fields['Long Description']), offsetDays: -Number(step.fields.Days ?? 0),
      dependencyIds: ids(step.fields.Dependancies).filter(id => index.has(id)).map(id => idOf(index.get(id)!)), notes: [],
    }));
  }
  async function findOrCreate(table: string, formula: string, fields: Record<string, unknown>) {
    const [found] = await list(table, { filterByFormula: formula, maxRecords: '1' });
    return found ?? (await create(table, [fields]))[0];
  }

  async function getTask(id: string) {
    const task = /^rec[A-Za-z0-9]{14}$/.test(id) && (await loadTasks()).find(t => t.id === id);
    if (!task) throw new HttpError(404, 'Task not found.');
    return task;
  }

  return {
    async listPrograms() {
      const [sessions, sites, templates] = await Promise.all([list('Session', { 'sort[0][field]': 'Start Date' }), list('Site'), list('Template List')]);
      const siteMap = byId(sites);
      const templateMap = byId(templates);
      return sessions.map((session): Program => {
        const site = siteMap.get(first(session.fields.Site));
        const templateName = text(templateMap.get(first(site?.fields.Template))?.fields['List Name (Unique)']);
        return { id: session.id, name: text(site?.fields['Program Name']), location: text(site?.fields['Program Location']), day1: text(session.fields['Start Date']), siteType: templateName === templateNames.YMCA ? 'YMCA' : 'Non-YMCA' };
      });
    },
    async listTasks(ownerId?: string) {
      const tasks = await loadTasks();
      return ownerId ? tasks.filter(t => t.ownerId === ownerId) : tasks;
    },
    getTask,
    async previewProgram(input: ProgramInput) {
      const clean = cleanInput(input);
      const { plan } = await loadPlan(clean.siteType);
      return timeline(plan, clean.day1, 'preview', i => `preview-${i + 1}`);
    },
    async createProgram(input: ProgramInput) {
      const clean = cleanInput(input);
      const { template, plan } = await loadPlan(clean.siteType);
      // Region names follow NMU's "Seattle WA" style.
      const regionName = clean.location.replace(/,/g, '');
      const region = await findOrCreate('Region', `{Name} = ${quote(regionName)}`, { Name: regionName });
      const siteName = `${regionName} - ${clean.name}`;
      const site = await findOrCreate('Site', `{Region Site} = ${quote(siteName)}`, { 'Region Site': siteName, 'Program Name': clean.name, 'Program Location': clean.location, Region: [region.id], Template: [template.id] });
      const sessionName = `${usDate(clean.day1)} - ${siteName}`;
      const [session] = await create('Session', [{ 'Session Name': sessionName, 'Start Date': clean.day1, Site: [site.id], Status: 'Planned' }]);
      let work: AirtableRecord[];
      try {
        work = await create('Work', plan.map(({ step, user }) => ({
          Unique: `${sessionName} - ${text(step.fields.Unique)}`, Steps: [step.id], Session: [session.id], 'Due Date': addDays(clean.day1, -Number(step.fields.Days ?? 0)),
          Status: 'Not Started', ...(user && { Assignee: [user.id] }),
        })));
      } catch (e) {
        // Don't leave a session without its tasks.
        await airtable(`Session/${session.id}`, 'DELETE').catch(() => {});
        throw e;
      }
      const program: Program = { id: session.id, name: clean.name, location: clean.location, day1: clean.day1, siteType: clean.siteType };
      return { program, tasks: timeline(plan, clean.day1, session.id, i => work[i].id) };
    },
    async updateTaskStatus(id: string, status: Status, actorId: string, note = '') {
      if (!statuses.includes(status)) throw new HttpError(400, 'Invalid task status.');
      if (!/^rec[A-Za-z0-9]{14}$/.test(id)) throw new HttpError(404, 'Task not found.');
      const record: AirtableRecord = await airtable(`Work/${id}`).catch(e => { throw e.status === 404 ? new HttpError(404, 'Task not found.') : e; });
      const assignee = first(record.fields.Assignee);
      const email = assignee ? text((await airtable(`Users/${assignee}`)).fields['Email Address']) : '';
      // Mock ownership check only; real permissions need server-side authentication.
      if (!email || email !== actorId) throw new HttpError(403, 'Only the task owner can edit this task.');
      const entry = String(note ?? '').trim().replace(/\n{2,}/g, '\n');
      const notes = entry ? [...splitNotes(record.fields.Notes), entry].join('\n\n') : text(record.fields.Notes);
      const completed = status === 'Completed' ? text(record.fields['Completed Date']) || new Date().toISOString().slice(0, 10) : null;
      await airtable(`Work/${id}`, 'PATCH', { fields: { Status: status, Notes: notes, 'Completed Date': completed } });
      return getTask(id);
    },
  };
}
