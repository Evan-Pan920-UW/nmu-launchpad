import { createCalendar, type CalendarEnv } from './calendar.js';
import type { Access, Viewer } from './auth.js';
// Server-only Airtable repository. Never import this from browser code: it reads the Airtable token.
// Follows NMU's base structure: Template List → Steps (Days, Roles, Dependancies) define a timeline;
// Region → Site → Session is a project ("program" in the app); Work is one Step for one Session.
// Workspace features add Blockers, History, Program Notes, Notification Rules and Workspace Settings.
import { addDays, statuses, validDate, validateInput } from '../src/data/demo.js';
import type { Program, ProgramInput, Status, Task } from '../src/data/demo.js';
import { alertsFor, assertDependencies, validateSettings } from '../src/data/workspace.js';
import type { Blocker, HistoryEvent, ResolveInput, TaskOverride, TeamUser, TemplateTask, WorkspaceSettings, WorkspaceState } from '../src/data/workspace.js';

export type AirtableEnv = { AIRTABLE_TOKEN?: string; AIRTABLE_BASE_ID?: string };
type AirtableRecord = { id: string; fields: Record<string, unknown> };
type SiteType = Program['siteType'];
type ProgramNote = WorkspaceState['programNotes'][number];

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
const isRecordId = (id: string) => /^rec[A-Za-z0-9]{14}$/.test(id);
const now = () => new Date().toISOString();
const newest = (field: string) => (a: AirtableRecord, b: AirtableRecord) => text(b.fields[field]).localeCompare(text(a.fields[field]));
// Notes are one multiline Airtable field; a blank line separates entries.
const splitNotes = (value: unknown) => text(value).split('\n\n').map(n => n.trim()).filter(Boolean);
const badRequest = (action: () => void) => { try { action(); } catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); } };
// App site types ↔ NMU Template List names.
const siteTypes: SiteType[] = ['YMCA', 'Non-YMCA'];
const templateNames: Record<SiteType, string> = { YMCA: 'YMCA', 'Non-YMCA': 'NonYMCA' };
// Session Status ↔ the app's project phase.
const phases: Record<string, Program['phase']> = { Planned: 'Upcoming', Active: 'Active', Completed: 'Archived' };

// Airtable allows 5 requests per second per base and locks a base out for 30 seconds after a 429, so requests are spaced out.
let nextSlot = 0;
async function throttle() {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + 220;
  if (wait) await new Promise(r => setTimeout(r, wait));
}

export function createAirtableRepository(env: AirtableEnv & CalendarEnv) {
  const { AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: baseId } = env;
  if (!token || !baseId) throw new HttpError(500, 'Airtable is not configured on the server (AIRTABLE_TOKEN, AIRTABLE_BASE_ID).');

  async function airtable(path: string, method = 'GET', body?: unknown) {
    for (let attempt = 1; ; attempt++) {
      await throttle();
      const res = await fetch(`https://api.airtable.com/v0/${baseId}/${path}`, {
        method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
      });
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
  // Writes go in batches of 10, Airtable's per-request limit.
  async function write(table: string, method: 'POST' | 'PATCH', records: { id?: string; fields: Record<string, unknown> }[]) {
    const written: AirtableRecord[] = [];
    for (let i = 0; i < records.length; i += 10) {
      written.push(...(await airtable(encodeURIComponent(table), method, { typecast: true, records: records.slice(i, i + 10) })).records);
    }
    return written;
  }
  const create = (table: string, records: Record<string, unknown>[]) => write(table, 'POST', records.map(fields => ({ fields })));
  const update = (table: string, records: { id: string; fields: Record<string, unknown> }[]) => write(table, 'PATCH', records);
  async function remove(table: string, recordIds: string[]) {
    for (let i = 0; i < recordIds.length; i += 10) {
      await airtable(`${encodeURIComponent(table)}?${recordIds.slice(i, i + 10).map(id => `records[]=${id}`).join('&')}`, 'DELETE');
    }
  }
  async function find(table: string, id: string, message: string): Promise<AirtableRecord> {
    if (!isRecordId(id)) throw new HttpError(404, message);
    return airtable(`${encodeURIComponent(table)}/${id}`).catch(e => { throw e.status === 404 ? new HttpError(404, message) : e; });
  }

  const userName = (user?: AirtableRecord) => user ? [text(user.fields['First Name']), text(user.fields['Last Name'])].filter(Boolean).join(' ') : '';
  const userByEmail = (users: AirtableRecord[], email: string) => users.find(u => text(u.fields['Email Address']).toLowerCase() === email.trim().toLowerCase());
  // actorId is the signed-in user's email (set by server/api.ts from the Firebase token).
  async function personName(actorId: unknown) {
    const email = String(actorId ?? '').trim();
    if (!email) return 'Unknown user';
    const [user] = await list('Users', { filterByFormula: `LOWER({Email Address}) = ${quote(email.toLowerCase())}`, maxRecords: '1' });
    return userName(user) || email;
  }
  // History is a log: if writing it fails, the change it describes has already been saved, so log the error and carry on.
  async function recordHistory(event: Omit<HistoryEvent, 'id' | 'at'>) {
    await create('History', [{ Event: event.event, At: now(), Person: event.person, Session: event.programId ? [event.programId] : [], Work: event.taskId ? [event.taskId] : [], Detail: event.detail }])
      .catch(e => console.error('Could not record history', e));
  }

  async function loadTasks() {
    const [work, steps, users, roles] = await Promise.all([list('Work', { 'sort[0][field]': 'Due Date' }), list('Steps'), list('Users'), list('Roles')]);
    const stepMap = byId(steps);
    const userMap = byId(users);
    const roleMap = byId(roles);
    // Work created before Work.Dependancies existed falls back to the step's prerequisites in the same session.
    const workBySessionStep = new Map(work.map(w => [`${first(w.fields.Session)}:${first(w.fields.Steps)}`, w.id]));
    return work.map((w): Task => {
      const step = stepMap.get(first(w.fields.Steps));
      const sessionId = first(w.fields.Session);
      const own = ids(w.fields.Dependancies);
      return {
        id: w.id, name: text(step?.fields['Short Description']), programId: sessionId, dueDate: text(w.fields['Due Date']),
        status: statuses.includes(w.fields.Status as Status) ? w.fields.Status as Status : 'Not Started',
        ownerId: text(userMap.get(first(w.fields.Assignee))?.fields['Email Address']),
        role: text(roleMap.get(first(step?.fields.Roles))?.fields['Role Name']) || undefined,
        description: text(step?.fields['Long Description']), documentUrl: text(step?.fields['Document URL']) || undefined, offsetDays: -Number(step?.fields.Days ?? 0),
        dependencyIds: own.length ? own : ids(step?.fields.Dependancies).map(id => workBySessionStep.get(`${sessionId}:${id}`)).filter((id): id is string => !!id),
        notes: splitNotes(w.fields.Notes),
      };
    });
  }
  // Same rule everywhere a task changes: its owner or an admin.
  function assertCanEdit(task: Task, actorId: unknown, isAdmin: boolean) {
    if (!isAdmin && task.ownerId.toLowerCase() !== String(actorId ?? '').toLowerCase()) throw new HttpError(403, 'Only the task owner or an admin can edit this task.');
  }
  async function getTask(id: string) {
    const task = isRecordId(id) && (await loadTasks()).find(t => t.id === id);
    if (!task) throw new HttpError(404, 'Task not found.');
    return task;
  }

  function cleanInput(input: ProgramInput): ProgramInput {
    const clean = { name: String(input?.name ?? '').trim(), location: String(input?.location ?? '').trim(), day1: String(input?.day1 ?? ''), siteType: input?.siteType };
    badRequest(() => validateInput(clean));
    return clean;
  }
  const stepsOf = (steps: AirtableRecord[], template: AirtableRecord) => steps.filter(s => ids(s.fields.Template).includes(template.id))
    .sort((a, b) => Number(a.fields.Order ?? 0) - Number(b.fields.Order ?? 0));
  // The template's steps in order, each with its role and the first active user holding that role.
  async function loadPlan(siteType: SiteType) {
    const [templates, steps, roles, users] = await Promise.all([list('Template List'), list('Steps'), list('Roles'), list('Users')]);
    const templateName = templateNames[siteType];
    const template = templates.find(t => text(t.fields['List Name (Unique)']) === templateName);
    if (!template) throw new HttpError(400, `Template List has no "${templateName}" template.`);
    const roleMap = byId(roles);
    const plan = stepsOf(steps, template).map(step => {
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
      ownerId: text(user?.fields['Email Address']), role, description: text(step.fields['Long Description']), documentUrl: text(step.fields['Document URL']) || undefined, offsetDays: -Number(step.fields.Days ?? 0),
      dependencyIds: ids(step.fields.Dependancies).filter(id => index.has(id)).map(id => idOf(index.get(id)!)), notes: [],
    }));
  }
  async function findOrCreate(table: string, formula: string, fields: Record<string, unknown>) {
    const [found] = await list(table, { filterByFormula: formula, maxRecords: '1' });
    return found ?? (await create(table, [fields]))[0];
  }

  const toBlocker = (r: AirtableRecord): Blocker => ({
    id: r.id, taskId: first(r.fields.Work), reason: text(r.fields.Reason), details: text(r.fields.Details), reportedAt: text(r.fields['Reported At']),
    resolvedAt: text(r.fields['Resolved At']) || undefined, resolution: text(r.fields.Resolution) || undefined, supportingUrl: text(r.fields['Supporting URL']) || undefined,
  });
  const openBlocker = async (taskId: string) => (await list('Blockers')).map(toBlocker).find(b => b.taskId === taskId && !b.resolvedAt);
  const toNote = (r: AirtableRecord): ProgramNote => ({ id: r.id, programId: first(r.fields.Session), text: text(r.fields.Note), person: text(r.fields.Person), at: text(r.fields.At) });

  // Admin settings: templates are the Steps of each Template List record; users, rules and delivery settings have their own tables.
  async function loadSettings(): Promise<WorkspaceSettings> {
    const [templates, steps, roles, users, rules, config] = await Promise.all([
      list('Template List'), list('Steps'), list('Roles'), list('Users'), list('Notification Rules', { 'sort[0][field]': 'Order' }), list('Workspace Settings', { maxRecords: '1' }),
    ]);
    const roleMap = byId(roles);
    const roleName = (r: AirtableRecord) => text(roleMap.get(first(r.fields.Roles))?.fields['Role Name']);
    const templateOf = (siteType: SiteType) => templates.find(t => text(t.fields['List Name (Unique)']) === templateNames[siteType]);
    return {
      templates: Object.fromEntries(siteTypes.map(siteType => {
        const template = templateOf(siteType);
        return [siteType, template ? stepsOf(steps, template).map((step): TemplateTask => ({
          id: step.id, name: text(step.fields['Short Description']), role: roleName(step), days: -Number(step.fields.Days ?? 0),
          dependencyId: first(step.fields.Dependancies), instructions: text(step.fields['Long Description']), documentUrl: text(step.fields['Document URL']),
        })) : []];
      })),
      templateVersions: Object.fromEntries(siteTypes.map(siteType => [siteType, Number(templateOf(siteType)?.fields.Version ?? 1)])),
      users: users.map((u): TeamUser => {
        const email = text(u.fields['Email Address']);
        return { id: email || u.id, name: userName(u) || email, email, access: text(u.fields.Rights) || 'Staff', role: roleName(u), state: text(u.fields.Status) || 'Active', sharedTaskIds: ids(u.fields['Shared Tasks']) };
      }),
      rules: rules.map(r => ({ event: text(r.fields.Event), email: !!r.fields.Email, inApp: !!r.fields['In App'], recipient: text(r.fields.Recipient) })),
      deliveryTime: text(config[0]?.fields['Delivery Time']) || '08:00',
      timezone: text(config[0]?.fields.Timezone) || 'America/Los_Angeles',
    };
  }
  // A changed template is written as new Step records so existing programs keep the steps they were generated from.
  // Old steps with Work are detached from the template; unused old steps are deleted.
  async function saveTemplate(siteType: SiteType, rows: TemplateTask[], current: TemplateTask[]) {
    const [templates, work] = await Promise.all([list('Template List'), list('Work', { 'fields[]': 'Steps' })]);
    const name = templateNames[siteType];
    const template = templates.find(t => text(t.fields['List Name (Unique)']) === name) ?? (await create('Template List', [{ 'List Name (Unique)': name, Status: 'Active' }]))[0];
    const fields = (row: TemplateTask, i: number) => ({
      Unique: `${name}-${i + 1} | ${-row.days}`, 'Short Description': row.name.trim(), 'Long Description': row.instructions, Days: -row.days, Order: i + 1,
      Template: [template.id], Roles: row.role ? [row.role] : [], 'Document URL': row.documentUrl?.trim() || null,
    });
    const created = await create('Steps', rows.map(fields));
    const newId = new Map(rows.map((row, i) => [row.id, created[i].id]));
    await update('Steps', rows.filter(row => row.dependencyId).map(row => ({ id: newId.get(row.id)!, fields: { Dependancies: [newId.get(row.dependencyId)!] } })));
    const used = new Set(work.flatMap(w => ids(w.fields.Steps)));
    const old = current.map(row => row.id);
    await update('Steps', old.filter(id => used.has(id)).map(id => ({ id, fields: { Template: [] } })));
    await remove('Steps', old.filter(id => !used.has(id)));
    await update('Template List', [{ id: template.id, fields: { Version: Number(template.fields.Version ?? 1) + 1 } }]);
  }

  return {
    // Only active people in the Users table may use the app. ADMIN_EMAILS (already in viewer.isAdmin) always gets in,
    // so admins cannot lock themselves out; Users.Rights = Admin also grants admin.
    // Rights: Admin | Staff (default) | External partner (sees only tasks shared with them or assigned to them).
    async authorizeViewer(viewer: Viewer): Promise<Viewer> {
      const [user] = await list('Users', { filterByFormula: `LOWER({Email Address}) = ${quote(viewer.email.toLowerCase())}`, maxRecords: '1' });
      const active = !!user && (text(user.fields.Status) || 'Active') === 'Active';
      if (!active && !viewer.isAdmin) throw new HttpError(403, 'Your account does not have access to Launchpad. Ask an admin to add you.');
      const rights = active ? text(user?.fields.Rights) : '';
      const isAdmin = viewer.isAdmin || rights === 'Admin';
      const access: Access = isAdmin ? 'Admin' : rights === 'External partner' ? 'External partner' : 'Staff';
      return { email: viewer.email, isAdmin, access, sharedTaskIds: active ? ids(user?.fields['Shared Tasks']) : [] };
    },
    async listPrograms() {
      const [sessions, sites, templates] = await Promise.all([list('Session', { 'sort[0][field]': 'Start Date' }), list('Site'), list('Template List')]);
      const siteMap = byId(sites);
      const templateMap = byId(templates);
      return sessions.map((session): Program => {
        const site = siteMap.get(first(session.fields.Site));
        const templateName = text(templateMap.get(first(site?.fields.Template))?.fields['List Name (Unique)']);
        return {
          id: session.id, name: text(site?.fields['Program Name']), location: text(site?.fields['Program Location']), day1: text(session.fields['Start Date']),
          siteType: templateName === templateNames.YMCA ? 'YMCA' : 'Non-YMCA', phase: phases[text(session.fields.Status)] ?? 'Upcoming',
        };
      });
    },
    async listTasks(ownerId?: string) {
      const tasks = await loadTasks();
      return ownerId ? tasks.filter(t => t.ownerId.toLowerCase() === ownerId.toLowerCase()) : tasks;
    },
    getTask,
    async previewProgram(input: ProgramInput) {
      const clean = cleanInput(input);
      const { plan } = await loadPlan(clean.siteType);
      return timeline(plan, clean.day1, 'preview', i => `preview-${i + 1}`);
    },
    async createProgram(input: ProgramInput, actorId?: string) {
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
      const program: Program = { id: session.id, name: clean.name, location: clean.location, day1: clean.day1, siteType: clean.siteType, phase: 'Upcoming' };
      const tasks = timeline(plan, clean.day1, session.id, i => work[i].id);
      // Each task keeps its own prerequisites so they can be edited per program.
      await update('Work', tasks.filter(t => t.dependencyIds.length).map(t => ({ id: t.id, fields: { Dependancies: t.dependencyIds } })));
      await recordHistory({ person: await personName(actorId), programId: session.id, event: 'Program created', detail: `${program.name}: ${tasks.length} tasks generated.` });
      return { program, tasks };
    },
    // Existing task deadlines are left alone; admins adjust them in Assignments & deadlines.
    async updateProgramDay1(id: string, day1: string, actorId?: string) {
      if (typeof day1 !== 'string' || !validDate(day1)) throw new HttpError(400, 'Enter a valid start date.');
      const session = await find('Session', id, 'Program not found.');
      const before = text(session.fields['Start Date']);
      await update('Session', [{ id: session.id, fields: { 'Start Date': day1 } }]);
      const program = (await this.listPrograms()).find(p => p.id === session.id);
      if (!program) throw new HttpError(404, 'Program not found.');
      if (before !== day1) await recordHistory({ person: await personName(actorId), programId: session.id, event: 'Program start date changed', detail: `${program.name}: ${before || 'none'} → ${day1}.` });
      return program;
    },
    async updateTaskStatus(id: string, status: Status, actorId: string, note = '', isAdmin = false) {
      if (!statuses.includes(status)) throw new HttpError(400, 'Invalid task status.');
      const record = await find('Work', id, 'Task not found.');
      const assignee = first(record.fields.Assignee);
      const owner: AirtableRecord | undefined = assignee ? await airtable(`Users/${assignee}`) : undefined;
      if (!isAdmin && text(owner?.fields['Email Address']).toLowerCase() !== actorId.toLowerCase()) throw new HttpError(403, 'Only the task owner or an admin can edit this task.');
      const entry = String(note ?? '').trim().replace(/\n{2,}/g, '\n');
      const blocker = await openBlocker(id);
      if (blocker && status !== 'Blocked') throw new HttpError(400, 'Resolve the open blocker in Task Blockers before changing this status.');
      const task = await getTask(id);
      const person = await personName(actorId);
      if (status === 'Blocked' && !blocker) {
        await create('Blockers', [{ Reason: 'Owner marked blocked', Work: [id], Details: entry || 'The task owner marked this task as blocked.', 'Reported At': now(), 'Reported By': actorId }]);
        await recordHistory({ person, programId: task.programId, taskId: id, event: 'Blocker reported', detail: `${task.name}: ${entry || 'Owner marked blocked'}` });
      }
      const notes = entry ? [...splitNotes(record.fields.Notes), entry].join('\n\n') : text(record.fields.Notes);
      const completed = status === 'Completed' ? text(record.fields['Completed Date']) || now().slice(0, 10) : null;
      await airtable(`Work/${id}`, 'PATCH', { fields: { Status: status, Notes: notes, 'Completed Date': completed } });
      await recordHistory({ person, programId: task.programId, taskId: id, event: 'Status changed', detail: `${task.name}: ${task.status} → ${status}.${entry ? ` Note: ${entry}` : ''}` });
      return getTask(id);
    },

    async getWorkspace(): Promise<WorkspaceState> {
      const [blockers, history, notes, settings] = await Promise.all([list('Blockers'), list('History'), list('Program Notes'), loadSettings()]);
      const events = history.sort(newest('At')).map((r): HistoryEvent => ({
        id: r.id, at: text(r.fields.At), person: text(r.fields.Person), programId: first(r.fields.Session), taskId: first(r.fields.Work) || undefined, event: text(r.fields.Event), detail: text(r.fields.Detail),
      }));
      return {
        blockers: blockers.sort(newest('Reported At')).map(toBlocker),
        history: events,
        settings,
        alerts: events.filter(e => alertsFor(settings.rules, e.event)).map(e => `${e.event}: ${e.detail}`),
        programNotes: notes.sort(newest('At')).map(toNote),
      };
    },
    async addProgramNote(programId: string, note: string, actorId?: string) {
      const body = String(note ?? '').trim();
      if (!body) throw new HttpError(400, 'Choose a program and enter a note.');
      await find('Session', programId, 'Program not found.');
      const person = await personName(actorId);
      const [record] = await create('Program Notes', [{ Note: body, Session: [programId], Person: person, At: now() }]);
      await recordHistory({ person, programId, event: 'Note added', detail: body });
      return toNote(record);
    },
    async reportBlocker(taskId: string, reason: string, details: string, actorId: string, isAdmin = false) {
      const task = await getTask(taskId);
      assertCanEdit(task, actorId, isAdmin);
      if (task.status === 'Completed') throw new HttpError(400, 'Choose an open task.');
      const [cleanReason, cleanDetails] = [String(reason ?? '').trim(), String(details ?? '').trim()];
      if (!cleanReason || !cleanDetails) throw new HttpError(400, 'Enter a reason and details.');
      if (await openBlocker(taskId)) throw new HttpError(409, 'This task already has an open blocker.');
      const [record] = await create('Blockers', [{ Reason: cleanReason, Work: [taskId], Details: cleanDetails, 'Reported At': now(), 'Reported By': String(actorId ?? '') }]);
      await update('Work', [{ id: taskId, fields: { Status: 'Blocked', 'Completed Date': null } }]);
      await recordHistory({ person: await personName(actorId), programId: task.programId, taskId, event: 'Blocker reported', detail: `${task.name}: ${cleanReason}. ${cleanDetails}` });
      return toBlocker(record);
    },
    async resolveBlocker(id: string, input: ResolveInput, actorId: string, isAdmin = false) {
      const blocker = toBlocker(await find('Blockers', id, 'Open blocker not found.'));
      if (blocker.resolvedAt) throw new HttpError(400, 'Open blocker not found.');
      const resolution = String(input?.resolution ?? '').trim();
      const supportingUrl = String(input?.supportingUrl ?? '').trim();
      if (!resolution || !['Not Started', 'In Progress', 'Completed'].includes(input?.status)) throw new HttpError(400, 'Enter a resolution and a new task status.');
      if (supportingUrl && !/^https?:\/\//i.test(supportingUrl)) throw new HttpError(400, 'Enter an http or https document link.');
      const task = await getTask(blocker.taskId);
      assertCanEdit(task, actorId, isAdmin);
      const work = await find('Work', task.id, 'Task not found.');
      const [record] = await update('Blockers', [{ id, fields: { 'Resolved At': now(), Resolution: resolution, 'Supporting URL': supportingUrl || null } }]);
      // Keep an earlier completion date rather than overwriting it with today.
      const completed = input.status === 'Completed' ? text(work.fields['Completed Date']) || now().slice(0, 10) : null;
      await update('Work', [{ id: task.id, fields: { Status: input.status, 'Completed Date': completed } }]);
      await recordHistory({ person: await personName(actorId), programId: task.programId, taskId: task.id, event: 'Blocker resolved', detail: `${task.name}: ${resolution} Status → ${input.status}.` });
      return toBlocker(record);
    },
    async connectTaskCalendar(id: string, actorId: string, code: string) {
      const task = await getTask(id);
      const owner = actorId.toLowerCase();
      if (task.ownerId.toLowerCase() !== owner) throw new HttpError(403, 'Only the task owner can connect their calendar.');
      if (typeof code !== 'string' || !code) throw new HttpError(400, 'Missing Google authorization.');
      const context = `${id}:${owner}`;
      const calendar = createCalendar(env);
      // Reuse this user's refresh token from another task if Google does not issue a new one.
      const connected = await list('Work', { filterByFormula: `{Calendar Connection} != ''` });
      const previous = connected.map(r => {
        try { return { id: r.id, ...JSON.parse(text(r.fields['Calendar Connection'])) as { owner: string; encryptedToken: string } }; } catch { return undefined; }
      }).find(c => c && c.owner === owner && c.id !== id);
      const encryptedToken = await calendar.authorize(code, context, previous && { encryptedToken: previous.encryptedToken, context: `${previous.id}:${owner}` });
      const event = await calendar.sync(task, encryptedToken, context);
      await update('Work', [{ id, fields: { 'Calendar Connection': JSON.stringify({ owner: actorId.toLowerCase(), encryptedToken }) } }]);
      return event;
    },
    async updateTaskAssignment(id: string, input: TaskOverride, actorId?: string) {
      const dueDate = String(input?.dueDate ?? '');
      const reason = String(input?.reason ?? '').trim();
      if (!validDate(dueDate) || !reason) throw new HttpError(400, 'Enter a valid deadline and reason.');
      const [tasks, users] = await Promise.all([loadTasks(), list('Users')]);
      const task = tasks.find(t => t.id === id);
      if (!task) throw new HttpError(404, 'Task not found.');
      const owner = userByEmail(users, String(input?.ownerId ?? ''));
      if (!owner || (text(owner.fields.Status) || 'Active') !== 'Active') throw new HttpError(400, 'Choose an active owner.');
      const dependencyIds = ids(input?.dependencyIds);
      badRequest(() => assertDependencies(tasks, id, dependencyIds));
      const before = `${task.ownerId}, ${task.dueDate}`;
      await update('Work', [{ id, fields: { Assignee: [owner.id], 'Due Date': dueDate, Dependancies: dependencyIds } }]);
      await recordHistory({ person: await personName(actorId), programId: task.programId, taskId: id, event: 'Deadline / assignment edited', detail: `${task.name}: ${before} → ${text(owner.fields['Email Address'])}, ${dueDate}. ${reason}` });
      const updated = await getTask(id);
      const record = await find('Work', id, 'Task not found.');
      const connection = text(record.fields['Calendar Connection']);
      if (connection && (task.dueDate !== updated.dueDate || task.ownerId !== updated.ownerId)) {
        let stored: { owner: string; encryptedToken: string } | undefined;
        try { stored = JSON.parse(connection); } catch { /* unreadable: treated as disconnected below */ }
        if (stored && stored.owner === updated.ownerId.toLowerCase()) {
          // Same owner: move the existing event to the new due date.
          try {
            await createCalendar(env).sync(updated, stored.encryptedToken, `${id}:${stored.owner}`);
          } catch {
            return { ...updated, calendarSyncWarning: 'Assignment saved. Google Calendar sync failed. Reconnect the task calendar to retry.' };
          }
        } else {
          // New owner: take the event off the previous owner's calendar and drop their connection.
          // The new owner connects their own calendar from the task.
          let removed = true;
          if (stored) {
            try { await createCalendar(env).remove(stored.encryptedToken, `${id}:${stored.owner}`); } catch { removed = false; }
          }
          await update('Work', [{ id, fields: { 'Calendar Connection': null } }]);
          if (!removed) return { ...updated, calendarSyncWarning: 'Assignment saved. The previous owner\'s Google Calendar event could not be removed.' };
        }
      }
      return updated;
    },
    async saveSettings(settings: WorkspaceSettings, actorId?: string) {
      if (!settings?.templates || !Array.isArray(settings.users) || !Array.isArray(settings.rules)) throw new HttpError(400, 'Send the full workspace settings.');
      badRequest(() => validateSettings(settings));
      if (siteTypes.some(siteType => !Array.isArray(settings.templates[siteType]))) throw new HttpError(400, 'Send both YMCA and Non-YMCA templates.');
      const current = await loadSettings();
      // Only templates whose rows changed are rewritten, so saving a rule or a user leaves template versions alone.
      for (const siteType of siteTypes) {
        if (JSON.stringify(settings.templates[siteType]) !== JSON.stringify(current.templates[siteType])) await saveTemplate(siteType, settings.templates[siteType], current.templates[siteType]);
      }
      // Users are matched by email; nobody is deleted (revoking access sets their Status).
      const users = await list('Users');
      const userFields = (u: TeamUser) => {
        const [firstName, ...rest] = String(u.name ?? '').trim().split(/\s+/);
        return { 'Email Address': u.email.trim(), 'First Name': firstName, 'Last Name': rest.join(' '), Rights: u.access, Status: u.state, Roles: u.role ? [u.role] : [], 'Shared Tasks': ids(u.sharedTaskIds).filter(isRecordId) };
      };
      if (settings.users.some(u => !String(u.email ?? '').trim())) throw new HttpError(400, 'Every user needs an email address.');
      await update('Users', settings.users.flatMap(u => { const found = userByEmail(users, u.email); return found ? [{ id: found.id, fields: userFields(u) }] : []; }));
      await create('Users', settings.users.filter(u => !userByEmail(users, u.email)).map(userFields));
      const [rules, config] = await Promise.all([list('Notification Rules'), list('Workspace Settings', { maxRecords: '1' })]);
      const ruleFields = (r: WorkspaceSettings['rules'][number], i: number) => ({ Event: r.event, Email: !!r.email, 'In App': !!r.inApp, Recipient: r.recipient, Order: i + 1 });
      const ruleRecord = (event: string) => rules.find(r => text(r.fields.Event) === event);
      await update('Notification Rules', settings.rules.flatMap((r, i) => { const found = ruleRecord(r.event); return found ? [{ id: found.id, fields: ruleFields(r, i) }] : []; }));
      await create('Notification Rules', settings.rules.flatMap((r, i) => ruleRecord(r.event) ? [] : [ruleFields(r, i)]));
      const delivery = { 'Delivery Time': String(settings.deliveryTime ?? ''), Timezone: String(settings.timezone ?? '') };
      await (config[0] ? update('Workspace Settings', [{ id: config[0].id, fields: delivery }]) : create('Workspace Settings', [{ Name: 'Default', ...delivery }]));
      await recordHistory({ person: await personName(actorId), programId: '', event: 'Settings updated', detail: 'Workspace settings saved.' });
      return loadSettings();
    },
  };
}
