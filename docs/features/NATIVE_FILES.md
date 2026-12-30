# Native files, preservation and export

Owns container safety and round-trip policy. See [REQUIREMENTS](../REQUIREMENTS.md) for version scope, [ENGINE](ENGINE.md) for engine gate, [TESTING](../TESTING.md) for fixtures.

## Admission pipeline

Use one local File at a time from picker/drop. Ignore browser MIME as an authority; accept case-insensitive `.mscx` or `.mscz` after inspecting content. No remote URL imports or music downloads. Reject multiple dropped files with an instruction to choose one. File picker cancellation is a no-op.

```text
check file byte limit -> inspect extension/signature
MSCZ: enumerate central directory without expanding all entries
  -> validate paths/duplicates/methods/sizes -> resolve declared root
  -> bounded streaming extraction with actual byte counters and CRC checks
MSCX: bounded decoding -> secure XML parse
inspect schema, resources and unsupported features
  -> load candidate engine -> semantic/compatibility checks -> layout first page
  -> commit new session only when candidate is ready
```

No assumptions such as “first archive MSCX” or “first rootfile is the master.” Source inspection and the local sample show that MuseScore 4.70 `META-INF/container.xml` lists styles, excerpts, previews and JSON resources in addition to the main MSCX; the first listed rootfile can be a style file. The pinned `MscReader::mainFileName/readScoreFile` starts with an explicitly configured name or container basename plus `.mscx` (default `score.mscx`), then falls back to a top-level MSCX. Excerpt scores are read separately from `Excerpts/`. Admission must identify one top-level master MSCX, validate declared resources independently, and supply an explicit verified main name to the adapter where necessary. Reject multiple top-level candidates as AMBIGUOUS_ROOT instead of copying the upstream first-match fallback. Do not classify excerpt MSCX files as competing master roots. Missing referenced resources/path collisions still fail. Missing container manifest is accepted only for a certified native legacy case. See [TROUBLESHOOTING](../TROUBLESHOOTING.md) for the source map and actual sample structure. This is an inspected 4.70 rule, not blanket certification of every 4.x package variant.

## Hard initial limits

| Resource                              | Limit                                   |
| ------------------------------------- | --------------------------------------- |
| Uploaded file bytes                   | 20 MiB                                  |
| Total expanded archive bytes          | 100 MiB                                 |
| Entries                               | 1,000                                   |
| Root XML / any other individual entry | 20 MiB / 25 MiB                         |
| Entry expansion ratio                 | 200:1 for entries expanding above 1 MiB |
| XML depth / nodes                     | 128 / 500,000                           |
| Score staves / measures               | 32 / 2,000                              |
| Filename / archive path length        | 240 / 512 Unicode scalars               |

Enforce actual streaming counters, not just claimed ZIP metadata. Reject encrypted archives, nested archives as active payloads, unsupported compression, invalid CRC, absolute/drive/UNC paths, `..`, NUL, backslash traversal and normalized duplicate names. Do not extract to host filesystem. No plugin execution. Reject XML DOCTYPE/entity declarations; disable external resolution/XInclude/network and enforce depth/node limits with a bounded scanner/parser before native loading. Regex alone is not an XML parser. Select a maintained ZIP implementation with streaming cancellation and validated metadata in F01; initial candidate fflate requires a capability check before selection.

Read plain MSCX as UTF-8 (optional BOM). If declaration requests another encoding, reject with explanation rather than decode incorrectly. Do not feed score markup into HTML. Bound image dimensions to 16 megapixels each and decoded pixel budget 64 MiB total; reject oversized active rendering while preserving original bytes where safe. These constants live in one future `limits.ts` module; UI, worker and tests use the same values.

## Fidelity classes

1. **Certified editable:** admitted schema and tested feature combinations; commands enabled according to capabilities. A no-op export is the original bytes when same format is requested. An edited export uses the pinned writer and has the tested preservation guarantee below.
2. **Restricted native preview:** native reader can safely render, but one or more command families are blocked. Only certified safe edits may be enabled. If preservation is unproven for any content, all mutations and reserialization are disabled; offer original-byte download only, labeled clearly.
3. **Rejected:** invalid/unsafe container, unknown newer schema, impossible resource resolution or native load failure. Keep prior document open; show actionable error.

Unknown schema is never force-opened in “ignore version” mode. The compatibility report includes source schema, writer schema, engine build, warnings, allowed commands and reasons. Actual certified minor versions are populated by E01 test evidence; “MuseScore 4.x target” is not blanket forward compatibility.

## Preservation contract

Preserve semantic notes, voices, staff/instrument mapping, annotations, styles and relationships outside the intended edit. Preserve unrelated package resource payloads byte-for-byte when certified safe. XML whitespace, attribute order, ZIP order/compression and generated thumbnail bytes need not match after editing. Writer may normalize supported native fields only when this is documented and tested. Do not claim byte preservation for XML unknown to the reader.

Keep an immutable source package manifest and raw resource bytes. Native writer owns all root/part XML, container declarations and format-owned style/configuration entries. Do not blindly merge stale source XML back over the writer. E01 establishes a role table per schema: writer-owned, opaque passthrough, generated cache, forbidden. Unknown package roles block edited export until classified. Merge only certified opaque entries; any path collision with unexpected changed content fails export. Generated previews must be regenerated or removed only where native reader permits absence; never display a stale thumbnail as the edited score. Linked part files require native updates or structural editing is blocked.

Loaded explicit styles remain authoritative. Font fallback may affect browser layout, but must not rewrite score style to Leland. Pixel equivalence to desktop MuseScore is not promised; semantic/style preservation and readable notation are mandatory.

## Output behavior

Default edited export is `.mscz`; offer `.mscx` only for scores with no external-resource dependency. Standalone MSCX conversion of resource-bearing scores is blocked with “Use MSCZ to keep embedded resources.” Preserve source major version only if the pinned writer actually supports it. No fabricated backward writer. Show writer schema upgrade warning before offering a converted or upgraded download.

Freeze revision -> serialize native document -> package role-checked resources -> validate root and invariants -> reopen candidate output in a separate validation engine when memory allows -> offer Blob download. If duplicate engine memory would breach limits, validation may reopen in a temporary worker after checkpointing current state; E01 must prove failure recovery before using that approach. Failure keeps the live dirty document unchanged. Download does not clear native history. Export cannot include a partially applied command.

Use sanitized `<original-basename>-edited.mscz` or `.mscx`, stripping path separators/control characters and Windows reserved-name hazards. MIME is `application/octet-stream` for native downloads. Use Blob URLs and revoke after safe handoff; Ctrl/Cmd+S invokes download through a user action. Never overwrite the original automatically. Browser Save File System Access API and direct disk write are deferred.
