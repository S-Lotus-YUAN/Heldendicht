/**
 * 「企劃 / Paro / 個人創作」是給使用者看的分類,底層其實是 worlds 表
 * 既有的 is_solo + pc_auto_approve + npc_auto_approve 三個欄位的組合,
 * 沒有新增資料表欄位——這裡統一做雙向換算,UI(建立表單/設定頁/各種
 * 徽章)跟 server action 都共用同一份邏輯,不要各自重複判斷。
 *
 * 企劃:多人共筆,角色跟條目一律要審核(對應資料庫既有的預設值)。
 * Paro:多人共筆,一般成員只能建立/編輯 PC/NPC 角色,建立後直接生效,
 *       不用審核;角色以外的條目(地點/物產等)鎖住,只有主辦/編輯能動。
 *       真正的把關在資料庫的 guard_node_world_type trigger。
 * 個人創作:就是原本的「個人寫作」(is_solo),不開放共筆。
 */
export type WorldType = "project" | "paro" | "personal";

export const WORLD_TYPE_LABEL: Record<WorldType, string> = {
  project: "企劃",
  paro: "Paro",
  personal: "個人創作",
};

export const WORLD_TYPE_DESCRIPTION: Record<WorldType, string> = {
  project:
    "可以邀請其他人加入共筆,但共筆者新增的角色跟條目都要先經過所屬創作者審核才會生效——適合共筆內容會直接影響世界觀正史的企劃。",
  paro: "可以邀請其他人加入共筆,共筆者建立的 PC/NPC 角色直接生效、不用等審核;地點、物產等其他條目只有主辦/編輯能新增跟編輯(主辦可以在設定開放成員新增非官方條目)——適合以角色互動為主、不希望成員動到世界觀本體的 Paro。",
  personal: "只有自己一個人寫,不開放別人加入,所有內容建立後直接生效,不用審核。",
};

export function deriveWorldType(world: {
  is_solo: boolean;
  pc_auto_approve: boolean;
  npc_auto_approve: boolean;
}): WorldType {
  if (world.is_solo) return "personal";
  return world.pc_auto_approve && world.npc_auto_approve ? "paro" : "project";
}

/**
 * 設定頁切換世界觀類型時,要提醒主辦這個改動實際上會影響什麼權限——
 * 不同的轉換方向(企劃⇄Paro、切進/切出個人創作)影響不一樣,所以分開
 * 寫,不是單一句通用警告。回傳 null 代表沒有實際切換(選到跟現在一樣
 * 的類型),不用顯示警告。
 */
export function getWorldTypeChangeWarning(from: WorldType, to: WorldType): string | null {
  if (from === to) return null;
  if (to === "personal") {
    return "切換成「個人創作」之後,世界觀會變成不開放共筆。如果目前還有除了你以外的其他成員,儲存時會失敗,要先把他們移出世界觀才能切換成功。";
  }
  if (from === "personal") {
    return `切換成「${WORLD_TYPE_LABEL[to]}」之後,世界觀會開放邀請其他人加入共筆。`;
  }
  if (to === "paro") {
    return "切換成「Paro」之後,之後共筆者新建立的 PC/NPC 角色會直接生效,不需要你審核;角色以外的條目會鎖住,一般成員不能再新增或編輯,包含他們之前自己建立的條目(開啟「非官方條目免審直接公開」的話,成員仍可新增,並編輯自己的非官方條目)。";
  }
  return "切換成「企劃」之後,之後共筆者新建立的 PC/NPC 角色要先經過你審核才會生效;已經生效的角色不會被收回重新審核。角色以外的條目也會重新開放共筆者投稿。";
}

export function worldTypeToFlags(type: WorldType): {
  is_solo: boolean;
  pc_auto_approve: boolean;
  npc_auto_approve: boolean;
} {
  switch (type) {
    case "personal":
      return { is_solo: true, pc_auto_approve: false, npc_auto_approve: false };
    case "paro":
      return { is_solo: false, pc_auto_approve: true, npc_auto_approve: true };
    case "project":
      return { is_solo: false, pc_auto_approve: false, npc_auto_approve: false };
  }
}

type WorldTypeFlags = Parameters<typeof deriveWorldType>[0];

type NonCharacterFlags = WorldTypeFlags & { unofficial_auto_publish: boolean };

/**
 * 一般成員能不能在這個世界觀新增「角色以外」的條目——Paro 預設鎖住,主辦開啟
 * 「非官方條目免審直接公開」後才能新增。
 * 只決定 UI 要不要顯示,跟資料庫的 guard_node_world_type() 對應。
 */
export function membersCanCreateNonCharacterNodes(world: NonCharacterFlags): boolean {
  return deriveWorldType(world) !== "paro" || world.unofficial_auto_publish;
}

/**
 * 一般成員能不能編輯某個「角色以外」的條目。開放後的 Paro 也只能改自己建立的
 * 非官方條目。跟資料庫的 can_edit_node() 對應。
 */
export function membersCanEditNonCharacterNode(
  world: NonCharacterFlags,
  node: { creator_id: string; is_official: boolean },
  userId: string | undefined,
): boolean {
  if (deriveWorldType(world) !== "paro") return true;
  return world.unofficial_auto_publish && node.creator_id === userId && !node.is_official;
}

/**
 * 被指派的人能不能編輯內容。主辦/編輯指派的一律可以;一般成員指派的,權限不會
 * 超過建立者自己有的(Paro 的一般條目仍然鎖住,只能轉換成角色)。
 * 跟資料庫的 can_edit_node()、guard_node_world_type() 對應。
 */
export function assigneeCanEditContent(
  world: NonCharacterFlags,
  node: { creator_id: string; is_official: boolean; node_type: string },
  assignedByStaff: boolean,
): boolean {
  return (
    assignedByStaff ||
    node.node_type === "character" ||
    membersCanEditNonCharacterNode(world, node, node.creator_id)
  );
}
