// Verifies Firebase Auth ID tokens and works out whether the signed-in user is an admin.
import { createRemoteJWKSet, jwtVerify } from 'jose';

export type AuthEnv = {
  FIREBASE_PROJECT_ID?: string;
  ADMIN_EMAILS?: string;
  ALLOWED_ORIGINS?: string;
};

export type Access = 'Admin' | 'Staff' | 'External partner';
// access and sharedTaskIds are filled in from Airtable Users by repo.authorizeViewer.
export type Viewer = { email: string; isAdmin: boolean; access?: Access; sharedTaskIds?: string[] };

// Google's public keys for Firebase ID tokens (cached by jose between requests).
const firebaseKeys = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const projectId = (env: AuthEnv) => env.FIREBASE_PROJECT_ID || 'info492-nmu';

export function isAdminEmail(email: string, env: AuthEnv) {
  const admins = (env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(email.toLowerCase());
}

// Reads "Authorization: Bearer <Firebase ID token>" and returns who is calling.
export async function getViewer(request: Request, env: AuthEnv): Promise<Viewer> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw new AuthError(401, 'Please sign in.');
  try {
    const { payload } = await jwtVerify(token, firebaseKeys, {
      issuer: `https://securetoken.google.com/${projectId(env)}`,
      audience: projectId(env),
    });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
    if (!email) throw new Error('Token has no email.');
    return { email, isAdmin: isAdminEmail(email, env) };
  } catch {
    throw new AuthError(401, 'Your sign-in has expired. Please sign in again.');
  }
}

// CORS headers so the Firebase-hosted frontend can call the Vercel API.
export function corsHeaders(request: Request, env: AuthEnv): Record<string, string> {
  const origin = request.headers.get('origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS || `https://${projectId(env)}.web.app,https://${projectId(env)}.firebaseapp.com`)
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}
