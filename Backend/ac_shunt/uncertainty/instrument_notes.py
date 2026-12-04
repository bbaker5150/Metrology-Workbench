"""Library note operations and conflict-safe approval of note-only amendments."""
from copy import deepcopy
import re

REVIEW_KEY = '_instrumentNotesReview'
REVIEW_CHANGES_KEY = '_instrumentReviewNoteChanges'


class NoteError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def notes_of(instrument):
    values = instrument.get('notes', [])
    if isinstance(values, str):
        values = [values]
    if not isinstance(values, list):
        return []
    notes = []
    for index, value in enumerate(values):
        note = {'text': value} if isinstance(value, str) else value
        if not isinstance(note, dict) or not isinstance(note.get('text'), str) or not note['text'].strip():
            continue
        author = note.get('author') if isinstance(note.get('author'), dict) else {}
        notes.append({
            'id': str(note.get('id') or f'legacy-note-{index}'), 'text': note['text'],
            'author': {'id': str(author.get('id') or ''), 'name': str(author.get('name') or '')},
            'createdAt': str(note.get('createdAt') or ''),
            **({'updatedAt': str(note['updatedAt'])} if note.get('updatedAt') else {}),
        })
    return notes


def change_notes(instrument, operation, *, actor, can_edit, now):
    notes = notes_of(instrument)
    action, note_id = operation.get('action'), operation.get('noteId')
    if action not in {'add', 'edit', 'delete'}:
        raise NoteError('Choose a valid note action.')
    if not isinstance(note_id, str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}', note_id):
        raise NoteError('A valid note ID is required.')
    if action != 'add' and not can_edit:
        raise NoteError('Only an SME can change or delete notes on a shared instrument.', 403)
    text = operation.get('text', '')
    text = text.strip() if isinstance(text, str) else ''
    if action != 'delete' and not 1 <= len(text) <= 4000:
        raise NoteError('Enter a note of 1 to 4000 characters.')
    existing = next((note for note in notes if note['id'] == note_id), None)
    if action == 'add':
        if not actor.get('id'):
            raise NoteError('The note author could not be identified.', 403)
        if existing:
            if existing['text'] == text and existing['author']['id'] == actor['id']:
                return notes
            raise NoteError('This note already exists. Refresh the library before trying again.', 409)
        notes.append({'id': note_id, 'text': text, 'author': deepcopy(actor), 'createdAt': now})
    elif not existing:
        raise NoteError('This note no longer exists. Refresh the instrument library.', 409)
    elif action == 'delete':
        notes = [note for note in notes if note['id'] != note_id]
    elif existing['text'] != text:
        existing.update(text=text, updatedAt=now)
    if sum(len(note['text']) for note in notes) > 24000:
        raise NoteError('This instrument has reached the notes limit. Ask an SME to consolidate its notes.')
    return notes


def preserve_published_notes(published, submitted):
    notes = notes_of(published)
    ids = {note['id'] for note in notes}
    return notes + [note for note in notes_of(submitted) if note['id'] not in ids]


def build_notes_review(published):
    return {'version': 1, 'sourceId': str(published['id']), 'baseNotes': notes_of(published)}


def merge_notes_review(published, submitted):
    review = submitted.get(REVIEW_KEY) or {}
    if review.get('version') != 1 or str(review.get('sourceId')) != str(published['id']):
        raise NoteError('The note submission no longer matches its shared instrument.', 409)
    current, base, proposed = notes_of(published), notes_of({'notes': review.get('baseNotes')}), notes_of(submitted)
    current_by_id, base_by_id, proposed_by_id = ({note['id']: note for note in values} for values in (current, base, proposed))
    changes = {}
    for prior in base:
        next_note = proposed_by_id.get(prior['id'])
        if prior == next_note:
            continue
        latest = current_by_id.get(prior['id'])
        if prior != latest and next_note != latest:
            raise NoteError('An existing note changed during review. Refresh the shared instrument before applying this note edit.', 409)
        changes[prior['id']] = next_note
    merged = [changes.get(note['id'], note) for note in current if note['id'] not in changes or changes[note['id']] is not None]
    for note in proposed:
        if note['id'] in base_by_id:
            continue
        existing = current_by_id.get(note['id'])
        if existing and existing != note:
            raise NoteError('A note with this ID was already changed. Refresh the instrument library.', 409)
        if not existing:
            merged.append(note)
    return merged
