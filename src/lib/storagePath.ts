/**
 * 兩段式簽名上傳共用的 Storage 路徑歸屬驗證。
 *
 * 我們所有私有 bucket（以及 profile-media 寫入）都由 Server Action 用
 * service_role 簽發上傳票券、刪除舊檔或簽發讀取 URL，不靠 Storage RLS。
 * 因此每個 finalize*Upload / sendMessage 收到瀏覽器回傳的 `path` 時，
 * 都必須先確認這個 `path` 確實落在該筆資源對應的固定前綴底下、且不含
 * `..` 或額外路徑層級——否則攻擊者可以把別人的 `storage_path` 塞進
 * 自己有權限的節點／動態／私訊來偷拿 signed URL，或在失敗清理分支裡
 * 誘導 server 用 service_role 刪除任意檔案。
 */

const SAFE_SUFFIX_PATTERN = /^[0-9a-zA-Z_-]+\.[a-z0-9]{1,10}$/;

/**
 * 檢查 `path` 是否嚴格符合 `${expectedPrefix}<安全檔名尾段>` 格式：
 * - 必須以 `expectedPrefix` 開頭（`expectedPrefix` 本身不得含 `..` 或空白）
 * - 前綴之後只能是單一段檔名尾段（數字／英文字母／`_`／`-` + `.副檔名`），
 *   不可包含 `/`、`\`、`..` 或其他字元，杜絕路徑遍歷與跨資源存取。
 */
export function isOwnedStoragePath(path: string, expectedPrefix: string): boolean {
  if (!path || !expectedPrefix) return false;
  if (expectedPrefix.includes("..") || /\s/.test(expectedPrefix)) return false;
  if (!path.startsWith(expectedPrefix)) return false;
  const suffix = path.slice(expectedPrefix.length);
  return SAFE_SUFFIX_PATTERN.test(suffix);
}
