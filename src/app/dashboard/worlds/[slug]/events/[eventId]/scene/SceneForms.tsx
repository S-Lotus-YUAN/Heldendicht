"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { addSceneLine, createAct, type SceneFormState } from "@/lib/actions/scenes";
import { SCENE_LINE_MAX, type SceneLineKind } from "@/lib/scene";

const FIELD = "min-h-11 rounded-lg border border-border bg-background px-3 py-2 text-sm";
const SUBMIT =
  "min-h-11 w-fit rounded-lg bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50";

type Target = { actId: string; eventId: string; worldSlug: string };

function Hidden({ actId, eventId, worldSlug }: Target) {
  return (
    <>
      <input type="hidden" name="actId" value={actId} />
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="worldSlug" value={worldSlug} />
    </>
  );
}

/** 送出成功才清空輸入框;失敗時保留打好的內容。 */
function useLineForm() {
  const [content, setContent] = useState("");
  const [state, action, pending] = useActionState(
    async (prev: SceneFormState, formData: FormData) => {
      const next = await addSceneLine(prev, formData);
      if (next && "sentAt" in next) setContent("");
      return next;
    },
    undefined,
  );
  // 不用 <form action>:React 送出後會把表單重設,下拉選單看起來跳回「說話」,
  // 內心話就可能在下一句被當成台詞公開送出。
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  return { content, setContent, state, submit, pending };
}

export function PlayerComposer({
  characters,
  ...target
}: Target & { characters: { id: string; title: string }[] }) {
  const { content, setContent, state, submit, pending } = useLineForm();
  const [kind, setKind] = useState<SceneLineKind>("say");
  const [characterId, setCharacterId] = useState(characters[0]?.id ?? "");

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <Hidden {...target} />
      <div className="flex flex-wrap gap-2">
        <select
          name="characterNodeId"
          aria-label="角色"
          value={characterId}
          onChange={(e) => setCharacterId(e.target.value)}
          className={FIELD}
        >
          {characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <select
          name="kind"
          aria-label="種類"
          value={kind}
          onChange={(e) => setKind(e.target.value as SceneLineKind)}
          className={FIELD}
        >
          <option value="say">說話</option>
          <option value="act">行動</option>
          <option value="think">內心話</option>
        </select>
      </div>
      <textarea
        name="content"
        aria-label="內容"
        rows={3}
        required
        maxLength={SCENE_LINE_MAX}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={
          kind === "say" ? "角色說的話" : kind === "act" ? "角色做了什麼" : "只有你和主持人看得到"
        }
        className={FIELD}
      />
      {state && "error" in state && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className={SUBMIT}>
        {pending ? "送出中…" : "送出"}
      </button>
    </form>
  );
}

export function HostComposer({ npcs, ...target }: Target & { npcs: { id: string; title: string }[] }) {
  const { content, setContent, state, submit, pending } = useLineForm();
  const [kind, setKind] = useState<"narration" | "npc">("narration");
  const [npcId, setNpcId] = useState("");
  const [name, setName] = useState("");

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <Hidden {...target} />
      <div className="flex flex-wrap gap-2">
        <select
          name="kind"
          aria-label="種類"
          value={kind}
          onChange={(e) => setKind(e.target.value as "narration" | "npc")}
          className={FIELD}
        >
          <option value="narration">旁白</option>
          <option value="npc">NPC 台詞</option>
        </select>
        {kind === "npc" && (
          <>
            <select
              name="characterNodeId"
              aria-label="NPC 角色"
              value={npcId}
              onChange={(e) => setNpcId(e.target.value)}
              className={FIELD}
            >
              <option value="">自己打名字(沒有立繪)</option>
              {npcs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
            <input
              name="speakerName"
              aria-label="顯示的名字"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              required={npcId === ""}
              placeholder={npcId ? "顯示的名字(留空用角色名)" : "NPC 名字"}
              className={FIELD}
            />
          </>
        )}
      </div>
      <textarea
        name="content"
        aria-label="內容"
        rows={3}
        required
        maxLength={SCENE_LINE_MAX}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={kind === "narration" ? "情境、發生的事、判定結果" : "NPC 說的話"}
        className={FIELD}
      />
      {state && "error" in state && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className={SUBMIT}>
        {pending ? "送出中…" : "送出"}
      </button>
    </form>
  );
}

export function NewActForm({
  sessionId,
  eventId,
  worldSlug,
}: {
  sessionId: string;
  eventId: string;
  worldSlug: string;
}) {
  const [state, action, pending] = useActionState(createAct, undefined);
  return (
    <form action={action} className="flex flex-col gap-2 border-t border-border pt-3">
      <input type="hidden" name="sessionId" value={sessionId} />
      <input type="hidden" name="eventId" value={eventId} />
      <input type="hidden" name="worldSlug" value={worldSlug} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        開新的一幕
        <input name="title" required maxLength={100} placeholder="例如:聽台木欄內" className={FIELD} />
      </label>
      {state && "error" in state && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className={SUBMIT}>
        {pending ? "開幕中…" : "開幕"}
      </button>
    </form>
  );
}
