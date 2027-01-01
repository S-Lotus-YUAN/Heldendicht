"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteSceneLine } from "@/lib/actions/scenes";
import { stageAt, startIndex, type SceneLine } from "@/lib/scene";

export type ScenePortraits = Record<string, { name: string; url: string | null }>;

const BUTTON =
  "min-h-11 rounded-lg border border-border px-3 text-sm hover:bg-surface disabled:opacity-40";

function lineText(line: SceneLine) {
  if (line.kind === "say" || line.kind === "npc") return `「${line.content}」`;
  if (line.kind === "think") return `(${line.content})`;
  return line.content;
}

export function ScenePlayer({
  lines,
  portraits,
  eventId,
  worldSlug,
  isHost,
  openActId,
}: {
  lines: SceneLine[];
  portraits: ScenePortraits;
  eventId: string;
  worldSlug: string;
  isHost: boolean;
  openActId: string | null;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [position, setPosition] = useState(() => startIndex(lines));
  const [showLog, setShowLog] = useState(false);

  // 有新內容時(自己送出或按更新)跳到第一句新的。
  const [seen, setSeen] = useState(lines.length);
  if (seen !== lines.length) {
    setSeen(lines.length);
    if (lines.length > seen) setPosition(seen);
  }

  const index = Math.max(0, Math.min(position, lines.length - 1));
  const line = lines[index];
  const { slots, activeId } = stageAt(lines, index);
  const canRemove = (l: SceneLine) => isHost || (l.mine && l.actId === openActId);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setPosition(Math.min(index + 1, lines.length - 1))}
        aria-label="下一句"
        className="relative flex min-h-96 w-full flex-col justify-end overflow-hidden rounded-xl border border-border bg-surface p-3 text-left sm:min-h-[28rem]"
      >
        {line && (
          <span className="absolute left-4 top-3 text-sm font-medium">{line.actTitle}</span>
        )}
        <span className="flex flex-1 items-end justify-between gap-3 px-2 pt-10">
          {slots.map((id, slot) => {
            const portrait = id ? portraits[id] : null;
            if (!id) return <span key={slot} className="w-2/5" />;
            return (
              <span
                key={slot}
                className={`flex h-56 w-2/5 items-end justify-center transition-opacity sm:h-72 ${
                  id === activeId ? "opacity-100" : "opacity-40"
                }`}
              >
                {portrait?.url ? (
                  // 私有 bucket 的短效簽名網址,不經 next/image。
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={portrait.url}
                    alt={portrait.name}
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="mb-4 rounded-lg border border-border bg-background px-4 py-8 text-center text-sm">
                    {portrait?.name ?? "?"}
                  </span>
                )}
              </span>
            );
          })}
        </span>
        <span className="mt-2 block min-h-28 rounded-lg border border-border bg-background p-3">
          {line ? (
            <>
              {line.speakerName && (
                <span className="block text-sm font-semibold">
                  {line.speakerName}
                  {line.kind === "think" && (
                    <span className="ml-2 font-normal text-muted-foreground">
                      內心話(只有本人和主持人看得到)
                    </span>
                  )}
                </span>
              )}
              <span
                className={`mt-1 block max-h-40 overflow-y-auto whitespace-pre-wrap ${
                  line.kind === "narration" || line.kind === "act" ? "text-muted-foreground" : ""
                }`}
              >
                {lineText(line)}
              </span>
            </>
          ) : (
            <span className="block text-muted-foreground">還沒有任何內容。</span>
          )}
        </span>
      </button>

      {/* 先載入所有立繪,簽名網址過期後往回翻也還看得到。 */}
      <div className="hidden">
        {Object.entries(portraits).map(([id, p]) =>
          // eslint-disable-next-line @next/next/no-img-element
          p.url ? <img key={id} src={p.url} alt="" /> : null,
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BUTTON} disabled={index === 0} onClick={() => setPosition(index - 1)}>
          上一句
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={index >= lines.length - 1}
          onClick={() => setPosition(index + 1)}
        >
          下一句
        </button>
        <span className="text-sm text-muted-foreground">
          {lines.length ? index + 1 : 0} / {lines.length}
        </span>
        <button type="button" className={`${BUTTON} ml-auto`} onClick={() => setShowLog((v) => !v)}>
          {showLog ? "收起紀錄" : "回顧紀錄"}
        </button>
        <button
          type="button"
          className={BUTTON}
          disabled={refreshing}
          onClick={() => startRefresh(() => router.refresh())}
        >
          {refreshing ? "更新中…" : "看有沒有新內容"}
        </button>
      </div>

      {showLog && (
        <ol className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
          {lines.map((l, i) => (
            <li key={l.id}>
              {l.actId !== lines[i - 1]?.actId && (
                <p className="mb-1 mt-2 font-semibold">{l.actTitle}</p>
              )}
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  className="text-left"
                  onClick={() => {
                    setPosition(i);
                    setShowLog(false);
                  }}
                >
                  {l.speakerName && <span className="font-medium">{l.speakerName}:</span>}
                  <span className="whitespace-pre-wrap">{lineText(l)}</span>
                </button>
                {canRemove(l) && (
                  <form action={deleteSceneLine.bind(null, l.id, eventId, worldSlug)}>
                    <button type="submit" className="whitespace-nowrap text-danger underline">
                      收回
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
          {lines.length === 0 && <li className="text-muted-foreground">還沒有任何內容。</li>}
        </ol>
      )}
    </div>
  );
}
