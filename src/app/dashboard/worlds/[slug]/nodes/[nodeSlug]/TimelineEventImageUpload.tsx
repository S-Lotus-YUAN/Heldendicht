"use client";
import { ImageCropButton } from "@/components/ImageCropEditor";
import { CROP_FRAMES } from "@/lib/imageCrop";
import { CroppedImage } from "@/components/CroppedImage";
import { uploadToSignedTicket } from "@/lib/clientUpload";

import { useRef, useState } from "react";
import { downscaleImageIfNeeded } from "@/lib/imageResize";
import {
  createTimelineEventImageUploadTicket,
  finalizeTimelineEventImage,
  removeTimelineEventImage,
} from "@/lib/actions/characterTimeline";
import { FilePickerField } from "@/components/FilePickerField";

const NODE_MEDIA_BUCKET = "node-media";

/** 單一時間點的配圖上傳,兩段式簽名上傳流程比照 NodeMediaUpload.tsx。 */
export function TimelineEventImageUpload({
  eventId,
  worldSlug,
  nodeSlug,
  imageUrl,
}: {
  eventId: string;
  worldSlug: string;
  nodeSlug: string;
  imageUrl: string | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fileInput = e.currentTarget.elements.namedItem("file") as HTMLInputElement;
    const originalFile = fileInput.files?.[0];
    if (!originalFile) {
      setError("請選擇一張圖片");
      return;
    }

    setError(null);
    setPending(true);
    try {
      const file = await downscaleImageIfNeeded(originalFile);

      const ticket = await createTimelineEventImageUploadTicket(
        eventId,
        file.type,
        file.size,
      );
      if ("error" in ticket) {
        setError(ticket.error);
        return;
      }

      const { error: uploadError } = await uploadToSignedTicket(NODE_MEDIA_BUCKET, ticket, file);
      if (uploadError) {
        setError("上傳失敗,請稍後再試");
        return;
      }

      const result = await finalizeTimelineEventImage(
        eventId,
        worldSlug,
        nodeSlug,
        ticket.path,
      );
      if (result && "error" in result) {
        setError(result.error);
        return;
      }

      formRef.current?.reset();
    } catch {
      setError("上傳失敗,請稍後再試");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {imageUrl && (
        <CroppedImage
          src={imageUrl}
          alt="配圖預覽"
          className="h-24 w-24 rounded-lg border border-border object-cover"
        />
      )}
      <form ref={formRef} onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        <FilePickerField name="file" accept="image/png,image/jpeg,image/webp" required />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary px-3 py-1 text-xs text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "上傳中…" : imageUrl ? "更換配圖" : "上傳配圖"}
        </button>
        {imageUrl && (
          <button
            type="button"
            onClick={() => {
              if (confirm("確定要移除這個時間點的配圖嗎?")) {
                void removeTimelineEventImage(eventId, worldSlug, nodeSlug);
              }
            }}
            className="text-xs text-danger underline"
          >
            移除
          </button>
        )}
      </form>
      {imageUrl && (
        <ImageCropButton
          src={imageUrl}
          label="配圖"
          frames={CROP_FRAMES.timelineImage}
          target={{ type: "timeline", eventId, worldSlug, nodeSlug }}
        />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
