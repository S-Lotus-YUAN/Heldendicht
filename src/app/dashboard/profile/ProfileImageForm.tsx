"use client";
import { ImageCropButton } from "@/components/ImageCropEditor";
import { CROP_FRAMES } from "@/lib/imageCrop";
import { CroppedImage } from "@/components/CroppedImage";
import { uploadToSignedTicket } from "@/lib/clientUpload";

import { useRef, useState } from "react";
import { downscaleImageIfNeeded } from "@/lib/imageResize";
import {
  createProfileMediaUploadTicket,
  finalizeProfileMediaUpload,
  type ProfileMediaKind,
} from "@/lib/actions/profile";
import { FilePickerField } from "@/components/FilePickerField";

const PROFILE_MEDIA_BUCKET = "profile-media";

export function ProfileImageForm({
  kind,
  label,
  currentUrl,
  previewClassName,
}: {
  kind: ProfileMediaKind;
  label: string;
  currentUrl: string | null;
  previewClassName: string;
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

      const ticket = await createProfileMediaUploadTicket(kind, file.type, file.size);
      if ("error" in ticket) {
        setError(ticket.error);
        return;
      }

      const { error: uploadError } = await uploadToSignedTicket(PROFILE_MEDIA_BUCKET, ticket, file);
      if (uploadError) {
        setError("上傳失敗,請稍後再試");
        return;
      }

      const result = await finalizeProfileMediaUpload(kind, ticket.path);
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
      {currentUrl ? (
        <CroppedImage src={currentUrl} alt={label} className={previewClassName} />
      ) : (
        <div
          className={`${previewClassName} flex items-center justify-center bg-muted text-xs text-muted-foreground`}
        >
          尚未上傳
        </div>
      )}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="flex flex-wrap items-center gap-2"
      >
        <FilePickerField name="file" accept="image/png,image/jpeg,image/webp" required />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50"
        >
          {pending ? "上傳中…" : "上傳"}
        </button>
      </form>
      {currentUrl && (
        <ImageCropButton
          src={currentUrl}
          label={label}
          frames={kind === "banner" ? CROP_FRAMES.profileBanner : CROP_FRAMES.avatar}
          target={{ type: "profile", kind }}
        />
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
