// Fills an empty copy of NMU's Airtable base with test data only, for the handoff:
// fictional users on example.com, small sample templates, three fake programs with tasks in every state,
// one open blocker, notes and history, so every screen has something to show.
//
// Usage (from frontend/):
//   AIRTABLE_BASE_ID=appXXXX npm run airtable:seed
// AIRTABLE_TOKEN and AIRTABLE_BASE_ID come from the environment first, then frontend/.env.local, then frontend/.env.
// Nothing is hardcoded and nothing is written to the repo.
//
// Safety: the script first checks that the base has every table and field the app uses, then refuses to write
// if any of those tables already holds a record. It only ever runs on an empty base, so it cannot touch live data.
// Dates are relative to the day it runs: Day 1 is always in the future, and some tasks are overdue or due soon.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkspaceState } from '../src/data/workspace.ts';

type AirtableRecord = { id: string; fields: Record<string, unknown> };

// ---------- Configuration from the environment ----------
// Values already in the environment win; .env files only fill gaps. Files are read, never written.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const file of ['.env.local', '.env'].map(name => join(root, name)).filter(existsSync)) {
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const token = process.env.AIRTABLE_TOKEN;
const baseId = process.env.AIRTABLE_BASE_ID;
if (!token || !baseId) {
  console.error('Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID (in the environment or frontend/.env.local) first.');
  process.exit(1);
}
if (!/^app[A-Za-z0-9]{14}$/.test(baseId)) {
  console.error(`AIRTABLE_BASE_ID "${baseId}" does not look like an Airtable base ID (appXXXXXXXXXXXXXX).`);
  process.exit(1);
}

// ---------- Airtable API ----------
// Airtable allows 5 requests per second per base, so requests are spaced out and a 429 is retried.
let nextSlot = 0;
async function airtable(path: string, method = 'GET', body?: unknown) {
  for (let attempt = 1; ; attempt++) {
    const wait = Math.max(0, nextSlot - Date.now());
    nextSlot = Math.max(Date.now(), nextSlot) + 220;
    if (wait) await new Promise(r => setTimeout(r, wait));
    const res = await fetch(`https://api.airtable.com/v0/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429 && attempt <= 3) { await new Promise(r => setTimeout(r, 30_000)); continue; }
    const data = await res.json();
    if (!res.ok) throw Object.assign(new Error(`Airtable ${res.status} on ${method} ${path}: ${JSON.stringify(data.error)}`), { status: res.status });
    return data;
  }
}
// typecast lets Airtable add missing single-select options (for example Work.Status "Blocked").
async function create(table: string, records: Record<string, unknown>[]): Promise<AirtableRecord[]> {
  const created: AirtableRecord[] = [];
  for (let i = 0; i < records.length; i += 10) {
    const page = await airtable(`${baseId}/${encodeURIComponent(table)}`, 'POST', { typecast: true, records: records.slice(i, i + 10).map(fields => ({ fields })) });
    created.push(...page.records);
  }
  return created;
}
async function update(table: string, records: { id: string; fields: Record<string, unknown> }[]) {
  for (let i = 0; i < records.length; i += 10) {
    await airtable(`${baseId}/${encodeURIComponent(table)}`, 'PATCH', { typecast: true, records: records.slice(i, i + 10) });
  }
}

// ---------- 1. Schema check: every table and field server/airtable.ts reads or writes ----------
// "link" marks linked-record fields; the app breaks if those are plain text. "Dependancies" is NMU's spelling.
const link = 'link';
const schema: Record<string, Record<string, string>> = {
  'Template List': { 'List Name (Unique)': '', Status: '', Version: '' },
  Roles: { 'Role Name': '' },
  Users: { 'Email Address': '', 'First Name': '', 'Last Name': '', Status: '', Rights: '', Roles: link, 'Shared Tasks': link },
  Steps: { Unique: '', 'Short Description': '', 'Long Description': '', Days: '', Order: '', Template: link, Roles: link, Dependancies: link, 'Document URL': '' },
  Region: { Name: '' },
  Site: { 'Region Site': '', 'Program Name': '', 'Program Location': '', Region: link, Template: link },
  Session: { 'Session Name': '', 'Start Date': '', Site: link, Status: '' },
  Work: { Unique: '', Steps: link, Session: link, 'Due Date': '', 'Completed Date': '', Status: '', Assignee: link, Notes: '', 'Calendar Connection': '', Dependancies: link },
  Blockers: { Reason: '', Work: link, Details: '', 'Reported At': '', 'Reported By': '', 'Resolved At': '', Resolution: '', 'Supporting URL': '' },
  History: { Event: '', At: '', Person: '', Session: link, Work: link, Detail: '' },
  'Program Notes': { Note: '', Session: link, Person: '', At: '' },
  'Notification Rules': { Event: '', Email: '', 'In App': '', Recipient: '', Order: '' },
  'Workspace Settings': { Name: '', 'Delivery Time': '', Timezone: '' },
};

console.log(`Target base: ${baseId}`);
try {
  const tables: { name: string; fields: { name: string; type: string }[] }[] = (await airtable(`meta/bases/${baseId}/tables`)).tables;
  const problems: string[] = [];
  for (const [table, fields] of Object.entries(schema)) {
    const found = tables.find(t => t.name === table);
    if (!found) { problems.push(`missing table "${table}"`); continue; }
    for (const [field, kind] of Object.entries(fields)) {
      const f = found.fields.find(x => x.name === field);
      if (!f) problems.push(`missing field "${table}.${field}"`);
      else if (kind === link && f.type !== 'multipleRecordLinks') problems.push(`"${table}.${field}" should link to another table but is ${f.type}`);
    }
  }
  if (problems.length) {
    console.error(`The base does not match what the app expects. Nothing was written.\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }
  console.log('✓ All 13 tables and their fields are present');
} catch (e) {
  // Reading the schema needs the token's schema.bases:read scope. Without it, carry on: a missing field will fail on write.
  if ((e as { status?: number }).status !== 403 && (e as { status?: number }).status !== 401) throw e;
  console.warn('! Could not read the base schema (token lacks schema.bases:read). Skipping the field check.');
}

// ---------- 2. Refuse to touch a base that already has data ----------
const nonEmpty: string[] = [];
for (const table of Object.keys(schema)) {
  const page = await airtable(`${baseId}/${encodeURIComponent(table)}?maxRecords=1`);
  if (page.records.length) nonEmpty.push(table);
}
if (nonEmpty.length) {
  console.error(`Refusing to seed: these tables already have records: ${nonEmpty.join(', ')}.\nThis script only runs on an empty base. Nothing was written.`);
  process.exit(1);
}
console.log('✓ Base is empty');

// ---------- Dates, relative to today ----------
// Same "today" as the app (server data uses the real local date).
const today = new Date().toLocaleDateString('en-CA');
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const at = (daysFromToday: number, hour = 17) => `${addDays(today, daysFromToday)}T${String(hour).padStart(2, '0')}:00:00.000Z`;
const usDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

// ---------- Roles and users (fictional, example.com) ----------
console.log('+ Roles');
const roleNames = ['Program Manager', 'Operations Director', 'Marketing Director'] as const;
type RoleName = (typeof roleNames)[number];
const roleRecords = await create('Roles', roleNames.map(name => ({ 'Role Name': name })));
const roleId = (name: RoleName) => roleRecords[roleNames.indexOf(name)].id;

// Steps are assigned to the first active user holding the step's role, as server/airtable.ts does.
// Admin owns Program Manager steps, Staff owns the rest; the partner holds no role and sees only shared tasks.
console.log('+ Users');
const people = [
  { email: 'admin.test@example.com', first: 'Admin', last: 'Tester', rights: 'Admin', roles: ['Program Manager'] as RoleName[] },
  { email: 'staff.test@example.com', first: 'Staff', last: 'Tester', rights: 'Staff', roles: ['Operations Director', 'Marketing Director'] as RoleName[] },
  { email: 'partner.test@example.com', first: 'Partner', last: 'Tester', rights: 'External partner', roles: [] as RoleName[] },
];
const userRecords = await create('Users', people.map(p => ({
  'Email Address': p.email, 'First Name': p.first, 'Last Name': p.last, Status: 'Active', Rights: p.rights, Roles: p.roles.map(roleId),
})));
const [adminUser, staffUser, partnerUser] = userRecords;
const ownerOf = (role: RoleName) => role === 'Program Manager' ? adminUser : staffUser;
const adminName = 'Admin Tester', staffName = 'Staff Tester';

// ---------- Templates: one small sample per site type, deadlines in days before Day 1 ----------
// Template List names follow NMU: "YMCA" and "NonYMCA" (server/airtable.ts templateNames).
type SampleStep = { key: string; name: string; days: number; role: RoleName; after?: string; doc?: string };
const sampleTemplates: Record<'YMCA' | 'NonYMCA', SampleStep[]> = {
  YMCA: [
    { key: 'contact', name: 'Confirm YMCA partner contact', days: 60, role: 'Program Manager' },
    { key: 'agreement', name: 'Sign facility use agreement', days: 45, role: 'Program Manager', after: 'contact', doc: 'https://example.com/test-docs/facility-agreement' },
    { key: 'walkthrough', name: 'Schedule site walkthrough', days: 30, role: 'Operations Director', after: 'agreement' },
    { key: 'registration', name: 'Publish registration page', days: 25, role: 'Marketing Director', after: 'agreement' },
    { key: 'supplies', name: 'Order program supplies', days: 14, role: 'Operations Director', after: 'walkthrough' },
    { key: 'readiness', name: 'Final readiness review', days: 3, role: 'Program Manager', after: 'supplies' },
  ],
  NonYMCA: [
    { key: 'contact', name: 'Identify host site contact', days: 75, role: 'Program Manager' },
    { key: 'insurance', name: 'Confirm insurance certificate', days: 60, role: 'Program Manager', after: 'contact' },
    { key: 'agreement', name: 'Sign site agreement', days: 45, role: 'Program Manager', after: 'insurance', doc: 'https://example.com/test-docs/site-agreement' },
    { key: 'outreach', name: 'Plan community outreach', days: 30, role: 'Marketing Director', after: 'agreement' },
    { key: 'volunteers', name: 'Arrange volunteer coverage', days: 21, role: 'Operations Director', after: 'agreement' },
    { key: 'supplies', name: 'Order program supplies', days: 14, role: 'Operations Director', after: 'volunteers' },
    { key: 'readiness', name: 'Final readiness review', days: 3, role: 'Program Manager', after: 'supplies' },
  ],
};

console.log('+ Template List');
const templateRecords = await create('Template List', ['YMCA', 'NonYMCA'].map(name => ({ 'List Name (Unique)': name, Status: 'Active', Version: 1 })));
const templateId = { YMCA: templateRecords[0].id, NonYMCA: templateRecords[1].id };

console.log('+ Steps');
const stepIds: Record<string, string> = {}; // `${template}:${key}` → record id
for (const [template, steps] of Object.entries(sampleTemplates) as ['YMCA' | 'NonYMCA', SampleStep[]][]) {
  const created = await create('Steps', steps.map((s, i) => ({
    Unique: `${template}-${i + 1} | ${s.days}`, 'Short Description': s.name, Days: s.days, Order: i + 1,
    'Long Description': `${s.name} for this program. This is a sample step in the test base.`,
    Template: [templateId[template]], Roles: [roleId(s.role)], ...(s.doc && { 'Document URL': s.doc }),
  })));
  steps.forEach((s, i) => { stepIds[`${template}:${s.key}`] = created[i].id; });
  await update('Steps', steps.filter(s => s.after).map(s => ({ id: stepIds[`${template}:${s.key}`], fields: { Dependancies: [stepIds[`${template}:${s.after}`]] } })));
}

// ---------- Programs: Region → Site → Session, with Work generated from the template ----------
// state: per step key, what has happened to that task. Unlisted steps stay Not Started.
type TaskState = { status: 'In Progress' | 'Completed' | 'Blocked'; completedDaysAgo?: number; note?: string };
const programs: { name: string; location: string; template: 'YMCA' | 'NonYMCA'; day1InDays: number; status: string; states: Record<string, TaskState> }[] = [
  // Day 1 in 4 weeks: two steps done, one overdue and not started, one in progress and due within a week.
  { name: 'Test Program Alpha', location: 'Sampletown, WA', template: 'YMCA', day1InDays: 28, status: 'Active', states: {
    contact: { status: 'Completed', completedDaysAgo: 34 },
    agreement: { status: 'Completed', completedDaysAgo: 18 },
    registration: { status: 'In Progress', note: 'Draft registration page shared with the team for review.' },
  } },
  // Day 1 in 8 weeks: first step done, the insurance step is blocked (and overdue).
  { name: 'Test Program Beta', location: 'Exampleton, OR', template: 'NonYMCA', day1InDays: 56, status: 'Planned', states: {
    contact: { status: 'Completed', completedDaysAgo: 20 },
    insurance: { status: 'Blocked' },
  } },
  // Day 1 in four months: everything still ahead.
  { name: 'Test Program Gamma', location: 'Demo City, CA', template: 'YMCA', day1InDays: 120, status: 'Planned', states: {} },
];

const sessions: Record<string, string> = {}; // program name → Session id
const work: Record<string, string> = {}; // `${program}:${key}` → Work id
const history: Record<string, unknown>[] = [];
for (const p of programs) {
  console.log(`+ ${p.name}`);
  const day1 = addDays(today, p.day1InDays);
  const regionName = p.location.replace(/,/g, '');
  const [region] = await create('Region', [{ Name: regionName }]);
  const siteName = `${regionName} - ${p.name}`;
  const [site] = await create('Site', [{ 'Region Site': siteName, 'Program Name': p.name, 'Program Location': p.location, Region: [region.id], Template: [templateId[p.template]] }]);
  const sessionName = `${usDate(day1)} - ${siteName}`;
  const [session] = await create('Session', [{ 'Session Name': sessionName, 'Start Date': day1, Site: [site.id], Status: p.status }]);
  sessions[p.name] = session.id;
  history.push({ Event: 'Program created', At: at(-40, 16), Person: adminName, Session: [session.id], Detail: `${p.name}: ${sampleTemplates[p.template].length} tasks generated.` });

  const steps = sampleTemplates[p.template];
  const created = await create('Work', steps.map((s, i) => {
    const state = p.states[s.key];
    return {
      Unique: `${sessionName} - ${p.template}-${i + 1} | ${s.days}`, Steps: [stepIds[`${p.template}:${s.key}`]], Session: [session.id],
      'Due Date': addDays(day1, -s.days), Status: state?.status ?? 'Not Started', Assignee: [ownerOf(s.role).id],
      ...(state?.completedDaysAgo !== undefined && { 'Completed Date': addDays(today, -state.completedDaysAgo) }),
      ...(state?.note && { Notes: state.note }),
    };
  }));
  steps.forEach((s, i) => { work[`${p.name}:${s.key}`] = created[i].id; });
  // Each task keeps its own prerequisites, copied from the template, as the app does when it creates a program.
  await update('Work', steps.filter(s => s.after).map(s => ({ id: work[`${p.name}:${s.key}`], fields: { Dependancies: [work[`${p.name}:${s.after}`]] } })));

  for (const s of steps) {
    const state = p.states[s.key];
    if (!state || state.status === 'Blocked') continue;
    const person = ownerOf(s.role) === adminUser ? adminName : staffName;
    history.push({ Event: 'Status changed', At: at(-(state.completedDaysAgo ?? 2), 18), Person: person, Session: [session.id], Work: [work[`${p.name}:${s.key}`]],
      Detail: `${s.name}: Not Started → ${state.status}.${state.note ? ` Note: ${state.note}` : ''}` });
  }
}

// ---------- One open blocker ----------
console.log('+ Blockers');
const blockedTask = work['Test Program Beta:insurance'];
const blockerDetails = 'Waiting on the host site to send its insurance certificate. Followed up by email.';
await create('Blockers', [{ Reason: 'Waiting on host site', Work: [blockedTask], Details: blockerDetails, 'Reported At': at(-3, 20), 'Reported By': 'admin.test@example.com' }]);
history.push({ Event: 'Blocker reported', At: at(-3, 20), Person: adminName, Session: [sessions['Test Program Beta']], Work: [blockedTask],
  Detail: `Confirm insurance certificate: Waiting on host site. ${blockerDetails}` });

// ---------- Program notes ----------
console.log('+ Program Notes');
const notes = [
  { program: 'Test Program Alpha', text: 'Kickoff call held with the test site. Walkthrough date still to be set.', person: adminName, days: -5 },
  { program: 'Test Program Beta', text: 'Host site asked for the outreach flyer once the agreement is signed.', person: staffName, days: -2 },
];
await create('Program Notes', notes.map(n => ({ Note: n.text, Session: [sessions[n.program]], Person: n.person, At: at(n.days, 19) })));
for (const n of notes) history.push({ Event: 'Note added', At: at(n.days, 19), Person: n.person, Session: [sessions[n.program]], Detail: n.text });

console.log('+ History');
await create('History', history);

// ---------- Share two tasks with the external partner so their view is not empty ----------
await update('Users', [{ id: partnerUser.id, fields: { 'Shared Tasks': [work['Test Program Alpha:registration'], work['Test Program Beta:insurance']] } }]);

// ---------- Notification rules and delivery settings: the app's defaults ----------
console.log('+ Notification Rules, Workspace Settings');
const defaults = createWorkspaceState().settings;
await create('Notification Rules', defaults.rules.map((r, i) => ({ Event: r.event, Email: r.email, 'In App': r.inApp, Recipient: r.recipient, Order: i + 1 })));
await create('Workspace Settings', [{ Name: 'Default', 'Delivery Time': defaults.deliveryTime, Timezone: defaults.timezone }]);

console.log(`Done. Seeded ${programs.length} test programs (Day 1 on ${programs.map(p => addDays(today, p.day1InDays)).join(', ')}).`);
console.log('Test sign-ins need matching Firebase accounts: admin.test@example.com, staff.test@example.com, partner.test@example.com.');

export {};
