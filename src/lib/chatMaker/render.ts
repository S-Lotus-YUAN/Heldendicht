import { wrapText } from "./wrap.ts";
import type { ChatDoc, ChatItem, ChatSkin, ChatSpeaker } from "./types.ts";

/**
 * 把對話畫到 canvas。預覽跟下載用同一份程式,看到什麼就下載到什麼;不用
 * 「把 DOM 轉成圖」的做法,因為那在 Safari 上字型跟圖片常常會掉。
 *
 * 前三種樣式的配色仿常見通訊軟體,但不放任何品牌名稱與商標。
 */
export const CHAT_WIDTH = 390;
/** 內容很少時至少這麼高,看起來才像一個手機畫面。 */
const MIN_HEIGHT = 600;
/** 分張下載時,每張內容大約的高度。 */
const PAGE_HEIGHT = 780;

const HEADER_HEIGHT = 56;
const INPUT_HEIGHT = 56;
const SIDE = 12;
const AVATAR = 36;
const BUBBLE_MAX = 236;
const PAD_X = 12;
const PAD_Y = 9;
const FONT_SIZE = 15;
const LINE_HEIGHT = 22;

const SYSTEM_CJK = `"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", "Noto Sans CJK TC", sans-serif`;

type Skin = {
  label: string;
  /** null 代表用網站自存的芫荽(見 app/layout.tsx 的 --font-wuxia-body)。 */
  font: string | null;
  background: string;
  bar: string;
  barText: string;
  line: string;
  muted: string;
  mine: string;
  mineText: string;
  other: string;
  otherText: string;
  /** 泡泡外框;沒有就不畫。 */
  outline: string | null;
  noteBackground: string | null;
  noteText: string;
  radius: number;
  /** 背景紋理。 */
  texture: "paper" | "scanlines" | null;
};

export const CHAT_SKINS: Record<ChatSkin, Skin> = {
  green: {
    label: "綠色氣泡",
    font: `system-ui, -apple-system, ${SYSTEM_CJK}`,
    background: "#8cabd9",
    bar: "#8cabd9",
    barText: "#111111",
    line: "#7d9cca",
    muted: "#1f2d47",
    mine: "#8de055",
    mineText: "#111111",
    other: "#ffffff",
    otherText: "#111111",
    outline: null,
    noteBackground: "#6f8fc0",
    noteText: "#ffffff",
    radius: 18,
    texture: null,
  },
  blue: {
    label: "藍色氣泡",
    font: `system-ui, -apple-system, ${SYSTEM_CJK}`,
    background: "#ffffff",
    bar: "#f6f6f7",
    barText: "#111111",
    line: "#dddde1",
    muted: "#6b6b70",
    mine: "#0a74e8",
    mineText: "#ffffff",
    other: "#e9e9eb",
    otherText: "#111111",
    outline: null,
    noteBackground: "#f2f2f4",
    noteText: "#5c5c61",
    radius: 18,
    texture: null,
  },
  purple: {
    label: "紫色氣泡",
    font: `system-ui, -apple-system, ${SYSTEM_CJK}`,
    background: "#ffffff",
    bar: "#ffffff",
    barText: "#111111",
    line: "#e6e6e6",
    muted: "#6e6e6e",
    mine: "#6b3df5",
    mineText: "#ffffff",
    other: "#efefef",
    otherText: "#111111",
    outline: null,
    noteBackground: "#f5f5f5",
    noteText: "#5f5f5f",
    radius: 18,
    texture: null,
  },
  light: {
    label: "淺色訊息",
    font: `system-ui, -apple-system, ${SYSTEM_CJK}`,
    background: "#eceff3",
    bar: "#ffffff",
    barText: "#1d2430",
    line: "#dbe0e7",
    muted: "#626c7a",
    mine: "#2f6f8f",
    mineText: "#ffffff",
    other: "#ffffff",
    otherText: "#1d2430",
    outline: null,
    noteBackground: "#d9dfe6",
    noteText: "#4b5563",
    radius: 16,
    texture: null,
  },
  night: {
    label: "深夜訊息",
    font: `system-ui, -apple-system, ${SYSTEM_CJK}`,
    background: "#14161d",
    bar: "#1c1f29",
    barText: "#edeff5",
    line: "#2b2f3c",
    muted: "#969db0",
    mine: "#6a5acd",
    mineText: "#ffffff",
    other: "#282c39",
    otherText: "#edeff5",
    outline: null,
    noteBackground: "#22262f",
    noteText: "#a9b0c2",
    radius: 16,
    texture: null,
  },
  letter: {
    label: "宣紙傳書",
    font: null,
    background: "#efe6d2",
    bar: "#e6d9bd",
    barText: "#2e241a",
    line: "#b9a37c",
    muted: "#776547",
    mine: "#f8e3d8",
    mineText: "#4a1c18",
    other: "#fbf6e9",
    otherText: "#2e241a",
    outline: "#b9a37c",
    noteBackground: null,
    noteText: "#8a2f28",
    radius: 4,
    texture: "paper",
  },
  terminal: {
    label: "終端通訊",
    font: `ui-monospace, "SF Mono", Consolas, "Courier New", ${SYSTEM_CJK}`,
    background: "#06110d",
    bar: "#0a1b15",
    barText: "#8ff0c0",
    line: "#1f5a43",
    muted: "#63a889",
    mine: "#0f3a2a",
    mineText: "#c9ffe4",
    other: "#0a1b15",
    otherText: "#8ff0c0",
    outline: "#2a7a5b",
    noteBackground: null,
    noteText: "#e0c26a",
    radius: 0,
    texture: "scanlines",
  },
};

export type ChatImages = ReadonlyMap<string, HTMLImageElement>;

export function resolveFontFamily(skin: ChatSkin): string {
  const family = CHAT_SKINS[skin].font;
  if (family) return family;
  const site = getComputedStyle(document.documentElement).getPropertyValue("--font-wuxia-body").trim();
  return site ? `${site}, "Kaiti TC", "DFKai-SB", ${SYSTEM_CJK}` : `"Kaiti TC", "DFKai-SB", ${SYSTEM_CJK}`;
}

/** 依底色挑看得清楚的字色。 */
export function readableOn(hex: string): string {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.179 ? "#1a1a1a" : "#ffffff";
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 自訂背景時,名字、時間、旁白的顏色要跟著調整才看得清楚。 */
function skinFor(doc: ChatDoc): Skin {
  const skin = CHAT_SKINS[doc.skin];
  if (doc.bgImage) {
    return { ...skin, muted: skin.barText, noteText: skin.barText, noteBackground: skin.bar };
  }
  if (doc.bgColor) {
    const ink = readableOn(doc.bgColor);
    return { ...skin, muted: ink, noteText: ink, noteBackground: null };
  }
  return skin;
}

type Block = { gap: number; height: number; draw: (ctx: CanvasRenderingContext2D, y: number) => void };
export type ChatLayout = { blocks: Block[]; skin: Skin; family: string; images: ChatImages };

/** ctx 只用來量字寬;排好的結果可以畫到任何一張 canvas。 */
export function layoutChat(
  ctx: CanvasRenderingContext2D,
  doc: ChatDoc,
  images: ChatImages,
  family: string,
): ChatLayout {
  const skin = skinFor(doc);
  // 背景是圖片時,小字外面描一圈底色。
  const smallText = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number) => {
    if (doc.bgImage) {
      ctx.strokeStyle = skin.background;
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.strokeText(value, x, y);
    }
    ctx.fillText(value, x, y);
  };
  const speakers = new Map(doc.speakers.map((s) => [s.id, s]));
  const setFont = (c: CanvasRenderingContext2D, size: number, weight = 400) => {
    c.font = `${weight} ${size}px ${family}`;
  };
  const measure = (s: string) => ctx.measureText(s).width;

  const noteBlock = (item: Extract<ChatItem, { kind: "note" }>): Block | null => {
    if (!item.text.trim()) return null;
    setFont(ctx, 12);
    const lines = wrapText(item.text, CHAT_WIDTH - 96, measure);
    const width = Math.max(...lines.map(measure)) + 24;
    const height = lines.length * 18 + 10;
    return {
      gap: 14,
      height,
      draw: (ctx, y) => {
        if (skin.noteBackground) {
          ctx.fillStyle = skin.noteBackground;
          roundedRect(ctx, (CHAT_WIDTH - width) / 2, y, width, height, 12);
          ctx.fill();
        }
        setFont(ctx, 12);
        ctx.fillStyle = skin.noteText;
        ctx.textAlign = "center";
        lines.forEach((l, i) => ctx.fillText(l, CHAT_WIDTH / 2, y + 5 + i * 18 + 9));
        ctx.textAlign = "left";
      },
    };
  };

  const messageBlock = (
    item: Extract<ChatItem, { kind: "message" }>,
    speaker: ChatSpeaker,
    continued: boolean,
  ): Block | null => {
    const image = item.image ? images.get(item.image) : undefined;
    const hasText = item.text.trim() !== "";
    if (!image && !hasText) return null;

    const mine = speaker.side === "right";
    const showName = doc.showNames && !continued && speaker.name.trim() !== "";
    const nameHeight = showName ? 18 : 0;

    let imageWidth = 0;
    let imageHeight = 0;
    if (image) {
      const scale = Math.min(BUBBLE_MAX / image.naturalWidth, 280 / image.naturalHeight, 1);
      imageWidth = Math.max(1, image.naturalWidth * scale);
      imageHeight = Math.max(1, image.naturalHeight * scale);
    }

    setFont(ctx, FONT_SIZE);
    const lines = hasText ? wrapText(item.text.trimEnd(), BUBBLE_MAX - PAD_X * 2, measure) : [];
    const bubbleWidth = hasText ? Math.max(...lines.map(measure)) + PAD_X * 2 : 0;
    const bubbleHeight = hasText ? lines.length * LINE_HEIGHT + PAD_Y * 2 : 0;
    const between = image && hasText ? 4 : 0;
    const bodyHeight = imageHeight + between + bubbleHeight;
    const height = Math.max(nameHeight + bodyHeight, continued ? 0 : AVATAR);

    const draw = (ctx: CanvasRenderingContext2D, y: number) => {
      const avatarX = mine ? CHAT_WIDTH - SIDE - AVATAR : SIDE;
      const edge = mine ? avatarX - 8 : avatarX + AVATAR + 8;
      const leftOf = (w: number) => (mine ? edge - w : edge);

      if (!continued) drawAvatar(ctx, speaker, avatarX, y);
      if (showName) {
        setFont(ctx, 12);
        ctx.fillStyle = skin.muted;
        ctx.textAlign = mine ? "right" : "left";
        smallText(ctx, speaker.name, edge, y + 7);
        ctx.textAlign = "left";
      }

      let top = y + nameHeight;
      if (image) {
        const x = leftOf(imageWidth);
        ctx.save();
        roundedRect(ctx, x, top, imageWidth, imageHeight, Math.min(skin.radius, 12));
        ctx.clip();
        ctx.drawImage(image, x, top, imageWidth, imageHeight);
        ctx.restore();
        top += imageHeight + between;
      }
      if (hasText) {
        const x = leftOf(bubbleWidth);
        const fill = doc.tintBubbles ? speaker.color : mine ? skin.mine : skin.other;
        ctx.fillStyle = fill;
        roundedRect(ctx, x, top, bubbleWidth, bubbleHeight, skin.radius);
        ctx.fill();
        if (skin.outline) {
          ctx.strokeStyle = skin.outline;
          ctx.lineWidth = 1;
          roundedRect(ctx, x + 0.5, top + 0.5, bubbleWidth - 1, bubbleHeight - 1, skin.radius);
          ctx.stroke();
        }
        setFont(ctx, FONT_SIZE);
        ctx.fillStyle = doc.tintBubbles ? readableOn(fill) : mine ? skin.mineText : skin.otherText;
        lines.forEach((l, i) =>
          ctx.fillText(l, x + PAD_X, top + PAD_Y + i * LINE_HEIGHT + LINE_HEIGHT / 2),
        );
      }

      // 時間與已讀放在泡泡外側、貼齊底部。
      const meta = [doc.showRead && mine ? "已讀" : "", item.time.trim()].filter(Boolean);
      if (meta.length > 0) {
        const lastWidth = hasText ? bubbleWidth : imageWidth;
        const bottom = y + nameHeight + bodyHeight;
        setFont(ctx, 10.5);
        ctx.fillStyle = skin.muted;
        ctx.textAlign = mine ? "right" : "left";
        const x = mine ? edge - lastWidth - 6 : edge + lastWidth + 6;
        meta.forEach((m, i) => smallText(ctx, m, x, bottom - 7 - (meta.length - 1 - i) * 13));
        ctx.textAlign = "left";
      }
    };
    return { gap: continued ? 5 : 14, height, draw };
  };

  const drawAvatar = (
    ctx: CanvasRenderingContext2D,
    speaker: ChatSpeaker,
    x: number,
    y: number,
  ) => {
    const image = speaker.avatar ? images.get(speaker.avatar) : undefined;
    const radius = skin.radius >= 12 ? AVATAR / 2 : skin.radius;
    ctx.save();
    roundedRect(ctx, x, y, AVATAR, AVATAR, radius);
    ctx.clip();
    ctx.fillStyle = speaker.color;
    ctx.fillRect(x, y, AVATAR, AVATAR);
    if (image) {
      ctx.drawImage(image, x, y, AVATAR, AVATAR);
    } else {
      setFont(ctx, 16, 600);
      ctx.fillStyle = readableOn(speaker.color);
      ctx.textAlign = "center";
      ctx.fillText(Array.from(speaker.name.trim())[0] ?? "?", x + AVATAR / 2, y + AVATAR / 2 + 1);
    }
    ctx.restore();
  };

  const blocks: Block[] = [];
  let previous: string | null = null;
  for (const item of doc.items) {
    if (item.kind === "note") {
      const block = noteBlock(item);
      if (block) {
        blocks.push(block);
        previous = null;
      }
      continue;
    }
    const speaker = speakers.get(item.speakerId);
    const block = speaker && messageBlock(item, speaker, previous === speaker.id);
    if (block) {
      blocks.push(block);
      previous = item.speakerId;
    }
  }
  return { blocks, skin, family, images };
}

/** 分張:在訊息之間切開,不會把一則訊息切成兩半。 */
export function paginate(blocks: { gap: number; height: number }[], pageHeight = PAGE_HEIGHT) {
  const pages: { from: number; to: number }[] = [];
  let from = 0;
  let used = 0;
  blocks.forEach((block, i) => {
    if (i > from && used + block.gap + block.height > pageHeight) {
      pages.push({ from, to: i });
      from = i;
      used = 0;
    }
    used += block.gap + block.height;
  });
  pages.push({ from, to: blocks.length });
  return pages;
}

function chatTitle(doc: ChatDoc): string {
  if (doc.title.trim()) return doc.title.trim();
  const others = doc.speakers.filter((s) => s.side === "left").map((s) => s.name.trim());
  return others.filter(Boolean).join("、") || "對話";
}

export function pageHeightOf(
  layout: ChatLayout,
  doc: ChatDoc,
  page: { from: number; to: number },
  minHeight = MIN_HEIGHT,
): number {
  const content = layout.blocks
    .slice(page.from, page.to)
    .reduce((sum, b) => sum + b.gap + b.height, 0);
  return Math.max(minHeight, HEADER_HEIGHT + content + 18 + (doc.showInputBar ? INPUT_HEIGHT : 0));
}

/**
 * 一個手機畫面鋪一次(置中裁切)。長圖往下接的時候上下翻轉,接縫才不明顯,
 * 也不會把圖放大成好幾倍。
 */
function drawBackgroundImage(ctx: CanvasRenderingContext2D, image: HTMLImageElement, height: number) {
  const tile = Math.min(height - HEADER_HEIGHT, PAGE_HEIGHT);
  const scale = Math.max(CHAT_WIDTH / image.naturalWidth, tile / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const drawn = image.naturalHeight * scale;
  for (let i = 0, top = HEADER_HEIGHT; top < height; i++, top += tile) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, CHAT_WIDTH, tile);
    ctx.clip();
    ctx.translate(CHAT_WIDTH / 2, top + tile / 2);
    if (i % 2) ctx.scale(1, -1);
    ctx.drawImage(image, -width / 2, -drawn / 2, width, drawn);
    ctx.restore();
  }
}

export function drawPage(
  ctx: CanvasRenderingContext2D,
  layout: ChatLayout,
  doc: ChatDoc,
  page: { from: number; to: number },
  height: number,
) {
  const { skin, family } = layout;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = doc.bgColor ?? skin.background;
  ctx.fillRect(0, 0, CHAT_WIDTH, height);
  const picture = doc.bgImage ? layout.images.get(doc.bgImage) : undefined;
  if (picture) {
    drawBackgroundImage(ctx, picture, height);
    ctx.globalAlpha = doc.bgFade;
    ctx.fillStyle = skin.background;
    ctx.fillRect(0, 0, CHAT_WIDTH, height);
    ctx.globalAlpha = 1;
  } else if (doc.bgColor) {
    // 自選底色時不疊紋理。
  } else if (skin.texture === "scanlines") {
    ctx.fillStyle = "rgba(143, 240, 192, 0.035)";
    for (let y = 0; y < height; y += 4) ctx.fillRect(0, y, CHAT_WIDTH, 1);
  } else if (skin.texture === "paper") {
    ctx.fillStyle = "rgba(138, 47, 40, 0.10)";
    for (let x = 30; x < CHAT_WIDTH; x += 30) ctx.fillRect(x, HEADER_HEIGHT, 0.75, height);
  }

  let y = HEADER_HEIGHT;
  for (const block of layout.blocks.slice(page.from, page.to)) {
    y += block.gap;
    block.draw(ctx, y);
    y += block.height;
  }

  // 頂端列
  ctx.fillStyle = skin.bar;
  ctx.fillRect(0, 0, CHAT_WIDTH, HEADER_HEIGHT);
  ctx.fillStyle = skin.line;
  ctx.fillRect(0, HEADER_HEIGHT - 1, CHAT_WIDTH, 1);
  ctx.strokeStyle = skin.barText;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(24, 20);
  ctx.lineTo(16, 28);
  ctx.lineTo(24, 36);
  ctx.stroke();
  ctx.fillStyle = skin.barText;
  for (const dx of [0, 6, 12]) {
    ctx.beginPath();
    ctx.arc(CHAT_WIDTH - 32 + dx, 28, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = `600 16px ${family}`;
  ctx.textAlign = "center";
  const count = doc.speakers.length > 2 ? ` (${doc.speakers.length})` : "";
  let title = chatTitle(doc);
  while (title.length > 1 && ctx.measureText(title + count).width > CHAT_WIDTH - 110) {
    title = `${Array.from(title.replace(/…$/, "")).slice(0, -1).join("")}…`;
  }
  ctx.fillText(title + count, CHAT_WIDTH / 2, 28);
  ctx.textAlign = "left";

  if (doc.showInputBar) {
    const top = height - INPUT_HEIGHT;
    ctx.fillStyle = skin.bar;
    ctx.fillRect(0, top, CHAT_WIDTH, INPUT_HEIGHT);
    ctx.fillStyle = skin.line;
    ctx.fillRect(0, top, CHAT_WIDTH, 1);
    ctx.fillStyle = skin.background;
    roundedRect(ctx, 14, top + 10, CHAT_WIDTH - 72, 36, Math.min(18, skin.radius * 2));
    ctx.fill();
    // 輸入列有自己的底色,文字不能跟著自訂背景換色。
    ctx.fillStyle = CHAT_SKINS[doc.skin].muted;
    ctx.font = `400 14px ${family}`;
    ctx.fillText("輸入訊息…", 28, top + 28);
    ctx.fillStyle = skin.texture ? skin.noteText : skin.mine;
    ctx.beginPath();
    ctx.moveTo(CHAT_WIDTH - 42, top + 19);
    ctx.lineTo(CHAT_WIDTH - 20, top + 28);
    ctx.lineTo(CHAT_WIDTH - 42, top + 37);
    ctx.lineTo(CHAT_WIDTH - 37, top + 28);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * 手機瀏覽器(尤其 iOS)的 canvas 有面積與邊長上限,超過會直接變成空白圖,
 * 所以太長的對話要自動降低倍率。
 */
export function safeScale(height: number, wanted: number): number {
  return Math.min(wanted, 16_000 / height, Math.sqrt(16_000_000 / (CHAT_WIDTH * height)));
}
