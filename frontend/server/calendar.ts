import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { addDays } from '../src/data/demo.js';
import type { Task } from '../src/data/demo.js';

export type CalendarEnv = {
  GOOGLE_CALENDAR_CLIENT_ID?: string;
  GOOGLE_CALENDAR_CLIENT_SECRET?: string;
  GOOGLE_CALENDAR_TOKEN_KEY?: string;
};

const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
// Google event IDs allow a-v and 0-9; a hex digest fits.
const eventId = (context: string) => createHash('sha256').update(context).digest('hex');

export function createCalendar(env: CalendarEnv) {
  const { GOOGLE_CALENDAR_CLIENT_ID: client_id, GOOGLE_CALENDAR_CLIENT_SECRET: client_secret, GOOGLE_CALENDAR_TOKEN_KEY: key } = env;
  if (!client_id || !client_secret || !key || !/^[0-9a-f]{64}$/i.test(key)) {
    throw new Error('Google Calendar sync is not configured.');
  }
  const encryptionKey = Buffer.from(key, 'hex');
  async function token(fields: Record<string, string>) {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: client_id!, client_secret: client_secret!, ...fields }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null) as { error?: string } | null;
      const knownErrors = ['invalid_client', 'invalid_grant', 'redirect_uri_mismatch', 'unauthorized_client', 'invalid_request'];
      const reason = result?.error && knownErrors.includes(result.error) ? result.error : `HTTP ${response.status}`;
      throw new Error(`Google Calendar authorization failed (${reason}).`);
    }
    return await response.json() as { access_token: string; refresh_token?: string };
  }

  function seal(refreshToken: string, context: string) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
    cipher.setAAD(Buffer.from(context));
    const encrypted = Buffer.concat([cipher.update(refreshToken, 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
  }
  function unseal(encryptedToken: string, context: string) {
    const packed = Buffer.from(encryptedToken, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, packed.subarray(0, 12));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(packed.subarray(12, 28));
    return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8');
  }

  return {
    // Exchanges a Google Identity Services popup code. Popup codes must be redeemed with redirect_uri "postmessage".
    // Google only returns a refresh token on first consent, so `previous` (another task's connection for the same user)
    // is re-sealed for this task when none comes back.
    async authorize(code: string, context: string, previous?: { encryptedToken: string; context: string }) {
      const { refresh_token } = await token({ code, redirect_uri: 'postmessage', grant_type: 'authorization_code' });
      let refreshToken = refresh_token;
      if (!refreshToken && previous) {
        try { refreshToken = unseal(previous.encryptedToken, previous.context); } catch { /* fall through */ }
      }
      if (!refreshToken) throw new Error('Google did not grant offline access. Remove Launchpad from your Google account permissions, then reconnect Google Calendar.');
      return seal(refreshToken, context);
    },
    // The event ID is derived from the task and owner, so every sync updates the same event instead of adding one.
    async sync(task: Task, encryptedToken: string, context: string) {
      const refresh_token = unseal(encryptedToken, context);
      const { access_token } = await token({ refresh_token, grant_type: 'refresh_token' });
      const id = eventId(context);
      const event = {
        summary: `Launchpad: ${task.name}`,
        start: { date: task.dueDate },
        end: { date: addDays(task.dueDate, 1) },
      };
      const request = (path: string, method: string, body: object) => fetch(path, {
        method,
        headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      let response = await request(`${endpoint}/${id}`, 'PATCH', event);
      if (response.status === 404) {
        response = await request(endpoint, 'POST', { ...event, id });
        if (response.status === 409) response = await request(`${endpoint}/${id}`, 'PATCH', event);
      }
      if (!response.ok) throw new Error('Could not update the Google Calendar event.');
      const saved = await response.json() as { htmlLink?: string };
      return { url: saved.htmlLink };
    },
    // Removes the task's event from the connected owner's calendar (used when the task is reassigned).
    async remove(encryptedToken: string, context: string) {
      const refresh_token = unseal(encryptedToken, context);
      const { access_token } = await token({ refresh_token, grant_type: 'refresh_token' });
      const response = await fetch(`${endpoint}/${eventId(context)}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${access_token}` }, signal: AbortSignal.timeout(8000),
      });
      // 404/410: already gone.
      if (!response.ok && response.status !== 404 && response.status !== 410) throw new Error('Could not remove the Google Calendar event.');
    },
  };
}
