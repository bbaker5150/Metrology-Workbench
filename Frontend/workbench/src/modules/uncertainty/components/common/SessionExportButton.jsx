import React from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faDownload } from "@fortawesome/free-solid-svg-icons";

export default function SessionExportButton({ onExport }) {
  return (
    <button type="button" className="app-chrome-meta-icon" aria-label="Export session"
      title="Export session PDF (report and editable session)" onClick={() => onExport()}>
      <FontAwesomeIcon icon={faDownload} />
    </button>
  );
}
