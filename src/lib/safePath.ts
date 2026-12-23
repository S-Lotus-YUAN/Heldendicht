// 只用來比對「解析後還是不是同一個站」,不會真的連到這個網址。
const BASE = "http://internal.invalid";

/**
 * 判斷字串是不是「站內路徑」。
 *
 * 只看開頭是不是單一個 `/` 不夠:瀏覽器解析網址時會把反斜線當成斜線、
 * 忽略 tab 與換行,有些看起來像站內路徑的字串實際上會連到別的網站。
 * 這裡照瀏覽器同一套規則解析,再比對來源是否相同。
 */
export function isInternalPath(value: string): boolean {
  if (!value.startsWith("/")) return false;
  try {
    const url = new URL(value, BASE);
    return url.origin === BASE && !url.pathname.startsWith("//");
  } catch {
    return false;
  }
}
