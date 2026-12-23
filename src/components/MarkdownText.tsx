import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { isInternalPath } from "@/lib/safePath";

type Block =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "heading"; level: number; text: string }
  | { type: "hr" }
  | { type: "image"; id: string }
  | { type: "url-image"; url: string; alt: string };

export type MarkdownImage = { url: string; fileName: string };

const ORDERED_ITEM = /^\s*\d+\.\s+(.*)$/;
const UNORDERED_ITEM = /^\s*[-*+]\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
// 整行只有一個 {{image:<id>}} 語法時,當成獨立的區塊元素(圖片),跟
// WikiLinkContent.tsx 節點內文的嵌入慣例共用同一套 `{{image:<id>}}`
// token 格式,方便之後其他地方也要支援圖片嵌入時直接照搬。
const IMAGE_LINE = /^\s*\{\{image:([0-9a-fA-F-]+)\}\}\s*$/;
// 標準 markdown 圖片語法,只接受 http(s) 開頭的外部網址——不經過簽名 URL
// 查表,給「分享板塊」這種引用外部圖片(迷因圖、推薦世界觀封面連結)的
// 場合用,跟 {{image:<id>}} 那套「平台內上傳的附件」語法是兩回事。
const URL_IMAGE_LINE = /^\s*!\[([^\]]*)\]\((https?:\/\/[^\s()]+)\)\s*$/;

function parseBlocks(text: string): Block[] {
  const rawLines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    const imageLine = IMAGE_LINE.exec(line);
    if (imageLine) {
      blocks.push({ type: "image", id: imageLine[1] });
      i++;
      continue;
    }

    const urlImageLine = URL_IMAGE_LINE.exec(line);
    if (urlImageLine) {
      blocks.push({ type: "url-image", alt: urlImageLine[1], url: urlImageLine[2] });
      i++;
      continue;
    }

    const ordered = ORDERED_ITEM.exec(line);
    const unordered = UNORDERED_ITEM.exec(line);
    if (ordered || unordered) {
      const isOrdered = Boolean(ordered);
      const items = [(ordered ?? unordered)![1]];
      i++;
      while (i < rawLines.length) {
        const next = rawLines[i];
        const nextMatch = isOrdered ? ORDERED_ITEM.exec(next) : UNORDERED_ITEM.exec(next);
        if (!nextMatch) break;
        items.push(nextMatch[1]);
        i++;
      }
      blocks.push({ type: "list", ordered: isOrdered, items });
      continue;
    }

    const lines = [line];
    i++;
    while (
      i < rawLines.length &&
      rawLines[i].trim() !== "" &&
      !ORDERED_ITEM.test(rawLines[i]) &&
      !UNORDERED_ITEM.test(rawLines[i]) &&
      !HEADING.test(rawLines[i]) &&
      !HR.test(rawLines[i]) &&
      !IMAGE_LINE.test(rawLines[i]) &&
      !URL_IMAGE_LINE.test(rawLines[i])
    ) {
      lines.push(rawLines[i]);
      i++;
    }
    blocks.push({ type: "paragraph", lines });
  }

  return blocks;
}

// 連結、粗體、斜體都只支援一層,不處理巢狀(例如粗體裡面再斜體)——規則
// 欄位只是簡短說明文字,不需要完整 CommonMark。網址只接受 /開頭的站內
// 相對路徑、http(s):// 開頭的外部網址,或 mailto: 開頭的信箱連結,其餘
// 一律當純文字顯示,避免 javascript: 之類的網址被當成連結執行。
const INLINE_PATTERN =
  /\[([^[\]]+)\]\(([^\s()]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|\{\{image:([0-9a-fA-F-]+)\}\}/g;

function renderInline(text: string, images?: Map<string, MarkdownImage>): ReactNode[] {
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  INLINE_PATTERN.lastIndex = 0;
  while ((match = INLINE_PATTERN.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(<Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>);
    }

    if (match[1] !== undefined) {
      const label = match[1];
      const url = match[2];
      if (isInternalPath(url)) {
        parts.push(
          <Link
            key={key++}
            href={url}
            className="text-badge-info-fg underline decoration-badge-info-fg/50"
          >
            {label}
          </Link>,
        );
      } else if (/^https?:\/\//i.test(url)) {
        parts.push(
          <a
            key={key++}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-badge-info-fg underline decoration-badge-info-fg/50"
          >
            {label}
          </a>,
        );
      } else if (/^mailto:/i.test(url)) {
        parts.push(
          <a
            key={key++}
            href={url}
            className="text-badge-info-fg underline decoration-badge-info-fg/50"
          >
            {label}
          </a>,
        );
      } else {
        parts.push(<Fragment key={key++}>{match[0]}</Fragment>);
      }
    } else if (match[3] !== undefined) {
      parts.push(
        <strong key={key++} className="font-semibold">
          {match[3]}
        </strong>,
      );
    } else if (match[4] !== undefined) {
      parts.push(<em key={key++}>{match[4]}</em>);
    } else if (match[5] !== undefined) {
      const image = images?.get(match[5]);
      if (image) {
        parts.push(
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            key={key++}
            src={image.url}
            alt={image.fileName}
            className="my-1 inline-block max-h-96 max-w-full rounded-lg border border-border align-middle"
          />,
        );
      } else {
        parts.push(<Fragment key={key++}>{match[0]}</Fragment>);
      }
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  }

  return parts;
}

/**
 * 規則欄位(site_rule_fields/world_rule_fields)內文用的簡易 Markdown 渲染
 * ——不是完整的單一世界觀內容,所以不支援 [[節點名稱]] WikiLink 語法(那
 * 需要指定要在哪個世界觀底下比對標題)。支援段落、- / 1. 清單、# 到 ###### 標題、
 * 三個以上連續 - 或 _ 的分隔線、粗體、斜體、[文字](網址) 連結;渲染出的
 * 是標題/段落/清單/分隔線這種區塊元素,呼叫端不要再包一層 <p>。
 *
 * `images` 是選用的:只有世界觀公告支援內文嵌入圖片,其他呼叫端(站內/
 * 世界觀規則、首頁免責聲明)不傳就不解析 `{{image:<id>}}`,維持原樣顯示
 * 純文字,不受影響。
 */
export function MarkdownText({
  text,
  images,
  size = "sm",
}: {
  text: string;
  images?: Map<string, MarkdownImage>;
  // "sm" 是原本的大小,規則欄位/免責聲明/功能卡片這些地方都沿用;公告
  // 內文希望字再大一點,呼叫端傳 "base" 就好,不影響其他共用這個元件的地方。
  size?: "sm" | "base";
}) {
  const blocks = parseBlocks(text);

  return (
    <>
      {blocks.map((block, i) => {
        switch (block.type) {
          case "list":
            return <List key={i} ordered={block.ordered} items={block.items} images={images} size={size} />;
          case "heading":
            return <Heading key={i} level={block.level} text={block.text} images={images} size={size} />;
          case "hr":
            return <hr key={i} className="mt-4 border-border first:mt-0" />;
          case "paragraph":
            return <Paragraph key={i} lines={block.lines} images={images} size={size} />;
          case "image":
            return <BlockImage key={i} id={block.id} images={images} />;
          case "url-image":
            return <BlockUrlImage key={i} url={block.url} alt={block.alt} />;
        }
      })}
    </>
  );
}

const HEADING_SIZE: Record<"sm" | "base", Record<number, string>> = {
  sm: {
    1: "text-lg font-semibold",
    2: "text-base font-semibold",
    3: "text-sm font-semibold",
    4: "text-sm font-semibold",
    5: "text-sm font-semibold",
    6: "text-sm font-semibold",
  },
  // 行動裝置螢幕小、閱讀距離近,公告內文在手機上即使是 text-base 還是
  // 偏小,所以行動端再大一號,md 以上斷點再縮回原本的大小。
  base: {
    1: "text-2xl md:text-xl font-semibold",
    2: "text-xl md:text-lg font-semibold",
    3: "text-lg md:text-base font-semibold",
    4: "text-lg md:text-base font-semibold",
    5: "text-lg md:text-base font-semibold",
    6: "text-lg md:text-base font-semibold",
  },
};

function Heading({
  level,
  text,
  images,
  size,
}: {
  level: number;
  text: string;
  images?: Map<string, MarkdownImage>;
  size: "sm" | "base";
}) {
  const Tag = `h${Math.min(Math.max(level, 1), 6)}` as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  return (
    <Tag className={`mt-4 first:mt-0 ${HEADING_SIZE[size][level]}`}>
      {renderInline(text, images)}
    </Tag>
  );
}

function Paragraph({
  lines,
  images,
  size,
}: {
  lines: string[];
  images?: Map<string, MarkdownImage>;
  size: "sm" | "base";
}) {
  return (
    <p className={`mt-2 whitespace-pre-wrap ${size === "base" ? "text-lg md:text-base" : "text-sm"} text-muted-foreground first:mt-0`}>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {renderInline(line, images)}
        </Fragment>
      ))}
    </p>
  );
}

function List({
  ordered,
  items,
  images,
  size,
}: {
  ordered: boolean;
  items: string[];
  images?: Map<string, MarkdownImage>;
  size: "sm" | "base";
}) {
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag
      className={`mt-2 first:mt-0 ${ordered ? "list-decimal" : "list-disc"} pl-5 ${size === "base" ? "text-lg md:text-base" : "text-sm"} text-muted-foreground`}
    >
      {items.map((item, i) => (
        <li key={i}>{renderInline(item, images)}</li>
      ))}
    </Tag>
  );
}

function BlockImage({ id, images }: { id: string; images?: Map<string, MarkdownImage> }) {
  const image = images?.get(id);
  if (!image) {
    // 附件已經被刪除,或這個嵌入語法根本無效——原樣顯示,不讓內文憑空消失一段。
    return (
      <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground first:mt-0">
        {`{{image:${id}}}`}
      </p>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
    <img
      src={image.url}
      alt={image.fileName}
      className="my-2 block max-h-96 max-w-full rounded-lg border border-border first:mt-0"
    />
  );
}

function BlockUrlImage({ url, alt }: { url: string; alt: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 外部網址圖片,無法用 next/image 白名單網域
    <img
      src={url}
      alt={alt}
      className="my-2 block max-h-96 max-w-full rounded-lg border border-border first:mt-0"
    />
  );
}
