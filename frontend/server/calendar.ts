import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { addDays } from '../src/data/demo.js';
import type { Task } from '../src/data/demo.js';

export type CalendarEnv = {
  GOOGLE_CALENDAR_CLIENT_ID?: string;
  GOOGLE_CALENDAR_CLIENT_SECRET?: string;
  GOOGLE_CALENDAR_TOKEN_KEY?: string;
};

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

  return {
    async authorize(code: string, origin: string, context: string) {
      const { refresh_token } = await token({ code, redirect_uri: origin, grant_type: 'authorization_code' });
      if (!refresh_token) throw new Error('Google did not grant offline access. Reconnect Google Calendar and try again.');
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', encryptionKey, nonce);
      cipher.setAAD(Buffer.from(context));
      const encrypted = Buffer.concat([cipher.update(refresh_token, 'utf8'), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
    },
    async sync(task: Task, encryptedToken: string, context: string) {
      const packed = Buffer.from(encryptedToken, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey, packed.subarray(0, 12));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(packed.subarray(12, 28));
      const refresh_token = Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8');
      const { access_token } = await token({ refresh_token, grant_type: 'refresh_token' });
      const id = createHash('sha256').update(context).digest('hex');
      const endpoint = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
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
  };
}
