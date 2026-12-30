import {
  CHAT_WIDTH,
  drawPage,
  layoutChat,
  pageHeightOf,
  paginate,
  resolveFontFamily,
  safeScale,
  type ChatLayout,
} from "./render";
import { loadImages } from "./image";
import type { ChatDoc } from "./types";

const EXPORT_SCALE = 3;
/** 低於這個倍率,放大看會糊,要提醒使用者改用分張。 */
const READABLE_SCALE = 1.5;

async function prepare(doc: ChatDoc) {
  const family = resolveFontFamily(doc.skin);
  const sources: string[] = [];
  if (doc.bgImage) sources.push(doc.bgImage);
  for (const s of doc.speakers) if (s.avatar) sources.push(s.avatar);
  for (const i of doc.items) if (i.kind === "message" && i.image) sources.push(i.image);
  const [images] = await Promise.all([
    loadImages(sources),
    // 自存字型只在用到時才下載,量字寬之前要先等它好;抓不到就用備援字型。
    document.fonts.load(`16px ${family}`, "字").catch(() => []),
  ]);
  const ctx = document.createElement("canvas").getContext("2d")!;
  return layoutChat(ctx, doc, images, family);
}

type Page = { from: number; to: number };

/** 把一頁畫進 canvas,回傳實際用的倍率。 */
function paint(
  canvas: HTMLCanvasElement,
  layout: ChatLayout,
  doc: ChatDoc,
  page: Page,
  wanted: number,
  minHeight?: number,
) {
  const height = pageHeightOf(layout, doc, page, minHeight);
  const scale = safeScale(height, wanted);
  canvas.width = Math.floor(CHAT_WIDTH * scale);
  canvas.height = Math.floor(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  drawPage(ctx, layout, doc, page, height);
  return scale;
}

/** 預覽:整段畫在同一張 canvas 上。isStale 為真代表內容又改了,放棄這次。 */
export async function renderPreview(canvas: HTMLCanvasElement, doc: ChatDoc, isStale: () => boolean) {
  const layout = await prepare(doc);
  if (isStale()) return;
  // 預覽下面接的是真的輸入框,所以不畫圖片裡那條裝飾用的輸入列。
  const shown = { ...doc, showInputBar: false };
  const page = { from: 0, to: layout.blocks.length };
  paint(canvas, layout, shown, page, Math.min(2, window.devicePixelRatio || 1), 360);
}

/** 下載用的 PNG。split 會在訊息之間切成多張手機畫面大小的圖。 */
export async function renderImages(
  doc: ChatDoc,
  split: boolean,
): Promise<{ blobs: Blob[]; reduced: boolean }> {
  const layout = await prepare(doc);
  const pages = split ? paginate(layout.blocks) : [{ from: 0, to: layout.blocks.length }];
  const blobs: Blob[] = [];
  let reduced = false;
  for (const page of pages) {
    const canvas = document.createElement("canvas");
    if (paint(canvas, layout, doc, page, EXPORT_SCALE) < READABLE_SCALE) reduced = true;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("圖片產生失敗,請減少訊息或改用分成多張。");
    blobs.push(blob);
    // iOS 對 canvas 總記憶體有上限,用完馬上放掉。
    canvas.width = canvas.height = 0;
  }
  return { blobs, reduced };
}
