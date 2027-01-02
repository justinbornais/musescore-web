# Requirements

Status: finalized planning baseline, with Q1–Q3 confirmed by the owner on 2026-12-29. Engine implementation and compatibility remain unproven until the roadmap gates pass. This file is the source of truth for product scope. Detailed semantics are delegated to linked feature specifications.

## Product and decisions

Open a local native MuseScore score, inspect readable notation, change ordinary notes/rhythm/chord symbols/lyrics/measures and download a valid native score. Prioritize native preservation and safe incremental editing over desktop feature parity. Prefer frontend-only operation. [RESEARCH](RESEARCH.md) concludes this is feasible in principle, subject to the native editing gate.

| ID  | Significant clarification                                   | Confirmed decision                                                                                                                        |
| --- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | First-release source versions: 4.x only or 3.x plus 4.x?    | MuseScore 4.x first; add 3.x later. Certify minor schemas explicitly; no blanket future compatibility.                                    |
| Q2  | May unsafe edits be disabled for complex imported notation? | Yes; preserve unsupported content and restrict unsafe edits with explanations. Reject files when safe preservation/preview is impossible. |
| Q3  | Is GPL acceptable for reusing native MuseScore engine?      | Yes; GPL is acceptable. Plan GPL-3.0-compatible application and source-distributed engine.                                                |

These product decisions are settled. New scope or architectural changes require an explicit recorded decision; routine implementation choices within these contracts do not require repeated permission.

Minor decisions made by architect: single document/tab; local files only; no accounts/backend; native engine instead of MusicXML conversion; no playback; explicit Apply text editing; conservative duration changes; optional opt-in recovery; paginated layout; desktop/tablet focus. All are explained below. New feature requests enter the requirements and roadmap before coding.

## Functional requirements and acceptance

| ID  | Requirement and expected behavior                                                                                           | Acceptance criterion                                                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R01 | Open `.mscz` and `.mscx` by picker or drag/drop. Treat “upload” as local read.                                              | Same certified file opened by both paths produces same semantic snapshot; browser makes no score-bearing request. Cancel is a no-op.                           |
| R02 | Parse native structures with certified schema detection. Understand staves/voices/notes/rests/chords/harmony/lyrics/styles. | Native projection and rendering agree on identity, timing and annotations for fixture matrix; unsupported schema fails explicitly.                             |
| R03 | Display paginated notation, Leland defaults/fallback and source style preservation.                                         | All pages readable, zoom/scroll/select work, source style does not change after no-op/edit export; missing fonts produce warning.                              |
| R04 | Select individual notes, rests, chord symbols, lyric items and measure ranges.                                              | Overlapping voices can be selected through chooser/list; IDs resolve to intended native object after layout.                                                   |
| R05 | Change ordinary note pitches, including accidental/octave and chord tones.                                                  | Written/sounding pitch and native spelling agree after export/reopen; unaffected notes remain unchanged. Unsafe ties/microtones block explicitly.              |
| R06 | Change note/chord/rest values, dots and rest replacement.                                                                   | Exact rhythm remains valid; shortening fills rests, lengthening consumes only safe adjacent rests; no sounding note overwrite. See EDITING.                    |
| R07 | Add/remove ordinary notes through rest replacement/chord-tone controls.                                                     | Last-tone removal produces equal-duration rest; insertion never silently shifts subsequent notes.                                                              |
| R08 | Add/edit/remove chord-symbol annotations.                                                                                   | Native harmony remains at selected anchor after reopen; literal parse fallback is clearly indicated and tested or rejected.                                    |
| R09 | Add/edit/remove lyric syllables and verses 1–8.                                                                             | Text, verse and syllabic state persist on intended chord; protected melismas/rich text remain untouched.                                                       |
| R10 | Insert or delete score-wide measures.                                                                                       | All staves align; rests/state/anchors correct; at least one measure remains; unsafe boundaries reject with no change.                                          |
| R11 | Atomic undo/redo for every content command.                                                                                 | Each user action is one unit; undo/redo restores semantic snapshot, style and references; branching clears redo.                                               |
| R12 | Download valid native MSCZ, and MSCX where self-contained.                                                                  | Export opens in certified desktop MuseScore without repair/warning attributable to editor; expected changes present and unrelated certified content preserved. |
| R13 | Preserve unedited content and bundled resources.                                                                            | No-op same-format export is original bytes; edited export passes semantic/resource comparison. Unknown content never silently disappears.                      |
| R14 | Explain incompatible content and prevent unsafe edits.                                                                      | Capability report has per-command reasons and worker enforces the same constraints; restricted preview never offers unsafe reserialization.                    |
| R15 | Protect unsaved work and show honest download state.                                                                        | Dirty replacement prompts; beforeunload used when available; failure keeps dirty state; UI never claims disk save completion.                                  |
| R16 | Optional local recovery.                                                                                                    | Off by default; opted-in committed states recover after reload; denied quota is nonfatal; user can download/delete copies.                                     |
| R17 | Fully local score processing and safe file handling.                                                                        | Malicious corpus cannot run scripts/network requests or bypass decompression/XML/resource limits; no content telemetry.                                        |
| R18 | Keyboard and responsive accessible controls.                                                                                | Core flow can be completed using keyboard and DOM event list at desktop/tablet widths; no keyboard trap or stale selection.                                    |

## Scope boundaries

Initial editable subset: standard pitched staves, ordinary chords/rests, supported standard transposition, simple complete measures and certified multi-voice arrangements. Complex notation is a preservation/preview requirement, not implicitly a command implementation. Policies for ties, tuplets, repeats, spanners, percussion/tab, linked parts, rich text, pickups and local meters are explicit in [EDITING](features/EDITING.md). Enable more only after source-level review and regression fixtures. The owner confirmed this policy in Q2.

Recognize existing styling, instrument/staff configuration, signatures and annotations; preserve rather than expose a full editing UI. User-described “etc.” is not authorization to implement every MuseScore object. Subsequent phases may add ties/tuplets, safer linked-part structural operations, broader versions, richer lyrics/style controls and note dragging, after defined requirements. MuseScore 3.x is a confirmed later-phase goal, with its own compatibility/writer study before implementation. No initial MusicXML/MIDI/PDF import/export, audio, collaborative editing, cloud persistence, publishing, plugin execution, account or score creation wizard.

## Compatibility and fidelity

### R19 — URL-based opening (user-authorized addition)

Automatically open an HTTP(S) `.mscz`/`.mscx` supplied by an encoded `url` query parameter after engine readiness. Apply the normal input limits and native admission, show fetch errors and allow cancellation/retry. A `file://` reference explains browser filesystem restrictions and offers the picker instead of pretending to read the path automatically. [URL_OPEN](features/URL_OPEN.md) owns the exact contract and U03 acceptance tests. This explicitly extends the earlier local-files-only scope and N06's prohibition on external score requests: only the requested credential-free score download is added; scripts, engine assets and fonts remain self-hosted, and score uploads remain forbidden.

### R20 — Score gestures and MuseScore-style shortcuts

Ctrl/Cmd wheel over the score changes score zoom without website zoom and retains the pointer anchor. Vertical note drag snaps using native clef/accidental/transposition and is one undo transaction. Up/Down are chromatic; Ctrl/Cmd+Up/Down are octaves; note selection survives edits. Duration keys 1–8 and period invoke native rest-aware rewriting. Shift+V/S/N/O toggle accent/staccato/tenuto/marcato; S adds a native slur to the following ordinary chord, with Inspector removal. Eb/E♭ expose root E / Flat. Text inputs retain normal typing behavior. This user-authorized extension adds the four articulations and basic slurs to the original minimal notation scope; [INTERACTIONS](features/INTERACTIONS.md) owns exact safeguards and U04 acceptance tests.

Input scope follows confirmed Q1 and explicit E01 certification. Reject older/newer unsupported schemas with source/required version explanation. Do not change declared source version to fool an engine. Writer target schema is explicit and may be newer than source; upgrades require a download warning. No backward compatibility promise without a tested writer.

Preservation means semantic native objects/styles and certified resource payloads survive outside the intended edit. After editing, XML formatting/ZIP compression/generated caches may change. Pixel-identical desktop layout and arbitrary third-party fonts are not promised. If an imported construct cannot be preserved safely by the pinned engine, allow only original-byte download or reject, as specified in [NATIVE_FILES](features/NATIVE_FILES.md).

### R21 — Open scores in the viewer

Local and linked scores start in the viewer. Show the rendered score, filename, Open button, pencil and page navigation when needed. The pencil is keyboard accessible and opens the full editor without reloading the score, changing pages or losing zoom. Defer reading the first measure for the Inspector until the pencil is used. Score selection, mutation shortcuts and recovery settings are reserved for the editor, with recovery copies still available to restore from the landing screen. Restoring a recovery copy resumes an editing session. A successfully opened replacement score starts in the viewer, while a failed replacement preserves the current score and mode.

### R22 — Transpose in the viewer

The viewer offers Original key and the 15 standard concert signatures, labeled with their major and relative minor keys. Transposition keeps the original mode and shifts notes, chord symbols including slash basses, and later key changes by the same native interval. Preserve enharmonic spelling for the chosen signature. Each selection starts from the original score and keeps the viewed page when available. If the transform fails, keep the last rendered score and selected key. The pencil carries a successful preview into the editor with native Undo.

## Nonfunctional requirements

| ID  | Constraint                                                                                             | Verification                                                              |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| N01 | Static HTTPS hosting; no score runtime server                                                          | Production network audit and offline-network test after assets loaded     |
| N02 | Heavy native work in worker, bounded caches/history/input                                              | Engine performance/limit tests; targets in ENGINE                         |
| N03 | Current stable Chrome/Edge, Firefox and Safari desktop at release; test actual versions                | Browser matrix recorded per release; no inferred WASM-only compatibility  |
| N04 | Main UI responds during open/render/export                                                             | Progress/cancel and worker timeout E2E; no main-thread native calls       |
| N05 | Deterministic exact rhythm and revision-controlled transactions                                        | Native semantic/property tests; API stale request tests                   |
| N06 | Self-host scripts/WASM/fonts; external scores only through explicit R19 URL downloads; restrictive CSP | Production build header/resource inspection and URL request privacy tests |
| N07 | Maintainable typed boundaries and documented engine provenance                                         | Typecheck, tests, pinned build manifests and architecture review          |

Hard input limits, memory/performance targets and timeouts have single owning specifications in NATIVE_FILES, ENGINE and API respectively; do not duplicate conflicting constants here. Browser storage is best effort. Installed PWA/offline startup is deferred; once application assets are loaded, ordinary editing/export must not need network.

## Release definition

All mandatory tasks and R01–R18/N01–N07 evidence must pass on the certified corpus/browser matrix. No application implementation is complete merely because an SVG appears. Document exact file versions, protected constructs and measured limits in Help/README. An E01/E03 failure is a product feasibility blocker, not an excuse to drop required edits.
