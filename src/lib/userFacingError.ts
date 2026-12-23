/**
 * 只有資料庫 trigger / 函式自己 `raise exception` 的訊息(SQLSTATE P0001)是寫給
 * 使用者看的;其他錯誤的原文會帶出欄位名、限制名稱等資料庫細節,改回通用訊息。
 */
export function userFacingError(
  error: { code?: string; message: string },
  fallback: string,
): string {
  return error.code === "P0001" && error.message ? error.message : fallback;
}
