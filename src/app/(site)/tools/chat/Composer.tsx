"use client";

import { useState } from "react";
import { MAX_TEXT_LENGTH, type ChatSpeaker } from "@/lib/chatMaker/types";
import { BUTTON, INPUT, PRIMARY_BUTTON } from "./ui";

const NOTE = "note";

/** 像在聊天一樣一句一句打:選說話者、打字、Enter 送出。 */
export function Composer({
  speakers,
  full,
  onSend,
}: {
  speakers: ChatSpeaker[];
  full: boolean;
  /** speakerId 是 null 代表旁白。 */
  onSend: (speakerId: string | null, text: string) => void;
}) {
  const [selected, setSelected] = useState<string>(speakers[0]?.id ?? NOTE);
  const [text, setText] = useState("");
  // 選到的角色可能剛被刪掉。
  const active = selected === NOTE || speakers.some((s) => s.id === selected) ? selected : NOTE;

  function send() {
    if (!text.trim() || full) return;
    onSend(active === NOTE ? null : active, text.trim());
    setText("");
  }

  return (
    <div className="rounded-b-lg border border-t-0 border-border bg-surface p-3">
      <div role="group" aria-label="這句話由誰說" className="flex flex-wrap gap-2">
        {[...speakers, { id: NOTE, name: "旁白" }].map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={active === s.id}
            onClick={() => setSelected(s.id)}
            className={
              "rounded-full px-3 py-1.5 text-sm " +
              (active === s.id
                ? "bg-primary text-primary-foreground"
                : "bg-badge-neutral-bg text-badge-neutral-fg hover:opacity-80")
            }
          >
            {s.name || "未命名角色"}
          </button>
        ))}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <textarea
          value={text}
          rows={2}
          maxLength={MAX_TEXT_LENGTH}
          aria-label="新訊息"
          placeholder={active === NOTE ? "例如:隔天早上" : "打一句話,按 Enter 加入"}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // 注音、拼音選字時按的 Enter 不能當成送出(keyCode 229 是給 Safari 的)。
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
            e.preventDefault();
            send();
          }}
          className={`${INPUT} min-w-0 flex-1 resize-y`}
        />
        <button type="button" onClick={send} disabled={!text.trim() || full} className={PRIMARY_BUTTON}>
          加入
        </button>
      </div>
      {full && <p className="mt-2 text-sm text-danger">訊息數量到上限了,請先刪掉一些。</p>}
    </div>
  );
}

export function ScriptImport({
  full,
  onImportScript,
}: {
  full: boolean;
  onImportScript: (source: string) => void;
}) {
  const [script, setScript] = useState("");
  return (
    <details className="mt-4 border-t border-border pt-4">
      <summary className="cursor-pointer text-sm underline underline-offset-2">一次貼上整段台詞</summary>
      <p className="mt-2 text-sm text-muted-foreground">
        每行寫「名字:台詞」。整行用括號包起來會變成旁白,沒有名字的行會接在上一句後面。沒出現過的名字會自動新增角色。
      </p>
      <textarea
        value={script}
        rows={5}
        aria-label="整段台詞"
        placeholder={"角色甲:你到了嗎\n角色乙:快了\n(十分鐘後)"}
        onChange={(e) => setScript(e.target.value)}
        className={`${INPUT} mt-2 w-full resize-y`}
      />
      <button
        type="button"
        disabled={!script.trim() || full}
        onClick={() => {
          onImportScript(script);
          setScript("");
        }}
        className={`${BUTTON} mt-2`}
      >
        加到對話後面
      </button>
    </details>
  );
}
