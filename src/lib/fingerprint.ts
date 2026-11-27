/**
 * Quick file fingerprint for skipping duplicates (EF-124): SHA-256 over the size and the first and
 * last 2 MB. Reads at most 4 MB, so it stays fast for 5 GB videos; two different photos sharing
 * the same size and both ends is not a realistic case.
 */
const EDGE = 2 * 1024 * 1024;

export async function fingerprint(file: Blob): Promise<string> {
  const size = new Uint8Array(new BigUint64Array([BigInt(file.size)]).buffer);
  const head = new Uint8Array(await file.slice(0, EDGE).arrayBuffer());
  const tail =
    file.size > EDGE
      ? new Uint8Array(await file.slice(Math.max(EDGE, file.size - EDGE)).arrayBuffer())
      : new Uint8Array();
  const all = new Uint8Array(size.length + head.length + tail.length);
  all.set(size, 0);
  all.set(head, size.length);
  all.set(tail, size.length + head.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", all));
  return "fp1:" + Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Every file inside dropped folders (and their subfolders), plus any dropped files. */
export async function filesFromDrop(items: DataTransferItemList): Promise<File[]> {
  const entries = Array.from(items)
    .map((i) => (i.kind === "file" ? i.webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => !!e);
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // readEntries returns at most ~100 at a time; keep reading until it returns none.
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}
