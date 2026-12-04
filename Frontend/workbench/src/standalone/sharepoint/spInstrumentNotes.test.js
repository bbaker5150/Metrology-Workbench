// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SharePointStore } from './spStore';
import { SharePointError } from './spContext';
import { INSTRUMENT_NOTES_REVIEW, INSTRUMENT_REVIEW_NOTE_CHANGES, buildInstrumentNotesReview } from '../../modules/uncertainty/utils/instrumentNotes';

const original = { id: 'approved-note', text: 'Customer limits', author: { id: 'sharepoint-user:1', name: 'Original' }, createdAt: '2026-12-01' };
const source = () => ({ id: 'shared-meter', scope: 'validated', description: 'Meter', sourceId: 'shared-meter', notes: [original], functions: [{ name: 'Original specs' }] });
let store, rows, user, sme, nextId;
const record = item => JSON.parse(item.SubmittedJson || item.PayloadJson);
const seed = (key, definition, author = user.id) => {
  const item = { Id: nextId++, AuthorId: author, RecordId: key === 'instrumentDrafts' ? `${author}:${definition.id}` : definition.id,
    owshiddenversion: 1, PayloadJson: JSON.stringify(definition), ...(definition.scope === 'pending' ? { SubmittedJson: JSON.stringify(definition) } : {}) };
  rows[key].push(item); return item;
};

beforeEach(() => {
  rows = { publishedInstruments: [], instrumentDrafts: [], instruments: [] }; nextId = 100;
  user = { id: 41, title: 'Analyst One' }; sme = false;
  store = new SharePointStore({ webUrl: 'https://tenant.test/sites/lab', currentUser: user });
  vi.spyOn(store, 'ensureInstrumentSecurity').mockResolvedValue();
  vi.spyOn(store, 'assertInstrumentReviewVisibility').mockResolvedValue();
  vi.spyOn(store, 'canValidateInstruments').mockImplementation(async () => sme);
  vi.spyOn(store, 'currentUser').mockImplementation(async () => user);
  vi.spyOn(store, 'instrumentRows').mockImplementation(async (key, id, author) => rows[key]
    .filter(item => (id == null || item.RecordId === String(id)) && (author == null || item.AuthorId === Number(author)))
    .map(item => ({ item: structuredClone(item), record: record(item) })));
  const list = path => path.includes('PublishedInstruments') ? 'publishedInstruments' : 'instrumentDrafts';
  vi.spyOn(store, 'get').mockImplementation(async path => {
    const id = Number(/items\((\d+)\)/.exec(path)?.[1]);
    const item = rows[list(path)].find(item => item.Id === id);
    if (!item) throw new SharePointError('Not found', 404);
    return structuredClone(item);
  });
  vi.spyOn(store, 'post').mockImplementation(async (path, { body, headers } = {}) => {
    const key = list(path), id = /items\((\d+)\)/.exec(path)?.[1];
    if (!id) {
      const item = { Id: nextId++, AuthorId: user.id, owshiddenversion: 1, ...body };
      rows[key].push(item); return structuredClone(item);
    }
    const item = rows[key].find(item => item.Id === Number(id));
    if (!item) throw new SharePointError('Not found', 404);
    if (headers?.['IF-MATCH'] !== `"${item.owshiddenversion}"`) throw new SharePointError('Conflict', 412);
    Object.assign(item, body); item.owshiddenversion++;
    return undefined;
  });
});

describe('SharePoint instrument notes', () => {
  it('appends a shared note to an author-owned pending review without changing publication', async () => {
    const published = seed('publishedInstruments', source(), 1);
    const saved = await store.saveInstrumentNotes('shared-meter', { scope: 'validated', action: 'add', noteId: 'new-note', text: 'Please review accuracy', author: { id: 'spoof' } });
    expect(saved).toMatchObject({ scope: 'pending', owner: 'sharepoint-user:41', sourceId: 'shared-meter', reviewVersion: '1' });
    expect(saved.id).not.toBe('shared-meter');
    expect(saved.notes[1]).toMatchObject({ id: 'new-note', author: { id: 'sharepoint-user:41', name: 'Analyst One' } });
    expect(record(published)).toEqual(source());
    expect(rows.instrumentDrafts[0].AuthorId).toBe(41);
    expect(rows.instrumentDrafts[0].SubmittedJson).toBe(rows.instrumentDrafts[0].PayloadJson);
  });
  it('denies edits/deletion of approved notes for a general user', async () => {
    seed('publishedInstruments', source());
    for (const action of ['edit', 'delete']) await expect(store.saveInstrumentNotes('shared-meter',
      { scope: 'validated', action, noteId: 'approved-note', text: 'Changed' })).rejects.toMatchObject({ status: 403 });
    expect(rows.instrumentDrafts).toHaveLength(0);
  });
  it('reuses an own note review and makes a repeated add idempotent', async () => {
    seed('publishedInstruments', source());
    const op = { scope: 'validated', action: 'add', noteId: 'new-note', text: 'Please review accuracy' };
    const first = await store.saveInstrumentNotes('shared-meter', op);
    const retried = await store.saveInstrumentNotes('shared-meter', op);
    const second = await store.saveInstrumentNotes('shared-meter', { ...op, noteId: 'second', text: 'More information' });
    expect(retried.id).toBe(first.id); expect(retried.notes).toHaveLength(2);
    expect(second.id).toBe(first.id); expect(second.notes).toHaveLength(3);
    expect(rows.instrumentDrafts).toHaveLength(1);
  });
  it('lets a private owner edit/delete notes and hides another author’s instrument', async () => {
    seed('instrumentDrafts', { id: 'mine', scope: 'local', owner: 'sharepoint-user:41', notes: [original] });
    seed('instrumentDrafts', { id: 'theirs', scope: 'local', notes: [original] }, 52);
    const saved = await store.saveInstrumentNotes('mine', { scope: 'local', action: 'edit', noteId: original.id, text: 'My tailored requirements' });
    expect(saved.notes[0].text).toBe('My tailored requirements');
    expect(saved.notes[0].author).toEqual(original.author);
    expect((await store.saveInstrumentNotes('mine', { scope: 'local', action: 'delete', noteId: original.id })).notes).toEqual([]);
    await expect(store.saveInstrumentNotes('theirs', { scope: 'local', action: 'add', noteId: 'a', text: 'No' })).rejects.toMatchObject({ status: 404 });
  });
  it('checks pending revisions and retains append-only access on linked submissions', async () => {
    seed('instrumentDrafts', { id: 'pending', scope: 'pending', sourceId: 'shared-meter', notes: [original] });
    await expect(store.saveInstrumentNotes('pending', { scope: 'pending', reviewVersion: 'old', action: 'add', noteId: 'a', text: 'No' })).rejects.toMatchObject({ status: 409 });
    await expect(store.saveInstrumentNotes('pending', { scope: 'pending', reviewVersion: '1', action: 'delete', noteId: original.id })).rejects.toMatchObject({ status: 403 });
  });
  it('rejects stale concurrent writes instead of losing another note', async () => {
    const item = seed('instrumentDrafts', { id: 'mine', scope: 'local', notes: [] });
    store.post.mockImplementationOnce(async () => { item.owshiddenversion++; throw new SharePointError('Conflict', 412); });
    await expect(store.saveInstrumentNotes('mine', { scope: 'local', action: 'add', noteId: 'a', text: 'Note' })).rejects.toMatchObject({ status: 409 });
    expect(record(item).notes).toEqual([]);
  });
  it('lets an SME edit a submission without taking ownership or accepting a stale review token', async () => {
    sme = true;
    const item = seed('instrumentDrafts', { id: 'other-submission', scope: 'pending', owner: 'sharepoint-user:52', notes: [original] }, 52);
    const saved = await store.saveInstrumentReviewNotes(String(item.Id), { reviewVersion: '1', action: 'edit', noteId: original.id, text: 'Reviewed wording' });
    expect(saved).toMatchObject({ owner: 'sharepoint-user:52', reviewVersion: '2' });
    expect(item.AuthorId).toBe(52);
    expect(record(item).notes[0].text).toBe('Reviewed wording');
    await expect(store.saveInstrumentReviewNotes(String(item.Id), { reviewVersion: '1', action: 'delete', noteId: original.id })).rejects.toMatchObject({ status: 409 });
  });
  it('approves a note amendment onto current specs and preserves another approved note', async () => {
    const published = seed('publishedInstruments', source());
    const pending = await store.saveInstrumentNotes('shared-meter', { scope: 'validated', action: 'add', noteId: 'my-note', text: 'Check latest specification' });
    const latest = { ...source(), functions: [{ name: 'Updated by another SME' }], notes: [...source().notes,
      { ...original, id: 'another-note', text: 'Already approved' }] };
    published.PayloadJson = JSON.stringify(latest); published.owshiddenversion++;
    sme = true;
    const result = await store.validateInstrument(String(rows.instrumentDrafts[0].Id), pending.reviewVersion);
    expect(result.functions).toEqual(latest.functions);
    expect(result.notes.map(note => note.id)).toEqual(['approved-note', 'another-note', 'my-note']);
    expect(result[INSTRUMENT_NOTES_REVIEW]).toBeUndefined();
  });
  it('rejects conflicting SME note edits without claiming or publishing the review', async () => {
    sme = true;
    const published = seed('publishedInstruments', source());
    const pending = await store.saveInstrumentNotes('shared-meter', { scope: 'validated', action: 'edit', noteId: original.id, text: 'SME correction' });
    published.PayloadJson = JSON.stringify({ ...source(), notes: [{ ...original, text: 'Another reviewer correction' }] });
    await expect(store.validateInstrument(String(rows.instrumentDrafts[0].Id), pending.reviewVersion)).rejects.toMatchObject({ status: 409 });
    expect(record(rows.instrumentDrafts[0])._uncertaintyApprovalClaim).toBeUndefined();
  });
  it('preserves SME edits to approved notes while approving an ordinary specification revision', async () => {
    seed('publishedInstruments', source()); sme = true;
    const item = seed('instrumentDrafts', {...source(), id: 'spec-review', scope: 'pending', functions: [{name: 'Revised specs'}]}, 52);
    const saved = await store.saveInstrumentReviewNotes(String(item.Id), {reviewVersion: '1', action: 'delete', noteId: original.id});
    expect(saved[INSTRUMENT_NOTES_REVIEW]).toBeUndefined();
    expect(saved[INSTRUMENT_REVIEW_NOTE_CHANGES]).toMatchObject({version: 1});
    const approved = await store.validateInstrument(String(item.Id), saved.reviewVersion);
    expect(approved.notes).toEqual([]);
    expect(approved.functions).toEqual([{name: 'Revised specs'}]);
    expect(approved[INSTRUMENT_REVIEW_NOTE_CHANGES]).toBeUndefined();
  });
  it('preserves SME edits made through their own library pending row', async () => {
    seed('publishedInstruments', source()); sme = true;
    const item = seed('instrumentDrafts', {...source(), id:'own-spec-review', scope:'pending', functions:[{name:'Own revised specs'}]});
    const saved = await store.saveInstrumentNotes('own-spec-review', {scope:'pending', reviewVersion:'1', action:'edit', noteId:original.id, text:'Reviewed correction'});
    expect(saved[INSTRUMENT_REVIEW_NOTE_CHANGES]).toMatchObject({version:1});
    const approved = await store.validateInstrument(String(item.Id), saved.reviewVersion);
    expect(approved.notes[0].text).toBe('Reviewed correction');
    expect(approved.functions).toEqual([{name:'Own revised specs'}]);
  });
  it('retains existing notes when a generic save omits notes metadata', async () => {
    seed('publishedInstruments', source());
    const pending = await store.saveInstrumentNotes('shared-meter', {scope:'validated', action:'add', noteId:'mine', text:'My note'});
    const {notes: _notes, ...edit} = pending;
    const saved = await store.saveInstrument({...edit, functions:[{name:'Updated specs'}]});
    expect(saved.notes.map(note => note.id)).toEqual(['approved-note', 'mine']);
    expect(saved[INSTRUMENT_NOTES_REVIEW]).toBeUndefined();
  });
  it('turns a generic spec edit into a normal review and prevents forged notes approval metadata', async () => {
    seed('publishedInstruments', source());
    const pending = await store.saveInstrumentNotes('shared-meter', {scope: 'validated', action: 'add', noteId: 'mine', text: 'New note'});
    const saved = await store.saveInstrument({...pending, functions: [{name: 'Changed specs'}], notes: [{...original, text: 'Forbidden edit'}],
      [INSTRUMENT_REVIEW_NOTE_CHANGES]: buildInstrumentNotesReview(source())});
    expect(saved[INSTRUMENT_NOTES_REVIEW]).toBeUndefined();
    expect(saved[INSTRUMENT_REVIEW_NOTE_CHANGES]).toBeUndefined();
    expect(saved.notes).toEqual([original]);
    sme = true;
    const approved = await store.validateInstrument(String(rows.instrumentDrafts[0].Id), saved.reviewVersion);
    expect(approved.functions).toEqual([{name: 'Changed specs'}]);
    expect(approved.notes).toEqual([original]);
  });
  it('keeps the notes review marker in private lists but never exposes it in published records', async () => {
    seed('publishedInstruments', source());
    const saved = await store.saveInstrumentNotes('shared-meter', {scope: 'validated', action: 'add', noteId: 'mine', text: 'New note'});
    expect((await store.listInstruments()).find(row => row.id === saved.id)[INSTRUMENT_NOTES_REVIEW]).toMatchObject({version: 1});
    sme = true;
    expect((await store.instrumentReviews()).reviews[0][INSTRUMENT_NOTES_REVIEW]).toMatchObject({version: 1});
  });
});
