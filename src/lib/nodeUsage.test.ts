import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveNodeUsage, describeNodeUsage } from "./nodeUsage.ts";

test("官方條目可以自由取用,不看授權欄位", () => {
  const usage = deriveNodeUsage({ is_official: true, usage_permission: "closed" }, { is_solo: false });
  assert.deepEqual(usage, { kind: "official" });
  assert.match(describeNodeUsage(usage, false), /自由取用/);
});

test("個人創作的條目一律由作者決定授權", () => {
  assert.deepEqual(
    deriveNodeUsage({ is_official: true, usage_permission: "closed" }, { is_solo: true }),
    { kind: "unofficial", permission: "closed" },
  );
});

test("只授權指定的人時,被授權的人看到的說明不同", () => {
  const usage = deriveNodeUsage({ is_official: false, usage_permission: "granted" }, { is_solo: false });
  assert.match(describeNodeUsage(usage, true), /已授權你/);
  assert.doesNotMatch(describeNodeUsage(usage, false), /已授權你/);
});
