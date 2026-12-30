import { DEFAULT_CROP, visibleRect, type ImageCrop } from "../imageCrop.ts";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const AVATAR_SIZE = 160;
const AVATAR_SOURCE_SIZE = 640;

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toDataUrl(canvas: HTMLCanvasElement, sourceType: string): string {
  // 透明圖(貼圖)要保留 PNG,其他轉 JPEG 比較省 localStorage 空間。
  return sourceType === "image/jpeg"
    ? canvas.toDataURL("image/jpeg", 0.85)
    : canvas.toDataURL("image/png");
}

function assertUsable(blob: Blob) {
  if (!blob.type.startsWith("image/")) throw new Error("請選擇圖片檔。");
  if (blob.size > MAX_FILE_BYTES) throw new Error("圖片太大了,請選 20MB 以下的檔案。");
}

/** 頭貼的原圖:只縮小不裁切,之後才能重新調整範圍。 */
export async function toAvatarSourceDataUrl(blob: Blob): Promise<string> {
  assertUsable(blob);
  const img = await decode(blob);
  const scale = Math.min(1, AVATAR_SOURCE_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  // 沒有透明部分的圖轉 JPEG,不然照片存成 PNG 很快塞滿 localStorage。
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let opaque = true;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 255) {
      opaque = false;
      break;
    }
  }
  return toDataUrl(canvas, opaque ? "image/jpeg" : "image/png");
}

/** 照指定範圍裁成正方形的頭貼;沒指定就取正中間。 */
export async function cropAvatar(source: string, crop: ImageCrop | null = null): Promise<string> {
  const img = new Image();
  img.src = source;
  await img.decode();
  const { naturalWidth: w, naturalHeight: h } = img;
  const rect = visibleRect(w / h, { aspect: 1 }, crop ?? DEFAULT_CROP);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = AVATAR_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, rect.left * w, rect.top * h, rect.width * w, rect.height * h, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  return toDataUrl(canvas, source.startsWith("data:image/jpeg") ? "image/jpeg" : "image/png");
}

/** 聊天背景:縮小後一律轉 JPEG,省 localStorage 空間。 */
export async function toBackgroundDataUrl(blob: Blob): Promise<string> {
  assertUsable(blob);
  const img = await decode(blob);
  const scale = Math.min(1, 1170 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  // JPEG 沒有透明度,先鋪白底。
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** 訊息裡的圖片:維持比例縮小。 */
export async function toMessageImageDataUrl(blob: Blob): Promise<string> {
  assertUsable(blob);
  const img = await decode(blob);
  const max = blob.type === "image/jpeg" ? 800 : 480;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return toDataUrl(canvas, blob.type);
}

const loaded = new Map<string, Promise<HTMLImageElement | null>>();

/** 把 data URL 解碼好備用;同一張只解一次。壞掉的圖略過,不讓整張畫不出來。 */
export async function loadImages(sources: Iterable<string>): Promise<Map<string, HTMLImageElement>> {
  const wanted = new Set(sources);
  for (const key of loaded.keys()) if (!wanted.has(key)) loaded.delete(key);
  const entries = await Promise.all(
    [...wanted].map(async (src) => {
      let pending = loaded.get(src);
      if (!pending) {
        const img = new Image();
        img.src = src;
        pending = img.decode().then(
          () => img,
          () => null,
        );
        loaded.set(src, pending);
      }
      return [src, await pending] as const;
    }),
  );
  return new Map(entries.filter((e): e is [string, HTMLImageElement] => e[1] !== null));
}
