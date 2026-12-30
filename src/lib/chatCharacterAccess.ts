import { createExportContext, decideNode, nodeOwnerId, type ExportNode } from "./export/policy.ts";

/**
 * 對話畫面產生器能帶入哪些角色:自己的角色(不論審核狀態),加上別人已經
 * 核准、而且依官方/授權設定可以取用的角色。判斷沿用匯出的收錄規則,
 * 「看得到但未開放他人使用」的角色不會出現。
 */
export function pickUsableCharacters<T extends ExportNode>(
  nodes: T[],
  context: Omit<Parameters<typeof createExportContext>[0], "mode">,
): { usable: T[]; blocked: number } {
  const ctx = createExportContext({ ...context, mode: "world" });
  if (!ctx) return { usable: [], blocked: 0 };
  const usable: T[] = [];
  let blocked = 0;
  for (const node of nodes) {
    if (node.is_placeholder) continue;
    if (nodeOwnerId(node) === ctx.userId || decideNode(node, ctx).included) usable.push(node);
    else if (node.status === "approved") blocked += 1;
  }
  return { usable, blocked };
}
