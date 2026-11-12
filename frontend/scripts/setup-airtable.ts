// Creates NMU's project-management tables in an existing Airtable base and seeds sample templates, roles and users.
// Mirrors the structure of NMU's sample base (Template List, Roles, Users, Steps, Region, Site, Session, Work).
// Safe to re-run: existing tables and fields are kept, and seeding is skipped for tables that already have records.
// Usage (from frontend/): npm run airtable:setup  — reads AIRTABLE_TOKEN and AIRTABLE_BASE_ID from .env.local.
type Field = { name: string; type: string; options?: Record<string, unknown> };
type Table = { id: string; name: string; fields: Field[] };
type AirtableRecord = { id: string; fields: Record<string, unknown> };

const { AIRTABLE_TOKEN: token, AIRTABLE_BASE_ID: baseId } = process.env;
if (!token || !baseId) throw new Error('Set AIRTABLE_TOKEN and AIRTABLE_BASE_ID in frontend/.env.local first.');

async function airtable(path: string, method = 'GET', body?: unknown) {
  const res = await fetch(`https://api.airtable.com/v0/${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Airtable ${res.status} on ${path}: ${JSON.stringify(data.error)}`);
  return data;
}

const usDate = { dateFormat: { name: 'us' } };
const choices = (...names: string[]) => ({ choices: names.map(name => ({ name })) });
const link = (table: Table) => ({ linkedTableId: table.id });
const existing: Table[] = (await airtable(`meta/bases/${baseId}/tables`)).tables;
async function ensureTable(name: string, fields: Field[]): Promise<Table> {
  const found = existing.find(t => t.name === name);
  if (found) { console.log(`✓ ${name} already exists`); return found; }
  console.log(`+ Creating ${name}`);
  return airtable(`meta/bases/${baseId}/tables`, 'POST', { name, fields });
}
async function ensureField(table: Table, field: Field) {
  if (table.fields.some(f => f.name === field.name)) return;
  console.log(`+ Adding ${table.name}.${field.name}`);
  await airtable(`meta/bases/${baseId}/tables/${table.id}/fields`, 'POST', field);
}

const templates = await ensureTable('Template List', [
  { name: 'List Name (Unique)', type: 'singleLineText' },
  { name: 'Status', type: 'singleSelect', options: choices('Active', 'Inactive') },
]);
const roles = await ensureTable('Roles', [
  { name: 'Role Name', type: 'singleLineText' },
  { name: 'Status', type: 'singleSelect', options: choices('Active', 'Inactive') },
  { name: 'Templates', type: 'multipleRecordLinks', options: link(templates) },
]);
// Assumption: Rights choices are not visible in NMU's sample; Admin/Staff/Viewer is a placeholder to confirm.
const users = await ensureTable('Users', [
  { name: 'Email Address', type: 'email' },
  { name: 'First Name', type: 'singleLineText' },
  { name: 'Last Name', type: 'singleLineText' },
  { name: 'Status', type: 'singleSelect', options: choices('Active', 'Inactive') },
  { name: 'Rights', type: 'singleSelect', options: choices('Admin', 'Staff', 'Viewer') },
  { name: 'Roles', type: 'multipleRecordLinks', options: link(roles) },
]);
// Days = how many days before the session start the step is due (assumption to confirm with NMU).
// Order is added so steps keep a stable sequence; NMU encodes it in the Unique name (e.g. NonYMCA-1).
const steps = await ensureTable('Steps', [
  { name: 'Unique', type: 'singleLineText' },
  { name: 'Short Description', type: 'singleLineText' },
  { name: 'Long Description', type: 'multilineText' },
  { name: 'Days', type: 'number', options: { precision: 0 } },
  { name: 'Order', type: 'number', options: { precision: 0 } },
  { name: 'Template', type: 'multipleRecordLinks', options: link(templates) },
  { name: 'Roles', type: 'multipleRecordLinks', options: link(roles) },
]);
// Field name keeps NMU's spelling so the app can later point at their real base.
await ensureField(steps, { name: 'Dependancies', type: 'multipleRecordLinks', options: link(steps) });
const regions = await ensureTable('Region', [{ name: 'Name', type: 'singleLineText' }]);
// Template on Site is added: NMU's sample does not show how a site picks its task set.
const sites = await ensureTable('Site', [
  { name: 'Region Site', type: 'singleLineText' },
  { name: 'Program Name', type: 'singleLineText' },
  { name: 'Program Location', type: 'singleLineText' },
  { name: 'Region', type: 'multipleRecordLinks', options: link(regions) },
  { name: 'Template', type: 'multipleRecordLinks', options: link(templates) },
]);
const sessions = await ensureTable('Session', [
  { name: 'Session Name', type: 'singleLineText' },
  { name: 'Start Date', type: 'date', options: usDate },
  { name: 'Duration (Days)', type: 'number', options: { precision: 0 } },
  { name: 'End Date', type: 'date', options: usDate },
  { name: 'Site', type: 'multipleRecordLinks', options: link(sites) },
  { name: 'Status', type: 'singleSelect', options: choices('Planned', 'Active', 'Completed') },
]);
await ensureTable('Work', [
  { name: 'Unique', type: 'singleLineText' },
  { name: 'Steps', type: 'multipleRecordLinks', options: link(steps) },
  { name: 'Session', type: 'multipleRecordLinks', options: link(sessions) },
  { name: 'Due Date', type: 'date', options: usDate },
  { name: 'Completed Date', type: 'date', options: usDate },
  { name: 'Status', type: 'singleSelect', options: choices('Not Started', 'In Progress', 'Completed', 'Blocked') },
  { name: 'Assignee', type: 'multipleRecordLinks', options: link(users) },
  { name: 'Notes', type: 'multilineText' },
]);

// Seed sample configuration (fictional people) so the app can generate timelines.
async function seed(table: Table, records: Record<string, unknown>[]): Promise<AirtableRecord[]> {
  const current: AirtableRecord[] = (await airtable(`${baseId}/${table.id}?pageSize=100`)).records;
  if (current.length) { console.log(`✓ ${table.name} already has records`); return current; }
  console.log(`+ Seeding ${table.name}`);
  const created: AirtableRecord[] = [];
  for (let i = 0; i < records.length; i += 10) {
    created.push(...(await airtable(`${baseId}/${table.id}`, 'POST', { typecast: true, records: records.slice(i, i + 10).map(fields => ({ fields })) })).records);
  }
  return created;
}
const nameOf = (r: AirtableRecord, field: string) => String(r.fields[field] ?? '');
const templateRecords = await seed(templates, ['YMCA', 'NonYMCA'].map(name => ({ 'List Name (Unique)': name, Status: 'Active' })));
const templateId = (name: string) => templateRecords.find(r => nameOf(r, 'List Name (Unique)') === name)!.id;
const roleNames = ['Program Manager', 'Grant Writer', 'Executive Director', 'Program Assistant', 'Operations Director', 'Marketing Director', 'Board Member'];
const roleRecords = await seed(roles, roleNames.map(name => ({ 'Role Name': name, Status: 'Active', Templates: templateRecords.map(t => t.id) })));
const roleId = (name: string) => roleRecords.find(r => nameOf(r, 'Role Name') === name)!.id;
await seed(users, [
  { 'Email Address': 'maya@example.org', 'First Name': 'Maya', 'Last Name': 'Chen', Status: 'Active', Rights: 'Admin', Roles: [roleId('Program Manager')] },
  { 'Email Address': 'elena@example.org', 'First Name': 'Elena', 'Last Name': 'Ruiz', Status: 'Active', Rights: 'Staff', Roles: [roleId('Marketing Director')] },
]);
const sampleSteps = [
  { name: 'Confirm insurance', days: 56, role: 'Program Manager', description: 'Verify the insurance certificate for this site.' },
  { name: 'Sign site agreement', days: 42, role: 'Program Manager', description: 'Review and sign the site agreement after insurance has been verified. Save the signed copy to the program’s Drive folder.' },
  { name: 'Prepare community outreach', days: 28, role: 'Marketing Director', description: 'Prepare the community outreach plan and registration information.' },
  { name: 'Review launch readiness', days: 7, role: 'Program Manager', description: 'Review site readiness before the first day of the program.' },
];
const stepRecords = await seed(steps, ['YMCA', 'NonYMCA'].flatMap(template => sampleSteps.map((s, i) => ({
  Unique: `${template}-${i + 1} | ${s.days}`, 'Short Description': s.name, 'Long Description': s.description, Days: s.days, Order: i + 1, Template: [templateId(template)], Roles: [roleId(s.role)],
}))));
// Sequential prerequisites: each sample step depends on the previous step in its template.
const needsLinks = stepRecords.filter(r => Number(r.fields.Order) > 1 && !r.fields.Dependancies);
if (needsLinks.length) {
  console.log('+ Linking step dependencies');
  const previous = (r: AirtableRecord) => stepRecords.find(o => String(o.fields.Template) === String(r.fields.Template) && Number(o.fields.Order) === Number(r.fields.Order) - 1)!.id;
  for (let i = 0; i < needsLinks.length; i += 10) {
    await airtable(`${baseId}/${steps.id}`, 'PATCH', { records: needsLinks.slice(i, i + 10).map(r => ({ id: r.id, fields: { Dependancies: [previous(r)] } })) });
  }
}
console.log('Done.');

export {};
