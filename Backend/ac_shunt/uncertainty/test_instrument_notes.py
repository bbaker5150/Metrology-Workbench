"""Focused library-note ownership, review, and merge regression checks."""
from copy import deepcopy

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from rest_framework.test import APITestCase, APIClient

from . import models, serializers
from .instrument_notes import REVIEW_KEY, REVIEW_CHANGES_KEY, build_notes_review

INSTRUMENTS = '/api/uncertainty/instruments/'
REVIEWS = '/api/uncertainty/instrument-reviews/'
NOTE = {'id': 'approved-note', 'text': 'Approved limits', 'author': {'id': 'user:original', 'name': 'Original'}, 'createdAt': '2026-12-01'}


class InstrumentNotesTests(APITestCase):
    databases = {'default', 'uncertainty'}

    def setUp(self):
        self.user = get_user_model().objects.create_user(username='analyst', first_name='Analyst')
        self.client.force_authenticate(self.user)
        reviewer = get_user_model().objects.create_user(username='reviewer')
        reviewer.groups.add(Group.objects.create(name='Uncertalytics SME'))
        self.sme = APIClient()
        self.sme.force_authenticate(reviewer)
        self.shared = models.Instrument.objects.create(id='shared', scope='validated', model='Published model',
                                                      column_metadata={'notes': [deepcopy(NOTE)]})

    def note(self, instrument='shared', **operation):
        data = {'scope': 'validated', 'action': 'add', 'noteId': 'added', 'text': 'Check new specification', **operation}
        return self.client.post(f'{INSTRUMENTS}{instrument}/notes/', data, format='json')

    def test_shared_add_creates_private_pending_with_actual_author_and_unchanged_publication(self):
        response = self.note(author={'id': 'forged'})
        self.assertEqual(response.status_code, 200)
        data = response.data
        self.assertEqual((data['scope'], data['sourceId']), ('pending', 'shared'))
        self.assertEqual(data['notes'][1]['author'], {'id': f'user:{self.user.pk}', 'name': 'Analyst'})
        self.shared.refresh_from_db()
        self.assertEqual(self.shared.column_metadata['notes'], [NOTE])
        self.assertEqual(models.Instrument.objects.get(pk=data['id']).review_owner, f'user:{self.user.pk}')
        self.assertEqual(data[REVIEW_KEY]['version'], 1)
        self.assertEqual(self.client.get(INSTRUMENTS).data[-1][REVIEW_KEY]['version'], 1)

    def test_general_user_cannot_change_or_delete_existing_shared_notes(self):
        for action in ('edit', 'delete'):
            self.assertEqual(self.note(action=action, noteId=NOTE['id']).status_code, 403)
        self.assertEqual(models.Instrument.objects.count(), 1)

    def test_retry_reuses_pending_record_and_note_id(self):
        first, repeated = self.note(), self.note()
        self.assertEqual(first.data['id'], repeated.data['id'])
        self.assertEqual(len(repeated.data['notes']), 2)
        self.assertEqual(models.Instrument.objects.filter(scope='pending').count(), 1)

    def test_owner_can_manage_local_notes_and_another_user_cannot(self):
        local = models.Instrument.objects.create(id='local', scope='local', review_owner=f'user:{self.user.pk}', column_metadata={'notes': [NOTE]})
        edited = self.note(local.id, scope='local', action='edit', noteId=NOTE['id'], text='My limits')
        self.assertEqual(edited.status_code, 200)
        self.assertEqual(edited.data['notes'][0]['author'], NOTE['author'])
        self.assertEqual(self.sme.post(f'{INSTRUMENTS}local/notes/', {'scope':'local', 'action':'delete', 'noteId':NOTE['id']}, format='json').status_code, 404)
        self.assertEqual(self.note(local.id, scope='local', action='delete', noteId=NOTE['id']).data['notes'], [])

    def test_pending_linked_notes_are_append_only_and_require_current_revision(self):
        pending = self.note().data
        self.assertEqual(self.note(pending['id'], scope='pending', reviewVersion='stale', noteId='next').status_code, 409)
        self.assertEqual(self.note(pending['id'], scope='pending', reviewVersion=pending['reviewVersion'], action='delete', noteId=NOTE['id']).status_code, 403)

    def test_sme_edit_preserves_submitter_and_note_author(self):
        pending = self.note().data
        result = self.sme.post(f"{REVIEWS}{pending['id']}/notes/", {'reviewVersion':pending['reviewVersion'], 'action':'edit', 'noteId':'added', 'text':'Clarified wording'}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['notes'][1]['author']['id'], f'user:{self.user.pk}')
        self.assertEqual(models.Instrument.objects.get(pk=pending['id']).review_owner, f'user:{self.user.pk}')
        self.assertNotEqual(result.data['reviewVersion'], pending['reviewVersion'])
        denied = self.client.post(f"{REVIEWS}{pending['id']}/notes/", {'reviewVersion':result.data['reviewVersion'], 'action':'delete', 'noteId':'added'}, format='json')
        self.assertEqual(denied.status_code, 403)

    def test_note_only_approval_preserves_newer_specs_and_concurrent_notes(self):
        pending = self.note().data
        self.shared.model = 'Latest specifications'
        self.shared.column_metadata['notes'].append({**NOTE, 'id':'another', 'text':'Another approved note'})
        self.shared.save()
        result = self.sme.post(f"{REVIEWS}{pending['id']}/validate/", {'reviewVersion':pending['reviewVersion']}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['model'], 'Latest specifications')
        self.assertEqual([note['id'] for note in result.data['notes']], ['approved-note', 'another', 'added'])
        self.assertNotIn(REVIEW_KEY, result.data)
        self.assertNotIn(REVIEW_CHANGES_KEY, result.data)

    def test_sme_note_delete_on_spec_revision_preserves_revision_specs(self):
        submitted = self.client.post(INSTRUMENTS, {'id':'spec-change', 'scope':'pending', 'sourceId':'shared', 'model':'Reviewed new model', 'notes':[NOTE]}, format='json').data
        edited = self.sme.post(f'{REVIEWS}spec-change/notes/', {'reviewVersion':submitted['reviewVersion'], 'action':'delete', 'noteId':NOTE['id']}, format='json')
        self.assertEqual(edited.status_code, 200)
        result = self.sme.post(f'{REVIEWS}spec-change/validate/', {'reviewVersion':edited.data['reviewVersion']}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['model'], 'Reviewed new model')
        self.assertEqual(result.data['notes'], [])

    def test_sme_can_edit_own_pending_spec_note_from_library(self):
        submitted = self.sme.post(INSTRUMENTS, {'id':'own-review', 'scope':'pending', 'sourceId':'shared', 'model':'Own revision', 'notes':[NOTE]}, format='json').data
        edited = self.sme.post(f'{INSTRUMENTS}own-review/notes/', {'scope':'pending', 'reviewVersion':submitted['reviewVersion'], 'action':'edit', 'noteId':NOTE['id'], 'text':'Reviewed correction'}, format='json')
        self.assertEqual(edited.status_code, 200)
        result = self.sme.post(f'{REVIEWS}own-review/validate/', {'reviewVersion':edited.data['reviewVersion']}, format='json')
        self.assertEqual(result.data['model'], 'Own revision')
        self.assertEqual(result.data['notes'][0]['text'], 'Reviewed correction')

    def test_generic_save_clears_forged_markers_and_preserves_approved_notes(self):
        marker = build_notes_review(serializers.instrument_to_dict(self.shared))
        submitted = self.client.post(INSTRUMENTS, {'id':'forged', 'scope':'pending', 'sourceId':'shared', 'notes':[], REVIEW_KEY:marker, REVIEW_CHANGES_KEY:marker}, format='json')
        self.assertEqual(submitted.status_code, 201)
        self.assertFalse(submitted.data[REVIEW_KEY])
        self.assertFalse(submitted.data[REVIEW_CHANGES_KEY])
        self.assertEqual(submitted.data['notes'], [NOTE])
        result = self.sme.post(f'{REVIEWS}forged/validate/', {'reviewVersion':submitted.data['reviewVersion']}, format='json')
        self.assertEqual(result.data['notes'], [NOTE])

    def test_legacy_local_notes_use_private_successor_and_keep_original_unchanged(self):
        legacy = models.Instrument.objects.create(id='legacy', owner='old-device', scope='local', source_id='legacy', column_metadata={'notes':[NOTE]})
        result = self.note('legacy', scope='local', owner='old-device', action='delete', noteId=NOTE['id'])
        self.assertEqual(result.status_code, 200)
        self.assertNotEqual(result.data['id'], 'legacy')
        self.assertEqual(result.data['legacyLocalId'], 'legacy')
        self.assertEqual(result.data['sourceId'], '')
        legacy.refresh_from_db()
        self.assertEqual(legacy.column_metadata['notes'], [NOTE])

    def test_conflicting_sme_edit_is_rejected_without_changing_publication(self):
        edited = self.sme.post(f'{INSTRUMENTS}shared/notes/', {'scope':'validated', 'action':'edit', 'noteId':NOTE['id'], 'text':'Review edit'}, format='json').data
        self.shared.column_metadata['notes'][0]['text'] = 'Newer published wording'
        self.shared.save()
        result = self.sme.post(f"{REVIEWS}{edited['id']}/validate/", {'reviewVersion':edited['reviewVersion']}, format='json')
        self.assertEqual(result.status_code, 409)
        self.shared.refresh_from_db()
        self.assertEqual(self.shared.column_metadata['notes'][0]['text'], 'Newer published wording')
