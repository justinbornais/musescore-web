# Testing and validation

U04 regression: `tests/interactions.test.ts` checks shortcut/root/drag helpers and command validation; `e2e/interactions.spec.ts` exercises native wheel/pointer/key flows, one-step undo, rest-aware durations 1–8, articulation toggles, slurs and Eb root controls with export validation. The native worker harness now qualifies 22 edit cases including all 13 command families, new notation, breve/bar extension, undo/redo and semantic export/reopen. Optional private-score tests additionally exercise native notation and desktop export, checking linked-part signatures when present.

URL regression: `tests/score-url.test.ts` covers parsing, request privacy, streamed limits, HTTP/network failures, timeout and abort. `e2e/url-open.spec.ts` serves only authored MSCZ material from a test-owned cross-origin HTTP server; it covers automatic native edit/download, CORS and redirect behavior, retries, cancellation/late responses, local-picker fallback and normal admission failures. No external repertoire or private score URL is used. Production CSP remains enabled during these tests.

**Executable qualification:** run `npm run check`, `npm run build` and `npm run test:browser`. The production browser suite covers Chromium, Firefox, WebKit and installed Edge on Windows; deployment CI runs the first three. Native command/history qualification and the optional private-score/desktop test are documented in [RELEASE_REPORT](RELEASE_REPORT.md). The EF corpus below remains the broader compatibility target; do not treat every unconstructed variant as already certified.

No real-browser editor/native-engine tests have run. The repository has a tested jsdom landing shell, contract/state/helper tests, native process diagnostics, a Qt XML/SVG WASM compiler smoke and a real native WASM Node load/render/export/reopen diagnostic. Future validation must prove native editing correctness and preservation. Every implementation task specifies focused checks; this file owns the shared test strategy. [RELEASE_COMPLETION](RELEASE_COMPLETION.md) defines the remaining release evidence and exact-dist/actual-origin smoke; [API_COMPLETION](features/engine/API_COMPLETION.md) defines missing method/command validation and race coverage. The [finishing plan](features/engine/FINISHING_PLAN.md) retains task-specific test algorithms.

Current tooling evidence: `npm run check` passes TypeScript, lint, formatting and 13 jsdom/contract/state/helper tests; `npm run build` emits the landing shell. `engine/build/verify-windows.ps1` builds/runs the Qt XML/SVG WASM smoke and checks host tools/offscreen installation; `configure-windows.ps1` configures the native candidate but does not compile it. `npm run diagnose:score -- "path to MuseScore4.exe" "path to score.mscz"` performs a temporary desktop MSCX export and source checksum comparison. It passes for the supplied local score. None of these is browser/native editing coverage or edited native round-trip certification. Keep the private score outside repository fixtures/CI.

Additional evidence recorded at `24dc51a`: `npm run engine:build` compiles the full pinned target; `npm run engine:score-smoke -- "local score path"` loads the real supplied MSCZ, renders a one-page SVG, exports native MSCZ and reopens it in the same engine. It verifies the on-disk source hash remains unchanged and frees returned buffers. Its Node global alias and trusted-input response reader do not qualify production workers, hostile file admission, semantic fidelity, desktop reopen of edited files or any edit command. The new documentation update does not rerun or extend those prior implementation results.

## Layers

| Layer                | Tool / scope                                       | Must establish                                                                                                 |
| -------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Unit                 | Vitest                                             | Envelope/command validation, rational arithmetic, limits, filename handling, reducer transitions, dirty tokens |
| UI                   | React Testing Library with engine mock             | Focus, drafts, disabled reasons, error/recovery states; no claim of native correctness                         |
| Native               | Pinned engine's C++ test harness plus bridge tests | Real commands, undo/rollback, spelling, voice timing, references, geometry                                     |
| Integration          | Real WASM in browser worker                        | Import -> projection -> mutation -> serialize -> reopen and package resource comparisons                       |
| E2E                  | Playwright Chromium/Firefox/WebKit                 | Open/drop/select/edit/undo/download/reopen, race/timeout behavior, accessible controls                         |
| Desktop oracle       | Certified MuseScore Studio version(s)              | Export opens without editor-induced repair, expected edit and preserved native objects/styles/parts            |
| Performance/security | Browser profiling and adversarial fixtures         | Bounded time/memory, no active content/network, graceful failures                                              |

Keep mocked UI tests fast. Real engine tests are a separate job because WASM initialization and native compilation are expensive. An existing cached artifact may be used only with matching recorded source/build hashes.

## Fixture matrix

Each fixture has provenance, permission/license, authoring desktop version, native schema, expected editable capabilities, semantic inventory and expected outcome. Use user-provided files or original basic exercises. Keep fixtures tiny and purpose-specific; no external protected repertoire. Include both MSCX and packaged MSCZ versions for certified schemas.

Required positive cases: single staff; piano grand staff; polyphony; ordinary chords/rests and dotted values; simple/compound meter; standard transposing instrument; explicit enharmonic spelling; Unicode lyrics/multiple verses; parsed/literal harmonies; styled text/page settings; embedded raster resource; packaged linked parts as protected unless certified. Required protected cases: ties/slurs/spanners; tuplets; grace/cross-staff; tablature/percussion; microtones; repeats/voltas/jumps; pickups/irregular/local meter; rich-text lyrics/harmony and melismas; multi-measure rests. Verify detection and preservation even where edits are intentionally disabled.

Required negative cases: wrong extension/content pairing; truncated ZIP/XML; corrupt CRC; duplicate/path traversal entries; encrypted ZIP; expansion bomb metadata and actual expansion mismatch; oversized images; XML entity/DOCTYPE/depth/node attacks; multiple/missing root; missing resource; unknown schema; active SVG references. Generate these synthetically without ingesting external score material.

## Semantic oracle

Native reserialization compared with itself can hide a shared reader/writer bug. Use an independent normalized inventory of source fields for the certified subset and desktop reopen inspection. Inventory: staff/part identities and counts, measure order/actual duration, exact event offsets/voice/durations, written and sounding pitch/TPC, harmony/lyric anchors and content, styles, relations/parts and opaque resource payload checksums. Never compare only rendered pixels or output XML strings.

```text
before = inspect(source)
edited = run(command, source)
after = inspect(reopen(export(edited)))
assert intended delta matches command
assert all fields outside permitted delta unchanged
undo -> assert inspect == before
redo -> assert inspect == after
```

For structural edits permitted delta includes downstream tick/measure numbering and native anchor relocation, with preserved relation meaning. Define expected deltas per fixture, not “ignore all IDs/ticks” globally. Native XML whitespace/ZIP order/generated cache differences are ignored according to NATIVE_FILES; resource payload comparisons are byte-based. No-op same-format download must equal input bytes. Export/import/export reaches a stable semantic inventory, even if writer normalizes XML.

## Musical regression requirements

Pitch: boundary MIDI, accidental spelling, key context, transposition, duplicate tone, protected tie/microtone and rejected command unchanged. Duration: all denominators/dots; exact measure edge; shorten/fill; lengthen/split safe rests; sounding-note collision; annotated-rest protection; implicit voice gaps; pickup/tuplet restrictions. Lyrics/harmony: Unicode, verse collision, empty removes, invalid parsing, rich text preserved, keyboard advancement and IME. Measures: insert at start/middle/end in multiple staves, state inheritance, remove range, final-measure protection and unsafe-boundary rejection.

All command tests include success, no-op, invalid/stale ID, stale revision, failure rollback and undo/redo. Use generative property tests only if they add independent invariant coverage; avoid a new dependency just to mirror implementation. At minimum run deterministic combinations of safe command sequences including undo branch creation.

## Lifecycle and UI regressions

Double Open; replace dirty score; cancel picker/open; out-of-order responses; old-session responses; changing selection during relayout; export while command pending; duplicate request IDs; native crash/timeout; failed resource packaging; font failure; quota denial; restore stale/unsupported recovery; multiple tabs; URL/cache disposal after repeated open/close. Verify draft text is not lost on error and text undo does not invoke score undo.

Automated browser download tests inspect actual downloaded bytes and reopen them. Browser rendering mocks never satisfy this requirement. Playwright WebKit is useful coverage but final Safari desktop smoke test remains required. Keyboard-only core flow and screen reader spot check must cover event list, inspector, modal focus, errors and live announcements. Test 1440px, 1024px, 768px and 390px widths plus 200% browser zoom.

## Security, performance and release

Audit network during open/edit/export/recovery: score-bearing requests must be zero. Test that image/SVG/XML external URLs cannot cause fetches. Enforce limits on real expanded bytes; adversarial tests must terminate rather than freeze CI. Verify production CSP, WASM MIME, source/notices link, no runtime CDN and no content logs.

Use ENGINE's reference workload and record measured cold/warm times, edit p95, selection p95, page-cache memory, repeated open/close trend and peak process footprint. Test production build, not Vite development timings. Hard-limit scores must fail gracefully even if not interactive. Do not mark performance passed on estimates.

Existing `npm run check` runs typecheck/lint/format and shell/contract/state/helper tests; `npm run build` validates shell bundling. Future `npm run test:engine` and `npm run test:e2e` must run real integration/browser suites and do not exist yet. APP03/APP09 specify their implementation and CI integration. CI on PR must eventually include fast checks/build, real worker smoke tests and adversarial limits. Full certified corpus, browser/desktop oracle and benchmarks are release gates and required after engine/font/serialization changes. Upload only safe authored fixture artifacts.

## Engine proof fixture catalogue

Create these as tiny authored basic exercises or synthetic malformed containers, with provenance and an independently specified inventory JSON. Never use downloaded repertoire. Each positive fixture needs native MSCX plus packaged MSCZ where appropriate. Reuse a fixture only if the expected command delta stays explicit.

| Fixture ID | Construction / focus                                                                    | Required expected result                                                                   |
| ---------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| EF01       | One ordinary pitched staff, complete simple measures, isolated notes and explicit rests | Exact offsets/pitches; each pitch edit leaves timing unchanged                             |
| EF02       | One multi-tone chord with visible accidentals                                           | Select each notehead; add/remove one tone; final removal becomes equal-duration rest       |
| EF03       | Piano 2 staves, multiple voices and simultaneous events                                 | Correct master/staff/voice counts; edits never target adjacent staff/voice                 |
| EF04       | Standard transposing instrument with explicit enharmonic spelling                       | Written, sounding and both native tonal spellings agree before/after/undo                  |
| EF05       | Explicit adjacent rests with beat boundaries in simple and compound meter               | Shorten fills; lengthen consumes/splits exact rest span; other sounding onsets fixed       |
| EF06       | Sounding event or annotation in proposed extension interval                             | RHYTHM_CONFLICT/UNSAFE_EDIT, identical inventory/revision/history                          |
| EF07       | Pickup/short final measure and full-measure rest                                        | Accurate actual length projection; unsafe duration/structural commands blocked             |
| EF08       | Tuplet, tie, grace, microtone, cross-staff cases, separately identifiable               | Correct protected capabilities; content preserved, no flattening                           |
| EF09       | Parsed harmony, literal fallback candidate, two existing same-anchor symbols            | Explicit record selection; semantics persist; ambiguity never changes arbitrary symbol     |
| EF10       | Verses 1 and 8, Unicode syllables, separate rich text/melisma case                      | Exact native verse mapping and text; protected spans unchanged                             |
| EF11       | Simple multi-staff sequence with safe insert/delete boundaries                          | Shared measure order, inherited state and complete one-step undo                           |
| EF12       | Repeats/voltas/spanners/frame/local-signature boundary cases                            | Correct intersecting dependency rejection with no dangling relations                       |
| EF13       | Linked custom excerpt and distinct part layout/style                                    | Per-family propagation certified independently; no stale or regenerated custom part        |
| EF14       | Nondefault native style plus allowed embedded raster and known settings resources       | Unrelated style semantics and classified opaque bytes survive native edited export         |
| EF15       | Multiple container rootfiles including style first and excerpt XML                      | Exactly one master selected; missing/ambiguous true master rejected                        |
| EF16       | Malformed ZIP/CRC/path/XML/expansion/image/SVG and unknown schema variants              | Deterministic typed failures before unsafe native/render action; bounded resources         |
| EF17       | Same admitted document repeatedly opened/closed/edited/exported                         | No unbounded memory growth, leaked URLs, stale handles or duplicate replay                 |
| EF18       | User's private local CBW file (never committed/uploaded)                                | 17 master measures / 2 staves; preserve linked excerpt; honest protected-operation results |

For every mutating fixture record four snapshots: before, committed, undone and redone. Add rejected command snapshot equal to before. Export and desktop reopen each committed output and compare against the independent delta; don't generate expected data using the same adapter function being tested. Store output artifacts only for safe authored fixtures. Tests for native failure/export purity inspect the still-live graph/history too, not just exported bytes.

Qualification report must include engine/build/patch/schema/font IDs, fixture revision/provenance, browser/desktop versions, machine, commands/run dates, measured timings/memory, exact pass/fail/protected results and evidence paths. A missing native/browser/desktop run is NOT RUN, never PASS. Map EB01–EB14 and R01–R18/N01–N07 to evidence before enabling release claims.

Regression rule: every corrected corruption, selection identity error, unsafe admission or failed rollback receives a small reproducible fixture/test. Engine upgrades repeat full compatibility and source-license review. Release report links R01–R18/N01–N07 to test evidence and lists remaining unsupported constructs honestly.
