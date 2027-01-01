# Editor UI

Local and linked scores open in the viewer. The header shows the filename and a pencil labeled “Edit score.” Single-page scores need no navigation bar. On longer scores, Previous page and Next page change the sheet while the editing controls stay hidden. The pencil opens the editing toolbar, measure events and Inspector for the current native session and moves keyboard focus to Events. Zoom and the displayed page carry over. Recovery restore enters the editor so the recovered work can be saved.

U04 score controls and their exact shortcuts are in [INTERACTIONS](features/INTERACTIONS.md) and the README shortcut table. Wheel zoom is confined to the score scroll area and stays anchored at the pointer. Pitch dragging previews locally and commits only on release; Escape/pointer cancellation or changed geometry cancels it. Native selection survives commands for repeated arrow/duration input. Browser text controls are excluded from notation shortcuts. The Inspector exposes articulations/slur add/remove and parsed flat chord roots.

URL startup: an encoded `url` query parameter shows a linked-score progress/cancel/retry notice and opens through the normal native flow after readiness. File URLs show the expected basename and a local picker, with an explanation that filesystem access requires user selection. Errors preserve ordinary file opening. See [URL_OPEN](features/URL_OPEN.md).

**Implementation update, 2026-12-30:** the native editor is enabled after successful engine initialization. It renders one page at a time with previous/next and zoom to bound memory; native hit testing switches the selected measure, with an event list and Inspector. Draft changes require Apply and are guarded when changing selection. See [RELEASE_REPORT](RELEASE_REPORT.md) for implemented controls and tested scope. Disabled-landing statements below describe the former shell.

Minimal desktop notation editor, visually familiar to MuseScore without copying branding/assets. [REQUIREMENTS](REQUIREMENTS.md) owns behavior; [EDITING](features/EDITING.md) owns musical rules. Current implementation is a disabled landing screen. Follow [engine/UI integration](features/engine/INTEGRATION.md) before activating file loading or editing controls.

The [release completion guide](RELEASE_COMPLETION.md) defines the precise boot/open/enablement contract and RC09–RC12 remaining UI/release tasks. The disabled attribute is a placeholder; enablement requires a working initialized runtime, actual open lifecycle and editor, and the documented native/release sign-off.

## Layout

```text
┌ File: Open / Download ▾     Undo Redo    filename •     Help ┐
├ Duration [whole..64th] [dot]    Zoom [Fit width ▾]            ┤
│                         │ Selected note / rest / text       │
│     white score page    │ Pitch [step][alter][octave]        │
│     on neutral canvas  │ Duration [value][dots]             │
│                         │ Chord symbol [text] [Apply]        │
│     next page           │ Lyrics [verse][text][syllabic]     │
│                         │ Measures [insert][delete range]    │
├ Page 1/4  Measure 12  Staff Piano RH Voice 1   Local only   ┤
└─────────────────────────────────────────────────────────────┘
```

Header 48px, toolbar min 44px, status min 28px, inspector 288px. Canvas takes remaining viewport with independent vertical/horizontal scrolling. Header remains visible. White paper, neutral gray canvas, near-black text, blue selection/focus; warnings use amber icon/text, errors red with explanation. Use CSS custom properties for spacing (4/8/12/16/24), colors, borders and typography. UI uses system sans-serif; music glyphs are native Leland rendering. No full ribbon, palettes library or marketing dashboard.

Empty state centers drop zone with “Open MuseScore file”, `.mscz or .mscx`, “Files stay in this browser”, size guidance and documentation/help link. Picker is a real labeled file input/button. Drag overlay appears for file drags only; prevent browser navigation on drop inside the application. Multiple-file drop shows a concise error. Current score remains visible while a replacement is being validated.

## State behavior

| State                   | UI                                                                                     |
| ----------------------- | -------------------------------------------------------------------------------------- |
| idle                    | Open available; score commands absent/disabled                                         |
| initializing/opening    | Progress text and Cancel; no fabricated percent; existing document retained            |
| ready                   | Page interaction and capability-enabled inspector                                      |
| updating                | Dim stale overlay and “Updating score”; no interaction with stale geometry             |
| exporting               | “Preparing download”; preserve selection; serialize commands                           |
| error on candidate file | Inline error; old score stays ready                                                    |
| crashed                 | Banner with reopen original / restore checkpoint; never show stale content as editable |

Filename/title and “Changes since last download” reflect contentToken. After export say “Download offered”; do not promise a disk save. A failed export keeps dirty indication. Install beforeunload protection only when content differs from last offered export; browsers may display generic text. Before replacing a dirty document, modal offers Download / Discard / Cancel. Download offers bytes then returns to confirmation; user explicitly chooses to continue because disk save completion is unknown. File picker cancellation preserves state.

Compatibility banner shows source/writer schema and restrictions with expandable reasons. Disabled controls have a nearby readable reason, not color alone or hover-only tooltip. Restricted preview says “Preview only; download original” when serialization is unsafe. Upgraded-schema download requires a confirmation explaining the target version.

## Selection and inspector

Click a notehead/rest/text selects it and highlights overlay without mutating. Clicking blank canvas clears selection. Overlapping candidates can be cycled through an accessible chooser. Horizontal keyboard navigation steps events in current voice; inspector voice/staff selectors allow deliberate changes. Measure range controls select first/last by native measure IDs and display numbers. Do not implement freehand pitch dragging in initial release: use pitch controls and keyboard so musical intent is explicit.

Inspector shows fields for selected kind; use read-only labels for unsupported content. Pitch/duration changes require Apply or explicit toolbar/shortcut command. Text fields maintain local drafts, commit on Apply/Enter, Escape cancels; changing selection with a draft prompts Apply/Discard/Cancel. Do not commit partially typed chord names on every keypress. Error stays adjacent to the field and preserves draft for correction. Restore focus to originating control after command/dialog; announce success/rejection through polite live region.

## Keyboard

| Shortcut (score surface focused) | Action                                                   |
| -------------------------------- | -------------------------------------------------------- |
| Ctrl/Cmd+O                       | Open picker                                              |
| Ctrl/Cmd+S                       | Download MSCZ; preview-only mode offers original bytes   |
| Ctrl/Cmd+Z / Ctrl/Cmd+Shift+Z    | Undo / redo                                              |
| Left / Right                     | Previous / next event in active voice                    |
| Up / Down                        | Selected note up/down semitone                           |
| Shift+Up / Shift+Down            | Selected note up/down octave                             |
| Delete / Backspace               | Remove selected tone; ordinary rest selection is a no-op |
| Enter                            | Focus selected annotation editor or inspector            |
| Escape                           | Cancel draft/dialog, otherwise clear selection           |

Musical shortcuts never intercept typing, browser shortcuts outside application scope or IME composition. Text fields retain native text undo until focus leaves; toolbar Undo always targets score history after pending draft is resolved. No cryptic numeric duration shortcuts in first release. All shortcut actions have visible buttons. Modal focus trap and Escape behavior follow accessible dialog patterns.

## Accessibility and responsiveness

Target WCAG 2.2 AA for controls: keyboard operation, visible focus, adequate contrast, accessible labels, status announcements and minimum 44px interactive controls where practical. SVG image has page description; provide a synchronized DOM event list for selected measure containing staff/voice, onset, note names/rest duration, chord text and lyric text. Users can select/edit via that list and inspector without interpreting the page pixels. Do not claim complete accessible notation transcription merely by adding image alt text.

> =1024px: full inspector. 768–1023px: collapsible right drawer; canvas resizes on toggle. <768px: header wraps, horizontal toolbar scrolls, inspector is bottom sheet; score may pan/zoom horizontally, UI controls never force page-wide overflow. Phone editing is best effort initially, tablet/desktop are primary. Respect browser zoom and reduced motion. Pinch zoom must not corrupt engine coordinates; recalculate page transform from actual rendered bounds.

## Recovery, privacy and help

Recovery setting explicitly opt-in; show last successful checkpoint time or actionable storage error. Startup recovery panel has Restore / Download recovery / Delete. Help contains format support, restrictions, shortcuts, local processing statement, license/notices and matching engine source link. No login, sharing buttons, ads, analytics or score-content telemetry.
