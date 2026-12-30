"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { updateImageCrop, type ImageCropTarget } from "@/lib/actions/imageCrop";
import {
  DEFAULT_CROP,
  MAX_ZOOM,
  parseImageCrop,
  visibleRect,
  type CropFrame,
  type ImageCrop,
} from "@/lib/imageCrop";

const FRAME_COLORS = ["#0f766e", "#be185d", "#6d28d9"];
const LABEL_POSITIONS = ["left-0", "left-1/2 -translate-x-1/2", "right-0"];

const clampPercent = (value: number) => Math.min(100, Math.max(0, value));

type EditorProps = {
  src: string;
  label: string;
  frames: CropFrame[];
};

/** 「調整顯示範圍」按鈕,放在各個圖片上傳欄位旁邊。 */
export function ImageCropButton({ target, ...props }: EditorProps & { target: ImageCropTarget }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit rounded-lg border border-border bg-surface px-3 py-1 text-xs hover:bg-muted"
      >
        調整顯示範圍
      </button>
      {open && (
        <ImageCropDialog
          {...props}
          onSave={(crop) => updateImageCrop(target, crop)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function ImageCropDialog({
  src,
  label,
  frames,
  initialCrop,
  onSave,
  onClose,
}: EditorProps & {
  /** 目前的範圍;沒給就從圖片網址讀。 */
  initialCrop?: ImageCrop | null;
  /** 回傳 error 代表沒存成功,視窗會留著。 */
  onSave: (crop: ImageCrop | null) => Promise<{ error: string } | undefined | void>;
  onClose: () => void;
}) {
  const saved = initialCrop ?? parseImageCrop(src);
  // 開著的期間網址可能因為頁面更新而重新簽名,固定用打開當下的那一張。
  const [image] = useState(src);
  const [crop, setCrop] = useState<ImageCrop>(saved ?? DEFAULT_CROP);
  const [imageAspect, setImageAspect] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const titleId = useId();

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  const rects = imageAspect ? frames.map((frame) => visibleRect(imageAspect, frame, crop)) : [];

  /** 移動量以原圖寬高的比例表示;以最小的框為準,框會跟著手指走。 */
  function moveBy(dx: number, dy: number) {
    if (!imageAspect) return;
    setCrop((current) => {
      const now = frames.map((frame) => visibleRect(imageAspect, frame, current));
      const roomX = 1 - Math.min(...now.map((r) => r.width));
      const roomY = 1 - Math.min(...now.map((r) => r.height));
      return {
        ...current,
        x: roomX > 0.001 ? clampPercent(current.x + (dx / roomX) * 100) : current.x,
        y: roomY > 0.001 ? clampPercent(current.y + (dy / roomY) * 100) : current.y,
      };
    });
  }

  function save(next: ImageCrop | null) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await onSave(next);
        if (result) setError(result.error);
        else onClose();
      } catch {
        setError("儲存失敗,請稍後再試");
      }
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      className="m-0 mt-auto max-h-[95dvh] w-full max-w-full overflow-y-auto rounded-t-2xl border border-border bg-surface p-4 text-foreground shadow-lg backdrop:bg-black/60 sm:m-auto sm:max-w-2xl sm:rounded-2xl sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
        >
          取消
        </button>
        <h2 id={titleId} className="text-base font-semibold">
          調整{label}顯示範圍
        </h2>
        <button
          type="button"
          onClick={() => save(crop)}
          disabled={pending || !imageAspect}
          className="rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "儲存中…" : "儲存"}
        </button>
      </div>

      <p className="mt-3 text-center text-xs text-muted-foreground">
        拖曳圖片移動範圍,用下方滑桿放大。原圖不會被裁掉。
      </p>

      <div className="mt-3 flex justify-center rounded-lg bg-muted p-3">
        <div
          role="group"
          tabIndex={0}
          aria-label="顯示範圍,可用方向鍵移動"
          data-crop-stage
          className="relative cursor-move touch-none select-none overflow-hidden"
          onPointerDown={(e) => {
            if (dragRef.current) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            const last = dragRef.current;
            if (last?.id !== e.pointerId) return;
            const box = e.currentTarget.getBoundingClientRect();
            moveBy((e.clientX - last.x) / box.width, (e.clientY - last.y) / box.height);
            dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
          onKeyDown={(e) => {
            const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
              e.key
            ];
            if (!step) return;
            e.preventDefault();
            moveBy(step[0] * 0.02, step[1] * 0.02);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Storage 網址,無法用 next/image 白名單網域 */}
          <img
            src={image}
            alt=""
            draggable={false}
            // 圖片可能在 hydration 前就載完,onLoad 不會再觸發,所以 ref 也量一次。
            ref={(el) => {
              if (el?.complete && el.naturalHeight && !imageAspect) {
                setImageAspect(el.naturalWidth / el.naturalHeight);
              }
            }}
            onLoad={(e) =>
              setImageAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)
            }
            onError={() => setError("圖片載入失敗,請重新整理後再試")}
            className="block max-h-[50dvh] max-w-full opacity-35"
          />
          {/* 每個框裡再疊一份原圖,框外就會自然變淡。 */}
          {rects.map((rect, i) => (
            <div
              key={frames[i].label}
              aria-hidden="true"
              className={`pointer-events-none absolute overflow-hidden ${frames[i].round ? "rounded-full" : ""}`}
              style={toPercent(rect)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 同上 */}
              <img
                src={image}
                alt=""
                className="absolute max-w-none"
                style={{
                  width: `${100 / rect.width}%`,
                  height: `${100 / rect.height}%`,
                  left: `${(-rect.left / rect.width) * 100}%`,
                  top: `${(-rect.top / rect.height) * 100}%`,
                }}
              />
            </div>
          ))}
          {rects.map((rect, i) => (
            <div
              key={frames[i].label}
              aria-hidden="true"
              data-crop-frame={frames[i].label}
              className={`pointer-events-none absolute border-2 ${frames[i].round ? "rounded-full" : ""}`}
              style={{ ...toPercent(rect), borderColor: FRAME_COLORS[i % 3] }}
            />
          ))}
          {/* 名稱最後畫,才不會被其他框的邊線蓋住。 */}
          {frames.length > 1 &&
            rects.map((rect, i) => (
              <div
                key={frames[i].label}
                aria-hidden="true"
                className="pointer-events-none absolute"
                style={toPercent(rect)}
              >
                <span
                  className={`absolute top-0 whitespace-nowrap px-1.5 py-0.5 text-[10px] leading-none text-white ${LABEL_POSITIONS[i % 3]}`}
                  style={{ backgroundColor: FRAME_COLORS[i % 3] }}
                >
                  {frames[i].label}
                </span>
              </div>
            ))}
        </div>
      </div>

      <label className="mt-4 flex items-center gap-3 text-sm">
        <span className="shrink-0">放大</span>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })}
          className="min-w-0 flex-1 accent-primary"
        />
        <span className="w-12 shrink-0 text-right tabular-nums text-muted-foreground">
          {Math.round(crop.zoom * 100)}%
        </span>
      </label>

      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs">
        <button type="button" onClick={() => setCrop(DEFAULT_CROP)} className="underline">
          置中
        </button>
        {saved && (
          <button
            type="button"
            onClick={() => save(null)}
            disabled={pending}
            className="text-danger underline disabled:opacity-50"
          >
            取消指定範圍
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </dialog>
  );
}

function toPercent(rect: { left: number; top: number; width: number; height: number }) {
  return {
    left: `${rect.left * 100}%`,
    top: `${rect.top * 100}%`,
    width: `${rect.width * 100}%`,
    height: `${rect.height * 100}%`,
  };
}
