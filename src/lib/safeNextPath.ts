/**
 * 登入後要回去的路徑(proxy.ts 導去 /login 時帶的 ?next=)。
 * 網址參數任何人都能改,所以只接受站內的 /dashboard、/tools 底下路徑與 /feedback,其他一律
 * 回到後台首頁,避免被拿來把剛登入的人導去外部網站。
 */
export function safeNextPath(next: unknown): string {
  const fallback = "/dashboard";
  if (typeof next !== "string") return fallback;
  if (next === "/feedback") return next;
  const prefix = ["/dashboard/", "/tools/"].find((p) => next.startsWith(p));
  if (!prefix) return fallback;
  // 解析後再比一次:擋掉 /dashboard/../ 這種正規化後會離開原本範圍的寫法。
  const base = "http://internal.invalid";
  const url = URL.canParse(next, base) ? new URL(next, base) : null;
  if (!url || url.origin !== base || !url.pathname.startsWith(prefix)) return fallback;
  return url.pathname + url.search;
}
