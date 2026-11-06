# nmu-launchpad
UW INFO 492 Team 8 — NMU Launchpad

## Frontend mock demo

React + Vite + TypeScript with plain CSS. Frontend code lives in `frontend/`; backend implementation is not prescribed.

### Run on a Mac

Install Node.js 22.12+ (Node 24 recommended), then in Terminal:

```sh
cd "/Users/yicenpan/Documents/ChatGPT/INFO 492/nmu-launchpad/frontend"
npm ci
npm run dev
```

Open the local URL printed in Terminal. Stop with Control+C. Teammates should substitute their own local repository path.

```sh
npm run build
npm test
```

Vercel: import this repository, set Root Directory to `frontend`, Framework to Vite, Build Command to `npm run build`, and Output Directory to `dist`. Deployment has not been performed.

### Walkthrough

1. Open My Tasks, open a task, change its status and save. Return to the list. Completed tasks move to the Completed tab.
2. Dashboard → Create program. Enter name, location, Day 1 and site type.
3. Preview the timeline. For May 3, 2027, the dates are Mar 8, Mar 22, Apr 5 and Apr 26. Go back and change Day 1 to verify the dates shift.
4. Create the program. It appears on Dashboard. Open My Tasks (automatically filtered to the newly created program), open a generated task as Maya, save its status, and return to verify it. Choose Program: All to see all programs again.

The dashboard includes the requested discussion prompt about prioritizing tasks versus programs.

### Scope and references

UI now follows NMU Onboarding UI file `pU9AJiQuRZdRCmeUOkpoC4`: My Tasks `3:205`, Task Detail `3:375`, Create Program `3:924`, Review Timeline `3:708`, Dashboard `2:2`. It replaces the initial grayscale Platform UX/UI reference. Shared CSS provides the teal navigation, rounded cards, status colors and responsive layout; original Figma icons are stored in `frontend/public/assets/figma/`. All records are fictional. The sample template spreadsheet, proposal and RFP were not available during implementation, so this is not a validated final task template.

Demo differences from Figma: dynamic counts, one consistent sample owner, four sample tasks, clearly labeled mock data, and unavailable navigation disabled. Admin, history, blocker automation, actual reminders and Drive access are outside this demo. No real authentication or permission enforcement exists; owner checks are only a mock behavior. Refresh resets all changes. The walkthrough uses a fixed Mar 1, 2027 reference date for reproducible overdue states.

See [backend handoff](docs/backend-handoff.md) for provisional payloads and integration decisions.
