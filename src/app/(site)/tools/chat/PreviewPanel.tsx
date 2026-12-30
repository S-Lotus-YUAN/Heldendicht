"use client";

import { useEffect, useRef, useState } from "react";
import { renderImages, renderPreview } from "@/lib/chatMaker/output";
import type { ChatDoc } from "@/lib/chatMaker/types";
import { BUTTON, PRIMARY_BUTTON } from "./ui";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** 手機上「分享」才能存進相簿;電腦版直接下載就好,不顯示。 */
function canShareImages(): boolean {
  if (!window.matchMedia("(pointer: coarse)").matches || !navigator.canShare) return false;
  return navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] });
}

export function PreviewPanel({ doc, composer }: { doc: ChatDoc; composer: React.ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shownCount = useRef(0);
  const [split, setSplit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [shareable] = useState(canShareImages);
  const empty = !doc.items.some((i) => i.text.trim() || (i.kind === "message" && i.image));

  useEffect(() => {
    let stale = false;
    const frame = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      void renderPreview(canvas, doc, () => stale).then(() => {
        const box = canvas.parentElement;
        // 新增訊息時捲到最下面,看得到剛打的那句;改舊訊息時不動。
        if (!stale && box && doc.items.length !== shownCount.current) {
          shownCount.current = doc.items.length;
          box.scrollTop = box.scrollHeight;
        }
      });
    });
    return () => {
      stale = true;
      cancelAnimationFrame(frame);
    };
  }, [doc]);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ error: false, text });
    } catch (e) {
      // 使用者自己關掉分享選單不算失敗。
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setMessage({ error: true, text: e instanceof Error && !(e instanceof DOMException) ? e.message : "沒有成功,請再試一次。" });
      }
    } finally {
      setBusy(false);
    }
  }

  const reducedHint = "對話太長,圖片解析度已調低,改用「分成多張」會比較清楚。";
  const fileName = (index: number, total: number) =>
    total === 1 ? "角色對話.png" : `角色對話-${String(index + 1).padStart(2, "0")}.png`;

  const download = () =>
    run(async () => {
      const { blobs, reduced } = await renderImages(doc, split);
      if (blobs.length === 1) {
        save(blobs[0], fileName(0, 1));
      } else {
        // 連續觸發多個下載會被瀏覽器擋,所以多張包成一個 zip。
        const { downloadZip } = await import("client-zip");
        const files = blobs.map((input, i) => ({ name: fileName(i, blobs.length), input }));
        save(await downloadZip(files).blob(), "角色對話.zip");
      }
      return reduced ? reducedHint : blobs.length > 1 ? `已下載 ${blobs.length} 張,包在一個 zip 裡。` : null;
    });

  const share = () =>
    run(async () => {
      const { blobs, reduced } = await renderImages(doc, split);
      await navigator.share({
        files: blobs.map((b, i) => new File([b], fileName(i, blobs.length), { type: "image/png" })),
      });
      return reduced ? reducedHint : null;
    });

  const copy = () =>
    run(async () => {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("這個瀏覽器不能複製圖片,請改用下載。");
      }
      // Safari 要求在點擊當下就呼叫 write,所以把還沒產生好的圖用 Promise 交給它。
      const blob = renderImages(doc, false).then((r) => r.blobs[0]);
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "已複製,可以直接貼上。";
    });

  return (
    <section aria-label="聊天畫面">
      <div className="max-h-[55vh] overflow-y-auto rounded-t-lg border border-border">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="對話畫面預覽"
          className="mx-auto block h-auto w-full max-w-[390px]"
        />
      </div>
      {composer}
      <fieldset className="mt-3 flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">圖片張數</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="split" checked={!split} onChange={() => setSplit(false)} />
          一張長圖
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="split" checked={split} onChange={() => setSplit(true)} />
          分成多張
        </label>
      </fieldset>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={download} disabled={busy || empty} className={PRIMARY_BUTTON}>
          {busy ? "處理中…" : "下載圖片"}
        </button>
        {shareable ? (
          <button type="button" onClick={share} disabled={busy || empty} className={BUTTON}>
            分享或存到相簿
          </button>
        ) : (
          <button type="button" onClick={copy} disabled={busy || empty} className={BUTTON}>
            複製長圖
          </button>
        )}
      </div>
      <p
        role="status"
        className={`mt-2 min-h-5 text-sm ${message?.error ? "text-danger" : "text-muted-foreground"}`}
      >
        {message?.text}
      </p>
    </section>
  );
}
