# Lifts — weekend workout logger

Single-page, offline-capable workout log for iPhone. All app code is in `index.html`
(SortableJS 1.15.7, MIT, is inlined so drag-and-drop works offline). `sw.js`,
`manifest.webmanifest` and the icons only add offline caching and the Home Screen icon.

Data lives in the browser's localStorage under the key `workoutlog.v1`. Nothing leaves the phone.

## Install on iPhone
1. Open the GitHub Pages URL in **Safari**.
2. Share → **Add to Home Screen**.
3. Open it from the Home Screen icon **from then on**: the Home Screen app keeps its own storage, separate from Safari's tab.
4. Open it once with signal before the gym so the offline cache is filled.
