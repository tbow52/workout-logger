import '@fontsource-variable/instrument-sans/standard.css';
import '@fontsource-variable/source-serif-4/index.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { inPage, type Saved } from './app/host';
import { Root } from './app/Root';
import { allDrafts, openSheet, openSheetNow, restoreDrafts, type Sheet } from './app/ui';
import { restoreStory, storyNow } from './story/open';

let started = false;
function start(saved: Saved = {}) {
  if (started) return;
  started = true;
  restoreDrafts(saved.drafts ?? {});
  restoreStory(saved.story);
  if (saved.hash && !location.hash) location.hash = saved.hash;
  if (saved.sheet) openSheet(saved.sheet as Sheet);
  createRoot(document.getElementById('root')!).render(<Root />);
}

const hot = inPage() ? window.claude!.hot : undefined;
// Keeps your place and anything half typed when a new version of the page arrives.
hot?.snapshot(() => ({ hash: location.hash, sheet: openSheetNow(), drafts: allDrafts(), story: storyNow() }));
if (hot?.ready) hot.ready(start);
else start(hot?.data);
