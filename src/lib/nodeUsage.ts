/**
 * 官方/非官方條目與授權。
 *
 * 官方條目:主辦/編輯提供的設定,一般玩家可以自由取用。
 * 非官方條目:玩家自己的設定,別人能不能用由建立者決定(未開放/只授權
 * 指定的人/所有人可用)。
 *
 * 個人創作的世界觀沒有「主辦 vs 玩家」之分,所有條目都是作者自己的,所以
 * 一律當成非官方、由作者決定授權,不管資料庫的 is_official 是什麼。
 */
export type UsagePermission = "closed" | "granted" | "open";

export const USAGE_PERMISSIONS: UsagePermission[] = ["closed", "granted", "open"];

export const USAGE_PERMISSION_LABEL: Record<UsagePermission, string> = {
  closed: "未開放他人使用",
  granted: "只授權指定的人",
  open: "開放所有人使用",
};

export type NodeUsage =
  | { kind: "official" }
  | { kind: "unofficial"; permission: UsagePermission };

export function deriveNodeUsage(
  node: { is_official: boolean; usage_permission: UsagePermission },
  world: { is_solo: boolean },
): NodeUsage {
  if (node.is_official && !world.is_solo) return { kind: "official" };
  return { kind: "unofficial", permission: node.usage_permission };
}

/** 條目頁上給讀者看的一句話說明。 */
export function describeNodeUsage(usage: NodeUsage, viewerIsGranted: boolean): string {
  if (usage.kind === "official") return "官方設定,可以自由取用";
  if (usage.permission === "open") return "建立者開放所有人使用";
  if (usage.permission === "granted") {
    return viewerIsGranted ? "建立者已授權你使用" : "只開放建立者授權的人使用";
  }
  return "未開放他人使用,想使用請先詢問建立者";
}
