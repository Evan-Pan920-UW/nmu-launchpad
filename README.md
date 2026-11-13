# NMU Launchpad

**A program onboarding workspace for [No More Under](https://www.nomoreunder.org).**
Built by UW INFO 492 Team 8 (Intensive Capstone, Autumn 2026).

No More Under is a Seattle nonprofit that works to prevent drowning through water safety education and access to swim lessons. Every time NMU launches its Swim Safely program at a new site, staff work through 12–14 setup tasks, such as insurance, site agreements, pool schedules and instructors. That work used to be tracked in spreadsheets and email, so blockers often showed up too late.

Launchpad keeps every site's onboarding in one place. An admin creates a program, the app generates the timeline from a template, and staff work through their own tasks until launch day.

**Live demo:** [nmu-launchpad.vercel.app](https://nmu-launchpad.vercel.app)

---

## Features

- **Create a program from a template.** Choose a site type (YMCA: 12 tasks, Non-YMCA: 14 tasks) and a Day 1 date. Launchpad generates every task with an owner, a dependency and a due date counted back from Day 1. Preview the timeline before you save.
- **Dashboard.** Active programs, open and overdue tasks, open blockers and recent activity, all on one screen.
- **My Tasks.** Each staff member's tasks, with tabs for Open, Overdue, Due this week and Completed.
- **Task detail.** Update status and notes, and see dependencies, related documents and reminders.
- **Projects.** One page per site, showing progress, readiness, the full task timeline and program notes.
- **Task blockers.** Report a blocker on a task and resolve it later. Only the blocked task changes status. Tasks that depend on it show a potential-delay warning instead.
- **Project history.** A timestamped record of status changes, blockers, reassignments and notes.
- **Admin settings.** Manage task templates, assignments and deadlines, users and roles, and notification rules.

## Tech stack

| Area | Tools |
| --- | --- |
| Front end | React 19, TypeScript, Vite 7, plain CSS |
| API | Vercel serverless functions (`frontend/api`) |
| Database | Airtable |
| Hosting | Vercel |

The Airtable token stays on the server. The browser only calls the app's own `/api` routes, and `npm run dev` serves the same routes locally.

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or newer (24 recommended) and access to this repository.

```bash
git clone https://github.com/Evan-Pan920-UW/nmu-launchpad.git
cd nmu-launchpad/frontend
npm ci
cp .env.example .env.local
npm run dev
```

Open the local URL printed in the terminal (usually http://127.0.0.1:5173).

### Choose a data source

Set `VITE_DATA_SOURCE` in `frontend/.env.local`:

| Value | What it does |
| --- | --- |
| `mock` (or leave it out) | Runs on fictional sample data in memory. No credentials needed. Refreshing the page resets all changes. |
| `airtable` | Reads and writes a real Airtable base through the `/api` routes. Also set `AIRTABLE_TOKEN` and `AIRTABLE_BASE_ID`. |

### Set up a new Airtable base

To create the tables in an empty Airtable base and fill them with sample templates, roles and users:

```bash
npm run airtable:setup
```

The script reads `AIRTABLE_TOKEN` and `AIRTABLE_BASE_ID` from `.env.local`. It is safe to run more than once: existing tables and records are kept.

> **Never commit real tokens.** Keep `AIRTABLE_TOKEN` in `.env.local` or in Vercel's environment variables, and never in a `VITE_*` variable, because those are sent to the browser.

## Scripts

Run these from `frontend/`:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the local dev server, including the `/api` routes |
| `npm run build` | Type-check and build for production |
| `npm test` | Run the data-layer tests |
| `npm run airtable:setup` | Create and seed the Airtable tables |

## Project structure

```
.
├── docs/
│   ├── development.md        # Setup, branches and deployment details
│   └── backend-handoff.md    # API contracts and integration decisions
└── frontend/
    ├── api/                  # Vercel serverless functions (programs, tasks, blockers, settings, workspace)
    ├── server/               # Shared API handler and Airtable client
    ├── scripts/
    │   └── setup-airtable.ts # Creates and seeds the Airtable tables
    ├── public/assets/figma/  # Icons exported from the Figma design
    └── src/
        ├── App.tsx           # Main pages: Dashboard, My Tasks, Task detail, Create program
        ├── components/       # Projects, Blockers, History and Admin pages
        └── data/             # Data types, mock data and API adapters
```

## Deployment

The app is deployed on Vercel with these settings:

| Setting | Value |
| --- | --- |
| Root directory | `frontend` |
| Framework | Vite |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node.js | 24.x |
| Environment variables | `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID`, `VITE_DATA_SOURCE` |

Check the Vercel project for the current production branch. See [`docs/development.md`](docs/development.md) for details.

## Project status

**Working now**
- Program creation from templates with an auto-generated timeline
- Dashboard, My Tasks, Task detail, Projects, Blockers, History and Admin pages
- Airtable storage for programs, tasks, blockers, notes, history, assignments and settings

**Next up**
- Real sign-in and role-based permissions
- Email notifications, including a daily overdue reminder to the task owner and the program coordinator
- Google Drive document links

## Team

UW INFO 492 Team 8, in partnership with No More Under:

- Evan Pan
- Sahra Mohamad
- Jenny
- Harry Han

---

*Built for the University of Washington Information School capstone. All sample data in mock mode is fictional.*
