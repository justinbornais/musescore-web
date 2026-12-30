# Browser engine implementation specification

**Current status, 2026-12-30:** the native browser engine and editor are implemented and qualified for the documented minimal scope. Read [RELEASE_REPORT](../../RELEASE_REPORT.md) first. The design packet below preserves its original planning checkpoint and acceptance criteria.

Date: 2026-12-29. Status: detailed implementation design. A pinned local native build and Node score-render/export smoke now pass; browser runtime and editing remain uncertified. These specifications expand E01/E02/F01/E03/C01/F02 in [IMPLEMENTATION](../../IMPLEMENTATION.md). The screenshot shows the current disabled entry screen; the target here is loading and editing existing native scores. Creating a blank score remains outside the approved initial scope.

## Reading map

Start the next implementation session at [FINISHING_PLAN](FINISHING_PLAN.md). Its [runtime port](RUNTIME_PORT.md), [native implementation](NATIVE_IMPLEMENTATION.md) and [editor implementation](EDITOR_IMPLEMENTATION.md) packets give current file-level tasks and tests without duplicating the normative ABI/musical algorithms below.

For the current completion inventory and publication path, start at [RELEASE_COMPLETION](../../RELEASE_COMPLETION.md). For the exact missing native/worker API and result composition, use [API_COMPLETION](API_COMPLETION.md), then the task-specific algorithms linked here.

| Implementing                                             | Read                              |
| -------------------------------------------------------- | --------------------------------- |
| Acquire/build/package WASM                               | [BUILD](BUILD.md)                 |
| Install/activate the native Windows toolchain            | [WINDOWS_SETUP](WINDOWS_SETUP.md) |
| Native ownership, bindings, RPC, validation              | [BRIDGE](BRIDGE.md)               |
| Score traversal, exact timing, commands, restrictions    | [COMMANDS](COMMANDS.md)           |
| Native load/render/export, page selection, UI activation | [INTEGRATION](INTEGRATION.md)     |
| Ordered small tasks and evidence gates                   | [TASKS](TASKS.md)                 |

Existing contracts remain authoritative: [API](../../API.md), [DATABASE](../../DATABASE.md), [EDITING](../EDITING.md), [NATIVE_FILES](../NATIVE_FILES.md), [UI](../../UI.md), [TESTING](../../TESTING.md). This packet refines how to implement those contracts; it does not silently broaden the initial editable subset. In a conflict fix the documents before coding the affected path.

## Evidence versus requirements

**Observed** means read from candidate SHA `4ced072818bb74f4b3d4e5a8bc28df88d1d67172` in `partitioncloud/webmscore`. **Required** means new project functionality to implement. **Proof obligation** means a source behavior not yet established by running tests. A method named here as a candidate native primitive is not a claim that calling it alone satisfies the product behavior.

Source references always mean [this immutable upstream tree](https://github.com/partitioncloud/webmscore/tree/4ced072818bb74f4b3d4e5a8bc28df88d1d67172). Do not use line numbers from a newer branch. Record changed symbols and requalify on any source upgrade. Project proposed `mw_*` exports do not exist upstream yet.

## Completion levels

1. Reproducible build: matching source, toolchain, fonts, WASM and loader assets.
2. Read proof: worker loads certified files, returns real DTOs, renders pages, closes without leaks.
3. Edit proof: each required command has correct native transaction, rejection, undo/redo and exported-reopen evidence.
4. Preservation proof: native content, linked parts, styles and opaque resources meet the admitted-file contract.
5. Product integration: real local open/edit/download UI and crash/recovery behavior, followed by browser/desktop release qualification.

Only levels 1–4 passing E03 authorize dependent production editor work. An isolated proof harness is permitted before E03; a production UI advertising working editing is not. Current public landing screen remains honest until the appropriate level passes. Baseline tooling can be improved independently.

## Proof obligations that cannot be replaced by written instructions

- Successful host/target Qt and Emscripten combination, complete build flags and required data artifacts.
- Which initialization and score-edit primitives run correctly without desktop notation scene services.
- Correct transactional spelling/TPC, rhythm rewrite, annotation ownership and link propagation.
- Whether writer operations change live metadata or lose content, and peak memory for candidate/export validation.
- History accounting/eviction and usable notehead hit bounds.

Resolve these in the first native tasks with source tracing and executable evidence. If a primitive fails, keep the task blocked and present a narrow patch proposal with tests. Do not invent an API signature, use raw XML patches, discard parts, or mark completion from this document alone.
