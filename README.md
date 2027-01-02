# MuseScore Web

A browser viewer and editor for local MuseScore 4 scores, powered by the native MuseScore WebAssembly engine.

**Open MuseScore Web: [musescore.lab.justinbornais.ca](https://musescore.lab.justinbornais.ca/)**

Drop or choose an `.mscz` or `.mscx` file to read the sheet music. Select the pencil in the top right to open the editor on the same score. In the editor, select notation on the page or through the event list, apply changes in the Inspector, and download the edited native score. The editor supports pitch and duration changes, chord tones, rests, chord symbols, lyrics, measure insertion/deletion and undo/redo. Both views support page navigation and score zoom.

In the viewer, **Transpose** sets the opening concert key signature and shifts the notes, chord symbols and later key changes together. Choose the spelling you want, such as E♭ major / C minor for three flats. Choose **Original key** to restore the source view. The pencil carries the transposition into the editor as one undoable edit. Scores with microtonal notes, fretboard diagrams, custom or atonal signatures, or conflicting opening concert signatures can still be viewed in their original key.

Your score stays in the browser. Downloads are independently reopened and checked before being offered. Device recovery is optional and disabled by default; download your work to keep it. The original file remains available separately.

## Open a score from a link

Pass an encoded absolute score URL in the `url` parameter:

```text
https://musescore.lab.justinbornais.ca/?url=https%3A%2F%2Fexample.com%2Fscores%2Fexercise.mscz
```

Generate links with `new URLSearchParams({ url: sourceUrl })`, especially when the source has its own query string. HTTP(S) `.mscz` and `.mscx` links automatically download and open after the engine starts. The source server must allow CORS; HTTP sources can be blocked from the HTTPS editor. Downloads request credential omission and no referrer, time out after 30 seconds and enforce the normal 20 MiB input limit. Cancel and Retry are available. The URL specification documents an independently reproduced Windows WebKit test-port cookie exception.

`file:///C:/Scores/exercise.mscz` is also recognized, but websites cannot automatically read arbitrary files on your computer. The editor explains this restriction and offers a picker for you to select the local score. No browser security settings need changing. URLs in query parameters are visible in browser history and the page request to its host; avoid embedding secrets. See [URL opening](docs/features/URL_OPEN.md) for details.

## Score gestures and shortcuts

Use the pencil to enter the editor and select a note on the score or in the event list. Text fields keep their normal typing behavior.

| Input                                 | Action                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| Ctrl/Cmd + mouse wheel over the score | Zoom the score only, anchored at the pointer (50–200%)                                  |
| Drag a note up/down                   | Snap pitch to native staff positions; release commits one undoable edit; Escape cancels |
| Up / Down                             | Raise/lower the selected note by one semitone                                           |
| Ctrl/Cmd + Up / Down                  | Raise/lower by an octave                                                                |
| 1, 2, 3, 4, 5, 6, 7, 8                | 64th, 32nd, 16th, eighth, quarter, half, whole, breve                                   |
| Period                                | Toggle one duration dot                                                                 |
| Shift+V / Shift+S / Shift+N / Shift+O | Toggle accent / staccato / tenuto / marcato                                             |
| S                                     | Add a slur to the following ordinary chord in the same voice                            |

Duration changes use native rest filling and consumption, including safe cross-bar changes and trailing measure extension. They never overwrite another sounding note. Existing complex-notation protections still apply; tied continuations created by long durations can be undone or edited further in MuseScore Studio. The Inspector also provides articulation and slur controls. `Eb` and `E♭` are recognized as root **E, Flat** through native harmony parsing. See [interaction details](docs/features/INTERACTIONS.md).

## Supported scope

The current engine accepts MuseScore schemas **4.50 and 4.70** and writes edited scores using 4.70. Advanced notation is preserved through the native engine with conservative edit restrictions: tied/tuplet/grace/microtonal and other complex events can be protected, and structural changes are blocked around linked excerpts, spanners, repeats or irregular measures. Unknown package resources restrict edited export. Embedded score images may be omitted from the sanitized preview. MuseScore 3, playback, blank-score creation and full desktop engraving controls are outside this release.

See [release report](docs/RELEASE_REPORT.md) for exact capabilities, verification and remaining compatibility limits. This is a minimal editor, not complete MuseScore Studio parity.

## Development

Use Node.js 24.14.0 and npm 11.9.0:

```sh
npm ci
npm run check
npm run build
npm run dev
```

Build and dev automatically stage the hash-pinned engine from its GitHub Release. Ordinary app development requires no native compiler, Docker or WSL. Generated binaries stay ignored. To run the actual production browser workflows:

```sh
npx playwright install chromium firefox webkit
npm run test:browser
```

Installed Edge is included on Windows. The suite exercises all ten native edit families, export/reopen, transposition, undo/redo, recovery, selection, malformed replacement and unsafe rhythm protection. An optional local test also edits the supplied private score and opens its download in desktop MuseScore; see the release report. Private scores and generated exports are never committed.

### Native engine build on Windows

The build scripts expect the toolchain installed at `C:\DevTools\musescore-web` by the project setup instructions. Configure and build with:

```powershell
npm run engine:configure
npm run engine:build
node scripts/stage-engine.mjs --release
```

Native changes require the matching patched Qt worker kit and full qualification before publishing a new artifact lock. Exact source/toolchain/patch inputs are recorded in [engine/artifact.manifest.json](engine/artifact.manifest.json); build recipes live in `engine/build`. See [release report](docs/RELEASE_REPORT.md) and [Windows setup](docs/features/engine/WINDOWS_SETUP.md). Build checkouts and logs remain under ignored `engine/.upstream` and `engine/.build`.

## Deployment

Every push to `main` checks the code, verifies/stages the pinned native assets, builds the static site, and runs Chromium, Firefox and WebKit editor tests before deploying to GitHub Pages. `public/CNAME` configures `musescore.lab.justinbornais.ca`. Runtime engine files are served from the same origin; GitHub is never used as a score upload endpoint.

## License

GPL-3.0-only. The pinned native engine includes Leland and other upstream fonts under their respective licenses. [Third-party notices](public/THIRD_PARTY_NOTICES.txt), source revisions and build recipes accompany the published engine.
