import { BrowserBackend, MemoryBackend } from '../store/browserBackend';
import { PageBackend, type PageAssets, type PageDb } from '../store/pageBackend';
import { ViewBackend } from '../store/viewBackend';
import { showStore, Store, store } from '../store/store';
import { dropToast, toast } from './ui';
import { inPage, service, type PageUser } from './host';

/** The family's own tree. The sample family is shown in its place and never mixed into it. */
let home: Store | undefined;

/** Connects to wherever the tree is kept. False when there's nowhere to keep one. */
export async function openHome(): Promise<boolean> {
  if (__VIEW__) {
    home = new Store(new ViewBackend());
    showStore(home);
    return true;
  }
  if (inPage()) {
    const db = await service<PageDb>('db');
    if (!db) return false;
    const backend = new PageBackend(db, null, false);
    backend.asking = true;
    const mine = (home = new Store(backend));
    showStore(mine);
    // The tree shows straight away. These two can take a while, or be refused.
    void service<PageAssets>('assets').then((a) => {
      backend.assets = a;
      mine.refresh();
    });
    // Everyone may only look until the host says this is the owner. It says nothing at all about what
    // someone invited from outside may write, so that can't be asked instead.
    void service<PageUser>('user').then(async (u) => {
      backend.owner = (await u?.isOwner().catch(() => false)) === true;
      backend.asking = false;
      mine.refresh();
    });
    return true;
  }
  if (__PAGE__) return false;
  try {
    home = new Store(await BrowserBackend.open());
    showStore(home);
    // Asks the browser not to clear this site's storage when space runs low.
    void navigator.storage?.persist?.();
    return true;
  } catch {
    return false;
  }
}

export const isSample = (): boolean => store().backend.kind === 'memory';

/** False when it couldn't be opened, which it then says itself. */
export async function openSample(): Promise<boolean> {
  const wait = toast('Opening the sample family…');
  try {
    const { sampleFamily } = await import('../sample/family');
    const { tree, files } = await sampleFamily();
    location.hash = '#tree';
    showStore(new Store(new MemoryBackend(tree, files)));
    return true;
  } catch {
    toast("The sample family couldn't be opened. Try again.", { bad: true });
    return false;
  } finally {
    dropToast(wait);
  }
}
export function leaveSample(): void {
  if (!isSample()) return;
  location.hash = '#tree';
  if (home) showStore(home);
  else location.reload();
}

window.addEventListener('beforeunload', (e) => {
  if (home?.unsaved) e.preventDefault();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void home?.flush();
});
