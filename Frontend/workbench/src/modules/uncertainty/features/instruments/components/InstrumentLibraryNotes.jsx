import React, { useEffect, useRef, useState } from "react";
import { v4 as uuid } from "uuid";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faPen } from "@fortawesome/free-solid-svg-icons";
import SymbolButton from "../../../components/common/SymbolButton";
import { getInstrumentNotes } from "../../../utils/instrumentNotes";
import "./InstrumentLibraryNotes.css";

export default function InstrumentLibraryNotes({ instrument, canManage = false, draft, busy = false, onDraftChange, onSave, onError }) {
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const container = useRef(null);
  const saving = useRef(false);
  const failedDraft = useRef(null);
  const pointerInside = useRef(false);
  const latest = useRef(null);
  const notes = getInstrumentNotes(instrument);
  const editing = Boolean(draft);
  const showNotes = expanded || editing;
  const needsReview = ["shared", "validated"].includes(instrument.scope) || (instrument.scope === "pending" && Boolean(instrument.sourceId));
  const begin = note => {
    setError(""); failedDraft.current = null; setExpanded(true);
    onDraftChange({ action: note ? "edit" : "add", noteId: note?.id || uuid(), text: note?.text || "", reviewVersion: instrument.reviewVersion });
  };
  const cancel = () => {
    latest.current.draft = null;
    onDraftChange(null); setError(""); failedDraft.current = null;
  };
  const save = async operation => {
    // Enter can be followed immediately by blur or an outside pointer event.
    // Guard synchronously, before the parent's busy state has rendered.
    if (busy || saving.current) return;
    saving.current = true;
    setError("");
    try {
      await onSave(operation);
      failedDraft.current = null;
      if (operation.action !== "delete") onDraftChange(null, operation);
    } catch (failure) {
      failedDraft.current = JSON.stringify(operation);
      setError(operation.action === "delete" ? "Could not remove this note." : "Could not save this note. Your text has been kept. Press Enter to retry.");
      onError?.(failure);
    } finally { saving.current = false; }
  };
  // Direct keyboard and focus commits also work in embedded frames that do
  // not permit native form submission; they do not require allow-forms.
  const commit = (explicit = false) => {
    const current = latest.current;
    if (!current.draft || current.busy || saving.current) return;
    const operation = current.draft;
    // Closing an error dialog must not immediately repeat the failed request.
    if (!explicit && failedDraft.current === JSON.stringify(operation)) return;
    if (!operation.text.trim() || (operation.action === "edit" && notes.find(note => note.id === operation.noteId)?.text.trim() === operation.text.trim())) {
      current.onDraftChange(null, operation);
      return;
    }
    current.save(operation);
  };
  latest.current = { draft, busy, save, commit, onDraftChange };
  useEffect(() => {
    if (!editing) return;
    const outside = event => {
      pointerInside.current = Boolean(container.current?.contains(event.target));
      if (!pointerInside.current) latest.current.commit();
    };
    // Pointer capture also reaches non-focusable cells and draggable headers
    // that prevent blur. Save before their own selection/collapse handlers run.
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [editing]);
  return <div ref={container} className={`instrument-library-notes${needsReview && !canManage ? " is-readonly" : ""}`} onClick={event => event.stopPropagation()}
    onMouseDown={event => event.stopPropagation()} onDragStart={event => { event.preventDefault(); event.stopPropagation(); }}>
    <div className="instrument-library-notes-heading">
      {notes.length > 0 ? <button type="button" className="instrument-library-notes-summary" aria-expanded={showNotes}
        aria-label={`${showNotes ? "Collapse" : "View"} ${notes.length === 1 ? "note" : `${notes.length} notes`}`}
        onClick={() => setExpanded(value => !value)} disabled={Boolean(draft)} title={!showNotes ? notes.map(note => note.text).join("\n\n") : undefined}>
        <span className="instrument-library-notes-summary-text">
          <span className="instrument-library-notes-count">{notes.length} {notes.length === 1 ? "note" : "notes"}</span>
          {!showNotes && <span className="instrument-library-notes-preview">{notes[0].text}</span>}
        </span>
        <span className="instrument-library-notes-chevron"><FontAwesomeIcon icon={faChevronDown} rotation={showNotes ? 180 : undefined} /></span>
      </button> : null}
      {!draft && <SymbolButton add className="instrument-library-note-add" title="Add note" disabled={busy} onClick={() => begin()} />}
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
    {draft && <div className="instrument-library-note-editor">
      <textarea key={draft.noteId} aria-label={draft.action === "edit" ? "Edit instrument note" : "New instrument note"}
        placeholder="Add a note…" title="Enter to save · Shift+Enter for a new line" value={draft.text} maxLength={4000} rows={2} autoFocus disabled={busy}
        onChange={event => { failedDraft.current = null; setError(""); onDraftChange({ ...draft, text: event.target.value }); }}
        onBlur={event => {
          if (container.current?.contains(event.relatedTarget) || (!event.relatedTarget && pointerInside.current)) return;
          commit();
        }}
        onContextMenu={event => event.stopPropagation()} onKeyDown={event => {
          event.stopPropagation();
          pointerInside.current = false;
          if (event.nativeEvent?.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape") { event.preventDefault(); if (!busy) cancel(); }
          if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); commit(true); }
        }} />
      {busy && <span className="instrument-library-note-state" role="status">Saving…</span>}
    </div>}
    {error && <span role="alert" className="instrument-library-note-error">{error}</span>}
  </div>;
}
