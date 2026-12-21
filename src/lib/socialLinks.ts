/**
 * 個人檔案頁的外部社群連結——存成 profiles.social_links 這個 jsonb 欄位,
 * 編輯表單跟公開頁面的按鈕列共用同一份平台清單,不要兩邊各自硬寫一次。
 *
 * jsonb 形狀:
 *   { [平台 key]: 連結網址, icons?: { [平台 key]: 圖示路徑 }, custom?: [{ label, url, icon? }] }
 * 已知平台沿用原本的「key -> 網址」寫法(舊資料不用遷移);custom 是使用者
 * 自訂名稱的連結;內建平台(icons)和自訂連結都可以附一張自己上傳的小圖示(存在 profile-media 這個
 * 公開 bucket,路徑為 `<user id>/social-icon-<時間戳>.<副檔名>`)。
 */
export const SOCIAL_PLATFORMS = [
  { key: "x", label: "X (Twitter)", placeholder: "https://x.com/..." },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/..." },
  { key: "threads", label: "Threads", placeholder: "https://www.threads.net/@..." },
  { key: "facebook", label: "Facebook", placeholder: "https://www.facebook.com/..." },
  { key: "plurk", label: "Plurk", placeholder: "https://www.plurk.com/..." },
  { key: "bluesky", label: "Bluesky", placeholder: "https://bsky.app/profile/..." },
  { key: "discord", label: "Discord", placeholder: "Discord 使用者名稱 / ID 或 https://" },
  { key: "youtube", label: "YouTube", placeholder: "https://www.youtube.com/@..." },
  { key: "twitch", label: "Twitch", placeholder: "https://www.twitch.tv/..." },
  { key: "pixiv", label: "pixiv", placeholder: "https://www.pixiv.net/users/..." },
  { key: "tumblr", label: "Tumblr", placeholder: "https://....tumblr.com" },
  { key: "patreon", label: "Patreon", placeholder: "https://www.patreon.com/..." },
  { key: "kofi", label: "Ko-fi", placeholder: "https://ko-fi.com/..." },
  { key: "github", label: "GitHub", placeholder: "https://github.com/..." },
  { key: "website", label: "個人網站", placeholder: "https://..." },
  { key: "other", label: "其他連結", placeholder: "https://..." },
] as const;

export type SocialPlatformKey = (typeof SOCIAL_PLATFORMS)[number]["key"];
export type SocialLinks = Partial<Record<SocialPlatformKey, string>>;

/** 表單欄位名稱,例如 social_instagram。 */
export function socialFieldName(key: SocialPlatformKey): string {
  return `social_${key}`;
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

export function parseSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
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

export const CUSTOM_SOCIAL_LINK_MAX = 5;
export const CUSTOM_SOCIAL_LABEL_MAX = 20;
export const SOCIAL_ICON_PATH_PREFIX = "social-icon-";

export type CustomSocialLink = { label: string; url: string; icon?: string };

/** 自訂圖示的 Storage 路徑格式,公開頁面只信任符合這個格式的值。 */
const SOCIAL_ICON_PATH_PATTERN = /^[0-9a-zA-Z-]+\/social-icon-[0-9a-zA-Z_-]+\.(png|jpg|webp)$/;

export function isSocialIconPath(value: string): boolean {
  return SOCIAL_ICON_PATH_PATTERN.test(value);
}

export type SocialIcons = Partial<Record<SocialPlatformKey, string>>;

/** 內建平台的自訂圖示(social_links.icons),只保留格式正確的路徑。 */
export function parseSocialIcons(value: unknown): SocialIcons {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const icons = (value as Record<string, unknown>).icons;
  if (!icons || typeof icons !== "object" || Array.isArray(icons)) return {};
  const result: SocialIcons = {};
  for (const { key } of SOCIAL_PLATFORMS) {
    const raw = (icons as Record<string, unknown>)[key];
    if (typeof raw === "string" && isSocialIconPath(raw)) result[key] = raw;
  }
  return result;
}

/** 表單裡內建平台圖示的隱藏欄位名稱,例如 icon_instagram。 */
export function socialIconFieldName(key: SocialPlatformKey): string {
  return `icon_${key}`;
}

export function parseCustomSocialLinks(value: unknown): CustomSocialLink[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const list = (value as Record<string, unknown>).custom;
  if (!Array.isArray(list)) return [];
  const result: CustomSocialLink[] = [];
  for (const item of list) {
    if (result.length >= CUSTOM_SOCIAL_LINK_MAX) break;
    if (!item || typeof item !== "object") continue;
    const { label, url, icon } = item as Record<string, unknown>;
    if (typeof label !== "string" || typeof url !== "string") continue;
    const trimmedLabel = label.trim().slice(0, CUSTOM_SOCIAL_LABEL_MAX);
    const trimmedUrl = url.trim();
    if (!trimmedLabel || !isHttpUrl(trimmedUrl)) continue;
    const link: CustomSocialLink = { label: trimmedLabel, url: trimmedUrl };
    if (typeof icon === "string" && isSocialIconPath(icon)) link.icon = icon;
    result.push(link);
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
