import React, { useState } from "react";
import { v4 as uuid } from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faPen } from "@fortawesome/free-solid-svg-icons";
import SymbolButton from "../../../components/common/SymbolButton";
import { getInstrumentNotes } from "../../../utils/instrumentNotes";
import "./InstrumentLibraryNotes.css";

export default function InstrumentLibraryNotes({ instrument, canManage = false, draft, busy = false, onDraftChange, onSave, onError }) {
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const notes = getInstrumentNotes(instrument);
  const showNotes = expanded || Boolean(draft);
  const needsReview = ["shared", "validated"].includes(instrument.scope) || (instrument.scope === "pending" && Boolean(instrument.sourceId));
  const begin = note => {
    setError(""); setExpanded(true);
    onDraftChange({ action: note ? "edit" : "add", noteId: note?.id || uuid(), text: note?.text || "", reviewVersion: instrument.reviewVersion });
  };
  const cancel = () => { onDraftChange(null); setError(""); };
  const save = async operation => {
    if (busy) return;
    setError("");
    try {
      await onSave(operation);
      if (operation.action !== "delete") onDraftChange(null, operation);
    } catch (failure) {
      setError(operation.action === "delete" ? "Could not remove this note." : "Could not save this note. Your text has been kept.");
      onError?.(failure);
    }
  };
  const submit = event => { event?.preventDefault(); if (draft?.text.trim()) save(draft); };
  return <div className="instrument-library-notes" onClick={event => event.stopPropagation()}
    onMouseDown={event => event.stopPropagation()} onDragStart={event => { event.preventDefault(); event.stopPropagation(); }}>
    <div className="instrument-library-notes-heading">
      {notes.length > 0 ? <button type="button" className="instrument-library-notes-summary" aria-expanded={showNotes}
        aria-label={`${showNotes ? "Collapse" : "View"} ${notes.length === 1 ? "note" : `${notes.length} notes`}`}
        onClick={() => setExpanded(value => !value)} disabled={Boolean(draft)} title={!showNotes ? notes.map(note => note.text).join("\n\n") : undefined}>
        {!showNotes && <span className="instrument-library-notes-preview">{notes[0].text}</span>}
        <span className="instrument-library-notes-count">{notes.length} {notes.length === 1 ? "note" : "notes"}</span>
        <FontAwesomeIcon icon={faChevronDown} rotation={showNotes ? 180 : undefined} />
      </button> : !draft && <span className="instrument-library-notes-empty">—</span>}
      {!draft && <SymbolButton add title="Add note" disabled={busy} onClick={() => begin()} />}
    </div>
    {showNotes && notes.map(note => <div key={note.id} className="instrument-library-note">
      <p>{note.text}</p>
      <div className="instrument-library-note-meta">
        <span>{note.author.name || "Imported note"}{note.createdAt && !Number.isNaN(Date.parse(note.createdAt)) && <> · <time dateTime={note.createdAt} title={note.createdAt}>{new Date(note.createdAt).toLocaleDateString()}</time></>}{note.updatedAt && " · edited"}</span>
        {canManage && !draft && <span className="instrument-library-note-actions">
          <button type="button" title="Edit note" aria-label="Edit note" disabled={busy} onClick={() => begin(note)}><FontAwesomeIcon icon={faPen} /></button>
          <SymbolButton title="Delete note" disabled={busy} onClick={() => save({ action: "delete", noteId: note.id })} />
        </span>}
      </div>
    </div>)}
    {draft && <form className="instrument-library-note-editor" onSubmit={submit}>
      <textarea key={draft.noteId} aria-label={draft.action === "edit" ? "Edit instrument note" : "New instrument note"}
        placeholder="Add a note…" value={draft.text} maxLength={4000} rows={3} autoFocus disabled={busy}
        onChange={event => onDraftChange({ ...draft, text: event.target.value })}
        onContextMenu={event => event.stopPropagation()} onKeyDown={event => {
          event.stopPropagation();
          if (event.key === "Escape") { event.preventDefault(); if (!busy) cancel(); }
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit(event);
        }} />
      {needsReview && <span className="instrument-library-note-hint">Changes require SME validation.</span>}
      <div className="instrument-library-note-editor-actions">
        <button type="submit" disabled={busy || !draft.text.trim()}>{busy ? "Saving…" : needsReview ? "Submit note" : "Save note"}</button>
        <button type="button" disabled={busy} onClick={cancel}>Cancel</button>
      </div>
    </form>}
    {error && <span role="alert" className="instrument-library-note-error">{error}</span>}
  </div>;
}
