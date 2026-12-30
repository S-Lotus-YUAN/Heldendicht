"use client";

import { MAX_TEXT_LENGTH, type ChatItem, type ChatSpeaker } from "@/lib/chatMaker/types";
import { ImageInput } from "./ImageInput";
import { ICON_BUTTON, INPUT } from "./ui";

export function MessagesPanel({
  items,
  speakers,
  onChange,
  onMove,
  onRemove,
  onPickImage,
}: {
  items: ChatItem[];
  speakers: ChatSpeaker[];
  onChange: (id: string, update: (item: ChatItem) => ChatItem) => void;
  onMove: (index: number, offset: -1 | 1) => void;
  onRemove: (id: string) => void;
  onPickImage: (id: string, file: File) => void;
}) {
  if (items.length === 0) {
    return <p className="mt-3 text-sm text-muted-foreground">還沒有訊息,在聊天畫面下方打第一句。</p>;
  }
  return (
    <ol className="mt-3 flex flex-col gap-3">
      {items.map((item, index) => (
        <li key={item.id} className="rounded-lg border border-border p-2" data-item={item.kind}>
          <div className="flex flex-wrap items-center gap-2">
            {item.kind === "message" ? (
              <>
                <select
                  value={item.speakerId}
                  aria-label={`第 ${index + 1} 則的說話者`}
                  onChange={(e) =>
                    onChange(item.id, (i) =>
                      i.kind === "message" ? { ...i, speakerId: e.target.value } : i,
                    )
                  }
                  className={`${INPUT} min-w-0 flex-1 basis-24`}
                >
                  {speakers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name || "未命名角色"}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={item.time}
                  maxLength={20}
                  placeholder="時間"
                  aria-label={`第 ${index + 1} 則的時間`}
                  onChange={(e) =>
                    onChange(item.id, (i) =>
                      i.kind === "message" ? { ...i, time: e.target.value } : i,
                    )
                  }
                  className={`${INPUT} w-20`}
                />
              </>
            ) : (
              <span className="flex-1 px-1 text-sm text-muted-foreground">旁白</span>
            )}
            <div className="flex gap-1">
              {item.kind === "message" && (
                <ImageInput
                  label={`第 ${index + 1} 則加圖片`}
                  className={ICON_BUTTON}
                  onPick={(file) => onPickImage(item.id, file)}
                >
                  <span aria-hidden="true">圖</span>
                </ImageInput>
              )}
              <button
                type="button"
                aria-label={`第 ${index + 1} 則往上移`}
                disabled={index === 0}
                onClick={() => onMove(index, -1)}
                className={ICON_BUTTON}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`第 ${index + 1} 則往下移`}
                disabled={index === items.length - 1}
                onClick={() => onMove(index, 1)}
                className={ICON_BUTTON}
              >
                ↓
              </button>
              <button
                type="button"
                aria-label={`刪除第 ${index + 1} 則`}
                onClick={() => onRemove(item.id)}
                className={ICON_BUTTON}
              >
                ✕
              </button>
            </div>
          </div>
          <textarea
            value={item.text}
            rows={Math.min(6, item.text.split("\n").length)}
            maxLength={MAX_TEXT_LENGTH}
            aria-label={`第 ${index + 1} 則的內容`}
            onChange={(e) => onChange(item.id, (i) => ({ ...i, text: e.target.value }))}
            className={`${INPUT} mt-2 w-full resize-y [field-sizing:content]`}
          />
          {item.kind === "message" && item.image && (
            <div className="mt-2 flex items-end gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- 瀏覽器內的 data URL */}
              <img src={item.image} alt="這則訊息的圖片" className="max-h-24 rounded-lg" />
              <button
                type="button"
                onClick={() =>
                  onChange(item.id, (i) => (i.kind === "message" ? { ...i, image: null } : i))
                }
                className="text-sm underline underline-offset-2"
              >
                拿掉圖片
              </button>
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
