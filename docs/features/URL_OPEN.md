# URL-based score opening

User-authorized addition, 2026-12-30. This extends the local-file-only baseline without adding a backend or uploading scores.

## Contract

Use `?url=<encoded absolute score URL>`. Generate a link with `new URLSearchParams({ url: sourceUrl })` so embedded query strings, spaces and Unicode survive one query decoding step. Exactly one nonempty `url` value is accepted, up to 8192 characters. HTTP, HTTPS and file URLs must end in `.mscz` or `.mscx` in their decoded pathname. Reject credentials in URLs, unsupported schemes, unsafe basenames and duplicate parameters before any request.

HTTP(S): wait for engine readiness, fetch the file, then pass a browser File through the existing transactional `useEditor.open` flow and worker FileGateway. Never bypass native schema/archive/resource checks. Use a credential-free CORS GET, no referrer, no HTTP cache persistence, a 30-second timeout and the shared 20 MiB input limit. Enforce actual streamed bytes even when Content-Length is missing or dishonest. Follow browser-supported HTTP(S) redirects; browser CORS/mixed-content rules still apply. Do not add a CORS proxy, authentication headers, automatic retries or a score-upload endpoint.

File: do not request or attempt to bypass browser filesystem protection. Explain that the user must choose/drop the named local score and offer the existing picker. An HTTPS site cannot automatically read an arbitrary `file:///C:/...` path. A separate local HTTP server with suitable CORS can supply a web URL if desired; no such server is installed or launched by this feature. Browser behavior is documented by [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS/Errors/CORSRequestNotHttp).

Browser qualification exception: Windows Playwright WebKit 27.2 sends loopback cookies despite native `fetch(..., { credentials: 'omit' })`, independently reproduced outside this application with both HTTP-set and automation-set cookies. This is not evidence about physical Safari. Keep a dedicated expected-failure test on that Windows test port; Chromium/Firefox/Edge and Linux WebKit CI retain the strict omission assertion. Application code always requests credential omission and cannot repair a browser's network implementation. Do not replace it with credentialed fetching or claim blanket platform privacy certification.

The parameter is consumed once per page load. An explicit Retry repeats a failed web fetch. Cancellation aborts pending transfer and/or candidate open; a canceled or late response must not replace a manually selected file. Manual opening remains available after any failure. File references never trigger a network fetch. Error messages do not echo full URLs, credentials, signed query strings or local directories. The filename may be shown as plain text.

## Implementation task U03

- **Objective:** open a linked web score automatically, with an honest local-file fallback.
- **Dependencies:** working engine initialization, FileGateway, transactional candidate open, existing picker and cancellation.
- **References:** this contract, REQUIREMENTS R01/R19, API open, NATIVE_FILES limits.
- **Components:** `src/files/ScoreUrl.ts` (parsing and bounded download), `src/app/useScoreUrl.ts` (one-shot lifecycle), `src/main.tsx` (status/cancel/retry/picker), `index.html` (HTTP(S) connect permission and no-referrer), tests and README.
- **Instructions:** isolate parsing/network logic from React; use AbortController and bounded stream reads; keep the editor's existing open logic authoritative. Update CSP only for HTTP(S) connections; scripts, workers and fonts remain self-hosted. Document that remote servers need CORS and that URL parameters are browser-history/address information rather than private storage.
- **Tests:** parsing/invalid schemes/filenames/duplicate parameters; success and exact request options; HTTP/network/CORS errors; declared and actual size limits; timeout/abort/empty responses; real browser MSCZ autoload followed by native edit/download; retry, cancellation and file picker fallback. Use only authored exercise data served by test-owned endpoints; never fetch third-party repertoire.
- **Acceptance:** an encoded CORS-enabled MSCZ web URL opens the real editor without a picker, with one automatic successful request; file URLs explain the browser limitation and open after user selection; rejected/canceled/oversized requests do not enter the native parser; ordinary local workflows and privacy tests continue to pass.
