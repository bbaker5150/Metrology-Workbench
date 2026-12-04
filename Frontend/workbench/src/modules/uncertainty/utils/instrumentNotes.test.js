import { describe, expect, it } from 'vitest';
import { INSTRUMENT_NOTES_REVIEW, applyInstrumentNoteChange, buildInstrumentNotesReview,
  getInstrumentNotes, mergeInstrumentNotesReview, preservePublishedInstrumentNotes } from './instrumentNotes';

const actor = { id: 'user:1', name: 'Analyst' };
const note = (id, text = id) => ({ id, text, author: actor, createdAt: '2026-12-01T00:00:00Z' });
const source = { id: 'meter', notes: [note('original')] };
const review = notes => ({ notes, [INSTRUMENT_NOTES_REVIEW]: buildInstrumentNotesReview(source) });

describe('instrument notes', () => {
  it('keeps legacy text visible and normalizes optional metadata', () => {
    expect(getInstrumentNotes({ notes: 'Customer tolerance' })).toEqual([
      { id: 'legacy-note-0', text: 'Customer tolerance', author: { id: '', name: '' }, createdAt: '' },
    ]);
  });
  it('stamps a new note with the authenticated actor and makes retries idempotent', () => {
    const operation = { action: 'add', noteId: 'new', text: '  Customer-specific limits  ', author: { id: 'forged' } };
    const notes = applyInstrumentNoteChange(source, operation, { actor, now: 'now' });
    expect(notes[1]).toEqual({ id: 'new', text: 'Customer-specific limits', author: actor, createdAt: 'now' });
    expect(applyInstrumentNoteChange({ notes }, operation, { actor, now: 'later' })).toEqual(notes);
    expect(() => applyInstrumentNoteChange({ notes }, operation, { actor: { id: 'another' } })).toThrow(/already exists/);
  });
  it('denies changes to existing shared notes while permitting an append', () => {
    for (const action of ['edit', 'delete']) {
      expect(() => applyInstrumentNoteChange(source, { action, noteId: 'original', text: 'changed' }, { actor })).toThrow(/Only an SME/);
    }
    expect(applyInstrumentNoteChange(source, { action: 'add', noteId: 'next', text: 'Check OEM revision' }, { actor })).toHaveLength(2);
    expect(source.notes).toEqual([note('original')]);
  });
  it('lets an authorized owner edit or delete notes without rewriting their authorship', () => {
    const notes = applyInstrumentNoteChange(source, { action: 'edit', noteId: 'original', text: 'corrected' },
      { actor: { id: 'sme' }, canEdit: true, now: 'later' });
    expect(notes[0]).toEqual({ ...note('original', 'corrected'), updatedAt: 'later' });
    expect(applyInstrumentNoteChange({ notes }, { action: 'delete', noteId: 'original' }, { canEdit: true })).toEqual([]);
  });
  it('rejects blank/oversized notes and stale IDs', () => {
    expect(() => applyInstrumentNoteChange(source, { action: 'add', noteId: 'a', text: ' ' }, { actor })).toThrow(/1 to 4000/);
    expect(() => applyInstrumentNoteChange(source, { action: 'add', noteId: 'a', text: 'x'.repeat(4001) }, { actor })).toThrow(/1 to 4000/);
    expect(() => applyInstrumentNoteChange(source, { action: 'edit', noteId: 'gone', text: 'x' }, { actor, canEdit: true })).toThrow(/no longer exists/);
  });
  it('ordinary specification submissions cannot overwrite or remove approved notes', () => {
    expect(preservePublishedInstrumentNotes(source, { notes: [note('original', 'forged'), note('new')] }))
      .toEqual([note('original'), note('new')]);
    expect(preservePublishedInstrumentNotes(source, { notes: [] })).toEqual(source.notes);
  });
  it('merges simultaneous note additions without losing an earlier approval', () => {
    const latest = { ...source, notes: [...source.notes, note('other-review')] };
    expect(mergeInstrumentNotesReview(latest, review([...source.notes, note('this-review')]))).toEqual([
      ...source.notes, note('other-review'), note('this-review'),
    ]);
  });
  it('applies an SME edit/delete only against its reviewed baseline', () => {
    const edited = { ...note('original', 'corrected'), updatedAt: 'later' };
    expect(mergeInstrumentNotesReview(source, review([edited]))).toEqual([edited]);
    expect(mergeInstrumentNotesReview(source, review([]))).toEqual([]);
    expect(() => mergeInstrumentNotesReview({ ...source, notes: [note('original', 'newer correction')] }, review([edited])))
      .toThrow(/changed during review/);
  });
  it('treats an already applied change as idempotent and refuses a mismatched target', () => {
    const notes = [note('original', 'corrected'), note('added')];
    expect(mergeInstrumentNotesReview({ ...source, notes }, review(notes))).toEqual(notes);
    expect(() => mergeInstrumentNotesReview({ ...source, id: 'other' }, review(notes))).toThrow(/no longer matches/);
  });
});
