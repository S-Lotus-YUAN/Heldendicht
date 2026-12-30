"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { userFacingError } from "@/lib/userFacingError";
import { FEEDBACK_CONTENT_MAX, FEEDBACK_PAGE_URL_MAX } from "@/lib/feedbackLabels";
import type { FeedbackStatus } from "@/lib/supabase/database.types";

export type FeedbackFormState =
  | { error: string }
  | { fieldErrors: Record<string, string[]> }
  | { success: true }
  | undefined;

const CreateFeedbackSchema = z.object({
  category: z.enum(["bug", "violation", "suggestion", "other"], { error: "請選擇類別" }),
  // 表單送出的換行是 \r\n,先統一成 \n,字數才會跟輸入框的 maxLength 一致。
  content: z
    .string()
    .transform((v) => v.replace(/\r\n/g, "\n").trim())
    .pipe(
      z
        .string()
        .min(1, { error: "請填寫內容" })
        .max(FEEDBACK_CONTENT_MAX, { error: `內容最多 ${FEEDBACK_CONTENT_MAX} 字` }),
    ),
  pageUrl: z
    .string()
    .trim()
    .max(FEEDBACK_PAGE_URL_MAX, { error: `網址最多 ${FEEDBACK_PAGE_URL_MAX} 字` }),
});

/** 送出意見。每人每天的則數上限由資料庫的 guard_site_feedback() 把關。 */
export async function createFeedback(
  _prevState: FeedbackFormState,
  formData: FormData,
): Promise<FeedbackFormState> {
  const user = await requireUser();

  const parsed = CreateFeedbackSchema.safeParse({
    category: formData.get("category"),
    content: formData.get("content"),
    pageUrl: formData.get("pageUrl") ?? "",
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("site_feedback").insert({
    user_id: user.id,
    category: parsed.data.category,
    content: parsed.data.content,
    page_url: parsed.data.pageUrl || null,
  });
  if (error) {
    return { error: userFacingError(error, "送出失敗,請稍後再試,或改寄信給站務") };
  }

  revalidatePath("/feedback");
  return { success: true };
}

/** 站務標記已處理,或重新打開。權限由 site_feedback_update_site_admin policy 把關。 */
export async function setFeedbackStatus(feedbackId: string, status: FeedbackStatus): Promise<void> {
  await requireUser();
  const supabase = await createClient();

  const { error, count } = await supabase
    .from("site_feedback")
    .update({ status }, { count: "exact" })
    .eq("id", feedbackId);
  if (error || count === 0) {
    throw new Error("無法更新這則意見的狀態");
  }

  // 頁首通知的待處理數量在 dashboard layout 裡,要一起更新。
  revalidatePath("/dashboard", "layout");
}
