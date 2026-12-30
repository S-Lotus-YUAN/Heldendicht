import type { FeedbackCategory, FeedbackStatus } from "@/lib/supabase/database.types";

/** 意見反映表單、本人的送出紀錄、站務處理頁共用的標籤。 */
export const FEEDBACK_CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: "系統錯誤",
  violation: "違規內容",
  suggestion: "功能建議",
  other: "其他",
};

export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: "待處理",
  resolved: "已處理",
};

/** 跟資料表的 check constraint 同一組上限。 */
export const FEEDBACK_CONTENT_MAX = 2000;
export const FEEDBACK_PAGE_URL_MAX = 500;
