/**
 * 圖片的「顯示範圍」:原圖不裁切,只記住要對準哪裡、放大多少。
 *
 * 範圍直接寫在 Storage 檔名尾端(例如 `banner-1735-x500y300z150.jpg`),
 * 不另外開資料庫欄位——圖片網址本來就會送到每一個顯示的地方(卡片、
 * 頭貼、RPC 回傳的清單),從網址就能還原範圍,不用逐一改查詢與權限。
 * 改範圍等於換一個檔名,權限檢查跟換圖完全相同。
 *
 * x / y:跟 CSS object-position 的百分比同義(0 靠左/上,100 靠右/下),
 * 同一組數字套在任何比例的框都成立。zoom:1 是剛好填滿框。
 */
export type ImageCrop = { x: number; y: number; zoom: number };

export const DEFAULT_CROP: ImageCrop = { x: 50, y: 50, zoom: 1 };
export const MAX_ZOOM = 4;

const CROP_PATTERN = /-x(\d{1,4})y(\d{1,4})z(\d{3})(?=\.[a-z0-9]{1,10}(?:\?|$))/;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 從 Storage 路徑或圖片網址讀出顯示範圍;沒有設定過就回傳 null。 */
export function parseImageCrop(pathOrUrl: string | null | undefined): ImageCrop | null {
  const match = pathOrUrl?.match(CROP_PATTERN);
  if (!match) return null;
  return {
    x: clamp(Number(match[1]) / 10, 0, 100),
    y: clamp(Number(match[2]) / 10, 0, 100),
    zoom: clamp(Number(match[3]) / 100, 1, MAX_ZOOM),
  };
}

/** 檔名尾端的範圍標記;crop 是 null 代表不指定範圍。數字不合法時回傳 undefined。 */
export function cropSuffix(crop: ImageCrop | null): string | undefined {
  if (crop === null) return "";
  if (![crop.x, crop.y, crop.zoom].every(Number.isFinite)) return undefined;
  const x = Math.round(clamp(crop.x, 0, 100) * 10);
  const y = Math.round(clamp(crop.y, 0, 100) * 10);
  const zoom = Math.round(clamp(crop.zoom, 1, MAX_ZOOM) * 100);
  return `-x${x}y${y}z${zoom}`;
}

export type CropFrame = {
  label: string;
  /** 寬 ÷ 高 */
  aspect: number;
  round?: boolean;
  /** 框只限制最大高度:圖片比框更扁時,框會跟著圖片變扁(時間軸配圖)。 */
  shrinkToImage?: boolean;
};

/** 某個框在原圖上看得到的區域,單位是原圖寬高的比例(0–1)。 */
export function visibleRect(
  imageAspect: number,
  frame: Pick<CropFrame, "aspect" | "shrinkToImage">,
  crop: ImageCrop,
): { left: number; top: number; width: number; height: number } {
  const aspect = frame.shrinkToImage ? Math.max(frame.aspect, imageAspect) : frame.aspect;
  const width = Math.min(1, aspect / imageAspect) / crop.zoom;
  const height = Math.min(1, imageAspect / aspect) / crop.zoom;
  return {
    left: (crop.x / 100) * (1 - width),
    top: (crop.y / 100) * (1 - height),
    width,
    height,
  };
}

/**
 * 各種圖片實際會出現的框。改版面比例時要一起改這裡,編輯器畫的框才會準:
 * - 世界觀橫幅:WorldHero(有設定範圍時);首頁推薦與 WorldCard 的比例落在這三個框之間
 * - 個人頁橫幅:/u/[username] 的 h-48 / sm:h-64
 * - 條目封面:NodeHero 的 16/5;沒有頭貼時 NodeInfobox 也會拿來當方形縮圖
 */
export const CROP_FRAMES = {
  worldBanner: [
    { label: "手機", aspect: 3 / 2 },
    { label: "平板", aspect: 5 / 2 },
    { label: "電腦", aspect: 4 },
  ],
  profileBanner: [
    { label: "手機", aspect: 390 / 192 },
    { label: "平板", aspect: 820 / 256 },
    { label: "電腦", aspect: 1440 / 256 },
  ],
  avatar: [{ label: "頭貼", aspect: 1, round: true }],
  personaAvatar: [
    { label: "頭貼", aspect: 1, round: true },
    { label: "輪播(手機)", aspect: 2.5 },
    { label: "輪播(電腦)", aspect: 0.65 },
  ],
  nodeImage: [
    { label: "橫幅(各裝置相同)", aspect: 16 / 5 },
    { label: "側欄縮圖", aspect: 1 },
  ],
  characterCover: [{ label: "橫幅(各裝置相同)", aspect: 16 / 5 }],
  timelineImage: [
    { label: "手機", aspect: 1.1, shrinkToImage: true },
    { label: "電腦", aspect: 2.8, shrinkToImage: true },
  ],
} satisfies Record<string, CropFrame[]>;
