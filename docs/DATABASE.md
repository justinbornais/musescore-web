# Data and storage

**Implementation update, 2026-12-30:** `src/storage/RecoveryRepository.ts` implements IndexedDB v1 with checkpoints and preferences. Persisted checkpoint `bytes` use ArrayBuffer for WebKit compatibility; reads also accept former Blob records and expose Blob to callers. Recovery is opt-in; three copies / 100 MiB maximum, foreign tab ownership is protected. See [RELEASE_REPORT](RELEASE_REPORT.md) for actual limits and deviations from the original design below.

There is no server database, user table, account, cloud library or score upload endpoint. This document defines in-memory projections and optional local recovery. See [API](API.md) for message validation and [NATIVE_FILES](features/NATIVE_FILES.md) for package preservation.

## Authoritative data

The native MuseScore document inside WASM is the authoritative editable graph. Native serialization is the persistence representation. React holds immutable DTOs for visible pages, selected measure and inspector only. Do not build a second editable JSON score or store SVG as score data.

```mermaid
erDiagram
    DOCUMENT ||--o{ PART : contains
    PART ||--|{ STAFF : owns
    DOCUMENT ||--|{ MEASURE : orders
    MEASURE ||--o{ EVENT : contains
    STAFF ||--o{ EVENT : locates
    EVENT ||--o{ NOTE : has
    EVENT ||--o{ LYRIC : anchors
    EVENT ||--o{ HARMONY : anchors
    DOCUMENT ||--o{ RESOURCE : packages
```

This is a domain view, not an SQL schema. A measure spans the score; events have staff and voice coordinates. Voices are 0..3 per staff in the DTO; UI displays 1..4. Chords have one or more notes; rests have none. A harmony is an annotation, not a collection of chord tones. Unsupported native relations remain in the engine; this diagram is deliberately not a complete native schema.

## DTO schemas

[API_COMPLETION](features/engine/API_COMPLETION.md) fixes the remaining method-result compositions, Snapshot/CommandResult/CompatibilityReport fields and capability maps. Implement those with the DTO fields below in one typed module. Document mode literals are `certifiedEditable` and `restrictedPreview`; rejected input never produces a ready DTO.

| DTO             | Required fields                                                                                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| EngineInfo      | buildId, nativeBaseVersion, supportedSchemas[], protocolVersion, fontIds[], capabilities                                                  |
| DocumentSummary | sessionId, filename, sourceFormat, sourceSchema, writerSchema, revision, contentToken, staffCount, measureCount, warnings[], mode         |
| ScoreSummary    | parts `{id,name,staffIds}`, staves `{id,partId,name,kind,transposition}`, measure IDs, title (plain text)                                 |
| MeasureView     | id, displayNumber, actualDuration: Rational, timeSignature, events[], boundaryCapabilities                                                |
| EventView       | id, measureId, staffId, voice, offset: Rational, duration: Rational, notationDuration, kind, notes[], harmonies[], lyrics[], capabilities |
| NoteView        | id, writtenPitch `{step,alter,octave}`, soundingMidi, relationFlags, capabilities                                                         |
| LyricView       | id, verse, plainText, syllabic, hasMelisma, hasRichText                                                                                   |
| HarmonyView     | id, plainText, parsed:boolean, hasRichText                                                                                                |
| SelectionInfo   | selected ID/kind, accessible label, inspector values, capabilities with reasons                                                           |
| LayoutSummary   | contentRevision, layoutRevision, pages `{index,width,height}`, page unit                                                                  |
| Bounds          | page, x, y, width, height, element ID, zOrder, kind                                                                                       |

`Rational = {numerator: integer, denominator: positive integer}` reduced by GCD; units are whole notes. Use checked integer arithmetic, never floating point equality. Marshal integers only within JS safe range; reject overflow. Prefer native exact Fraction routines. Actual duration includes tuplets; notationDuration holds denominator/dots separately. Preserve concert versus written pitch and transposition metadata distinctly.

Capabilities are `{allowed:boolean, reasonCode?:string, explanation?:string}` per command family. They are recomputed natively after each edit and checked again on execution. UI disabling is not validation.

## IDs and history

Native pointers are never public IDs. Bridge allocates opaque IDs for the current revision; invalidate them after every mutation and regenerate selection IDs. Rebuild affected DTOs after undo/redo. Preserve selection through native command results where possible; otherwise select adjacent surviving event/measure or clear it. Never reuse a deleted ID for a different object within the session.

`revision` monotonically orders operations. `contentToken` is an opaque unique history-state token; undo/redo restores it. Branching after undo generates new tokens. Initialize the clean baseline token to the opened document's token; after a successful export offer, replace that baseline with the captured export token. Dirty state compares live token with this baseline, and UI says “Download offered” because disk completion cannot be observed. Keep original identity separately; reverting to opened bytes uses a confirmed reopen, not an undo loop. A no-op command does not allocate a token or history entry. A recovered document has no clean baseline until a download is offered.

Bound native undo history to 100 user transactions or 64 MiB of estimated history storage, whichever comes first. Evict oldest transactions without affecting current score. If native accounting cannot enforce this, E01 must define a measured alternative and escalate before release. Recovered documents start with empty undo history and dirty state.

## Local persistence (optional, explicit opt-in)

Use browser IndexedDB through a small native wrapper, database `musescore-web`, schema version 1. Do not use localStorage for scores. Default off for privacy; enable through “Keep a recovery copy on this device.” Browser storage is best effort, not a substitute for download.

| Object store / key      | Record                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| checkpoints / sessionId | `{schemaVersion:1, sessionId, ownerTabId, filename, sourceFormat, engineBuildId, writerSchema, contentToken, updatedAt, bytes:Blob}` |
| preferences / `'local'` | `{schemaVersion:1, recoveryEnabled:boolean, zoomPercent:number}`                                                                     |

One latest checkpoint per tab/session; maximum 3 sessions and 100 MiB total, evict oldest inactive records first. Never overwrite another tab's active session. `ownerTabId` is a random sessionStorage token, not a user identifier. Only serialize committed states, debounce 2 seconds after edits with a maximum 10-second interval while idle; serialize through the command queue. Atomic IDB put replaces previous checkpoint only after complete native export succeeds. Skip oversize checkpoint with visible warning and keep editing available. Recheck current token when showing checkpoint status so a stale write is never labeled current.

On startup list checkpoint filename/date and explicit Restore/Delete controls. Read records as untrusted imports and require compatible engine schema/build; failure leaves record available for download or deletion. Restore opens in a fresh session; never deserialize native pointers/history. Offer download of recovery bytes if engine cannot restore. No automatic opening of stored score content. Disabling recovery clears that tab's checkpoint after confirmation; “Delete all recovery copies” explicitly clears the store. Expire inactive records after 7 days. A schema migration failure must not silently delete recovery bytes; show recovery download/clear options.

Private browsing, quota denial or IDB failure yields a nonfatal warning and manual download remains available. No cookies or persistent analytics identifiers are needed.
