import SymbolButton from "../../../components/common/SymbolButton";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ReactDOM from "react-dom";
import axios from "axios";
import { UNCERTAINTY_API } from "../../../constants/constants";
import { getDeviceKey, instrumentRequestConfig } from "../../../utils/deviceKey";
import { applyInstrumentNoteChange, INSTRUMENT_NOTES_REVIEW } from "../../../utils/instrumentNotes";
import InstrumentLibraryNotes from "./InstrumentLibraryNotes";
import { formatInstrumentSyncError } from "../../../utils/instrumentSyncError";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch, faTools, faPlus, faBookOpen, faInbox } from "@fortawesome/free-solid-svg-icons";
import { LIBRARY_INSTRUMENT_MIME } from "../../../utils/libraryInstrumentDrag";
import UncertaintyPanel from "../../analysis/components/UncertaintyPanel";
import NotificationModal from "../../../components/modals/NotificationModal";
import { useFloatingWindow } from "../../../hooks/useFloatingWindow";
import { instrumentMatchesSearch } from "../../../utils/functionGrouping";
import { libraryAreaGroups, libraryInstrumentArea } from "../../../utils/libraryMeasurementAreas";
import { formatInstrumentIdentity } from "../../../utils/instrumentIdentity";
import { journalSession, acknowledgeSession } from "../../../utils/sessionRecovery";
import "./InstrumentLibraryModal.css";
import InstrumentLibraryColumnFilter, { compareLibraryRows, matchesLibraryFilters } from "./InstrumentLibraryColumnFilter";
import { claimWorkspaceSelection, WORKSPACE_SELECTION_EVENT } from "../../../utils/workspaceSelection";
import { useConfirmRecordDeletes } from "../../../contexts/RecordDeletePolicy";

const libraryEntries = instruments => {
  const pendingSources = new Set(instruments.filter(item => item.scope === "pending" && item[INSTRUMENT_NOTES_REVIEW]?.version === 1 && item.sourceId).map(item => String(item.sourceId)));
  return instruments.filter(item => item.scope !== "session" && !(["shared", "validated"].includes(item.scope) && pendingSources.has(String(item.id))));
};
const rowFor = (instrument, measurementAreaNames = [libraryInstrumentArea(instrument)]) => ({ id: instrument.id, name: instrument.description || "", nickname: instrument.nickname || "", instrument, measurementAreaNames,
  customFields: instrument.customFields, rangeCustomFields: instrument.rangeCustomFields });
const definitionFor = row => ({ ...row.instrument, description: row.name || "", nickname: row.nickname || "",
  ...(row.ranges ? { ranges: row.ranges } : {}),
  ...(row.customFields ? { customFields: row.customFields } : {}),
  ...(row.rangeCustomFields ? { rangeCustomFields: row.rangeCustomFields } : {}),
});
const emptyInstruments = [];
const tableSession = (id, tmdes) => ({ id, tmdes, uuts: [], testPoints: [], measurementAreas: [], measurementAreaGroups: [] });
const noCollapsedAreas = new Set();
const libraryPoint = { id: "instrument-library", viewMode: "session" };
const submissionId = review => String(review.reviewId ?? review.id);
const reviewRowId = review => `review-${submissionId(review)}`;

function useLibraryBrowseState() {
  const [selection, setSelection] = useState([]);
  const [expandedIds, setExpandedIds] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState({ field: "name", direction: "asc" });
  const [collapsedAreas, setCollapsedAreas] = useState(noCollapsedAreas);
  return { selection, setSelection, expandedIds, setExpandedIds, activeId, setActiveId, query, setQuery, filters, setFilters, sort, setSort, collapsedAreas, setCollapsedAreas };
}

// The library is an adapter around the actual overview instrument table. Range
// rendering, editors, selection, clipboard and creation all stay in that table.
export default function InstrumentLibraryModal({ isOpen, onClose, instruments = emptyInstruments, onSaveToLibrary, onDelete, onInstrumentSynced, flushLibraryRef, libraryDraftRows, onChangeDrafts, loadError = "", onRefresh, zoom = 1, measurementAreaColors }) {
  const confirmRecordDeletes = useConfirmRecordDeletes();
  const [reviewState, setReviewState] = useState({ canValidate: false, reviews: [] });
  const currentReviews = useRef(reviewState);
  currentReviews.current = reviewState;
  const [noteDrafts, setNoteDrafts] = useState({});
  const [noteBusy, setNoteBusy] = useState({});
  const noteSaves = useRef(new Map());
  const closingAfterNote = useRef(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [reviewAttempt, setReviewAttempt] = useState(0);
  const validating = useRef(false);
  const reviewRequest = useRef(null);
  useEffect(() => {
    if (!isOpen) { setInboxOpen(false); setReviewState({ canValidate: false, reviews: [] }); return; }
    const controller = new AbortController();
    reviewRequest.current = controller;
    axios.get(`${UNCERTAINTY_API}/instrument-reviews/`, { ...instrumentRequestConfig(), signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      const canValidate = data?.canValidate === true;
      setReviewState({ canValidate, reviews: canValidate && Array.isArray(data.reviews) ? data.reviews : [] });
      if (!canValidate) setInboxOpen(false);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setReviewState({ canValidate: false, reviews: [], error: formatInstrumentSyncError(error) });
      setInboxOpen(false);
    });
    return () => controller.abort();
  }, [isOpen, inboxOpen, reviewAttempt]);
  useEffect(() => {
    if (!reviewState.canValidate || !reviewState.reviews.length) setInboxOpen(false);
  }, [reviewState.canValidate, reviewState.reviews.length]);
  const dragSelection = useRef(null);
  const [session, setSession] = useState(() => tableSession("instrument-library", libraryEntries(instruments).map(instrument => rowFor(instrument))));
  const current = useRef(session);
  // New definitions stay session-only drafts until the user promotes them.
  // Escape may discard an untouched blank, but preserves a draft after editing.
  const newRows = useRef(new Set());
  const untouchedRows = useRef(new Set());
  const libraryBrowse = useLibraryBrowseState();
  const inboxBrowse = useLibraryBrowseState();
  const reviewing = inboxOpen && reviewState.canValidate;
  const { selection, setSelection, expandedIds, setExpandedIds, activeId, setActiveId, query, setQuery, filters, setFilters, sort, setSort, collapsedAreas, setCollapsedAreas } = reviewing ? inboxBrowse : libraryBrowse;
  const reviewSession = useMemo(() => tableSession("instrument-review-inbox",
    // A SharePoint submission has its own item ID. Two authors may submit the same instrument ID.
    reviewState.reviews.map(review => ({ ...rowFor(review), id: reviewRowId(review) })),
  ), [reviewState.reviews]);
  const areaColors = useRef(new Map());
  const displayedSession = useMemo(() => {
    const shown = reviewing ? reviewSession : session;
    return { ...shown, measurementAreaGroups: libraryAreaGroups(shown.tmdes, measurementAreaColors, areaColors.current) };
  }, [reviewing, reviewSession, session, measurementAreaColors]);
  const [notification, setNotification] = useState(null);
  const showLoadError = (title, message) => setNotification({ title, message, copyable: true });
  const [saving, setSaving] = useState(0);
  const [error, setError] = useState("");
  const queue = useRef(null);
  const latestQueuedEdit = useRef(new Map());
  const failed = useRef(new Map());
  const lastLibrary = useRef(instruments);
  const lastDrafts = useRef(null);
  const removing = useRef(false);
  const windowRef = useRef(null);
  const hasOpened = useRef(false);
  useLayoutEffect(() => {
    if (!flushLibraryRef) return;
    flushLibraryRef.current = () => queue.current?.then(saved => saved && !failed.current.size);
    return () => { flushLibraryRef.current = null; };
  }, [flushLibraryRef]);
  const queueWrite = write => {
    const pending = (queue.current || Promise.resolve()).catch(() => {}).then(write);
    queue.current = pending;
    const release = () => { if (queue.current === pending) queue.current = null; };
    pending.then(release, release);
    return pending;
  };
  const { position, setPosition, handleMouseDown } = useFloatingWindow({ isOpen, defaultWidth: 560, defaultHeight: 440, retainPosition: true });
  useLayoutEffect(() => {
    if (!isOpen) return;
    const collapse = event => {
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.('.instrument-library-note-editor') || document.querySelector('[role="alertdialog"], [role="menu"], [role="listbox"], .instrument-library-filter-menu')) return;
      if (!expandedIds.length && !selection.length) return;
      event.preventDefault();
      // An open cell editor closes itself on the same key press.
      if (!windowRef.current?.querySelector('.inline-desc-fields, .inline-range-editor.is-editing, .inline-resolution-editor, .inline-tolerance-editor')) event.stopImmediatePropagation();
      const active = document.activeElement;
      if (windowRef.current?.contains(active)) active.blur?.();
      const discardIds = new Set(reviewing ? [] : [...selection, ...expandedIds].filter(id => untouchedRows.current.has(id)));
      if (discardIds.size) {
        onChangeDrafts?.(current.current.tmdes.filter(row => discardIds.has(row.id)), false);
        discardIds.forEach(id => { newRows.current.delete(id); untouchedRows.current.delete(id); });
        replace({ ...current.current, tmdes: current.current.tmdes.filter(row => !discardIds.has(row.id)) });
      }
      setExpandedIds([]);
      setSelection([]);
    };
    window.addEventListener("keydown", collapse, true);
    return () => window.removeEventListener("keydown", collapse, true);
  }, [isOpen, reviewing, expandedIds, selection, onChangeDrafts, setExpandedIds, setSelection]);
  useEffect(() => {
    if (!isOpen) return;
    const release = event => {
      if (event.detail?.owner !== "library") setSelection([]);
    };
    window.addEventListener(WORKSPACE_SELECTION_EVENT, release);
    return () => window.removeEventListener(WORKSPACE_SELECTION_EVENT, release);
  }, [isOpen, setSelection]);
  useLayoutEffect(() => {
    if (!isOpen || !windowRef.current || hasOpened.current) return;
    hasOpened.current = true;
    const rect = windowRef.current.getBoundingClientRect();
    setPosition({ x: Math.max(16, (window.innerWidth - rect.width) / 2), y: Math.max(16, (window.innerHeight - rect.height) / 2) });
  }, [isOpen, setPosition]);
  useLayoutEffect(() => {
    if (!isOpen || !windowRef.current || typeof ResizeObserver === "undefined") return;
    const keepVisible = () => {
      const rect = windowRef.current.getBoundingClientRect();
      const scroller = windowRef.current.querySelector('.instrument-table-scroll');
      if (scroller) {
        const gutter = (scroller.offsetWidth - scroller.clientWidth) / 2;
        windowRef.current.style.setProperty('--instrument-library-bottom-gap', `${gutter}px`);
      }
      setPosition(previous => {
        const x = Math.max(16, Math.min(previous.x, window.innerWidth - rect.width - 16));
        const y = Math.max(16, Math.min(previous.y, window.innerHeight - rect.height - 16));
        return x === previous.x && y === previous.y ? previous : { x, y };
      });
    };
    const observer = new ResizeObserver(keepVisible);
    observer.observe(windowRef.current);
    window.addEventListener("resize", keepVisible);
    return () => { observer.disconnect(); window.removeEventListener("resize", keepVisible); };
  }, [isOpen, setPosition, zoom]);
  const replace = next => { current.current = next; setSession(next); };
  // Units edited last time decide the area again the next time it is opened.
  useEffect(() => {
    if (!isOpen) return;
    const rows = current.current.tmdes.map(row => {
      if (newRows.current.has(row.id)) return row;
      const area = libraryInstrumentArea(row.instrument);
      return row.measurementAreaNames?.length === 1 && row.measurementAreaNames[0] === area ? row : { ...row, measurementAreaNames: [area] };
    });
    if (rows.some((row, index) => row !== current.current.tmdes[index])) replace({ ...current.current, tmdes: rows });
  }, [isOpen]);
  useEffect(() => {
    if (saving || error || (lastLibrary.current === instruments && lastDrafts.current === libraryDraftRows)) return;
    lastLibrary.current = instruments;
    lastDrafts.current = libraryDraftRows;
    // Keep row identities while a shared edit becomes a new local definition.
    const old = new Map(current.current.tmdes.map(row => [String(row.instrument.id), row]));
    const entries = libraryEntries(instruments);
    const ids = new Set(entries.map(item => String(item.id)));
    const drafts = libraryDraftRows ?? current.current.tmdes.filter(row => newRows.current.has(row.id));
    const restored = drafts.filter(row => !newRows.current.has(row.id));
    newRows.current = new Set(drafts.map(row => row.id));
    if (restored.length) {
      const restoredIds = restored.map(row => row.id);
      libraryBrowse.setExpandedIds(previous => [...new Set([...previous, ...restoredIds])]);
      libraryBrowse.setSelection(restoredIds);
      libraryBrowse.setActiveId(restoredIds.at(-1));
    }
    replace({ ...current.current, tmdes: [...entries.map(instrument => {
      const prior = old.get(String(instrument.id));
      const collision = prior && ids.has(String(prior.id)) && String(prior.id) !== String(instrument.id);
      // An instrument stays where it is while its units are edited.
      return { ...rowFor(instrument, prior?.measurementAreaNames), id: !collision && prior?.id || instrument.id };
    }), ...drafts] });
  }, [instruments, libraryDraftRows, saving, error]);
  const enqueue = definition => {
    const token = journalSession("libraryEdits", String(definition.id), { instrument: definition });
    latestQueuedEdit.current.set(definition.id, token);
    setSaving(count => count + 1);
    queueWrite(async () => {
      try {
        // Coalesce typing that is still queued behind a slower network save.
        if (latestQueuedEdit.current.get(definition.id) !== token) return;
        await onSaveToLibrary(definition, { requireSaved: true });
        acknowledgeSession("libraryEdits", String(definition.id), token);
        failed.current.delete(definition.id);
        if (!failed.current.size) setError("");
        return true;
      } catch (failure) {
        failed.current.set(definition.id, definition);
        setError(failure.message || "Could not save changes.");
        return false;
      } finally { setSaving(count => count - 1); }
    });
  };
  const updateSession = (next, { newLibraryRowId, skipLibrarySave = false } = {}) => {
    const previous = new Map(current.current.tmdes.map(row => [row.id, row]));
    // A pasted instrument is filed by what it measures, not by where it came from.
    next = { ...next, tmdes: next.tmdes.map(row => previous.has(row.id) || row.id === newLibraryRowId ? row
      : { ...row, measurementAreaNames: [libraryInstrumentArea(row.instrument)] }) };
    const nextIds = new Set(next.tmdes.map(row => row.id));
    const removedDrafts = current.current.tmdes.filter(row => newRows.current.has(row.id) && !nextIds.has(row.id));
    if (removedDrafts.length) {
      onChangeDrafts?.(removedDrafts, false);
      removedDrafts.forEach(row => { newRows.current.delete(row.id); untouchedRows.current.delete(row.id); });
    }
    // Pasted session instruments are complete drafts, not untouched Add blanks.
    for (const row of next.tmdes) {
      if (row.instrument?.scope === "session" && !previous.has(row.id)) newRows.current.add(row.id);
    }
    replace({ ...next, tmdes: next.tmdes.filter(row => row.instrument?.scope !== "session" || newRows.current.has(row.id) || row.id === newLibraryRowId) });
    for (const row of next.tmdes) {
      if (row.id === newLibraryRowId) {
        newRows.current.add(row.id);
        untouchedRows.current.add(row.id);
        onChangeDrafts?.([row], true);
        continue;
      }
      const old = previous.get(row.id);
      if (row.instrument?.scope === "session" && newRows.current.has(row.id)) {
        if (old !== row && JSON.stringify(old) !== JSON.stringify(row)) {
          untouchedRows.current.delete(row.id);
          onChangeDrafts?.([row], true);
        }
        continue;
      }
      if (["session", "validated", "shared", "pending"].includes(row.instrument?.scope)) continue;
      if (old === row) continue;
      // Promotion/withdrawal has already saved successfully before changing scope.
      if (["session", "pending"].includes(old?.instrument?.scope) && row.instrument?.scope === "local") {
        newRows.current.delete(row.id);
        untouchedRows.current.delete(row.id);
        onChangeDrafts?.([row], false);
        continue;
      }
      if (skipLibrarySave) continue;
      const definition = definitionFor(row);
      if (!old || JSON.stringify(definitionFor(old)) !== JSON.stringify(definition)) {
        newRows.current.delete(row.id);
        untouchedRows.current.delete(row.id);
        enqueue(definition);
      }
    }
  };
  const saveNote = (rowId, operation, inReview) => {
    if (noteSaves.current.has(rowId)) return noteSaves.current.get(rowId);
    setSaving(count => count + 1);
    setNoteBusy(previous => ({ ...previous, [rowId]: true }));
    const pending = queueWrite(async () => {
      try {
        const row = inReview
          ? currentReviews.current.reviews.map(review => ({ ...rowFor(review), id: reviewRowId(review) })).find(item => item.id === rowId)
          : current.current.tmdes.find(item => item.id === rowId);
        if (!row) throw new Error("This instrument is no longer available. Refresh the library before saving your note.");
        const instrument = row.instrument;
        if (!inReview && instrument.scope === "session") {
          const notes = applyInstrumentNoteChange(instrument, operation, { actor: { id: "session", name: "Session note" }, canEdit: true });
          updateSession({ ...current.current, tmdes: current.current.tmdes.map(item => item.id === rowId ? { ...item, instrument: { ...instrument, notes } } : item) });
          return true;
        }
        const url = inReview ? `${UNCERTAINTY_API}/instrument-reviews/${encodeURIComponent(submissionId(instrument))}/notes/`
          : `${UNCERTAINTY_API}/instruments/${encodeURIComponent(instrument.id)}/notes/`;
        const { data } = await axios.post(url, { ...operation, reviewVersion: operation.reviewVersion ?? instrument.reviewVersion,
          ...(!inReview && { scope: instrument.scope, owner: instrument.owner || getDeviceKey() }) }, instrumentRequestConfig());
        if (!data?.id) throw new Error("The server did not return the saved instrument. Your note has been kept for retry.");
        if (inReview) {
          const next = { ...currentReviews.current, reviews: currentReviews.current.reviews.map(review => reviewRowId(review) === rowId ? data : review) };
          currentReviews.current = next;
          setReviewState(next);
        } else {
          replace({ ...current.current, tmdes: current.current.tmdes
            .filter(item => item.id === rowId || String(item.instrument.id) !== String(data.id))
            .map(item => item.id === rowId ? { ...rowFor(data, item.measurementAreaNames), id: rowId } : item) });
          onInstrumentSynced?.(data, instrument.scope === "pending" ? instrument.id : undefined);
          if (!onInstrumentSynced) onRefresh?.();
        }
        return true;
      } finally {
        setSaving(count => count - 1);
        setNoteBusy(previous => ({ ...previous, [rowId]: false }));
      }
    });
    noteSaves.current.set(rowId, pending);
    const release = () => { if (noteSaves.current.get(rowId) === pending) noteSaves.current.delete(rowId); };
    pending.then(release, release);
    return pending;
  };
  const visibleIds = useMemo(() => displayedSession.tmdes.map(row => ({ row, instrument: definitionFor(row) }))
    .filter(({ row, instrument }) => (!query || instrumentMatchesSearch(instrument, query, row.measurementAreaNames)) && matchesLibraryFilters(instrument, filters))
    .sort((a, b) => compareLibraryRows(a.instrument, b.instrument, sort))
    .map(({ row }) => row.id), [displayedSession.tmdes, query, filters, sort]);
  useEffect(() => {
    const visible = new Set(visibleIds);
    setSelection(previous => {
      const next = previous.filter(id => visible.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [visibleIds, setSelection]);
  useEffect(() => {
    const visible = new Set(visibleIds);
    setExpandedIds(previous => {
      const next = previous.filter(id => visible.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [visibleIds, setExpandedIds]);
  useEffect(() => {
    if (!isOpen || !selection.length) return;
    const deselectOutsideLibrary = event => {
      // Keep header dragging, table edits and portaled controls inside the
      // library interaction. Wait until click so blur-driven saves finish first.
      if (windowRef.current?.contains(event.target) || event.target.closest?.("[data-theme-toggle], [data-library-toggle]")) return;
      if (event.target.closest?.(".inline-unit-menu, .inline-tolerance-shape-menu, .inline-tolerance-shape-backdrop, .inline-desc-search, .context-menu, .modal-overlay, [role='alertdialog'], [role='dialog']:not(.instrument-library-window)")) return;
      const active = document.activeElement;
      if (windowRef.current?.contains(active)) active.blur?.();
      setSelection([]);
    };
    document.addEventListener("click", deselectOutsideLibrary, true);
    return () => document.removeEventListener("click", deselectOutsideLibrary, true);
  }, [isOpen, selection.length, setSelection]);
  const remove = async ids => {
    const rows = current.current.tmdes.filter(row => ids.includes(row.id));
    if (!rows.length || removing.current) return;
    const isShared = row => ["validated", "shared"].includes(row.instrument.scope);
    const sharedCount = rows.filter(isShared).length;
    const privateCount = rows.length - sharedCount;
    if (sharedCount && !reviewState.canValidate) {
      setNotification({ title: "Shared instruments require SME access", message: "Only an SME can remove shared instruments. Select only instruments from your library to remove your own entries." });
      return;
    }
    const perform = async () => {
      if (removing.current) return;
      removing.current = true;
      return queueWrite(async () => {
        try {
          // Complete queued edits before removing records so a late save cannot
          // recreate an archived instrument.
          if (sharedCount) {
            const { data } = await axios.get(`${UNCERTAINTY_API}/instrument-review-access/`, instrumentRequestConfig());
            if (data?.canValidate !== true) {
              setReviewState({ canValidate: false, reviews: [] });
              throw new Error("SME access is required to remove shared instruments. Your selection has been kept.");
            }
          }
          // Check shared deletion before touching private rows in a mixed batch.
          for (const row of [...rows].sort((a, b) => Number(isShared(b)) - Number(isShared(a)))) {
            let restored;
            if (newRows.current.delete(row.id)) onChangeDrafts?.([row], false);
            else restored = await onDelete(row.instrument.id, isShared(row) ? { scope: "shared" } : undefined);
            failed.current.delete(row.instrument.id);
            const remaining = current.current.tmdes.filter(item => item.id !== row.id && (!restored || item.instrument.id !== restored.id));
            replace({ ...current.current, tmdes: restored ? [...remaining, rowFor(restored)] : remaining });
          }
          setSelection(previous => previous.filter(id => !ids.includes(id)));
          if (!failed.current.size) setError("");
          return true;
        } catch (failure) { setNotification({ title: "Could not remove instrument", message: formatInstrumentSyncError(failure), copyable: true }); return false; }
        finally { removing.current = false; }
      });
    };
    if (!confirmRecordDeletes) return perform();
    const sharedMessage = sharedCount ? `${sharedCount} shared instrument${sharedCount === 1 ? "" : "s"} will be removed from the shared library for everyone.` : "";
    const privateMessage = privateCount ? `${privateCount} instrument${privateCount === 1 ? "" : "s"} will be removed from your library.` : "";
    setNotification({ title: "Remove instruments", message: [sharedMessage, privateMessage, "Continue?"].filter(Boolean).join(" "),
      confirmText: "Remove", onConfirm: () => { setNotification(null); return perform(); } });
  };
  const requestReturnToLocal = review => {
    const label = formatInstrumentIdentity(review);
    const id = submissionId(review);
    setNotification({ title: "Return submission to Local",
      message: `Return ${label} to the original submitter's Local library? They can edit and submit it again.`,
      confirmText: "Return to Local", secondaryText: "Cancel", onSecondary: () => setNotification(null),
      onConfirm: async () => {
        if (validating.current) return;
        validating.current = true;
        try {
          await axios.post(`${UNCERTAINTY_API}/instrument-reviews/${encodeURIComponent(id)}/return/`,
            { reviewVersion: review.reviewVersion }, instrumentRequestConfig());
          reviewRequest.current?.abort();
          setReviewState(previous => ({ ...previous, reviews: previous.reviews.filter(item => submissionId(item) !== id) }));
          setReviewAttempt(count => count + 1);
          // The returned definition belongs to its submitter. The library read
          // decides whether it is also visible to this reviewer.
          onRefresh?.();
          setNotification({ title: "Instrument returned", message: `${label} has been returned to the original submitter's Local library.` });
        } catch (failure) {
          setNotification({ title: "Could not return submission to Local", message: formatInstrumentSyncError(failure), copyable: true });
          setReviewAttempt(count => count + 1);
        } finally { validating.current = false; }
      } });
  };
  const requestValidation = review => {
    const label = formatInstrumentIdentity(review);
    const id = submissionId(review);
    const target = review.sourceId && instruments.find(item => ["shared", "validated"].includes(item.scope) && String(item.id) === String(review.sourceId));
    const message = `Validate ${label} and publish these specifications to the shared library?`;
    setNotification({ title: "Validate instrument", message: target ? `${message} This updates ${formatInstrumentIdentity(target)}.` : message,
      confirmText: "Validate", secondaryText: "Return to Local", onSecondary: () => requestReturnToLocal(review),
      onConfirm: async () => {
        if (validating.current) return;
        validating.current = true;
        try {
          const { data } = await axios.post(`${UNCERTAINTY_API}/instrument-reviews/${encodeURIComponent(id)}/validate/`,
            { reviewVersion: review.reviewVersion }, instrumentRequestConfig());
          // An earlier inbox load may still contain the submission that just cleared.
          reviewRequest.current?.abort();
          onInstrumentSynced?.(data, review.id);
          setReviewState(previous => ({ ...previous, reviews: previous.reviews.filter(item => submissionId(item) !== id) }));
          setNotification({ title: "Instrument validated", message: `${label} is now shared.` });
        } catch (failure) {
          setNotification({ title: "Validation failed", message: formatInstrumentSyncError(failure), copyable: true });
          setReviewAttempt(count => count + 1);
        } finally { validating.current = false; }
      } });
  };
  const reviewFromLibrary = async instrument => {
    try {
      const { data } = await axios.get(`${UNCERTAINTY_API}/instrument-reviews/`, instrumentRequestConfig());
      const current = data?.canValidate && data.reviews?.find(review => String(review.id) === String(instrument.id) && review.owner === instrument.owner);
      if (!current) {
        setNotification({title: "Submission unavailable", message: "This instrument is no longer pending in your validation inbox."});
        return;
      }
      if (instrument.reviewVersion != null && String(instrument.reviewVersion) === String(current.reviewVersion)) {
        requestValidation(current);
        return;
      }
      // The library may still show an older copy. Open the submitted specs before offering approval.
      const id = reviewRowId(current);
      setReviewState({ canValidate: true, reviews: data.reviews });
      inboxBrowse.setQuery("");
      inboxBrowse.setActiveId(id);
      inboxBrowse.setSelection([id]);
      inboxBrowse.setExpandedIds([id]);
      setInboxOpen(true);
    } catch (failure) {
      setNotification({title: "Could not load submission", message: formatInstrumentSyncError(failure), copyable: true});
    }
  };
  const close = () => {
    if (noteSaves.current.size) {
      if (closingAfterNote.current) return;
      closingAfterNote.current = true;
      // Clicking Close is also an outside-click save. Finish it quietly;
      // a rejected write keeps the library and its editable text available.
      Promise.allSettled([...noteSaves.current.values()]).then(results => {
        if (results.every(result => result.status === "fulfilled" && result.value) && !failed.current.size) onClose();
      })
        .finally(() => { closingAfterNote.current = false; });
      return;
    }
    if (saving || failed.current.size) { setNotification({ title: "Changes have not been saved", message: saving ? "Wait for saving to finish before closing the library." : "Retry the failed save before closing the library." }); return; }
    onClose();
  };
  const startLibraryDrag = (event, id) => {
    event.stopPropagation();
    const ids = dragSelection.current?.id === id ? dragSelection.current.ids : selection.includes(id) ? selection : [id];
    dragSelection.current = null;
    const rows = current.current.tmdes.filter(row => ids.includes(row.id));
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData(LIBRARY_INSTRUMENT_MIME, JSON.stringify(rows.map(definitionFor)));
    event.dataTransfer.setData("application/x-workbench-instruments", JSON.stringify({ source: "library", mode: "copy", items: rows.map(item => ({ kind: "tmde", item })) }));
  };
  // Keep the table mounted while minimized so its editors, selection and
  // scroll position survive reopening along with the floating position.
  if (!isOpen && !hasOpened.current) return null;
  return ReactDOM.createPortal(<div ref={windowRef} data-library-escape={isOpen && (expandedIds.length > 0 || selection.length > 0) || undefined} className="uncertainty-module instrument-library-window modal-content floating-window-content" role="dialog" aria-label="Instrument library"
    onPointerDownCapture={event => {
      const id = event.target.closest?.('tr[data-instrument-id]')?.dataset.instrumentId;
      const row = displayedSession.tmdes.find(item => String(item.id) === id);
      if (row) {
        claimWorkspaceSelection("library");
        // Commit a header edit to its original instrument before changing owner.
        const active = document.activeElement;
        if (windowRef.current?.contains(active) && active.matches?.(".instrument-custom-column-name-input")) active.blur();
        setActiveId(row.id);
      }
      dragSelection.current = !reviewing && row ? { id: row.id, ids: selection.includes(row.id) ? [...selection] : [row.id] } : null;
    }}
    data-scoped-zoom-key="instrument-library" data-zoom-level={zoom} hidden={!isOpen} inert={!isOpen}
    style={{ display: isOpen ? undefined : 'none', left: position.x, top: position.y, '--instrument-library-scale': zoom }}>
    <div className="scoped-zoom-content instrument-library-content" role={reviewing ? "region" : undefined}
      aria-label={reviewing ? "Pending instrument validations" : undefined} style={{ zoom }}>
    {loadError && <div className="instrument-library-save-error"><span role="alert">Could not refresh the instrument library. Displayed instruments may be incomplete.</span><button onClick={() => showLoadError("Could not load instrument library", loadError)}>Error details</button><button onClick={onRefresh}>Retry library</button></div>}
    {reviewState.error && <div className="instrument-library-save-error"><span role="alert">Could not load validation inbox.</span><button onClick={() => showLoadError("Could not load validation inbox", reviewState.error)}>Error details</button><button onClick={() => setReviewAttempt(count => count + 1)}>Retry inbox</button></div>}
    {!reviewing && error && <div className="instrument-library-save-error"><span role="alert">{error}</span><button onClick={() => [...failed.current.values()].forEach(enqueue)}>Retry save</button></div>}
    <UncertaintyPanel key={displayedSession.id} libraryMode libraryReviewMode={reviewing} canDemoteSharedInstruments={reviewState.canValidate}
      libraryEmptyMessage={reviewing ? (reviewState.reviews.length ? "No instruments match your search." : "No instruments are awaiting validation.") : undefined}
      testPointData={libraryPoint} sessionData={displayedSession}
      libraryRenderNotes={id => {
        const row = displayedSession.tmdes.find(item => item.id === id);
        if (!row) return null;
        const instrument = row.instrument;
        const canManage = reviewState.canValidate || ["session", "local"].includes(instrument.scope)
          || (instrument.scope === "pending" && !instrument.sourceId);
        return <InstrumentLibraryNotes instrument={instrument} canManage={canManage} draft={noteDrafts[id]} busy={Boolean(noteBusy[id])}
          onDraftChange={(draft, submitted) => setNoteDrafts(previous => {
            // A completed save must never discard text entered in a remounted editor.
            if (submitted && JSON.stringify(previous[id]) !== JSON.stringify(submitted)) return previous;
            return { ...previous, [id]: draft };
          })}
          onSave={operation => saveNote(id, operation, reviewing)}
          onError={failure => showLoadError("Could not save instrument note", formatInstrumentSyncError(failure))} />;
      }}
      libraryExpandedIds={expandedIds} libraryActiveId={activeId} onLibraryExpand={id => { setActiveId(id); setExpandedIds(previous => previous.includes(id) ? previous : [...previous, id]); }}
      onLibraryToggleRanges={id => { setActiveId(id); setExpandedIds(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]); }}
      onReviewSubmission={reviewing ? requestValidation : reviewState.canValidate ? reviewFromLibrary : undefined}
      collapsedFunctionKeys={collapsedAreas} setCollapsedFunctionKeys={setCollapsedAreas}
      libraryVisibleIds={visibleIds} libraryQueryKey={JSON.stringify([reviewing, query, filters, sort])} instruments={instruments}
      libraryRenderColumnHeader={(columnKey, label) => <InstrumentLibraryColumnFilter columnKey={columnKey} label={label}
        instruments={displayedSession.tmdes.map(definitionFor)} filters={filters} onFiltersChange={setFilters} sort={sort} onSort={setSort} />}
      {...(!reviewing && { onLibraryDragStart: startLibraryDrag, onSessionSave: updateSession, onSaveInstrument: onSaveToLibrary,
        onDeleteLibraryInstrument: onDelete, onInstrumentSynced, onDeleteTmdeDefinition: remove })}
      setNotification={setNotification} currentTmdeSelection={selection} setCurrentTmdeSelection={setSelection}
      keyboardShortcutsEnabled={isOpen && !reviewing}
      libraryToolbar={add => <div className="panel-card-header instrument-panel-card-header instrument-library-header" onMouseDown={event => {
        // Keep the focused draft and editor geometry intact throughout a drag.
        if (!event.target.closest("button, input, .no-drag")) event.preventDefault();
        handleMouseDown(event);
      }}>
        <div className="panel-card-title" role="heading" aria-level={3}><FontAwesomeIcon icon={faBookOpen} /><span>Instrument Library</span></div>
        <div className="panel-card-actions">
        {reviewState.canValidate && reviewState.reviews.length > 0 && <button type="button" className="icon-btn-ghost" title="Validation inbox"
          aria-label="Validation inbox" aria-pressed={inboxOpen} onClick={() => setInboxOpen(open => !open)}><FontAwesomeIcon icon={faInbox} /></button>}
        <div className="instrument-library-search">
          <FontAwesomeIcon icon={faSearch} />
          <input aria-label="Search instruments" placeholder="Search instruments" value={query} onChange={event => { setQuery(event.target.value); setCollapsedAreas(noCollapsedAreas); }} />
          {query && <SymbolButton aria-label="Clear instrument search" onClick={() => setQuery("")} />}
          {!inboxOpen && <button type="button" className="btn-add-item btn-add-column function-header-action-btn" aria-label="Add instrument" title="Add instrument" onClick={() => { setQuery(""); setFilters({}); setCollapsedAreas(noCollapsedAreas); add(); }}><FontAwesomeIcon icon={faPlus} /><FontAwesomeIcon icon={faTools} /></button>}
        </div>
        <SymbolButton className="icon-btn-ghost" aria-label="Close instrument library" onClick={close} />
        </div>
      </div>} />
    </div>
    <NotificationModal {...notification} isOpen={!!notification} onClose={() => setNotification(null)} />
  </div>, document.body);
}
