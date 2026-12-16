"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  sendMessage,
  createMessageAttachmentUploadTicket,
  type SendMessageState,
} from "@/lib/actions/messages";
import { FilePickerField } from "@/components/FilePickerField";
import type { DisplayMessage } from "./MessageThread";

const MESSAGE_ATTACHMENTS_BUCKET = "message-attachments";

type PendingAttachment = {
  key: string;
  fileName: string;
  path?: string;
  contentType: string;
  fileSize: number;
  status: "uploading" | "done" | "error";
  error?: string;
};

export function MessageComposeForm({
  recipientId,
  addOptimisticMessage,
}: {
  recipientId: string;
  addOptimisticMessage: (message: DisplayMessage) => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const nextOptimisticId = useRef(0);

  const stillUploading = attachments.some((a) => a.status === "uploading");
  const readyAttachments = attachments
    .filter((a): a is PendingAttachment & { path: string } => a.status === "done" && !!a.path)
    .map((a) => ({
      path: a.path,
      fileName: a.fileName,
      contentType: a.contentType,
      fileSize: a.fileSize,
    }));

  // 包一層再交給 useActionState:送出的當下先樂觀插入訊息,接著照常呼叫
  // 真正的 sendMessage。用 useActionState(而不是自己手動管 pending 的
  // useState)是因為 React 的 action transition 不會讓單純的 setState 在
  // transition 結束前被畫出來,只有 useOptimistic 跟 useActionState 回傳的
  // pending 有這個「立刻反映」的特殊待遇。
  async function submitWithOptimisticUpdate(
    _prevState: SendMessageState,
    formData: FormData,
  ): Promise<SendMessageState> {
    const content = String(formData.get("content") ?? "").trim();
    if (content || readyAttachments.length > 0) {
      addOptimisticMessage({
        id: `optimistic-${nextOptimisticId.current++}`,
        isMine: true,
        content,
        displayTime: "",
        createdAtIso: "",
        pending: true,
        attachments: readyAttachments.map((a, i) => ({
          id: `optimistic-attachment-${i}`,
          kind: a.contentType.startsWith("image/") ? "image" : "file",
          fileName: a.fileName,
          url: null,
          fileSize: a.fileSize,
        })),
      });
    }
    return sendMessage(_prevState, formData);
  }

  const [state, formAction, pending] = useActionState(submitWithOptimisticUpdate, undefined);

  useEffect(() => {
    if (state && "success" in state) {
      formRef.current?.reset();
    }
  }, [state]);

  // 送出成功後清掉附件清單——在 render 過程中比對 state 是否變成新的
  // 一次成功結果,不是在上面那個 useEffect 裡一起呼叫 setState(那樣會
  // 多一輪 render,見 react-hooks/set-state-in-effect)。
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state && "success" in state) {
      setAttachments([]);
    }
  }

  // 兩段式上傳(見 lib/actions/messages.ts createMessageAttachmentUploadTicket
  // 的說明):選好檔案就先上傳,不用等按「傳送」才一次處理——這時訊息還
  // 沒建立,票券的路徑只用「自己/對方/時間戳記」定位,不綁 message_id。
  // 每個檔案各自獨立上傳(Promise.all 平行跑),不用排隊等前一個做完。
  async function uploadOneFile(supabase: ReturnType<typeof createClient>, file: File) {
    const key = `${file.name}-${Date.now()}-${Math.random()}`;
    setAttachments((prev) => [
      ...prev,
      {
        key,
        fileName: file.name,
        contentType: file.type,
        fileSize: file.size,
        status: "uploading",
      },
    ]);

    const ticket = await createMessageAttachmentUploadTicket(recipientId, file.type, file.size);
    if ("error" in ticket) {
      setAttachments((prev) =>
        prev.map((a) => (a.key === key ? { ...a, status: "error", error: ticket.error } : a)),
      );
      return;
    }

    const { error: uploadError } = await supabase.storage
      .from(MESSAGE_ATTACHMENTS_BUCKET)
      .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: file.type });
    if (uploadError) {
      setAttachments((prev) =>
        prev.map((a) =>
          a.key === key ? { ...a, status: "error", error: "上傳失敗,請稍後再試" } : a,
        ),
      );
      return;
    }

    setAttachments((prev) =>
      prev.map((a) => (a.key === key ? { ...a, status: "done", path: ticket.path } : a)),
    );
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    const supabase = createClient();
    await Promise.all(Array.from(files).map((file) => uploadOneFile(supabase, file)));
  }

  function removeAttachment(key: string) {
    setAttachments((prev) => prev.filter((a) => a.key !== key));
  }

  return (
    <form
      ref={formRef}
      action={formAction}
      className="sticky bottom-0 mt-4 flex flex-col gap-2 border-t border-border bg-background pt-3 pb-1"
    >
      <input type="hidden" name="recipientId" value={recipientId} />
      <input type="hidden" name="attachments" value={JSON.stringify(readyAttachments)} />
      <textarea
        name="content"
        rows={3}
        placeholder="輸入訊息…(Enter 傳送,Shift+Enter 換行,也可以只傳附件不打字)"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            formRef.current?.requestSubmit();
          }
        }}
        className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
      />

      {attachments.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {attachments.map((a) => (
            <li
              key={a.key}
              className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1 text-xs"
            >
              <span className="max-w-40 truncate">{a.fileName}</span>
              {a.status === "uploading" && (
                <span className="text-muted-foreground">上傳中…</span>
              )}
              {a.status === "error" && <span className="text-danger">{a.error}</span>}
              <button
                type="button"
                onClick={() => removeAttachment(a.key)}
                className="text-muted-foreground hover:underline"
              >
                移除
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <FilePickerField
          ref={fileInputRef}
          multiple
          accept="image/png,image/jpeg,image/webp,application/pdf"
          label="新增附件"
          onChange={(e) => {
            void handleFilesSelected(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="submit"
          disabled={pending || stillUploading}
          className="w-fit shrink-0 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "傳送中…" : stillUploading ? "附件上傳中…" : "傳送"}
        </button>
      </div>

      {state && "error" in state && <p className="text-sm text-danger">{state.error}</p>}
    </form>
  );
}
