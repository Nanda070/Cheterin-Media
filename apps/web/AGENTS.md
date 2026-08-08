<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Ops notes (agent)

- **Next fetch-cache disk growth:** Bridge/Shikimori calls that use `next: { revalidate: N }` write under `.next/cache/fetch-cache`. On small VPS disks this can grow large. Prefer the on-disk catalog snapshot (`data/catalog_snapshot.json`) for home/cron paths; avoid adding new unbounded `revalidate` fetches when a snapshot or SQLite cache already exists. Safe cleanup: stop the app, delete `.next/cache/fetch-cache` (or the whole `.next` folder), then rebuild — does not touch SQLite or uploads.
