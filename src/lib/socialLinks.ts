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

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function parseSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object") return {};
  const result: SocialLinks = {};
  for (const { key } of SOCIAL_PLATFORMS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (isHttpUrl(trimmed)) {
      result[key] = trimmed;
    } else if (key === "discord" && trimmed.length <= 100 && !/[\s<>]/.test(trimmed)) {
      // 個人頁的 Discord 常填使用者名稱或 ID，不強制要是網址
      result[key] = trimmed;
    }
  }
  return result;
}

/**
 * 世界觀主頁的外部社群入口（存成 worlds.social_links jsonb）。
 */
export const WORLD_SOCIAL_PLATFORMS = [
  { key: "discord", label: "Discord 伺服器", placeholder: "https://discord.gg/..." },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/... 或 @帳號" },
  { key: "facebook", label: "Facebook 社團 / 貼文", placeholder: "https://www.facebook.com/..." },
  { key: "website", label: "官方網站 / GitHub Pages", placeholder: "https://..." },
] as const;

export type WorldSocialPlatformKey = (typeof WORLD_SOCIAL_PLATFORMS)[number]["key"];
export type WorldSocialLinks = Partial<Record<WorldSocialPlatformKey, string>>;

export function parseWorldSocialLinks(value: unknown): WorldSocialLinks {
  if (!value || typeof value !== "object") return {};
  const result: WorldSocialLinks = {};
  for (const { key } of WORLD_SOCIAL_PLATFORMS) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (isHttpUrl(trimmed)) {
      result[key] = trimmed;
    } else if (key === "instagram" && /^@?[a-zA-Z0-9._]{1,30}$/.test(trimmed)) {
      result[key] = trimmed;
    }
  }
  return result;
}

/** 把 Instagram 的 @帳號轉成對應網址；已是 http(s) 網址則原樣回傳。 */
export function resolveWorldSocialHref(key: WorldSocialPlatformKey, value: string): string | null {
  if (isHttpUrl(value)) return value;
  if (key === "instagram" && /^@?[a-zA-Z0-9._]{1,30}$/.test(value)) {
    return `https://instagram.com/${value.replace(/^@/, "")}`;
  }
  return null;
}
