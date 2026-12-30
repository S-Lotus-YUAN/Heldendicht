import { MAX_ZOOM, type ImageCrop } from "../imageCrop.ts";

/**
 * 角色對話畫面產生器的資料。全部只存在使用者自己的瀏覽器(localStorage),
 * 不會送到伺服器。圖片一律先縮小、轉成 data URL,重新整理後還在,畫到
 * canvas 上也不會有跨網域限制。
 */
export type ChatSkin = "green" | "blue" | "purple" | "light" | "night" | "letter" | "terminal";

export type ChatSpeaker = {
  id: string;
  name: string;
  /** right 是「自己」那一側,left 是對方。 */
  side: "left" | "right";
  color: string;
  avatar: string | null;
  /** 頭貼裁切前的原圖與目前的範圍,重新裁切時用。 */
  avatarSource: string | null;
  avatarCrop: ImageCrop | null;
};

export type ChatItem =
  | {
      id: string;
      kind: "message";
      speakerId: string;
      text: string;
      time: string;
      image: string | null;
    }
  | { id: string; kind: "note"; text: string };

export type ChatDoc = {
  version: 1;
  title: string;
  skin: ChatSkin;
  showNames: boolean;
  showRead: boolean;
  showInputBar: boolean;
  /** 泡泡改用各角色的代表色,而不是樣式預設的顏色。 */
  tintBubbles: boolean;
  /** 自訂背景;都是 null 就用樣式本身的底色。有圖片時顏色不生效。 */
  bgColor: string | null;
  bgImage: string | null;
  /** 背景圖片蓋上樣式底色的程度,0–0.9。 */
  bgFade: number;
  speakers: ChatSpeaker[];
  items: ChatItem[];
};

export const CHAT_STORAGE_KEY = "heldendicht-chat-maker";
export const MAX_SPEAKERS = 20;
export const MAX_ITEMS = 300;
export const MAX_TEXT_LENGTH = 2000;
export const MAX_NAME_LENGTH = 30;

export const SPEAKER_COLORS = [
  "#3f7d6b",
  "#b4553f",
  "#4a6fa5",
  "#8a5a9e",
  "#b98a2f",
  "#5b6b7a",
];

export function newId(): string {
  // crypto.randomUUID 只有 https/localhost 才有,區網測試會沒有。
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export type SpeakerInput = Partial<Pick<ChatSpeaker, "avatar" | "avatarSource" | "avatarCrop" | "side">> & {
  name: string;
};

export function createSpeaker(
  existing: ChatSpeaker[],
  input: SpeakerInput,
): ChatSpeaker {
  return {
    id: newId(),
    name: input.name.slice(0, MAX_NAME_LENGTH),
    // 第一個角色當自己(右側),之後加的都當對方。
    side: input.side ?? (existing.some((s) => s.side === "right") ? "left" : "right"),
    color: SPEAKER_COLORS[existing.length % SPEAKER_COLORS.length],
    avatar: input.avatar ?? null,
    avatarSource: input.avatarSource ?? null,
    avatarCrop: input.avatarCrop ?? null,
  };
}

export function createEmptyDoc(): ChatDoc {
  return {
    version: 1,
    title: "",
    skin: "light",
    showNames: true,
    showRead: false,
    showInputBar: true,
    tintBubbles: false,
    bgColor: null,
    bgImage: null,
    bgFade: 0.2,
    speakers: [],
    items: [],
  };
}

export function createSampleDoc(): ChatDoc {
  const me = createSpeaker([], { name: "角色甲" });
  const other = createSpeaker([me], { name: "角色乙" });
  const message = (speaker: ChatSpeaker, text: string, time: string): ChatItem => ({
    id: newId(),
    kind: "message",
    speakerId: speaker.id,
    text,
    time,
    image: null,
  });
  return {
    ...createEmptyDoc(),
    speakers: [me, other],
    items: [
      { id: newId(), kind: "note", text: "今天" },
      message(other, "你到了嗎？", "21:04"),
      message(me, "快了，橋那邊的燈全熄了，我繞路。", "21:06"),
      message(other, "等等。", "21:06"),
      message(other, "那座橋上個月就斷了。", "21:07"),
    ],
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const image = (v: unknown) =>
  typeof v === "string" && /^data:image\/(png|jpeg);base64,/.test(v) ? v : null;

function parseCrop(v: unknown): ImageCrop | null {
  if (!isRecord(v)) return null;
  const { x, y, zoom } = v;
  if (typeof x !== "number" || typeof y !== "number" || typeof zoom !== "number") return null;
  return { x, y, zoom: Math.min(MAX_ZOOM, Math.max(1, zoom)) };
}

/** 讀回存檔。格式對不上的部分丟掉,整份壞掉就回傳 null。 */
export function parseChatDoc(raw: string | null): ChatDoc | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.version !== 1) return null;
  if (!Array.isArray(data.speakers) || !Array.isArray(data.items)) return null;

  const speakers: ChatSpeaker[] = data.speakers
    .filter(isRecord)
    .filter((s) => typeof s.id === "string")
    .slice(0, MAX_SPEAKERS)
    .map((s) => ({
      id: s.id as string,
      name: text(s.name, MAX_NAME_LENGTH),
      side: s.side === "right" ? "right" : "left",
      color: /^#[0-9a-f]{6}$/i.test(String(s.color)) ? String(s.color) : SPEAKER_COLORS[0],
      avatar: image(s.avatar),
      avatarSource: image(s.avatarSource),
      avatarCrop: parseCrop(s.avatarCrop),
    }));
  const speakerIds = new Set(speakers.map((s) => s.id));

  const items: ChatItem[] = [];
  for (const i of data.items.filter(isRecord).slice(0, MAX_ITEMS)) {
    if (typeof i.id !== "string") continue;
    if (i.kind === "note") {
      items.push({ id: i.id, kind: "note", text: text(i.text, MAX_TEXT_LENGTH) });
    } else if (i.kind === "message" && speakerIds.has(String(i.speakerId))) {
      items.push({
        id: i.id,
        kind: "message",
        speakerId: String(i.speakerId),
        text: text(i.text, MAX_TEXT_LENGTH),
        time: text(i.time, 20),
        image: image(i.image),
      });
    }
  }

  const skins: ChatSkin[] = ["green", "blue", "purple", "light", "night", "letter", "terminal"];
  return {
    version: 1,
    title: text(data.title, 60),
    skin: skins.find((s) => s === data.skin) ?? "light",
    showNames: data.showNames !== false,
    showRead: data.showRead === true,
    showInputBar: data.showInputBar !== false,
    tintBubbles: data.tintBubbles === true,
    bgColor: /^#[0-9a-f]{6}$/i.test(String(data.bgColor)) ? String(data.bgColor) : null,
    bgImage: image(data.bgImage),
    bgFade: typeof data.bgFade === "number" ? Math.min(0.9, Math.max(0, data.bgFade)) : 0.2,
    speakers,
    items,
  };
}
