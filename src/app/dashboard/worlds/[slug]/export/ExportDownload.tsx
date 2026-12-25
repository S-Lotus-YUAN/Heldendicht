"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ChapterPage,
  ExportedChapter,
  ExportedNode,
  NodePage,
  WorldPart,
} from "@/lib/export/data";

type Status =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "done"; fileName: string }
  | { kind: "error"; message: string };

class DownloadError extends Error {}

/**
 * 一頁一頁讀完資料,在瀏覽器裡打包成 zip。任何一頁失敗就整個停下來,
 * 不會給缺漏的檔案。
 */
export function ExportDownload({ worldSlug, total }: { worldSlug: string; total: number }) {
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function fetchPart<T>(part: string, after: string | null, signal: AbortSignal): Promise<T> {
    const query = new URLSearchParams({ part, ...(after && { after }) });
    const response = await fetch(`/dashboard/worlds/${worldSlug}/export/data?${query}`, { signal });
    // 登入過期時會被導去登入頁,拿到的是網頁而不是資料。
    if (response.redirected || !response.headers.get("content-type")?.includes("json")) {
      throw new DownloadError(
        response.redirected ? "登入已經過期,請重新登入再匯出。" : "讀取資料時出錯,請再試一次。",
      );
    }
    if (response.status === 403) throw new DownloadError("只有這個世界觀的成員可以匯出。");
    if (!response.ok) throw new DownloadError("讀取資料時出錯,請再試一次。");
    return response.json();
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

      setStatus({ kind: "loading", message: "正在打包…" });
      const [{ downloadZip }, { archiveName, buildArchive }] = await Promise.all([
        import("client-zip"),
        import("@/lib/export/markdown"),
      ]);
      const exportedAt = new Date();
      const files = buildArchive({ world, nodes, chapters, exportedAt });
      const blob = await downloadZip(
        files.map((f) => ({ name: f.path, input: f.content, lastModified: exportedAt })),
      ).blob();
      if (abort.signal.aborted) return;

      const fileName = archiveName(world.world.name, exportedAt);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      // 立刻收回網址的話,有些手機瀏覽器會來不及開始下載。
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus({ kind: "done", fileName });
    } catch (error) {
      if (abort.signal.aborted) return;
      if (!(error instanceof DownloadError)) console.error(error);
      setStatus({
        kind: "error",
        message:
          error instanceof DownloadError ? error.message : "匯出失敗,請檢查網路後再試一次。",
      });
    }
  }

  const loading = status.kind === "loading";
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={start}
          disabled={loading}
          className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
        >
          {loading ? "匯出中…" : "下載文字內容(.zip)"}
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
      {status.kind === "error" && (
        <p role="alert" className="text-sm text-danger">
          {status.message}
        </p>
      )}
    </div>
  );
}
