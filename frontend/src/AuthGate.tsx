// Shows the sign-in screen until a Firebase user is signed in, then loads the app
// with that user's role (admin or staff).
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import type { User } from "firebase/auth";
import { auth } from "./firebase";
import { fetchViewer, setCurrentUser, setTokenProvider } from "./data/demo";
import type { Viewer } from "./data/demo";
import App from "./App";

setTokenProvider(async () => (auth.currentUser ? auth.currentUser.getIdToken() : ""));

const signInError = (code: string) =>
  code === "auth/invalid-credential" ||
  code === "auth/wrong-password" ||
  code === "auth/user-not-found" ||
  code === "auth/invalid-email"
    ? "Email or password is incorrect."
    : code === "auth/too-many-requests"
      ? "Too many attempts. Wait a few minutes, then try again."
      : "Could not sign in. Check your connection and try again.";

export default function AuthGate() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [error, setError] = useState("");

  useEffect(
    () =>
      onAuthStateChanged(auth, async (next) => {
        setViewer(null);
        setError("");
        setUser(next);
        if (!next?.email) return;
        try {
          const result = await fetchViewer(next.email);
          setCurrentUser(result.email, next.displayName || result.email);
          setViewer(result);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }),
    [],
  );

  if (user === undefined) return <p className="auth-loading muted">Loading…</p>;
  if (!user) return <SignIn />;
  if (!viewer)
    return (
      <div className="auth-page">
        <div className="auth-card">
          {error ? (
            <>
              <p role="alert" className="message error">
                {error}
              </p>
              <button onClick={() => signOut(auth)}>Sign out</button>
            </>
          ) : (
            <p className="muted">Loading your workspace…</p>
          )}
        </div>
      </div>
    );
  return <App viewer={viewer} onSignOut={() => signOut(auth)} />;
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (e) {
      setError(signInError((e as { code?: string }).code ?? ""));
    }
    setBusy(false);
  }

  async function resetPassword() {
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError("Enter your email first, then choose Forgot password.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch {
      // Same message either way, so the form does not reveal which emails have accounts.
    }
    setNotice("If this email has an account, a reset link is on its way.");
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="brand">
          <div className="brand-mark">
            <img src="/assets/figma/logo.svg" alt="" />
            <strong>NMU</strong>
          </div>
          <div>
            <strong>No More Under</strong>
            <span className="muted">Program onboarding</span>
          </div>
        </div>
        <h1>Sign in</h1>
        <p className="muted">Use the account your NMU administrator created for you.</p>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="message error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="message">
            {notice}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
        <button type="button" className="link" onClick={resetPassword}>
          Forgot password?
        </button>
      </form>
    </div>
  );
}
