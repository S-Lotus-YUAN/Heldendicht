// 公告清單頁「過長公告」要顯示摘要+「閱讀全文」連結,不是整篇塞進清單——
// 跟部落格文章列表同樣的慣例。這裡只是把 markdown 語法(標題/清單/分隔線/
// 粗體斜體/連結/圖片嵌入)拿掉壓成一行純文字,不是給 MarkdownText 用的
// 渲染邏輯,單純給人瞄一眼大概內容。
const IMAGE_TOKEN = /\{\{image:[0-9a-fA-F-]+\}\}/g;
const URL_IMAGE = /!\[[^\]]*\]\([^\s()]+\)/g;
const HEADING_MARK = /^#{1,6}\s+/gm;
const LIST_MARK = /^\s*(?:[-*+]|\d+\.)\s+/gm;
const HR_LINE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm;
const LINK = /\[([^[\]]+)\]\([^\s()]+\)/g;
const EMPHASIS = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;

export const ANNOUNCEMENT_EXCERPT_LENGTH = 160;

function flattenAnnouncementContent(content: string): string {
  return content
    .replace(IMAGE_TOKEN, "")
    .replace(URL_IMAGE, "")
    .replace(HEADING_MARK, "")
    .replace(LIST_MARK, "")
    .replace(HR_LINE, "")
    .replace(LINK, "$1")
    .replace(EMPHASIS, (_match, bold, italic) => bold ?? italic ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isLongAnnouncement(content: string): boolean {
  return flattenAnnouncementContent(content).length > ANNOUNCEMENT_EXCERPT_LENGTH;
}

export function buildAnnouncementExcerpt(content: string): string {
  const flat = flattenAnnouncementContent(content);
  return flat.length > ANNOUNCEMENT_EXCERPT_LENGTH
    ? `${flat.slice(0, ANNOUNCEMENT_EXCERPT_LENGTH)}…`
    : flat;
}
