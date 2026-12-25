import { test } from "node:test";
import assert from "node:assert/strict";
import { assigneeCanEditContent } from "./worldType.ts";

const project = {
  is_solo: false,
  pc_auto_approve: false,
  npc_auto_approve: false,
  unofficial_auto_publish: false,
};
const paro = { ...project, pc_auto_approve: true, npc_auto_approve: true };
const node = { creator_id: "a", is_official: false, node_type: "location" };

test("企劃:被指派的人可以編輯,不管是誰指派的", () => {
  assert.equal(assigneeCanEditContent(project, node, false), true);
  assert.equal(assigneeCanEditContent(project, node, true), true);
});

test("Paro:一般成員指派的人不能編輯鎖住的條目,主辦/編輯指派的可以", () => {
  assert.equal(assigneeCanEditContent(paro, node, false), false);
  assert.equal(assigneeCanEditContent(paro, { ...node, node_type: "unspecified" }, false), false);
  assert.equal(assigneeCanEditContent(paro, node, true), true);
});

test("Paro:角色可以編輯;開放非官方條目後,非官方條目也可以", () => {
  assert.equal(assigneeCanEditContent(paro, { ...node, node_type: "character" }, false), true);
  const open = { ...paro, unofficial_auto_publish: true };
  assert.equal(assigneeCanEditContent(open, node, false), true);
  assert.equal(assigneeCanEditContent(open, { ...node, is_official: true }, false), false);
});
