/**
 * zip 裡的檔名。標題和檔名都是使用者取的,要在 Windows、macOS、Android 都能
 * 解壓縮,也不能跳出資料夾。
 */

/** 多數檔案系統一個檔名上限 255 bytes,中文一字 3 bytes;留空間給尾碼與副檔名。 */
const MAX_BYTES = 180;

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

function truncateBytes(text: string, max: number): string {
  const encoder = new TextEncoder();
  let bytes = 0;
  let result = "";
  for (const char of text) {
    bytes += encoder.encode(char).length;
    if (bytes > max) break;
    result += char;
  }
  return result;
}

/** 清成安全的單一檔名或資料夾名稱,不含副檔名。清完是空的就用 fallback。 */
export function safeName(name: string, fallback = "未命名"): string {
  const cleaned = name
    .normalize("NFC")
    // 控制字元、看不見的方向控制字元,以及各系統不能用的符號。
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim();
  // 截斷之後才去頭尾的點和空白,避免截出新的;開頭的點會變成隱藏檔。
  const trimmed = truncateBytes(cleaned, MAX_BYTES).replace(/^[. ]+|[. ]+$/g, "");
  if (!trimmed) return fallback;
  return WINDOWS_RESERVED.test(trimmed) ? `_${trimmed}` : trimmed;
}

/** 產生不重複的路徑。Windows 和 macOS 不分大小寫,所以用小寫比對。 */
export function createPathAllocator() {
  const used = new Set<string>();
  return (folder: string, name: string, extension: string): string => {
    const base = folder ? `${folder}/${name}` : name;
    let path = `${base}${extension}`;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = `${base}-${n}${extension}`;
    used.add(path.toLowerCase());
    return path;
  };
}

/** 從一個檔案連到另一個檔案的相對路徑。 */
export function relativePath(from: string, to: string): string {
  const source = from.split("/").slice(0, -1);
  const target = to.split("/");
  let shared = 0;
  while (shared < source.length && shared < target.length - 1 && source[shared] === target[shared]) {
    shared++;
  }
  return [...source.slice(shared).map(() => ".."), ...target.slice(shared)].join("/");
}
