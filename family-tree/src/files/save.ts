import { inPage, service, type Downloads } from '../app/host';
import { toast } from '../app/ui';

/** Gives the person a file. Returns false when it wasn't saved, after telling them why. */
export async function saveFile(name: string, data: Blob | string): Promise<boolean> {
  const filename = name.replace(/[\\/:*?"<>|]+/g, '-');
  if (inPage()) {
    const downloads = await service<Downloads>('downloads');
    if (!downloads) {
      toast("This page isn't allowed to save files here.", { bad: true });
      return false;
    }
    try {
      await downloads.save({ filename, data });
      return true;
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== 'declined') toast(code === 'rate_limited' ? 'Too many files at once. Try again in a minute.' : "That file couldn't be saved. Try again.", { bad: true });
      return false;
    }
  }
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return true;
}
