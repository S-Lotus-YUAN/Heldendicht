"use client";

import { useRef, useState, type RefObject } from "react";
import { insertTextAtCursor } from "@/lib/insertAtCursor";

export type MarkdownImageUploadResult = { error: string } | { token: string };

/**
 * 掛在一個(非受控的)textarea 上面的簡易 Markdown 工具列——取代原本
 * 「支援簡易 markdown:...」這種純文字提示,改成跟 GitLab issue 編輯器
 * 類似、可以直接點擊套用格式的按鈕列,減少使用者要自己記語法的負擔。
 *
 * 不自己持有 textarea 的 value(呼叫端可能是 uncontrolled textarea,直接
 * 吃 form action 送出的 FormData;也可能是 controlled textarea,例如
 * SiteSettingsForm 的即時預覽欄位),所有操作都是直接讀寫 DOM 的
 * selectionStart/selectionEnd,搭配 insertTextAtCursor 補發 input 事件
 * (透過原生 setter 讓 React 的 value tracker 也認得出值變了,controlled
 * textarea 的 onChange 才會一起觸發),跟 EditNodeForm.tsx 貼上圖片那段
 * 用的是同一套手法。
 *
 * onUploadImage 是選用的:有傳才顯示「插入圖片」按鈕,呼叫端自己決定
 * 要怎麼上傳(簽名上傳票券的細節因各自的資料表/權限而不同),回傳要插入
 * 內文的 token(例如 `{{image:<id>}}`),這裡只管把它插到游標位置——
 * 不是每個欄位都需要圖片(規則/首頁免責聲明目前只需要文字格式按鈕)。
 */
export function MarkdownToolbar({
  textareaRef,
  onUploadImage,
  allowImageUrl = false,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  onUploadImage?: (file: File) => Promise<MarkdownImageUploadResult>;
  // 站內上傳(onUploadImage)需要附件表+儲存桶,只有少數有這類基礎建設的
  // 欄位(世界觀公告)能用。這個開關給「只是要貼一張外部圖片網址」的
  // 場合(例如首頁推薦分享板塊,引用的是其他網站的迷因圖/世界觀封面連結),
  // 不用上傳,直接問網址就好,插入標準 markdown 的 ![alt](url) 語法。
  allowImageUrl?: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  function withTextarea(fn: (textarea: HTMLTextAreaElement) => void) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    fn(textarea);
  }

  /** 選取範圍兩側包上 before/after;沒選取任何文字時插入 placeholder。 */
  function wrapSelection(before: string, after: string, placeholder: string) {
    withTextarea((textarea) => {
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      const selected = textarea.value.slice(start, end) || placeholder;
      insertTextAtCursor(textarea, `${before}${selected}${after}`);
    });
  }

  /** 選取範圍涵蓋的每一行開頭插入 prefix(清單用);沒選取時只在游標所在行插入。 */
  function prefixLines(prefix: (lineIndex: number) => string) {
    withTextarea((textarea) => {
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      const value = textarea.value;
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      const lineEndIndex = value.indexOf("\n", end);
      const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
      const selectedLines = value.slice(lineStart, lineEnd).split("\n");
      const prefixed = selectedLines.map((line, i) => `${prefix(i)}${line}`).join("\n");
      textarea.selectionStart = lineStart;
      textarea.selectionEnd = lineEnd;
      insertTextAtCursor(textarea, prefixed);
    });
  }

  function insertLine(text: string) {
    withTextarea((textarea) => {
      const start = textarea.selectionStart ?? textarea.value.length;
      const needsLeadingNewline = start > 0 && textarea.value[start - 1] !== "\n";
      insertTextAtCursor(textarea, `${needsLeadingNewline ? "\n" : ""}${text}\n`);
    });
  }

  function handleInsertImageUrl() {
    const url = window.prompt("圖片網址(http:// 或 https:// 開頭)");
    if (!url) return;
    if (!/^https?:\/\//i.test(url.trim())) {
      setUploadError("網址要以 http:// 或 https:// 開頭");
      return;
    }
    setUploadError(null);
    const alt = window.prompt("圖片說明(選填,給看不到圖片的人看)") ?? "";
    insertLine(`![${alt}](${url.trim()})`);
  }

  async function handleFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUploadImage) return;

    setUploadError(null);
    setUploading(true);
    try {
      const result = await onUploadImage(file);
      if ("error" in result) {
        setUploadError(result.error);
        return;
      }
      insertLine(result.token);
    } catch {
      setUploadError("上傳失敗,請稍後再試");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1 rounded-t-lg border border-b-0 border-border bg-muted px-1.5 py-1">
        <ToolbarButton label="標題" title="標題" onClick={() => insertLine("## 標題")}>
          <span className="font-semibold">H</span>
        </ToolbarButton>
        <ToolbarButton
          label="粗體"
          title="粗體"
          onClick={() => wrapSelection("**", "**", "粗體文字")}
        >
          <span className="font-semibold">B</span>
        </ToolbarButton>
        <ToolbarButton
          label="斜體"
          title="斜體"
          onClick={() => wrapSelection("*", "*", "斜體文字")}
        >
          <span className="italic">I</span>
        </ToolbarButton>
        <ToolbarButton
          label="連結"
          title="連結"
          onClick={() => wrapSelection("[", "](https://)", "連結文字")}
        >
          🔗
        </ToolbarButton>
        <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
        <ToolbarButton
          label="項目清單"
          title="項目清單"
          onClick={() => prefixLines(() => "- ")}
        >
          ≔
        </ToolbarButton>
        <ToolbarButton
          label="編號清單"
          title="編號清單"
          onClick={() => prefixLines((i) => `${i + 1}. `)}
        >
          1.
        </ToolbarButton>
        <ToolbarButton label="分隔線" title="分隔線" onClick={() => insertLine("---")}>
          ―
        </ToolbarButton>
        {onUploadImage && (
          <>
            <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
            <ToolbarButton
              label={uploading ? "上傳中…" : "插入圖片"}
              title="插入圖片"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              🖼
            </ToolbarButton>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleFileChosen}
            />
          </>
        )}
        {allowImageUrl && (
          <>
            <span className="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
            <ToolbarButton label="插入圖片網址" title="插入圖片網址" onClick={handleInsertImageUrl}>
              {onUploadImage ? "🖼🔗" : "🖼"}
            </ToolbarButton>
          </>
        )}
      </div>
      {uploadError && <p className="text-xs text-danger">{uploadError}</p>}
    </div>
  );
}

function ToolbarButton({
  label,
  title,
  disabled,
  onClick,
  children,
}: {
  label: string;
  title: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-7 min-w-7 items-center justify-center rounded px-1.5 text-sm text-foreground hover:bg-surface disabled:opacity-50"
    >
      {children}
    </button>
  );
}
