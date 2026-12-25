import { FILES_PER_REQUEST, fileKey, type FileRef } from "./fileRef.ts";

const CONCURRENCY = 4;

/** 重試也沒用的錯誤,例如登入過期。丟出去讓整個匯出停下來。 */
export class ExportStoppedError extends Error {}

type Options = {
  /** 換成網址,key 是 fileKey();沒有權限或簽不到的不會在裡面。 */
  sign: (refs: FileRef[]) => Promise<Map<string, string>>;
  fetchBlob: (url: string) => Promise<Blob>;
  signal: AbortSignal;
  onDone?: () => void;
};

/**
 * 分批取得網址並下載,同時最多 4 個。失敗的(包含網址過期)最後重新取得網址再試
 * 一次,還是不行就回報 blob: null,不中斷整包。
 */
export async function* downloadFiles<T extends FileRef>(
  files: T[],
  { sign, fetchBlob, signal, onDone }: Options,
): AsyncGenerator<{ file: T; blob: Blob | null }> {
  async function* pass(targets: T[]): AsyncGenerator<{ file: T; blob: Blob | null }> {
    for (let i = 0; i < targets.length; i += FILES_PER_REQUEST) {
      const batch = targets.slice(i, i + FILES_PER_REQUEST);
      signal.throwIfAborted();
      let urls = new Map<string, string>();
      try {
        urls = await sign(batch);
      } catch (error) {
        if (error instanceof ExportStoppedError || signal.aborted) throw error;
      }

      const load = async (file: T) => {
        const url = urls.get(fileKey(file));
        // 失敗就回傳 null,不能讓還沒輪到的那幾個變成沒人接的錯誤。
        return { file, blob: url ? await fetchBlob(url).catch(() => null) : null };
      };
      const running: ReturnType<typeof load>[] = [];
      for (const file of batch) {
        running.push(load(file));
        if (running.length >= CONCURRENCY) yield await running.shift()!;
        signal.throwIfAborted();
      }
      for (const next of running) yield await next;
      signal.throwIfAborted();
    }
  }

  const failed: T[] = [];
  for await (const result of pass(files)) {
    if (!result.blob) {
      failed.push(result.file);
      continue;
    }
    onDone?.();
    yield result;
  }
  for await (const result of pass(failed)) {
    onDone?.();
    yield result;
  }
}
