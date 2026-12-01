import { useState } from "react";
import { DrivePicker, DrivePickerDocsView } from "@googleworkspace/drive-picker-react";

export function DriveDocumentPicker({ onSelect }: { onSelect: (url: string) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const clientId = import.meta.env.VITE_GOOGLE_PICKER_CLIENT_ID;
  const appId = import.meta.env.VITE_GOOGLE_PICKER_APP_ID;

  if (!clientId || !appId) return null;

  function fail(message: string) {
    setOpen(false);
    setError(message);
  }

  return (
    <div>
      <button type="button" disabled={open} onClick={() => {
        setError("");
        setOpen(true);
      }}>
        Choose from Google Drive
      </button>
      {error && <p role="alert">{error}</p>}
      {open && (
        <DrivePicker
          client-id={clientId}
          app-id={appId}
          origin={window.location.origin}
          onCanceled={() => setOpen(false)}
          onOauthError={() => fail("Google Drive authorization failed. Try again or paste the document link.")}
          onPicked={({ detail }) => {
            const file = detail.docs?.[0];
            if (!file?.url || !/^https:\/\/(drive|docs)\.google\.com\//i.test(file.url)) {
              fail("This file did not return a Google Drive link. Paste the document link instead.");
              return;
            }
            onSelect(file.url);
            setOpen(false);
          }}
        >
          <DrivePickerDocsView />
        </DrivePicker>
      )}
    </div>
  );
}
