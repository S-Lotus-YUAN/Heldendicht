"use client";

import { MAX_NAME_LENGTH, type ChatSpeaker } from "@/lib/chatMaker/types";
import { ImageInput } from "./ImageInput";
import { BUTTON, ICON_BUTTON, INPUT } from "./ui";

export function SpeakersPanel({
  speakers,
  full,
  onAdd,
  onChange,
  onRemove,
  onPickAvatar,
  onCropAvatar,
}: {
  speakers: ChatSpeaker[];
  full: boolean;
  onAdd: () => void;
  onChange: (id: string, patch: Partial<ChatSpeaker>) => void;
  onRemove: (speaker: ChatSpeaker) => void;
  onPickAvatar: (id: string, file: File) => void;
  onCropAvatar: (id: string) => void;
}) {
  return (
    <>
      <ul className="mt-3 flex flex-col gap-3">
        {speakers.map((s) => {
          const label = s.name.trim() || "未命名角色";
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-2" data-speaker={s.name}>
              <ImageInput
                label={`更換${label}的頭貼`}
                className="h-10 w-10 shrink-0 rounded-full"
                onPick={(file) => onPickAvatar(s.id, file)}
              >
                {s.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 瀏覽器內的 data URL
                  <img src={s.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  <span
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed text-[10px] leading-tight text-muted-foreground"
                    style={{ borderColor: s.color }}
                  >
                    頭貼
                  </span>
                )}
              </ImageInput>
              <input
                type="text"
                value={s.name}
                maxLength={MAX_NAME_LENGTH}
                aria-label="角色名字"
                placeholder="角色名字"
                onChange={(e) => onChange(s.id, { name: e.target.value })}
                className={`${INPUT} min-w-0 flex-1 basis-32`}
              />
              <select
                value={s.side}
                aria-label={`${label}的位置`}
                onChange={(e) => onChange(s.id, { side: e.target.value as ChatSpeaker["side"] })}
                className={INPUT}
              >
                <option value="right">右側(自己)</option>
                <option value="left">左側(對方)</option>
              </select>
              {s.avatar && (
                <button
                  type="button"
                  onClick={() => onCropAvatar(s.id)}
                  aria-label={`裁切${label}的頭貼`}
                  className={`${BUTTON} h-9 shrink-0`}
                >
                  裁切
                </button>
              )}
              <input
                type="color"
                value={s.color}
                aria-label={`${label}的代表色`}
                title="代表色"
                onChange={(e) => onChange(s.id, { color: e.target.value })}
                className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1"
              />
              <button
                type="button"
                onClick={() => onRemove(s)}
                aria-label={`刪除${label}`}
                className={ICON_BUTTON}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onAdd} disabled={full} className={`${BUTTON} mt-3`}>
        + 新增角色
      </button>
    </>
  );
}
