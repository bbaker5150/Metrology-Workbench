# Uncertalytics session PDF review — 2026-12-04

The original design remains implemented in Uncertalytics: one readable report
with `sessionData.json` and legacy note images embedded, importable as a complete
session. The reviewed Firepit host removes those attachments after the app
generates the PDF. Restoring that design inside this host requires a supported
change in Firepit's PDF reconstruction policy; changing the app's attachment code
or uploading the PDF to SharePoint first does not solve it.

## Evidence reviewed

- Prior Codex chat: **Investigate Firepit SharePoint API**,
  `6b001441-fd70-83e9-a28f-b7541e27b0c8`, November 23–December 1, 2026.
  The earlier compatibility work added a separate JSON backup because generated
  PDF exports were reconstructed. Its startup/notes checks did not establish that
  PDF attachments survived.
- Supplied source archive:
  `firepit-review-9.2.0.0-20261120-033923.zip`;
  `config/package-solution.json` identifies version `9.2.0.0`.
- Archive SHA-256:
  `c3b780256ca015a3f01a6386f66caa84903372bc98eb83582f64b64a4a9d21ba`.
- Executable package `src/package/ClientSideAssets/bundle.js` SHA-256:
  `e8bb5a01187ed165a9a04fa7b34d65ace98d181e208dde9267fe05df284e9d36`.

This establishes behavior of that supplied package, not an assertion that every
Firepit version or the currently deployed tenant has identical behavior. The
private host source is not copied into this repository.

## What the executable host does

| Route | Executable contract | Effect on session data |
| --- | --- | --- |
| Generated PDF download or local file save | `downloadInspectionRuntime.prepare` calls `pdfReconstructionRuntime.reconstruct` for `.pdf` | Attachments removed |
| New SharePoint file upload | `prepareInspectedFileWrite` calls the same download inspector before dispatch | Attachments removed before SharePoint receives the PDF |
| SharePoint list attachment upload | The same inspected-file-write policy applies to `AttachmentFiles/add` | Attachments removed |
| PDF inside a generated ZIP | Inspection recursively calls `prepare` for each entry | Attachments still removed |
| Native download of an already stored SharePoint file | `download-url` uses the approved external-navigation handler without reading/rebuilding the file | Existing original bytes preserved, but this does not restore attachments lost during a new app upload |

`tools/pdf-reconstruction.js` loads the packaged, hash-pinned PDF.js runtime,
renders pages as JPEG images, and constructs a new PDF containing those images
and extracted searchable text. Its new catalog contains pages, not the source
PDF's embedded files, actions, annotations, forms, or metadata. Changing an
attachment to PDF metadata or another original PDF object therefore cannot
preserve it. The reviewed limits are 100 pages, 2.5 million pixels per page and
100 million pixels total; JPEG quality is 0.72.

**Documentation discrepancy:** the supplied `src/README.md` says the download
transformation does not rewrite SharePoint uploads. The executable bundle and
`tools/test-sharepoint-upload-inspection.cjs` show that file creation is inspected
and uses the inspector's returned bytes. The executable path takes precedence.
`prepareInspectedFileWrite` invokes `inspector.prepare(name, body, contentType)`
and replaces the request body with `checked.body` before dispatch. The focused
probe below confirms this for PDFs, not just Office files.

## Focused verification

A local probe used the actual supplied `pdfReconstructionRuntime`,
`downloadInspectionRuntime`, and the `Policy` extracted from the executable
bundle. It created a synthetic one-page risk report with an inert
`sessionData.json` attachment and exercised the generated-download inspector,
`Files/add`, and `AttachmentFiles/add` policy paths. Only local browser routes and
synthetic data were used; no SharePoint requests or tenant changes occurred.

| Fixture | Pages | Embedded files | Bytes |
| --- | ---: | --- | ---: |
| Original PDF | 1 | `sessionData.json` | 1,320 |
| Generated download output | 1 | none | 32,562 |
| Inspected file upload body | 1 | none | 32,562 |
| Inspected list-attachment upload body | 1 | none | 32,562 |

The output still contained searchable report text. A rendered side-by-side
inspection confirmed the visible report remained readable. Existing app tests
also exercise creation and import of an original PDF with its session and note
image, and the error shown for a PDF without its session attachment.

## App behavior and supported next step

Uncertalytics continues embedding and importing session PDFs. The import control
no longer calls them “legacy.” Outside Firepit the export menu describes the
embedded editable session. Within the detected Firepit host, it explains that
the host rebuilds PDF exports and offers the complete JSON backup alongside the
readable PDF. The fallback is necessary under this reviewed policy; it does not
fulfill the desired single-PDF workflow.

The concrete upstream request is an explicit, versioned Firepit capability for a
bounded, validated inert session attachment. Firepit would still reconstruct
report pages and discard actions, scripts, links and unapproved embedded files,
then attach newly serialized, validated session JSON to the reconstructed PDF.
The contract must specify filename/MIME type, schema/version, decoded size
limits, and preservation of note contents and images. A complete versioned
backup envelope could carry validated image data rather than retaining arbitrary
original binary attachments. The app should select this path only after the host
advertises support, and verify a complete session/notes/images round trip against
the returned output. Until that host capability exists, no opaque payload,
renamed file, alternate upload route or hidden page content is used to evade the
reconstruction policy.
