/**
 * 個人檔案頁的外部社群連結——固定幾個已知平台,存成 profiles.social_links
 * 這個 jsonb 欄位(key -> 連結網址),編輯表單跟公開頁面的按鈕列共用同一份
 * 平台清單,不要兩邊各自硬寫一次。
 */
export const SOCIAL_PLATFORMS = [
  { key: "x", label: "X (Twitter)" },
  { key: "instagram", label: "Instagram" },
  { key: "plurk", label: "Plurk" },
  { key: "discord", label: "Discord" },
  { key: "other", label: "其他連結" },
] as const;

export type SocialPlatformKey = (typeof SOCIAL_PLATFORMS)[number]["key"];
export type SocialLinks = Partial<Record<SocialPlatformKey, string>>;

export function parseSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object") return {};
  const result: SocialLinks = {};
  for (const { key } of SOCIAL_PLATFORMS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw === "string" && /^https?:\/\//i.test(raw)) result[key] = raw;
  }
  return result;
}
