"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ExportStoppedError, downloadFiles } from "@/lib/export/download";
import { fileKey, type FileRef } from "@/lib/export/fileRef";
import { formatBytes } from "@/lib/export/preview";
import type {
  ChapterPage,
  ExportedChapter,
  ExportedNode,
  NodePage,
  SubmissionPage,
  SupplementPage,
  WorldPart,
} from "@/lib/export/data";
import type { ArchiveInput, DownloadedFile } from "@/lib/export/markdown";
import type { ExportMode } from "@/lib/export/policy";

type Status =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "done"; fileName: string; missing: number }
  | { kind: "error"; message: string };

/** 超過這個大小就提醒用電腦下載,手機不一定有足夠的記憶體打包。 */
const LARGE_BYTES = 200 * 1024 * 1024;
/** 手機(觸控為主、沒有滑鼠)的提醒門檻比較低。 */
const LARGE_BYTES_PHONE = 50 * 1024 * 1024;

function coarsePointer() {
  return window.matchMedia("(pointer: coarse)").matches;
}

function subscribeCoarsePointer(onChange: () => void) {
  const query = window.matchMedia("(pointer: coarse)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

class DownloadError extends Error {}

/**
 * 一頁一頁讀完資料,在瀏覽器裡打包成 zip。任何一頁失敗就整個停下來,
 * 不會給缺漏的內容。圖片和附件抓不到時則照樣打包,並列出缺了哪些。
 */
export function ExportDownload({
  worldSlug,
  total,
  attachmentBytes,
  mode,
}: {
  worldSlug: string;
  total: number;
  attachmentBytes: number;
  mode: ExportMode;
}) {
  const [withFiles, setWithFiles] = useState(true);
  // 伺服器端先當成桌機,瀏覽器再依觸控裝置切換,避免畫面不一致。
  const isPhone = useSyncExternalStore(subscribeCoarsePointer, () => coarsePointer(), () => false);
  const largeBytes = isPhone ? LARGE_BYTES_PHONE : LARGE_BYTES;
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function fetchData<T>(query: URLSearchParams, signal: AbortSignal): Promise<T> {
    const response = await fetch(`/dashboard/worlds/${worldSlug}/export/data?${query}`, { signal });
    // 登入過期時會被導去登入頁,拿到的是網頁而不是資料。
    if (response.redirected) {
      throw new ExportStoppedError("登入已經過期,請重新登入再匯出。");
    }
    if (response.status === 403) {
      throw new ExportStoppedError("只有這個世界觀的成員可以匯出。");
    }
    if (!response.headers.get("content-type")?.includes("json")) {
      throw new DownloadError("讀取資料時出錯,請再試一次。");
    }
    if (!response.ok) throw new DownloadError("讀取資料時出錯,請再試一次。");
    return response.json();
  }

  const fetchPart = <T,>(part: string, after: string | null, signal: AbortSignal) =>
    fetchData<T>(new URLSearchParams({ part, mode, ...(after && { after }) }), signal);

  async function signFiles(refs: FileRef[], signal: AbortSignal) {
    const query = new URLSearchParams([
      ["part", "files"],
      ["mode", mode],
      ...refs.map((ref) => ["file", fileKey(ref)]),
    ]);
    const { urls } = await fetchData<{ urls: Record<string, string> }>(query, signal);
    return new Map(Object.entries(urls));
  }

  async function start() {
    const abort = new AbortController();
    controller.current = abort;
    try {
      setStatus({ kind: "loading", message: "正在讀取世界觀設定…" });
      const world = await fetchPart<WorldPart>("world", null, abort.signal);

      const nodes: ExportedNode[] = [];
      let after: string | null = null;
      do {
        setStatus({ kind: "loading", message: `正在讀取條目(${nodes.length}/${total})…` });
        const page: NodePage = await fetchPart<NodePage>("nodes", after, abort.signal);
        nodes.push(...page.nodes);
        after = page.next;
      } while (after);

      const chapters: ExportedChapter[] = [];
      do {
        setStatus({ kind: "loading", message: "正在讀取時間軸…" });
        const page: ChapterPage = await fetchPart<ChapterPage>("chapters", after, abort.signal);
        chapters.push(...page.chapters);
        after = page.next;
      } while (after);

      let own: ArchiveInput["own"];
      if (mode === "mine") {
        own = { supplements: [], submissions: [] };
        setStatus({ kind: "loading", message: "正在讀取補充和投稿…" });
        do {
          const page: SupplementPage = await fetchPart<SupplementPage>(
            "supplements",
            after,
            abort.signal,
          );
          own.supplements.push(...page.supplements);
          after = page.next;
        } while (after);
        do {
          const page: SubmissionPage = await fetchPart<SubmissionPage>(
            "submissions",
            after,
            abort.signal,
          );
          own.submissions.push(...page.submissions);
          after = page.next;
        } while (after);
      }

      setStatus({ kind: "loading", message: "正在打包…" });
      const [{ downloadZip }, { archiveName, buildArchive, planFiles }] = await Promise.all([
        import("client-zip"),
        import("@/lib/export/markdown"),
      ]);
      const exportedAt = new Date();
      const input: ArchiveInput = { world, nodes, chapters, exportedAt, own };
      const planned = withFiles ? planFiles(input) : [];
      const downloaded: DownloadedFile[] = [];

      // 檔案邊下載邊寫進 zip。文字放在最後,才知道哪些圖片真的有抓到、可以連結。
      async function* entries() {
        let done = 0;
        const files = downloadFiles(planned, {
          sign: (refs) => signFiles(refs, abort.signal),
          fetchBlob: async (url) => {
            const response = await fetch(url, { signal: abort.signal });
            if (!response.ok) throw new Error(`下載失敗:${response.status}`);
            return response.blob();
          },
          signal: abort.signal,
          onDone: () => {
            done++;
            setStatus({
              kind: "loading",
              message: `正在下載圖片和附件(${done}/${planned.length})…`,
            });
          },
        });
        for await (const { file, blob } of files) {
          downloaded.push({ ...file, ok: blob !== null });
          if (blob) yield { name: file.path, input: blob, lastModified: exportedAt };
        }
        for (const f of buildArchive(input, withFiles ? downloaded : null)) {
          yield { name: f.path, input: f.content, lastModified: exportedAt };
        }
      }
      const blob = await downloadZip(entries()).blob();
      if (abort.signal.aborted) return;

      const fileName = archiveName(world.world.name, exportedAt, mode === "mine");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      // 立刻收回網址的話,有些手機瀏覽器會來不及開始下載。
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus({
        kind: "done",
        fileName,
        missing: downloaded.filter((f) => !f.ok).length,
      });
    } catch (error) {
      if (abort.signal.aborted) return;
      const known = error instanceof DownloadError || error instanceof ExportStoppedError;
      if (!known) console.error(error);
      setStatus({
        kind: "error",
        message: known ? error.message : "匯出失敗,請檢查網路後再試一次。",
      });
    }
  }

  const loading = status.kind === "loading";
  return (
    <div className="mt-6">
      <label className="mb-3 flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={withFiles}
          disabled={loading}
          onChange={(event) => setWithFiles(event.target.checked)}
        />
        <span>
          包含圖片和附件
          {attachmentBytes > 0 && (
            <span className="text-muted-foreground">
              (附件約 {formatBytes(attachmentBytes)},另加頭貼、立繪{mode === "world" && "、地圖"}
              等圖片)
            </span>
          )}
        </span>
      </label>
      {withFiles && attachmentBytes > largeBytes && (
        <p className="mb-3 text-sm text-muted-foreground">檔案比較大,建議用電腦下載。</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={start}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
        >
          {loading ? "匯出中…" : "下載(.zip)"}
        </button>
        {loading && (
          <button
            type="button"
            onClick={() => {
              controller.current?.abort();
              setStatus({ kind: "idle" });
            }}
            className="min-h-11 rounded-lg border border-border bg-surface px-4 py-2 text-sm transition hover:bg-muted"
          >
            取消
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-2 text-sm text-muted-foreground">
        {status.kind === "loading" && status.message}
        {status.kind === "done" && `已開始下載「${status.fileName}」。`}
      </p>
      {status.kind === "done" && status.missing > 0 && (
        <p role="alert" className="text-sm text-danger">
          有 {status.missing} 個圖片或附件抓不到,清單寫在 zip 的 README.md 裡。可以再匯出一次。
        </p>
      )}
      {status.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {status.message}
        </p>
      )}
    </div>
  );
}
