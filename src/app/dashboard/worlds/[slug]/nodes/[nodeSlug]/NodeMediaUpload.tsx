"use client";
import { ImageCropButton } from "@/components/ImageCropEditor";
import { CROP_FRAMES } from "@/lib/imageCrop";
import { CroppedImage } from "@/components/CroppedImage";
import { uploadToSignedTicket } from "@/lib/clientUpload";

import { useRef, useState } from "react";
import { downscaleImageIfNeeded } from "@/lib/imageResize";
import {
  createNodeMediaUploadTicket,
  finalizeNodeMediaUpload,
  removeNodeMedia,
  type NodeMediaKind,
} from "@/lib/actions/nodeMedia";
import { FilePickerField } from "@/components/FilePickerField";

const NODE_MEDIA_BUCKET = "node-media";

export function NodeMediaUpload({
  kind,
  label,
  nodeId,
  worldSlug,
  nodeSlug,
  imageUrl,
  previewClassName,
  isCharacter = false,
}: {
  kind: NodeMediaKind;
  label: string;
  nodeId: string;
  worldSlug: string;
  nodeSlug: string;
  imageUrl: string | null;
  previewClassName: string;
  isCharacter?: boolean;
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

      const ticket = await createNodeMediaUploadTicket(kind, nodeId, file.type, file.size);
      if ("error" in ticket) {
        setError(ticket.error);
        return;
      }

      const { error: uploadError } = await uploadToSignedTicket(NODE_MEDIA_BUCKET, ticket, file);
      if (uploadError) {
        setError("上傳失敗,請稍後再試");
        return;
      }

      const result = await finalizeNodeMediaUpload(kind, nodeId, worldSlug, nodeSlug, ticket.path);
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
      <span className="text-sm font-medium">{label}</span>
      {imageUrl && (
        <CroppedImage src={imageUrl} alt={`${label}預覽`} className={previewClassName} />
      )}
      <form ref={formRef} onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
        <FilePickerField name="file" accept="image/png,image/jpeg,image/webp" required />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary px-3 py-1 text-xs text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "上傳中…" : imageUrl ? `更換${label}` : `上傳${label}`}
        </button>
        {imageUrl && (
          <button
            type="button"
            onClick={() => {
              if (confirm(`確定要移除${label}嗎?`)) {
                void removeNodeMedia(kind, nodeId, worldSlug, nodeSlug);
              }
            }}
            className="text-xs text-danger underline"
          >
            移除
          </button>
        )}
      </form>
      {/* 立繪在每個地方都是完整顯示,不需要調整範圍。 */}
      {imageUrl && kind !== "illustration" && (
        <ImageCropButton
          src={imageUrl}
          label={label}
          frames={
            kind === "avatar"
              ? CROP_FRAMES.avatar
              : isCharacter
                ? CROP_FRAMES.characterCover
                : CROP_FRAMES.nodeImage
          }
          target={{ type: "node", kind, nodeId, worldSlug, nodeSlug }}
        />
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
