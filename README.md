# nmu-launchpad
UW INFO 492 Team 8 — NMU Launchpad

## Frontend mock demo

React + Vite + TypeScript with plain CSS. Frontend code lives in `frontend/`; backend implementation is not prescribed.

### Try the online demo

[Open NMU Launchpad](https://nmu-launchpad.vercel.app/). No local setup is required to try the demo. Each visitor has independent, in-memory sample data; changes are not shared and refresh resets the session. Airtable, sign-in, Google Drive and email are not connected.

### Get the demo code

Accept the GitHub repository invitation first. Install Git and Node.js 22.12+ (Node 24 recommended). In Terminal (macOS/Linux) or PowerShell (Windows), open a folder where you keep projects, then run:

```sh
git clone --branch team8/launchpad-demo https://github.com/Evan-Pan920-UW/nmu-launchpad.git
cd nmu-launchpad/frontend
npm ci
npm run dev
```

All paths above are relative to your chosen folder; no particular username or Mac directory is required. Open the local URL printed in Terminal (usually `http://127.0.0.1:5173`). Stop with Control+C. The local URL works only on the computer running the server.

If you already cloned the repository, open a terminal in its root folder instead:

```sh
git fetch origin
git switch team8/launchpad-demo
git pull --ff-only
cd frontend
npm ci
npm run dev
```

Commit or stash any of your own changes before switching branches. In GitHub Desktop, the equivalent is Fetch origin → choose `team8/launchpad-demo` under Current Branch → Pull origin. Then open the repository folder in your editor or terminal.

### Build and verify

Run these from `frontend/`:

```sh
npm run build
npm test
```

### Deployment

The demo is deployed on Vercel at [nmu-launchpad.vercel.app](https://nmu-launchpad.vercel.app/).

| Setting | Value |
| --- | --- |
| Production branch | `team8/launchpad-demo` |
| Root Directory | `frontend` |
| Framework | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js | 24.x |

Pushes to `team8/launchpad-demo` trigger production deployment for this demo project (unless skipped because frontend files are unchanged). `main` has not been merged with the demo branch. If the team later moves the demo to `main`, update Vercel's production branch and the setup commands above together.

### Walkthrough

1. Open My Tasks, open a task, change its status and save. Return to the list. Completed tasks move to the Completed tab.
2. All Projects → Create program. Enter name, location, Day 1 and site type.
3. Preview the timeline. For May 3, 2027, the dates are Mar 8, Mar 22, Apr 5 and Apr 26. Go back and change Day 1 to verify the dates shift.
4. Create the program. It appears on Dashboard. Open My Tasks (automatically filtered to the newly created program), open a generated task as Maya, save its status, and return to verify it. Choose Program: All to see all programs again.

The dashboard includes the requested discussion prompt about prioritizing tasks versus programs.

### Scope and references

UI now follows NMU Onboarding UI file `pU9AJiQuRZdRCmeUOkpoC4`: My Tasks `3:205`, Task Detail `3:375`, Create Program `3:924`, Review Timeline `3:708`, Dashboard `2:2`. It replaces the initial grayscale Platform UX/UI reference. Shared CSS provides the teal navigation, rounded cards, status colors and responsive layout; original Figma icons are stored in `frontend/public/assets/figma/`. All records are fictional. The sample template spreadsheet, proposal and RFP were not available during implementation, so this is not a validated final task template.

Demo differences from Figma: dynamic counts, one consistent sample owner, four sample tasks, clearly labeled mock data, and unavailable navigation disabled. Admin, history, blocker automation, actual reminders and Drive access are outside this demo. No real authentication or permission enforcement exists; owner checks are only a mock behavior. Refresh resets all changes. The walkthrough uses a fixed Mar 1, 2027 reference date for reproducible overdue states.

See [backend handoff](docs/backend-handoff.md) for provisional payloads and integration decisions.
