# MuseScore Web

A planned local-first editor for MuseScore 4 scores, with MuseScore 3 support deferred. The intended product opens `.mscz` and `.mscx` files in the browser, supports focused score edits, and downloads native MuseScore files.

## Current status

The React and Vite site is still a landing screen; it does not open or edit scores. A pinned MuseScore 4.7.5 WebAssembly target now compiles on the prepared Windows toolchain. The generated module was smoke-tested in Node against the owner-provided score for load, one-page layout, SVG rendering, native MSCZ export, and reopening that export. This is not a browser-worker test or an editing-feasibility sign-off. The upstream wrapper exposes no pitch, rhythm, chord, lyric, measure, hit-test, or undo commands, so the editor UI remains unavailable.

Generated engine artifacts and the upstream checkout are local and ignored. They are not deployed by GitHub Pages.

## Development

Use Node.js 24.14.0 and npm 11.9.0:

```sh
npm ci
npm run dev
npm run check
npm run build
```

`npm run diagnose:score -- "path/to/MuseScore4" "path/to/score.mscz"` is a developer diagnostic that asks MuseScore Studio to export a temporary MSCX file and confirms that the source file remains unchanged. A passing diagnostic does not test browser editing or edited file fidelity.

### Native engine build on Windows

The build scripts expect the toolchain installed at `C:\DevTools\musescore-web` by the project setup instructions. Configure and build with:

```powershell
npm run engine:configure
npm run engine:build
npm run engine:score-smoke -- "C:\path\to\score.mscz"
```

The smoke test requires a locally available `.mscz` or `.mscx`; score data is read locally and is never included in the repository. Build logs and large generated engine files stay under ignored `engine/.build`.

## Deployment

Every push to `main` runs checks and builds a static site, then deploys it to GitHub Pages. `public/CNAME` configures the custom domain `musescore.lab.justinbornais.ca`. The current workflow does not compile or publish the local native engine artifacts.

## License

The project is planned under GPL-3.0-only to allow the intended MuseScore engine integration. Third-party engine and font notices must accompany any artifacts when they are packaged for deployment.
