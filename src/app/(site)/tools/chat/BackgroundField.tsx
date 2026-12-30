"use client";

import type { ChatDoc } from "@/lib/chatMaker/types";
import { ImageInput } from "./ImageInput";
import { BUTTON } from "./ui";

export function BackgroundField({
  doc,
  skinColor,
  onChange,
  onPickImage,
}: {
  doc: ChatDoc;
  /** 目前樣式的底色,沒自訂時顏色框顯示它。 */
  skinColor: string;
  onChange: (patch: Partial<ChatDoc>) => void;
  onPickImage: (file: File) => void;
}) {
  return (
    <div className="mt-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>背景</span>
        <input
          type="color"
          value={doc.bgColor ?? skinColor}
          aria-label="背景顏色"
          title="背景顏色"
          onChange={(e) => onChange({ bgColor: e.target.value, bgImage: null })}
          className="h-9 w-9 cursor-pointer rounded-lg border border-border bg-surface p-1"
        />
        <ImageInput label="上傳背景圖片" className={BUTTON} onPick={onPickImage}>
          <span aria-hidden="true">{doc.bgImage ? "換圖片" : "上傳圖片"}</span>
        </ImageInput>
        {(doc.bgColor || doc.bgImage) && (
          <button type="button" className={BUTTON} onClick={() => onChange({ bgColor: null, bgImage: null })}>
            恢復預設
          </button>
        )}
      </div>
      {doc.bgImage && (
        <label className="mt-2 flex items-center gap-3">
          <span className="shrink-0">淡化</span>
          <input
            type="range"
            min={0}
            max={0.9}
            step={0.05}
            value={doc.bgFade}
            onChange={(e) => onChange({ bgFade: Number(e.target.value) })}
            className="min-w-0 flex-1 accent-primary"
          />
          <span className="w-10 text-right tabular-nums text-muted-foreground">
            {Math.round(doc.bgFade * 100)}%
          </span>
        </label>
      )}
    </div>
  );
}
