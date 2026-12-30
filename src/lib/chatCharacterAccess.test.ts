import { it } from "node:test";
import assert from "node:assert/strict";
import { pickUsableCharacters } from "./chatCharacterAccess.ts";
import type { ExportNode } from "./export/policy.ts";

const ME = "me";
const node = (id: string, input: Partial<ExportNode>): ExportNode => ({
  id,
  node_type: "character",
  status: "approved",
  is_placeholder: false,
  visibility: "public",
  is_official: false,
  usage_permission: "closed",
  creator_id: "other",
  owner_id: "other",
  ...input,
});
const context = {
  userId: ME,
  world: { id: "w", is_solo: false },
  memberships: [{ world_id: "w", user_id: ME, role: "player", status: "active" }],
  usageGrants: [{ node_id: "granted", user_id: ME }],
  viewGrants: [],
};

it("自己的都能用,別人的看官方與授權設定", () => {
  const { usable, blocked } = pickUsableCharacters(
    [
      node("mine-pending", { owner_id: ME, creator_id: ME, status: "pending" }),
      node("official", { is_official: true }),
      node("open", { usage_permission: "open" }),
      node("granted", { usage_permission: "granted" }),
      node("not-granted", { usage_permission: "granted" }),
      node("closed", {}),
      node("open-pending", { usage_permission: "open", status: "pending" }),
      node("placeholder", { owner_id: ME, is_placeholder: true }),
    ],
    context,
  );
  assert.deepEqual(usable.map((n) => n.id), ["mine-pending", "official", "open", "granted"]);
  assert.equal(blocked, 2);
});

it("不是有效成員就什麼都不給", () => {
  const memberships = [{ world_id: "w", user_id: ME, role: "player", status: "left" }];
  const result = pickUsableCharacters([node("open", { usage_permission: "open" })], { ...context, memberships });
  assert.deepEqual(result, { usable: [], blocked: 0 });
});
