/** 圖片裡用到的顏色變數。單獨一張 SVG 讀不到網站的 CSS,要先把目前主題的值寫進去。 */
const COLOR_VARS = [
  "--background",
  "--surface",
  "--border",
  "--foreground",
  "--muted-foreground",
];
/** 手機瀏覽器的畫布上限大約是 1600 萬像素、單邊 8192,超過會變成空白圖。 */
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 8192;

/** 把畫面上的家族樹轉成 PNG 並下載。 */
export async function downloadSvgAsPng(
  svg: SVGSVGElement,
  width: number,
  height: number,
  fileName: string,
): Promise<void> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.removeAttribute("class");
  const theme = getComputedStyle(document.documentElement);
  clone.setAttribute(
    "style",
    COLOR_VARS.map((name) => `${name}:${theme.getPropertyValue(name).trim()}`).join(";"),
  );
  // 選取中的框只是操作提示,不要印進圖片。
  for (const el of clone.querySelectorAll("[data-selected]")) {
    el.setAttribute("stroke", "var(--border)");
    el.setAttribute("stroke-width", "1.5");
  }

  const source = new XMLSerializer().serializeToString(clone);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  await image.decode();

  const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (width * height)), MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas context");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("toBlob failed");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${fileName.replace(/[\\/:*?"<>|]/g, " ").trim() || "家族樹"}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
