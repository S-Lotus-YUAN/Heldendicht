const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `.or()` 的條件是一整個字串,放進去的值不會被參數化。組字串前一律經過這裡:
 * 只讓 UUID 通過,避免之後有人把使用者輸入直接放進條件。
 */
export function filterUuid(value: string): string {
  if (!UUID.test(value)) throw new Error("查詢條件只接受 UUID");
  return value;
}
