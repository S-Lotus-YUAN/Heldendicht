import { test } from "node:test";
import assert from "node:assert/strict";
import { downloadFiles, ExportStoppedError } from "./download.ts";
import { FILES_PER_REQUEST, fileKey, type FileRef } from "./fileRef.ts";

const files = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ kind: "node_attachment" as const, id: `f${i}` }));
const blob = new Blob(["x"]);
const signAll = async (refs: FileRef[]) => new Map(refs.map((r) => [fileKey(r), r.id]));

async function run(count: number, options: Partial<Parameters<typeof downloadFiles>[1]>) {
  const results = new Map<string, boolean>();
  let done = 0;
  const generator = downloadFiles(files(count), {
    sign: signAll,
    fetchBlob: async () => blob,
    signal: new AbortController().signal,
    onDone: () => done++,
    ...options,
  });
  for await (const { file, blob } of generator) {
    assert.ok(!results.has(file.id), "同一個檔案只回報一次");
    results.set(file.id, blob !== null);
  }
  return { results, done };
}

test("每個檔案都下載一次,分批取得網址,同時最多 4 個", async () => {
  const batches: number[] = [];
  let running = 0;
  let peak = 0;
  const { results, done } = await run(45, {
    sign: (refs) => {
      batches.push(refs.length);
      return signAll(refs);
    },
    fetchBlob: async () => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      return blob;
    },
  });
  assert.equal(results.size, 45);
  assert.equal(done, 45);
  assert.deepEqual(batches, [FILES_PER_REQUEST, FILES_PER_REQUEST, 5]);
  assert.equal(peak, 4);
});

test("網址過期會重新取得再試一次", async () => {
  let signed = 0;
  const { results } = await run(3, {
    sign: async (refs) => {
      signed++;
      return new Map(refs.map((r) => [fileKey(r), `${r.id}-${signed}`]));
    },
    fetchBlob: async (url) => {
      if (url === "f1-1") throw new Error("expired");
      return blob;
    },
  });
  assert.equal(signed, 2);
  assert.deepEqual([...results.values()], [true, true, true]);
});

test("一直失敗或沒有權限的只回報,不影響其他檔案", async () => {
  const { results, done } = await run(6, {
    sign: async (refs) => {
      const urls = await signAll(refs);
      urls.delete("node_attachment:f2");
      return urls;
    },
    fetchBlob: async (url) => {
      if (url === "f4") throw new Error("404");
      return blob;
    },
  });
  assert.deepEqual(
    [...results].filter(([, ok]) => !ok).map(([id]) => id),
    ["f2", "f4"],
  );
  assert.equal(done, 6);
});

test("取得網址時網路斷一下,會再試一次", async () => {
  let calls = 0;
  const { results } = await run(2, {
    sign: (refs) => (calls++ === 0 ? Promise.reject(new TypeError("network")) : signAll(refs)),
  });
  assert.deepEqual([...results.values()], [true, true]);
});

test("登入過期就整個停下來", async () => {
  await assert.rejects(
    run(2, { sign: () => Promise.reject(new ExportStoppedError("登入過期")) }),
    ExportStoppedError,
  );
});

test("取消之後不再下載", async () => {
  const controller = new AbortController();
  let fetched = 0;
  await assert.rejects(
    run(40, {
      signal: controller.signal,
      fetchBlob: async () => {
        if (++fetched === 5) controller.abort();
        return blob;
      },
    }),
    { name: "AbortError" },
  );
  assert.ok(fetched < 10);
});
