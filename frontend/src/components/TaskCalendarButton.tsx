import { useEffect, useState } from "react";
import { createApiRepository } from "../data/demo";

type CodeClient = { requestCode: () => void };
type CodeOptions = {
  client_id: string;
  scope: string;
  ux_mode: "popup";
  callback: (result: { code?: string }) => void;
  error_callback: () => void;
};

function googleOAuth() {
  return (window as Window & {
    google?: { accounts?: { oauth2?: { initCodeClient: (options: CodeOptions) => CodeClient } } };
  }).google?.accounts?.oauth2;
}

export function TaskCalendarButton({ taskId }: { taskId: string }) {
  const clientId = import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID;
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [eventUrl, setEventUrl] = useState("");

  useEffect(() => {
    if (!clientId) return;
    if (googleOAuth()) {
      setReady(true);
      return;
    }
    const scriptUrl = "https://accounts.google.com/gsi/client";
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${scriptUrl}"]`);
    const script = existing ?? document.createElement("script");
    const loaded = () => setReady(Boolean(googleOAuth()));
    const failed = () => setMessage("Google sign-in could not load. Refresh to try again.");
    script.addEventListener("load", loaded);
    script.addEventListener("error", failed);
    if (!existing) {
      script.src = scriptUrl;
      script.async = true;
      document.head.append(script);
    }
    return () => {
      script.removeEventListener("load", loaded);
      script.removeEventListener("error", failed);
    };
  }, [clientId]);

  if (!clientId) return null;

  function connect() {
    const oauth = googleOAuth();
    if (!oauth) return;
    setBusy(true);
    setMessage("");
    const failed = () => {
      setBusy(false);
      setMessage("Google Calendar authorization did not finish.");
    };
    try {
      oauth.initCodeClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/calendar.events.owned",
        ux_mode: "popup",
        error_callback: failed,
        callback: async ({ code }) => {
          if (!code) {
            failed();
            return;
          }
          try {
            const result = await createApiRepository().connectTaskCalendar(taskId, code);
            setEventUrl(result.url ?? "");
            setMessage("This task is synced to your Google Calendar.");
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Calendar sync failed.");
          } finally {
            setBusy(false);
          }
        },
      }).requestCode();
    } catch {
      failed();
    }
  }

  return (
    <>
      <button type="button" disabled={!ready || busy} onClick={connect}>
        {busy ? "Connecting…" : "Sync to Google Calendar"}
      </button>
      {message && <p role="status">{message}</p>}
      {eventUrl && <a href={eventUrl} target="_blank" rel="noopener noreferrer">Open calendar event ↗</a>}
    </>
  );
}
