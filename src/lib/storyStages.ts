/**
 * 劇情階段:主辦/編輯把內容先藏起來,劇情走到時一次開放。玩家寫的內容要
 * 作者同意才排得進去。把關都在資料庫(stage_* 函式與 RLS),這裡只有標籤。
 */
export const STAGE_TARGETS = ["public", "members", "selected"] as const;
export type StageTarget = (typeof STAGE_TARGETS)[number];

export const STAGE_TARGET_LABEL: Record<StageTarget | "staff", string> = {
  public: "公開",
  members: "限成員",
  selected: "限指定玩家",
  staff: "限主辦",
};

export const STAGE_STATUS_LABEL = {
  pending: "等作者同意",
  approved: "已排入",
  rejected: "作者拒絕",
} as const;
