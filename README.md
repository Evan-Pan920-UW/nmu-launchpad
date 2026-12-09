# NMU Launchpad

Launchpad helps No More Under plan water safety programs. A coordinator creates a program from a site template and a Day 1 date. Staff see their assignments, report blockers, and track what changed. External partners see tasks shared with them.

## How it works

- **Web app:** React, TypeScript and Vite in `frontend/src`, deployed to Firebase Hosting.
- **Sign-in and access:** Firebase Authentication handles email/password sign-in. The Vercel API verifies the Firebase ID token and uses active Airtable Users records and the admin allowlist to enforce access.
- **API and data:** `frontend/api` contains the Vercel function entry points and `frontend/server` contains the implementation. The API reads and writes Airtable records. The browser never receives the Airtable token.
- **Automations:** Launchpad calculates task deadlines from Day 1 and records workflow changes in Program History. Google Calendar sync is opt-in per task. Google Drive Picker lets users attach document links. Email reminder rules can be saved, but email delivery is pending. See the sponsor handoff for any automations configured in the copied Airtable base.

## How we built it

We used Codex to help implement and iterate on the React interface from Figma designs, debug the workflows, and run builds and tests. We kept mock data available so front-end work could continue before Airtable setup was complete, and coordinated new data calls across the mock and API paths. We kept secrets server-side and verified role permissions on the API so access did not depend on which buttons the interface displayed.

## Run locally

Use Git and Node.js 24. Clone the repository from your organization’s GitHub account, then run from its root:

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. A fresh checkout uses mock data in standard development mode. For Airtable-backed local development, copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`, set the applicable variables below, and leave `VITE_API_BASE_URL` empty to use the local Vite API middleware. Add your actual local origin to `ALLOWED_ORIGINS` when testing Calendar locally.

## Deploy on NMU-owned accounts

1. **Copy the repository and Airtable base.** Copy this repository into NMU’s GitHub organization and duplicate the clean base from the sponsor handoff into an NMU workspace. Keep the table names, fields and relationships the API expects. Create an Airtable personal access token scoped to that base with record read and write access, and keep it for the API configuration below.
2. **Create an NMU Firebase project.** Register a Web app and enable Email/Password in Authentication. Replace the existing web configuration in [`frontend/src/firebase.ts`](frontend/src/firebase.ts) with the public Web app configuration from the new project. Create the initial administrator in Firebase Authentication and add the matching active Admin record in Airtable’s Users table. For staff and external partners, create the Firebase login and matching active Airtable Users record for each person.
3. **Deploy the API on Vercel.** Import the NMU-owned repo into an NMU Vercel project, use the `main` branch and set **Root Directory** to `frontend`. Select Vite, use `npm run build` and output directory `dist`. Set the server variables below in the Production environment, including your Firebase project ID and the exact Firebase Hosting origin or origins in `ALLOWED_ORIGINS`. Deploy and use the resulting production URL as the front-end API base URL.
4. **Configure optional Google integrations.** In an NMU-owned Google Cloud project, enable Google Calendar API for Calendar and Google Drive API and Google Picker API for the document picker. Configure the OAuth consent screen and a Web client with the Firebase site as an authorized JavaScript origin. Add testers if the consent screen is in testing mode. For Calendar, use the same client ID in server and front-end settings and generate a persistent 32-byte encryption key, for example with `openssl rand -hex 32`. Set the Calendar secrets in Vercel and redeploy the API. Drive links still follow the underlying Google Drive sharing permissions.
5. **Build and deploy to Firebase Hosting.** Create `frontend/.env.firebase.local` with NMU’s browser configuration from the table below. Set the data source to `airtable` and use your production Vercel URL for the API base. Explicitly override the sample Google values in the tracked `.env.firebase` with your own values or empty values if you are leaving those integrations disabled. From the repository root, run:

   ```sh
   cd frontend
   npm ci
   npm run build:firebase
   cd ..
   npx firebase-tools login
   npx firebase-tools deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
   ```

   Use the explicit project ID so the CLI deploys to NMU’s project. Add any custom Hosting domain to Firebase Authentication’s authorized domains and the API’s allowed origins before testing it.
6. **Verify access and workflow.** Use test accounts first. As admin, create a program and check task ownership and deadlines. As staff, update your own task and report a blocker. As admin, resolve the blocker and check Program History. As a partner, verify that only shared tasks are visible. Confirm that optional Google connections work if enabled. Remove temporary test accounts and test records from the sponsor’s production environment.

### Environment variables

Set server variables in Vercel Production. For local development, store credentials in the ignored `frontend/.env.local` file. Store Firebase build overrides in the ignored `frontend/.env.firebase.local` file. Keep secret values out of the repo and out of all `VITE_` variables.

| Where | Variable | Purpose |
| --- | --- | --- |
| API | `AIRTABLE_TOKEN` | Base-scoped Airtable access token |
| API | `AIRTABLE_BASE_ID` | ID of the copied Airtable base |
| API | `FIREBASE_PROJECT_ID` | NMU Firebase project ID used to verify sign-in |
| API | `ALLOWED_ORIGINS` | Comma-separated allowed website origins |
| API | `ADMIN_EMAILS` | Optional comma-separated administrator allowlist. Active Airtable Users records with Admin rights can also grant admin access |
| API | `GOOGLE_CALENDAR_CLIENT_ID` | Calendar OAuth client ID, if enabled |
| API | `GOOGLE_CALENDAR_CLIENT_SECRET` | Calendar OAuth client secret, if enabled |
| API | `GOOGLE_CALENDAR_TOKEN_KEY` | Key used to encrypt Calendar refresh tokens, if enabled |
| Browser build | `VITE_DATA_SOURCE` | `airtable` for sponsor deployment or `mock` for sample data |
| Browser build | `VITE_API_BASE_URL` | Vercel origin hosting the API |
| Browser build | `VITE_GOOGLE_CALENDAR_CLIENT_ID` | Public Calendar OAuth client ID, if enabled |
| Browser build | `VITE_GOOGLE_PICKER_CLIENT_ID` | Public Drive Picker OAuth client ID, if enabled |
| Browser build | `VITE_GOOGLE_PICKER_APP_ID` | Drive Picker Google Cloud project number, if enabled |
| Browser build | `VITE_ADMIN_EMAILS` | Optional admin list for mock mode only |

## Testing and maintenance

Run these from `frontend/`:

```sh
npm test
npm run build
npm run build:firebase
```

The tests cover role permissions, task ownership, blockers and history, timeline calculations, and Calendar sync behavior. See the [developer guide](docs/development.md) for source entry points and troubleshooting.

### Test Airtable base

For a test deployment, use a separate copy of the base that holds only fictional test data. Don't seed the clean base that goes to the sponsor.

1. In Airtable, duplicate NMU's base with **Duplicate records** unchecked.
2. Give your Airtable token access to the new base, with the `data.records:write` and `schema.bases:read` scopes.
3. From `frontend/`, run `AIRTABLE_BASE_ID=appYOURNEWBASE npm run airtable:seed`. The token comes from `AIRTABLE_TOKEN` in the environment or `frontend/.env.local`. Never commit either value.

The script first checks that the base has all 13 tables and fields the app uses. It refuses to write if any of those tables already has records, so it can't change a live base. Don't run `npm run airtable:setup` on the copy first, because that adds records.

It creates the following, with dates counted from the day it runs:

- three test users: `admin.test@example.com`, `staff.test@example.com` and `partner.test@example.com`
- a sample YMCA template and a sample Non-YMCA template
- three fake programs with tasks that are done, in progress, overdue and blocked
- one blocker, plus notes and history entries

To sign in as a test user, create a Firebase account with the same email.
