"use client";

import { useState, useTransition } from "react";
import {
  addStageItem,
  createStage,
  deleteStage,
  moveStage,
  removeStageItem,
  respondStageItem,
  unlockStage,
} from "@/lib/actions/storyStages";
import { STAGE_TARGETS, STAGE_TARGET_LABEL, type StageTarget } from "@/lib/storyStages";

const INPUT = "rounded-lg border border-border bg-background px-3 py-1.5";
const PRIMARY =
  "rounded-lg bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary-hover disabled:opacity-50";
const LINK = "text-xs underline disabled:opacity-50";

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<{ error: string } | undefined>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (result) setError(result.error);
      else onDone?.();
    });
  }
  return { pending, error, run };
}

function ErrorText({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  ) : null;
}

export function NewStageForm({ worldId, worldSlug }: { worldId: string; worldSlug: string }) {
  const { pending, error, run } = useAction();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => createStage(worldId, worldSlug, { name, description }),
          () => {
            setName("");
            setDescription("");
          },
        );
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="階段名稱,例如「第二章後」"
        aria-label="階段名稱"
        maxLength={100}
        required
        className={INPUT}
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="開放條件或備註(只有主辦/編輯看得到)"
        aria-label="階段說明"
        maxLength={2000}
        rows={2}
        className={INPUT}
      />
      <button type="submit" disabled={pending} className={`${PRIMARY} self-start`}>
        建立階段
      </button>
      <ErrorText error={error} />
    </form>
  );
}

export function StageToolbar({
  worldId,
  worldSlug,
  stageId,
  stageName,
  isUnlocked,
  approvedCount,
  pendingCount,
  isFirst,
  isLast,
}: {
  worldId: string;
  worldSlug: string;
  stageId: string;
  stageName: string;
  isUnlocked: boolean;
  approvedCount: number;
  pendingCount: number;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { pending, error, run } = useAction();
  const [notify, setNotify] = useState(true);

  function unlock() {
    const skipped = pendingCount > 0 ? `\n還沒同意的 ${pendingCount} 項不會開放,請求會一併取消。` : "";
    if (!confirm(`確定要開放「${stageName}」的 ${approvedCount} 項內容嗎?${skipped}`)) return;
    run(() => unlockStage(worldSlug, stageId, notify));
  }

  return (
    <div className="mt-3 flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        {!isUnlocked && (
          <>
            <button
              type="button"
              disabled={pending || approvedCount === 0}
              onClick={unlock}
              className={PRIMARY}
            >
              開放
            </button>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              通知成員
            </label>
          </>
        )}
        <button
          type="button"
          disabled={pending || isFirst}
          onClick={() => run(() => moveStage(worldId, worldSlug, stageId, -1))}
          className={LINK}
        >
          上移
        </button>
        <button
          type="button"
          disabled={pending || isLast}
          onClick={() => run(() => moveStage(worldId, worldSlug, stageId, 1))}
          className={LINK}
        >
          下移
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            const note = isUnlocked
              ? "已開放的內容維持現在的可見範圍。"
              : "裡面已藏起來的內容會維持「限主辦」,不會自動開放。";
            if (confirm(`確定要刪除階段「${stageName}」嗎?\n${note}`)) {
              run(() => deleteStage(worldSlug, stageId));
            }
          }}
          className={`${LINK} text-danger`}
        >
          刪除階段
        </button>
      </div>
      <ErrorText error={error} />
    </div>
  );
}

export function RemoveStageItemButton({
  worldSlug,
  itemId,
  label,
}: {
  worldSlug: string;
  itemId: string;
  label: string;
}) {
  const { pending, error, run } = useAction();
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => run(() => removeStageItem(worldSlug, itemId))}
        className={LINK}
      >
        {label}
      </button>
      <ErrorText error={error} />
    </span>
  );
}

/** 內容作者看到的請求。刻意不顯示階段名稱,名稱本身可能劇透。 */
export function StageRequestCard({
  worldSlug,
  itemId,
  contentLabel,
  target,
  status,
  note,
}: {
  worldSlug: string;
  itemId: string;
  contentLabel: string;
  target: StageTarget | "staff";
  status: "pending" | "approved";
  note: string;
}) {
  const { pending, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm">
      <p>
        <span className="font-medium">{contentLabel}</span>
        {status === "pending"
          ? ":主辦想把它排進劇情階段,"
          : ":已排進劇情階段,"}
        開放後的可見範圍是「{STAGE_TARGET_LABEL[target]}」。
      </p>
      {note && <p className="whitespace-pre-wrap text-muted-foreground">說明:{note}</p>}
      {status === "pending" ? (
        <>
          <p className="text-xs text-muted-foreground">
            同意後這份內容會先改成「限主辦」(本來公開的也一樣),等主辦開放。開放前可以隨時撤回。
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => respondStageItem(worldSlug, itemId, true))}
              className={PRIMARY}
            >
              同意
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => respondStageItem(worldSlug, itemId, false))}
              className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-50"
            >
              拒絕
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (confirm("撤回後,內容會維持現在的可見範圍,要改回來請自己調整。確定撤回嗎?")) {
              run(() => removeStageItem(worldSlug, itemId));
            }
          }}
          className={`${LINK} self-start`}
        >
          撤回
        </button>
      )}
      <ErrorText error={error} />
    </div>
  );
}

export type StageContent = {
  kind: "node" | "section" | "attachment";
  id: string;
  label: string;
  isAuthor: boolean;
};

export function AddToStageForm({
  worldSlug,
  nodeId,
  stages,
  contents,
  isSolo,
}: {
  worldSlug: string;
  nodeId: string;
  stages: { id: string; name: string }[];
  contents: StageContent[];
  isSolo: boolean;
}) {
  const { pending, error, run } = useAction();
  const [contentId, setContentId] = useState(contents[0]?.id ?? "");
  const [stageId, setStageId] = useState(stages[0]?.id ?? "");
  const [target, setTarget] = useState<StageTarget>("public");
  const [note, setNote] = useState("");

  // 加入過或被刪掉的內容會從清單消失,退回第一項。
  const content = contents.find((c) => c.id === contentId) ?? contents[0];
  if (!content) return null;
  const stage = stages.find((s) => s.id === stageId) ?? stages[0];
  const targets: readonly StageTarget[] = isSolo ? ["public"] : STAGE_TARGETS;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            addStageItem(worldSlug, {
              stageId: stage.id,
              nodeId,
              kind: content.kind,
              id: content.id,
              target,
              note: content.isAuthor ? "" : note,
            }),
          () => setNote(""),
        );
      }}
    >
      <label className="flex flex-wrap items-center gap-2">
        內容
        <select value={content.id} onChange={(e) => setContentId(e.target.value)} className={INPUT}>
          {contents.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-wrap items-center gap-2">
        階段
        <select value={stage.id} onChange={(e) => setStageId(e.target.value)} className={INPUT}>
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-wrap items-center gap-2">
        開放後給誰看
        <select
          value={target}
          onChange={(e) => setTarget(targets.find((t) => t === e.target.value) ?? "public")}
          className={INPUT}
        >
          {targets.map((t) => (
            <option key={t} value={t}>
              {STAGE_TARGET_LABEL[t]}
            </option>
          ))}
        </select>
      </label>
      {!content.isAuthor && (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="給作者的說明(不要寫會劇透的事)"
          aria-label="給作者的說明"
          maxLength={500}
          rows={2}
          className={INPUT}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {content.isAuthor
          ? "加入後這份內容馬上改成「限主辦」,等你開放階段。"
          : "這是別人寫的內容,作者同意後才會藏起來並排入階段。"}
      </p>
      <button type="submit" disabled={pending} className={`${PRIMARY} self-start`}>
        {content.isAuthor ? "加入階段" : "送出請求"}
      </button>
      <ErrorText error={error} />
    </form>
  );
}
