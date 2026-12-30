# MuseScore Web

A planned local first editor for MuseScore 4 scores, with later MuseScore 3 support. The intended editor will open `.mscz` and `.mscx` files in the browser, support focused score edits, and download native MuseScore files.

## Current status

The current site is an early React and Vite landing screen. It does not open, render, edit, or save score files. The MuseScore 4 WebAssembly engine and the native editing bridge are not built yet. The pinned engine entry in `engine/upstream.lock.json` is a candidate source reference, not a usable engine artifact.

## Development

Use Node.js 24.14.0 and npm 11.9.0:

```sh
npm ci
npm run dev
npm run check
npm run build
```

`npm run diagnose:score -- "path/to/MuseScore4" "path/to/score.mscz"` is a developer diagnostic that asks MuseScore Studio to export a temporary MSCX file and confirms that the source file remains unchanged. A passing diagnostic does not test browser editing or edited file fidelity.

## Deployment

Every push to `main` runs checks and builds a static site, then deploys it to GitHub Pages. `public/CNAME` configures the custom domain `musescore.lab.justinbornais.ca`.

## License

The project is planned under GPL-3.0-only to allow the intended MuseScore engine integration. Third-party engine and font notices will accompany their artifacts when those are added.
