import { getProfileMediaPublicUrl } from "./profileMedia.ts";
import { isOwnedStoragePath } from "./storagePath.ts";

/** 首頁文字卡片的圖片放在公開的 profile-media bucket,跟使用者 id 開頭的資料夾分開。 */
export const SITE_CARD_IMAGE_PREFIX = "site/card-";

// 跟 MarkdownText 的 URL_IMAGE_LINE 一樣,整行只有一張圖片才算。
const IMAGE_LINE = /^\s*!\[[^\]]*\]\((https?:\/\/[^\s()]+)\)\s*$/gm;

function imageUrls(content: string): string[] {
  return Array.from(content.matchAll(IMAGE_LINE), (m) => m[1]);
}

/** 內文的第一張圖片,分享連結時當預覽圖。 */
export function firstImageUrl(content: string): string | null {
  return imageUrls(content)[0] ?? null;
}

/** 內文裡由站務直接上傳的圖片(不含外部網址),回傳 Storage 路徑。 */
export function uploadedCardImagePaths(content: string): string[] {
  const base = getProfileMediaPublicUrl(SITE_CARD_IMAGE_PREFIX)!.slice(
    0,
    -SITE_CARD_IMAGE_PREFIX.length,
  );
  return imageUrls(content)
    .filter((url) => url.startsWith(base))
    .map((url) => url.slice(base.length))
    .filter((path) => isOwnedStoragePath(path, SITE_CARD_IMAGE_PREFIX));
}
