import React from "react";

const SHOWN = 3;

function describe(missing) {
  if (!missing) return "Your saved sessions could not be loaded.";
  const names = missing.slice(0, SHOWN).map(({ name }) => name || "Untitled session").join(", ");
  const rest = missing.length - SHOWN;
  return `${missing.length === 1 ? "1 session" : `${missing.length} sessions`} could not be loaded: ${names}${rest > 0 ? ` and ${rest} more` : ""}.`;
}

/** Says that the session list is incomplete, so nobody takes a session for lost. */
export default function SessionLoadWarning({ issue, onRetry, onDismiss }) {
  if (!issue || issue.isDismissed) return null;
  const { missing, retryInSeconds, isRetrying } = issue;
  return <div className="session-load-warning" role="alert">
    <span>
      {describe(missing)} Your saved files are not affected.
      {retryInSeconds > 0 && !isRetrying && ` SharePoint is busy and asked to wait about ${retryInSeconds} seconds.`}
    </span>
    <div>
      <button type="button" onClick={onRetry} disabled={isRetrying}>{isRetrying ? "Trying again…" : "Try again"}</button>
      <button type="button" onClick={onDismiss} disabled={isRetrying}>Dismiss</button>
    </div>
  </div>;
}
