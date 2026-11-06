# Provisional backend handoff

These operations are frontend adapter methods, not agreed API endpoints. Confirm with Sahra before integrating.

`frontend/src/data/demo.ts` is the only data access and mutation module. Replace its async repository methods with backend calls while preserving or adapting the page-facing types. Page components do not access Airtable.

| Operation | Current input / output |
| --- | --- |
| listPrograms | no input → Program[] |
| createProgram | ProgramInput → { program, tasks } |
| listTasks | optional ownerId → Task[] |
| getTask | taskId → Task |
| updateTaskStatus | taskId, status, sample actorId, optional note → Task |

Example create input:

```json
{"name":"Renton Spring Swim","location":"Renton, WA","day1":"2027-05-03","siteType":"YMCA"}
```

Program adds an `id` UUID. Example generated task (`<program-id>` stands for that UUID):

```json
{"id":"<program-id>-task-1","name":"Confirm insurance","programId":"<program-id>","dueDate":"2027-03-08","status":"Not Started","ownerId":"maya","description":"Verify the insurance certificate for this site.","offsetDays":-56,"dependencyIds":[],"notes":[]}
```

Allowed statuses: `Not Started`, `In Progress`, `Completed`, `Blocked`. Overdue is computed from due date, not stored as a status. Dates use `YYYY-MM-DD`; deadline generation uses calendar days without timezone conversion.

## Mock behavior

- All storage is in memory; refresh restores the seed records.
- One sample user, Maya Chen (`maya`); outreach owner Elena Ruiz (`elena`). No real sign-in.
- One four-task template for both site types with offsets -56, -42, -28, -7 days. Owners and sequential prerequisite links are fictional. Preview does not save; create regenerates and saves that same task set.
- Status and optional notes can be saved by the sample owner. No prerequisite automatically changes a task's status.
- Dashboard derives programs, progress and counts from the same data used by My Tasks.
- No Airtable, email, Drive, partner permissions, persistent history or blocker automation.

## Decisions to align

Confirm endpoint paths, request/response shapes, status spelling, task templates, owner mapping, authentication/session handling, timezone policy, error formats, and whether timeline generation happens in the backend (recommended for final consistency). Configure the eventual API base URL and CORS or a same-origin proxy after deciding deployment topology.

The final MVP must reach Airtable through the backend. Store Airtable tokens and mail credentials only in server environment variables; never place secrets in browser code, `VITE_*` variables, or Git. The backend must authenticate users and enforce permissions itself; frontend owner checks provide no security.

If this demo must show Airtable, coordinate one real create/read/update flow with Sahra before describing integration as complete.
