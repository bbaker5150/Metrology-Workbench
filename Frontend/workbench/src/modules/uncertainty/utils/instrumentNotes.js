export const INSTRUMENT_NOTES_REVIEW = '_instrumentNotesReview';
export const INSTRUMENT_REVIEW_NOTE_CHANGES = '_instrumentReviewNoteChanges';
const MAX_NOTE_LENGTH = 4000;
const MAX_NOTES_LENGTH = 24000;

const noteError = (message, status = 400) => Object.assign(new Error(message), { status });
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

// Older imported definitions can contain a single plain-text note. Keep that
// text visible and give it a stable identity before the first library edit.
export function getInstrumentNotes(instrument = {}) {
  const values = Array.isArray(instrument.notes) ? instrument.notes : typeof instrument.notes === 'string' ? [instrument.notes] : [];
  return values.flatMap((value, index) => {
    const note = typeof value === 'string' ? { text: value } : value;
    if (!note || typeof note.text !== 'string' || !note.text.trim()) return [];
    return [{
      id: String(note.id || `legacy-note-${index}`), text: note.text,
      author: { id: String(note.author?.id || ''), name: String(note.author?.name || '') },
      createdAt: String(note.createdAt || ''),
      ...(note.updatedAt ? { updatedAt: String(note.updatedAt) } : {}),
    }];
  });
}

export function applyInstrumentNoteChange(instrument, operation, { actor, canEdit = false, now = new Date().toISOString() } = {}) {
  const notes = getInstrumentNotes(instrument);
  const { action, noteId } = operation || {};
  if (!['add', 'edit', 'delete'].includes(action)) throw noteError('Choose a valid note action.');
  if (typeof noteId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(noteId)) throw noteError('A valid note ID is required.');
  if (action !== 'add' && !canEdit) throw noteError('Only an SME can change or delete notes on a shared instrument.', 403);
  const text = typeof operation.text === 'string' ? operation.text.trim() : '';
  if (action !== 'delete' && (!text || text.length > MAX_NOTE_LENGTH)) throw noteError(`Enter a note of 1 to ${MAX_NOTE_LENGTH} characters.`);
  const existing = notes.find(note => note.id === noteId);
  let next;
  if (action === 'add') {
    if (!actor?.id) throw noteError('The note author could not be identified.', 403);
    if (existing) {
      if (existing.text === text && existing.author.id === String(actor.id)) return notes;
      throw noteError('This note already exists. Refresh the library before trying again.', 409);
    }
    next = [...notes, { id: noteId, text, author: { id: String(actor.id), name: String(actor.name || '') }, createdAt: now }];
  } else {
    if (!existing) throw noteError('This note no longer exists. Refresh the instrument library.', 409);
    next = action === 'delete' ? notes.filter(note => note.id !== noteId)
      : notes.map(note => note.id === noteId && note.text !== text ? { ...note, text, updatedAt: now } : note);
  }
  if (next.reduce((length, note) => length + note.text.length, 0) > MAX_NOTES_LENGTH) throw noteError('This instrument has reached the notes limit. Ask an SME to consolidate its notes.');
  return next;
}

// Ordinary specification submissions may append notes, but cannot remove or
// overwrite notes already approved on the published instrument.
export function preservePublishedInstrumentNotes(published, submitted) {
  const notes = getInstrumentNotes(published);
  const ids = new Set(notes.map(note => note.id));
  return [...notes, ...getInstrumentNotes(submitted).filter(note => !ids.has(note.id))];
}

export function buildInstrumentNotesReview(published) {
  return { version: 1, sourceId: String(published.id), baseNotes: getInstrumentNotes(published) };
}

// Apply only the reviewed note delta to the latest public definition. A second
// reviewer may have already approved another note or changed specifications.
// Conflicting edits fail; unrelated concurrent additions are never discarded.
export function mergeInstrumentNotesReview(published, submitted) {
  const review = submitted?.[INSTRUMENT_NOTES_REVIEW];
  if (review?.version !== 1 || String(review.sourceId) !== String(published.id)) throw noteError('The note submission no longer matches its shared instrument.', 409);
  const current = getInstrumentNotes(published);
  const base = getInstrumentNotes({ notes: review.baseNotes });
  const proposed = getInstrumentNotes(submitted);
  const currentById = new Map(current.map(note => [note.id, note]));
  const baseById = new Map(base.map(note => [note.id, note]));
  const proposedById = new Map(proposed.map(note => [note.id, note]));
  const changes = new Map();
  for (const prior of base) {
    const next = proposedById.get(prior.id);
    if (same(prior, next)) continue;
    const latest = currentById.get(prior.id);
    if (!same(prior, latest) && !same(next, latest)) throw noteError('An existing note changed during review. Refresh the shared instrument before applying this note edit.', 409);
    changes.set(prior.id, next);
  }
  const merged = current.flatMap(note => changes.has(note.id) ? changes.get(note.id) ? [changes.get(note.id)] : [] : [note]);
  for (const note of proposed) {
    if (baseById.has(note.id)) continue;
    const existing = currentById.get(note.id);
    if (existing && !same(existing, note)) throw noteError('A note with this ID was already changed. Refresh the instrument library.', 409);
    if (!existing) merged.push(note);
  }
  return merged;
}
