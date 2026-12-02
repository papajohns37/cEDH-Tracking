# cEDH Match Tracker

A static, mobile-first PWA. No build tooling required.

## Files
- `index.html` — logger, local storage, sync queue, CSV export, import and charts
- `Code.gs` — Google Apps Script `doPost` append/delete receiver
- `manifest.json`, `sw.js`, `icon.svg` — installable PWA shell

## Run locally
Service workers require HTTPS or localhost. For a quick local preview, run a static server from this folder, e.g. `python -m http.server 8000`, then open `http://localhost:8000`. For real use, host on GitHub Pages, Netlify, or another HTTPS static host.

## Google Sheets setup
1. Create a Google spreadsheet. Open Extensions → Apps Script.
2. Replace the editor contents with `Code.gs` from this project and save.
3. In Apps Script, Deploy → New deployment → Select type: Web app.
4. Execute as: Me. Choose an access setting appropriate for your use. "Anyone" is simplest for a personal tracker, but means the endpoint is publicly callable; do not put sensitive data in it. If using restricted access, ensure the browser user is authorized.
5. Deploy, authorize, copy the `/exec` URL, and paste it in the app's Data & Sync tab.
6. The script creates `Match_Log` on first POST. Row 1 is the dynamic header row.

## Important sync behavior
The static browser app posts JSON using `fetch(..., {mode:'no-cors'})` to avoid Apps Script cross-origin response restrictions. The browser cannot inspect the response. A request is removed from the local retry queue once the browser dispatches it, not after the sheet confirms acceptance. Therefore verify the first append and delete manually. The Apps Script append operation is idempotent by `match_id`, which helps if requests are retried. For production-grade confirmed sync, put an authenticated same-origin proxy/API in front of Apps Script or implement an authorized Google API flow.

## PWA / Android
Serve over HTTPS. Open the hosted URL in Android Chrome → ⋮ → Install app (or Add to Home screen). The service worker caches the app shell. Third-party Chart.js/PapaParse/SheetJS libraries load from CDNs; offline logging works, but chart/import features may need a prior online load.

## Data model / extensibility
`FIELD_DEFINITIONS` in `index.html` is the canonical app/CSV header list. Add a new `{key:'your_field',label:'Your field'}` definition and add its UI/collection logic as needed. The receiver automatically appends a new header when it receives an unseen JSON key. Existing rows are not rewritten. Analytics use field names, not column positions.

## Deletion safety
The app removes a record from local storage and sends `{action:'delete',match_id:'...'}`. Manual deletion: open `Match_Log`, locate the row by `match_id`, and delete the entire row. Keep all formulas and pivots on separate tabs. A deleted sheet row cannot be restored by the app; local deletion is also immediate, so export a backup first if needed.
