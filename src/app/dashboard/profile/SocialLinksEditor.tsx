"use client";

import { useId, useState } from "react";
import { uploadToSignedTicket } from "@/lib/clientUpload";
import { downscaleImageIfNeeded } from "@/lib/imageResize";
import { createSocialIconUploadTicket } from "@/lib/actions/profile";
import { getProfileMediaPublicUrl, PROFILE_MEDIA_BUCKET } from "@/lib/profileMedia";
import {
  SOCIAL_PLATFORMS,
  CUSTOM_SOCIAL_LINK_MAX,
  CUSTOM_SOCIAL_LABEL_MAX,
  socialFieldName,
  type CustomSocialLink,
  type SocialLinks,
  type SocialPlatformKey,
} from "@/lib/socialLinks";

/** 圖示只會以很小的尺寸顯示,上傳前先縮到這個邊長,省流量也省 Storage。 */
const ICON_MAX_DIMENSION = 256;

type CustomRow = CustomSocialLink & { rowId: number };

/**
 * 社群連結編輯區:平台很多,全部列出來表單會太長,所以只顯示已經填過的
 * 平台,其餘從下拉選單加入;另外可以加幾個自訂名稱的連結並上傳自己的小
 * 圖示。實際送出仍走外層 <form> 的 Server Action,這裡只負責欄位。
 */
export function SocialLinksEditor({
  socialLinks,
  customLinks,
}: {
  socialLinks: SocialLinks;
  customLinks: CustomSocialLink[];
}) {
  const selectId = useId();
  const [activeKeys, setActiveKeys] = useState<SocialPlatformKey[]>(() =>
    SOCIAL_PLATFORMS.filter((p) => socialLinks[p.key]).map((p) => p.key),
  );
  const [rows, setRows] = useState<CustomRow[]>(() =>
    customLinks.map((link, i) => ({ ...link, rowId: i })),
  );
  const [nextRowId, setNextRowId] = useState(customLinks.length);
  const [uploadingRow, setUploadingRow] = useState<number | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);

  const available = SOCIAL_PLATFORMS.filter((p) => !activeKeys.includes(p.key));

  function updateRow(rowId: number, patch: Partial<CustomSocialLink>) {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  }

  async function handleIconChange(rowId: number, input: HTMLInputElement) {
    const original = input.files?.[0];
    input.value = "";
    if (!original) return;
    setIconError(null);
    setUploadingRow(rowId);
    try {
      const file = await downscaleImageIfNeeded(original, ICON_MAX_DIMENSION);
      const ticket = await createSocialIconUploadTicket(file.type, file.size);
      if ("error" in ticket) {
        setIconError(ticket.error);
        return;
      }
      const { error } = await uploadToSignedTicket(PROFILE_MEDIA_BUCKET, ticket, file);
      if (error) {
        setIconError("圖示上傳失敗,請稍後再試");
        return;
      }
      updateRow(rowId, { icon: ticket.path });
    } catch {
      setIconError("圖示上傳失敗,請稍後再試");
    } finally {
      setUploadingRow(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-medium">社群連結(選填,會顯示在公開檔案頁)</span>

      {activeKeys.map((key) => {
        const platform = SOCIAL_PLATFORMS.find((p) => p.key === key)!;
        const fieldName = socialFieldName(key);
        return (
          <div key={key} className="flex flex-col gap-1">
            <label htmlFor={fieldName} className="text-xs text-muted-foreground">
              {platform.label}
            </label>
            <div className="flex gap-2">
              <input
                id={fieldName}
                name={fieldName}
                type={key === "discord" ? "text" : "url"}
                placeholder={platform.placeholder}
                defaultValue={socialLinks[key] ?? ""}
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => setActiveKeys((prev) => prev.filter((k) => k !== key))}
                className="shrink-0 rounded-lg border border-border px-3 text-sm hover:bg-muted"
                aria-label={`移除 ${platform.label}`}
              >
                移除
              </button>
            </div>
          </div>
        );
      })}

      {available.length > 0 && (
        <div className="flex flex-col gap-1">
          <label htmlFor={selectId} className="text-xs text-muted-foreground">
            新增平台
          </label>
          <select
            id={selectId}
            value=""
            onChange={(e) => {
              const key = e.target.value as SocialPlatformKey;
              if (key) setActiveKeys((prev) => [...prev, key]);
            }}
            className="w-fit rounded-lg border border-border bg-surface px-3 py-2 text-sm"
          >
            <option value="">選擇平台…</option>
            {available.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-2 flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">
          自訂連結(最多 {CUSTOM_SOCIAL_LINK_MAX} 個,可上傳自己的小圖示,建議正方形 PNG)
        </span>
        {rows.map((row) => {
          const iconUrl = getProfileMediaPublicUrl(row.icon ?? null);
          return (
            <div
              key={row.rowId}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2"
            >
              {iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- public bucket 網址,無法用 next/image 白名單網域
                <img src={iconUrl} alt="" className="h-8 w-8 rounded object-cover" />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded bg-muted text-xs text-muted-foreground">
                  🔗
                </div>
              )}
              <input
                name="customLabel"
                value={row.label}
                maxLength={CUSTOM_SOCIAL_LABEL_MAX}
                onChange={(e) => updateRow(row.rowId, { label: e.target.value })}
                placeholder="顯示名稱"
                aria-label="自訂連結顯示名稱"
                className="w-32 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
              />
              <input
                name="customUrl"
                type="url"
                value={row.url}
                onChange={(e) => updateRow(row.rowId, { url: e.target.value })}
                placeholder="https://"
                aria-label="自訂連結網址"
                className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
              />
              <input type="hidden" name="customIcon" value={row.icon ?? ""} />
              <label className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-sm hover:bg-muted">
                {uploadingRow === row.rowId ? "上傳中…" : row.icon ? "換圖示" : "上傳圖示"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={uploadingRow !== null}
                  onChange={(e) => handleIconChange(row.rowId, e.currentTarget)}
                />
              </label>
              {row.icon && (
                <button
                  type="button"
                  onClick={() => updateRow(row.rowId, { icon: undefined })}
                  className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
                >
                  移除圖示
                </button>
              )}
              <button
                type="button"
                onClick={() => setRows((prev) => prev.filter((r) => r.rowId !== row.rowId))}
                className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"
              >
                刪除
              </button>
            </div>
          );
        })}
        {rows.length < CUSTOM_SOCIAL_LINK_MAX && (
          <button
            type="button"
            onClick={() => {
              setRows((prev) => [...prev, { label: "", url: "", rowId: nextRowId }]);
              setNextRowId((n) => n + 1);
            }}
            className="w-fit rounded-lg border border-dashed border-border px-3 py-1.5 text-sm hover:bg-muted"
          >
            + 新增自訂連結
          </button>
        )}
        {iconError && <p className="text-sm text-danger">{iconError}</p>}
      </div>
    </div>
  );
}
