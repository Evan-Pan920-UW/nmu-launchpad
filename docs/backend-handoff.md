# Frontend / backend handoff

The frontend completion branch is based on `team8/airtable-integration`.
Sahra’s existing program/task Airtable routes are preserved. No credentials are needed for mock development.

## Existing operations

`frontend/src/data/demo.ts` exposes both mock and API adapters for listPrograms, listTasks, getTask, previewProgram, createProgram and updateTaskStatus. Existing server implementations remain in `frontend/server` and `frontend/api`.

## New frontend contracts — backend implementation pending

These paths are proposed adapter contracts, not working server endpoints. The new pages run fully in mock mode. Their save actions are blocked in Airtable mode until these endpoints are implemented.

| Method | Proposed route | Input / result |
| --- | --- | --- |
| addProgramNote | POST /api/programs/:id/notes | text → saved program note |
| getWorkspace | GET /api/workspace | WorkspaceState: blockers, history, settings, alerts, programNotes |
| reportBlocker | POST /api/blockers | taskId, reason, details → Blocker |
| resolveBlocker | PATCH /api/blockers/:id | resolution, status → Blocker |
| updateTaskAssignment | PATCH /api/tasks/:id/assignment | ownerId, dueDate, dependencyIds, reason → Task |
| saveSettings | PUT /api/settings | WorkspaceSettings → saved settings |

Types live in `frontend/src/data/workspace.ts`. Core fields:

- Blocker: id, taskId, reason, details, reportedAt, optional resolvedAt, resolution and supportingUrl.
- HistoryEvent: id, at, person, programId, optional taskId, event, detail.
- TemplateTask: id, name, role, days (relative to Day 1), dependencyId, instructions, optional documentUrl. Templates are separated by YMCA (12 tasks, v3) / Non-YMCA (14 tasks, v2). Versions are sample labels, not a revision history. Existing seeded programs retain their earlier four-task sample sets.
- TeamUser: id, name, email, access, role, state, sharedTaskIds.
- NotificationRule: event, email, inApp, recipient. Workspace settings also include deliveryTime and timezone.

## Behavior to preserve

- Reporting a blocker sets only that task to Blocked. Duplicate open reports are rejected.
- Resolving requires notes and a non-Blocked status. Dependent task statuses never change automatically.
- Task overrides reject self-dependencies, cycles and cross-program prerequisites.
- Templates affect new programs only. Preview and create read the same saved template.
- Mock status changes, blocker operations, assignments and settings saves add history events.
- Mock in-app alerts are generated for blocker, deadline and new program events when their rule is enabled. Scheduled reminders and real email delivery are not implemented.
- All mock changes reset on refresh. Admin preview, invitations and partner sharing are UI demonstrations, not authenticated access control.
- Google Drive is a disconnected placeholder. Google Calendar is not in this Figma file and has not been added.

## Integration decisions

Agree the new routes and map user IDs to Airtable Users records / email identities. Use stable actor IDs and server timestamps in production; the current display-name actor is mock-only. The server must authenticate users, enforce admin and partner access, validate all mutations, keep blocker/status/history writes consistent, and send email from a server-side provider.

Keep AIRTABLE_TOKEN and mail credentials in server environment variables. Never commit tokens or put secrets in VITE_* variables. No Airtable data or credentials were used to test these additions.

## Browser design verification

All 15 Platform UX/UI frames were inspected in the signed-in browser after MCP quota ran out. This pass corrected project tabs and owner/blocker filters, template task sets and document links, assignment context, resolution supporting links, task history and project readiness/notes. The existing colored UI remains the visual style. Sample counts, disconnected Drive documents and reminder delivery states intentionally do not claim live integrations. The mock Program.phase field supports Active/Upcoming/Archived; the existing two seed programs are Active. Coordinate the phase mapping with the backend.
