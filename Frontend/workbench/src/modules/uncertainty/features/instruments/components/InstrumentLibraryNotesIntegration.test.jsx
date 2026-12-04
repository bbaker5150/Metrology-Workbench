import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import InstrumentLibraryModal from './InstrumentLibraryModal';
import { applyInstrumentNoteChange, buildInstrumentNotesReview, INSTRUMENT_NOTES_REVIEW } from '../../../utils/instrumentNotes';
import { setDeviceKeyOverride } from '../../../utils/deviceKey';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('plotly.js-dist', () => ({ default: {} }));

const author = { id: 'analyst', name: 'Test Analyst' };
const firstNote = { id: 'existing', text: 'Use the guarded input.', author: { id: 'sme', name: 'Reviewer' }, createdAt: '2026-11-20T12:00:00.000Z' };
const definition = (id = 'meter', scope = 'local') => ({
  id, scope, description: `Meter ${id}`, notes: [{ ...firstNote }],
  functions: [{ id: 'voltage', name: 'Voltage', unit: 'V', ranges: [
    { id: 'range-1', min: 0, max: 10, unit: 'V', resolution: 0.01, tolerances: { reading: { value: 1, unit: '%' } } },
  ] }],
});
const libraryRow = id => document.querySelector(`tr[data-instrument-id="${id}"]`);
const notesCell = id => libraryRow(id).querySelector('.cell-library-notes');
const addNote = (id, text) => {
  fireEvent.click(within(notesCell(id)).getByRole('button', { name: 'Add note' }));
  fireEvent.change(within(notesCell(id)).getByRole('textbox', { name: 'New instrument note' }), { target: { value: text } });
};
const commitNote = (name = 'New instrument note') => fireEvent.keyDown(screen.getByRole('textbox', { name }), { key: 'Enter', code: 'Enter' });
const blurNote = (name = 'New instrument note') => fireEvent.blur(screen.getByRole('textbox', { name }), {
  relatedTarget: screen.getByRole('textbox', { name: 'Search instruments' }),
});
const noteEntry = text => screen.getByText(text, { selector: '.instrument-library-note p' }).closest('.instrument-library-note');
let restoreIdentity;
beforeEach(() => {
  axios.get.mockReset().mockResolvedValue({ data: { canValidate: false, reviews: [] } });
  axios.post.mockReset();
  localStorage.clear();
  restoreIdentity = setDeviceKeyOverride(author.id);
});
afterEach(() => { cleanup(); restoreIdentity(); });

function Library({ initial, synced = vi.fn(), save = vi.fn(), refresh = vi.fn(), allowToggle = false }) {
  const [instruments, setInstruments] = useState(initial);
  const [open, setOpen] = useState(true);
  return <>
    {allowToggle && <button onClick={() => setOpen(value => !value)}>Toggle notes library</button>}
    <InstrumentLibraryModal isOpen={open} instruments={instruments} onClose={() => setOpen(false)} onSaveToLibrary={save} onRefresh={refresh}
      onInstrumentSynced={(record, previousId) => {
        synced(record, previousId);
        setInstruments(previous => [...previous.filter(item => item.id !== record.id && item.id !== previousId), record]);
      }} />
    <output data-testid="canonical-instruments">{JSON.stringify(instruments)}</output>
  </>;
}

it('adds, edits and deletes local notes through the note endpoint without saving specifications', async () => {
  let stored = definition();
  const synced = vi.fn(), save = vi.fn();
  axios.post.mockImplementation(async (_url, operation) => {
    stored = { ...stored, notes: applyInstrumentNoteChange(stored, operation, { actor: author, canEdit: true }) };
    return { data: stored };
  });
  await act(async () => { render(<Library initial={[stored]} synced={synced} save={save} />); });
  expect(notesCell('meter').querySelector('.instrument-library-notes')).not.toHaveClass('is-readonly');
  addNote('meter', 'Allow a twenty-minute warmup.');
  expect(screen.queryByRole('button', { name: /^(Save note|Submit note|Cancel)$/ })).toBeNull();
  commitNote();
  await waitFor(() => expect(synced).toHaveBeenCalledTimes(1));
  const add = axios.post.mock.calls[0][1];
  expect(axios.post.mock.calls[0][0]).toMatch(/\/instruments\/meter\/notes\/$/);
  expect(add).toMatchObject({ action: 'add', text: 'Allow a twenty-minute warmup.', scope: 'local', owner: author.id });
  expect(add.noteId).toEqual(expect.any(String));
  expect(stored.notes[0]).toEqual(firstNote);
  expect(stored.notes[1]).toMatchObject({ id: add.noteId, author, text: add.text });
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'New instrument note' })).toBeNull());

  fireEvent.click(within(noteEntry(add.text)).getByRole('button', { name: 'Edit note' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit instrument note' }), { target: { value: 'Allow a thirty-minute warmup.' } });
  blurNote('Edit instrument note');
  await waitFor(() => expect(synced).toHaveBeenCalledTimes(2));
  expect(axios.post.mock.calls[1][1]).toMatchObject({ action: 'edit', noteId: add.noteId, text: 'Allow a thirty-minute warmup.' });
  expect(stored.notes[1]).toMatchObject({ author, text: 'Allow a thirty-minute warmup.' });
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit instrument note' })).toBeNull());
  fireEvent.click(within(noteEntry('Allow a thirty-minute warmup.')).getByRole('button', { name: 'Delete note' }));
  await waitFor(() => expect(synced).toHaveBeenCalledTimes(3));
  expect(axios.post.mock.calls[2][1]).toMatchObject({ action: 'delete', noteId: add.noteId });
  expect(stored.notes).toEqual([firstNote]);
  expect(screen.queryByText('Allow a thirty-minute warmup.')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it('lets a general user append a pending shared note while retaining the canonical shared definition', async () => {
  const published = definition('shared-meter', 'validated');
  const original = JSON.parse(JSON.stringify(published));
  const synced = vi.fn(), save = vi.fn();
  axios.post.mockImplementation(async (_url, operation) => ({ data: {
    ...published, id: 'notes-draft', scope: 'pending', sourceId: published.id, owner: author.id, reviewVersion: '1',
    [INSTRUMENT_NOTES_REVIEW]: buildInstrumentNotesReview(published),
    notes: applyInstrumentNoteChange(published, operation, { actor: author }),
  } }));
  await act(async () => { render(<Library initial={[published]} synced={synced} save={save} />); });
  expect(notesCell(published.id).querySelector('.instrument-library-notes')).toHaveClass('is-readonly');
  fireEvent.click(within(notesCell(published.id)).getByRole('button', { name: 'View note' }));
  expect(noteEntry(firstNote.text).closest('.instrument-library-notes')).toHaveClass('is-readonly');
  expect(screen.queryByRole('button', { name: 'Edit note' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete note' })).toBeNull();
  addNote(published.id, 'Connect the shield at the source only.');
  expect(screen.queryByRole('button', { name: /^(Save note|Submit note|Cancel)$/ })).toBeNull();
  commitNote();
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post.mock.calls[0][0]).toMatch(/\/instruments\/shared-meter\/notes\/$/);
  expect(axios.post.mock.calls[0][1]).toMatchObject({ action: 'add', scope: 'validated', owner: author.id });
  const pending = synced.mock.calls[0][0];
  expect(pending).toMatchObject({ scope: 'pending', sourceId: published.id, notes: [firstNote, { text: 'Connect the shield at the source only.' }] });
  expect(synced.mock.calls[0][1]).toBeUndefined();
  const canonical = JSON.parse(screen.getByTestId('canonical-instruments').textContent);
  expect(canonical.find(item => item.id === published.id)).toEqual(original);
  expect(canonical.find(item => item.id === 'notes-draft')).toEqual(pending);
  expect(published).toEqual(original);
  expect(document.querySelectorAll('.instrument-library-name-row')).toHaveLength(1);
  expect(screen.getByText('Connect the shield at the source only.', { selector: '.instrument-library-note p' })).toBeVisible();
  expect(noteEntry(firstNote.text).closest('.instrument-library-notes')).toHaveClass('is-readonly');
  expect(screen.queryByRole('button', { name: 'Edit note' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Delete note' })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it('retains a failed blur-save draft and retries with Enter without duplicating its note ID', async () => {
  const instrument = definition();
  const synced = vi.fn();
  axios.post.mockRejectedValueOnce({ response: { status: 403, data: { detail: 'Access denied for notes.' }, headers: { sprequestguid: 'notes-request' } } });
  axios.post.mockImplementationOnce(async (_url, operation) => ({ data: {
    ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }),
  } }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'Keep this note after an error.');
  blurNote();
  const failure = await screen.findByRole('alertdialog', { name: 'Could not save instrument note' });
  expect(failure).toHaveTextContent('Access denied for notes.');
  expect(failure).toHaveTextContent('notes-request');
  expect(screen.getByRole('textbox', { name: 'New instrument note' })).toHaveValue('Keep this note after an error.');
  expect(screen.getByRole('alert')).toHaveTextContent('Your text has been kept.');
  expect(synced).not.toHaveBeenCalled();
  userEvent.click(within(failure).getByTitle('Close'));
  expect(axios.post).toHaveBeenCalledOnce();
  commitNote();
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post).toHaveBeenCalledTimes(2);
  expect(axios.post.mock.calls[1]).toEqual(axios.post.mock.calls[0]);
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'New instrument note' })).toBeNull());
  expect(screen.queryByRole('alert')).toBeNull();
  expect(synced.mock.calls[0][0].notes).toHaveLength(2);
});

it('edits review notes with the submission ID and current version without adding a foreign draft to the reviewer library', async () => {
  let review = { ...definition('foreign-meter', 'pending'), owner: 'other-analyst', reviewId: '71', reviewVersion: '3' };
  const own = definition('my-meter');
  const synced = vi.fn(), refresh = vi.fn(), save = vi.fn();
  axios.get.mockImplementation(async () => ({ data: { canValidate: true, reviews: [review] } }));
  axios.post.mockImplementation(async (_url, operation) => {
    review = { ...review, reviewVersion: String(Number(review.reviewVersion) + 1),
      notes: applyInstrumentNoteChange(review, operation, { actor: { id: 'reviewer', name: 'SME' }, canEdit: true }) };
    return { data: review };
  });
  await act(async () => { render(<Library initial={[own]} synced={synced} refresh={refresh} save={save} />); });
  fireEvent.click(await screen.findByRole('button', { name: 'Validation inbox' }));
  await screen.findByRole('region', { name: 'Pending instrument validations' });
  fireEvent.click(within(notesCell('review-71')).getByRole('button', { name: 'View note' }));
  fireEvent.click(within(noteEntry(firstNote.text)).getByRole('button', { name: 'Edit note' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit instrument note' }), { target: { value: 'Reviewer clarified the connection.' } });
  commitNote('Edit instrument note');
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  expect(axios.post.mock.calls[0][0]).toMatch(/\/instrument-reviews\/71\/notes\/$/);
  expect(axios.post.mock.calls[0][1]).toEqual({ action: 'edit', noteId: firstNote.id, text: 'Reviewer clarified the connection.', reviewVersion: '3' });
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit instrument note' })).toBeNull());
  fireEvent.click(within(noteEntry('Reviewer clarified the connection.')).getByRole('button', { name: 'Delete note' }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
  expect(axios.post.mock.calls[1][1]).toEqual({ action: 'delete', noteId: firstNote.id, reviewVersion: '4' });
  await waitFor(() => expect(screen.queryByText('Reviewer clarified the connection.')).toBeNull());
  expect(synced).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(JSON.parse(screen.getByTestId('canonical-instruments').textContent)).toEqual([own]);
  fireEvent.click(screen.getByRole('button', { name: 'Validation inbox' }));
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Pending instrument validations' })).toBeNull());
  expect(libraryRow('my-meter')).not.toBeNull();
  expect(libraryRow('foreign-meter')).toBeNull();
  expect(libraryRow('review-71')).toBeNull();
});

it('keeps notes in collapsed rows and a single full-height cell across expanded specification ranges', async () => {
  const instrument = definition();
  instrument.functions[0].ranges = [0, 1, 2].map(index => ({ ...instrument.functions[0].ranges[0], id: `range-${index}`, max: 10 * (index + 1) }));
  await act(async () => { render(<Library initial={[instrument, definition('other')]} />); });
  expect(screen.getAllByRole('columnheader').map(cell => cell.textContent)).toEqual(['Description', 'Notes', 'Status']);
  expect(notesCell('meter')).toHaveAttribute('rowspan', '1');
  expect(notesCell('meter')).toHaveTextContent(firstNote.text);
  fireEvent.click(libraryRow('meter').querySelector('.instrument-library-specifications'));
  const rows = [...document.querySelectorAll('tr[data-range-group="tmde:meter"]')];
  expect(rows).toHaveLength(3);
  expect(rows.flatMap(row => [...row.querySelectorAll('.cell-library-notes')])).toHaveLength(1);
  expect(rows[0].querySelector('.cell-library-notes')).toHaveAttribute('rowspan', '3');
  expect(rows[0].querySelector('.cell-library-notes')).toHaveTextContent(firstNote.text);
  expect(notesCell('other')).toHaveTextContent(firstNote.text);
  fireEvent.click(rows[0].querySelector('.instrument-library-specifications'));
  expect(notesCell('meter')).toHaveAttribute('rowspan', '1');
  expect(notesCell('meter')).toHaveTextContent(firstNote.text);
  expect(axios.post).not.toHaveBeenCalled();
});

it('keeps a note save busy when filtering remounts its editor and clears only after the save finishes', async () => {
  const instrument = definition();
  const synced = vi.fn();
  let finish;
  axios.post.mockImplementation((_url, operation) => new Promise(resolve => {
    finish = () => resolve({ data: { ...instrument,
      notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }) } });
  }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'Keep this draft while the request is pending.');
  commitNote();
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  expect(screen.getByRole('textbox', { name: 'New instrument note' })).toBeDisabled();
  const search = screen.getByRole('textbox', { name: 'Search instruments' });
  fireEvent.change(search, { target: { value: 'not-a-match' } });
  expect(screen.queryByRole('textbox', { name: 'New instrument note' })).toBeNull();
  fireEvent.change(search, { target: { value: '' } });
  expect(screen.getByRole('textbox', { name: 'New instrument note' })).toHaveValue('Keep this draft while the request is pending.');
  expect(screen.getByRole('textbox', { name: 'New instrument note' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: /^(Save note|Submit note|Cancel)$/ })).toBeNull();
  expect(axios.post).toHaveBeenCalledOnce();
  await act(async () => { finish(); });
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(screen.queryByRole('textbox', { name: 'New instrument note' })).toBeNull();
  fireEvent.click(within(notesCell('meter')).getByRole('button', { name: 'View 2 notes' }));
  expect(screen.getByText('Keep this draft while the request is pending.', { selector: '.instrument-library-note p' })).toBeVisible();
});

it('keeps an edited review draft tied to the version the reviewer saw after reopening a refreshed inbox', async () => {
  let review = { ...definition('foreign-meter', 'pending'), owner: 'other-analyst', reviewId: '71', reviewVersion: '3' };
  const synced = vi.fn();
  axios.get.mockImplementation(async () => ({ data: { canValidate: true, reviews: [review] } }));
  axios.post.mockRejectedValue({ response: { status: 409, data: { detail: 'This submission changed. Reopen the validation inbox.' } } });
  await act(async () => { render(<Library initial={[definition('mine')]} synced={synced} allowToggle />); });
  fireEvent.click(await screen.findByRole('button', { name: 'Validation inbox' }));
  await screen.findByRole('region', { name: 'Pending instrument validations' });
  fireEvent.click(within(notesCell('review-71')).getByRole('button', { name: 'View note' }));
  fireEvent.click(within(noteEntry(firstNote.text)).getByRole('button', { name: 'Edit note' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit instrument note' }), { target: { value: 'My unsaved review of version three.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Close instrument library' }));
  expect(screen.queryByRole('dialog', { name: 'Instrument library' })).toBeNull();
  review = { ...review, reviewVersion: '4', notes: [{ ...firstNote, text: 'Another SME updated this note.', updatedAt: '2026-12-04T18:00:00.000Z' }] };
  fireEvent.click(screen.getByRole('button', { name: 'Toggle notes library' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Validation inbox' }));
  await screen.findByRole('region', { name: 'Pending instrument validations' });
  expect(screen.getByRole('textbox', { name: 'Edit instrument note' })).toHaveValue('My unsaved review of version three.');
  expect(noteEntry('Another SME updated this note.')).toBeVisible();
  commitNote('Edit instrument note');
  const failure = await screen.findByRole('alertdialog', { name: 'Could not save instrument note' });
  expect(failure).toHaveTextContent('This submission changed. Reopen the validation inbox.');
  expect(axios.post.mock.calls[0][0]).toMatch(/\/instrument-reviews\/71\/notes\/$/);
  expect(axios.post.mock.calls[0][1]).toEqual({ action: 'edit', noteId: firstNote.id, text: 'My unsaved review of version three.', reviewVersion: '3' });
  expect(screen.getByRole('textbox', { name: 'Edit instrument note' })).toHaveValue('My unsaved review of version three.');
  expect(review.notes[0].text).toBe('Another SME updated this note.');
  expect(synced).not.toHaveBeenCalled();
});

it('saves a nonempty note when a pointer click moves focus outside the editor', async () => {
  const instrument = definition();
  const synced = vi.fn();
  axios.post.mockImplementation(async (_url, operation) => ({ data: {
    ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }),
  } }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'Saved by clicking elsewhere.');
  const input = screen.getByRole('textbox', { name: 'New instrument note' });
  expect(input).toHaveFocus();
  userEvent.click(screen.getByRole('textbox', { name: 'Search instruments' }));
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post).toHaveBeenCalledOnce();
  expect(axios.post.mock.calls[0][1]).toMatchObject({ action: 'add', text: 'Saved by clicking elsewhere.' });
  expect(screen.queryByRole('textbox', { name: 'New instrument note' })).toBeNull();
});

it('issues only one request when Enter is immediately followed by blur', async () => {
  const instrument = definition();
  const synced = vi.fn();
  let finish;
  axios.post.mockImplementation((_url, operation) => new Promise(resolve => {
    finish = () => resolve({ data: { ...instrument,
      notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }) } });
  }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'Save once even when focus changes.');
  const input = screen.getByRole('textbox', { name: 'New instrument note' });
  act(() => {
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    fireEvent.blur(input, { relatedTarget: screen.getByRole('textbox', { name: 'Search instruments' }) });
  });
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  await act(async () => { finish(); });
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post).toHaveBeenCalledOnce();
  expect(synced.mock.calls[0][0].notes).toHaveLength(2);
});

it('allows Shift+Enter to continue a multiline note and saves both lines on plain Enter', async () => {
  const instrument = definition();
  const synced = vi.fn();
  axios.post.mockImplementation(async (_url, operation) => ({ data: {
    ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }),
  } }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'First connection instruction.');
  const input = screen.getByRole('textbox', { name: 'New instrument note' });
  const defaultAllowed = fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', shiftKey: true });
  expect(defaultAllowed).toBe(true);
  expect(axios.post).not.toHaveBeenCalled();
  // JSDOM does not implement the browser's default textarea newline insertion.
  fireEvent.change(input, { target: { value: 'First connection instruction.\nSecond connection instruction.' } });
  expect(input).toHaveValue('First connection instruction.\nSecond connection instruction.');
  commitNote();
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post.mock.calls[0][1].text).toBe('First connection instruction.\nSecond connection instruction.');
});

it('shows no empty-note dash or action footer and never writes a blank draft', async () => {
  const instrument = { ...definition(), notes: [] };
  await act(async () => { render(<Library initial={[instrument]} />); });
  expect(notesCell('meter')).not.toHaveTextContent('—');
  expect(within(notesCell('meter')).getByRole('button', { name: 'Add note' })).toBeInTheDocument();
  addNote('meter', '   ');
  expect(screen.queryByRole('button', { name: /^(Save note|Submit note|Cancel)$/ })).toBeNull();
  commitNote();
  const draft = screen.queryByRole('textbox', { name: 'New instrument note' });
  if (draft) fireEvent.blur(draft, { relatedTarget: screen.getByRole('textbox', { name: 'Search instruments' }) });
  await act(async () => {});
  expect(axios.post).not.toHaveBeenCalled();
  expect(notesCell('meter')).not.toHaveTextContent('—');
});

it('encodes the instrument ID when saving a note', async () => {
  const instrument = definition('meter/with ?#');
  const synced = vi.fn();
  axios.post.mockImplementation(async (_url, operation) => ({ data: {
    ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }),
  } }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote(instrument.id, 'Keep the entire instrument ID in the request path.');
  commitNote();
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(axios.post.mock.calls[0][0].endsWith(`/instruments/${encodeURIComponent(instrument.id)}/notes/`)).toBe(true);
  expect(synced.mock.calls[0][0].id).toBe(instrument.id);
});

it.each(['success', 'failure'])('waits for the note save started by clicking Close and handles %s without a wait prompt', async outcome => {
  const instrument = definition();
  const synced = vi.fn();
  let finish;
  axios.post.mockImplementation((_url, operation) => new Promise((resolve, reject) => {
    finish = () => outcome === 'success'
      ? resolve({ data: { ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }) } })
      : reject(new Error('The note could not reach SharePoint.'));
  }));
  await act(async () => { render(<Library initial={[instrument]} synced={synced} />); });
  addNote('meter', 'Save this note before closing.');
  userEvent.click(screen.getByRole('button', { name: 'Close instrument library' }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  expect(screen.getByRole('dialog', { name: 'Instrument library' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'New instrument note' })).toBeDisabled();
  expect(screen.queryByRole('alertdialog', { name: 'Changes have not been saved' })).toBeNull();
  await act(async () => { finish(); });
  if (outcome === 'success') {
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Instrument library' })).toBeNull());
    expect(synced).toHaveBeenCalledOnce();
    expect(synced.mock.calls[0][0].notes.at(-1).text).toBe('Save this note before closing.');
  } else {
    const failure = await screen.findByRole('alertdialog', { name: 'Could not save instrument note' });
    expect(failure).toHaveTextContent('The note could not reach SharePoint.');
    expect(screen.getByRole('dialog', { name: 'Instrument library' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'New instrument note' })).toHaveValue('Save this note before closing.');
    expect(screen.getByRole('textbox', { name: 'New instrument note' })).not.toBeDisabled();
    expect(synced).not.toHaveBeenCalled();
    userEvent.click(within(failure).getByTitle('Close'));
    expect(axios.post).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Instrument library' })).toBeVisible();
  }
});

it('keeps the library open when an earlier pending note fails even if the final queued note saves', async () => {
  const instruments = [definition('A'), definition('B')];
  const synced = vi.fn();
  const finish = {};
  axios.post.mockImplementation((url, operation) => new Promise((resolve, reject) => {
    const instrument = instruments.find(item => url.endsWith(`/instruments/${item.id}/notes/`));
    finish[instrument.id] = () => instrument.id === 'A'
      ? reject(new Error('Instrument A note failed.'))
      : resolve({ data: { ...instrument, notes: applyInstrumentNoteChange(instrument, operation, { actor: author, canEdit: true }) } });
  }));
  await act(async () => { render(<Library initial={instruments} synced={synced} />); });
  addNote('A', 'Keep the first failed draft.');
  commitNote();
  await waitFor(() => expect(axios.post).toHaveBeenCalledOnce());
  addNote('B', 'The second note can succeed.');
  userEvent.click(screen.getByRole('button', { name: 'Close instrument library' }));
  expect(screen.getByRole('dialog', { name: 'Instrument library' })).toBeVisible();
  expect(screen.queryByRole('alertdialog', { name: 'Changes have not been saved' })).toBeNull();
  await act(async () => { finish.A(); });
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
  await act(async () => { finish.B(); });
  await waitFor(() => expect(synced).toHaveBeenCalledOnce());
  expect(synced.mock.calls[0][0].id).toBe('B');
  expect(screen.getByRole('dialog', { name: 'Instrument library' })).toBeVisible();
  expect(screen.getByRole('alertdialog', { name: 'Could not save instrument note' })).toHaveTextContent('Instrument A note failed.');
  expect(within(notesCell('A')).getByRole('textbox', { name: 'New instrument note' })).toHaveValue('Keep the first failed draft.');
  expect(within(notesCell('A')).getByRole('textbox', { name: 'New instrument note' })).not.toBeDisabled();
  expect(within(notesCell('B')).queryByRole('textbox', { name: 'New instrument note' })).toBeNull();
});
