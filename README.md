# NMU Launchpad
UW INFO 492 · Team 8

## Try the demo

[Open the online demo](https://nmu-launchpad.vercel.app/) — no installation or login required.

## What to try

1. Open **All Projects → Create program**. Enter a name, location, Day 1 and site type.
2. Preview the generated timeline. Change Day 1 and check that task deadlines move with it.
3. Create the program and find it on **Dashboard**.
4. Open a generated task from **My Tasks**, change its status and save.
5. Return to My Tasks to check the update. Completed tasks appear in the **Completed** tab.

## Feedback

- Is the create-program and task-update flow clear?
- On Dashboard, would you rather see tasks needing your attention or an overview of active programs first? Why?

## Current limits

Sign-in uses Firebase Auth (email and password). Accounts are created by an admin in the Firebase console; there is no self sign-up. Accounts listed in `ADMIN_EMAILS` see the Admin Settings page; everyone else is staff. Google Drive and email are not connected yet.

For developers: [setup, testing and deployment](docs/development.md) · [backend handoff](docs/backend-handoff.md).
