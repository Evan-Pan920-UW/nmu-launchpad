# Developer guide

Use the [README](../README.md) for local setup, sponsor deployment, environment variables and test commands.

## Source map

- `frontend/src/data/demo.ts` contains the mock and API data adapters.
- `frontend/src/firebase.ts` contains the public Firebase Web app configuration.
- `frontend/vite.config.ts` connects local API requests to the same handler used by Vercel.
- `frontend/api/` contains Vercel function entry points. `frontend/server/api.ts` handles workspace requests and writes.
- `frontend/server/auth.ts` verifies Firebase ID tokens. `frontend/server/airtable.ts` maps records, and `frontend/server/calendar.ts` handles Calendar OAuth and sync.
- `firebase.json` serves `frontend/dist` and routes browser navigation to the app.

## Troubleshooting

- **Sign-in works but the API denies access.** Confirm the API uses the same Firebase project as the browser and the person’s email matches an active Users record or the administrator allowlist.
- **The Firebase site cannot reach the API.** Check `VITE_API_BASE_URL` and verify that `ALLOWED_ORIGINS` includes the exact site origin. Rebuild Firebase Hosting after changing browser variables and redeploy the API after changing server variables.
- **Airtable requests fail after a copy.** Check token scope, the new base ID, and the expected table and field names.
- **Calendar authorization or sync fails.** Check authorized JavaScript origins and ensure both deployments use the same Calendar client ID. Keep the token encryption key stable. If you replace it, previously encrypted refresh tokens require users to reconnect.

The [original backend handoff](backend-handoff.md) documents the earlier prototype and proposed API contracts.
