import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createExportContext,
  decideNode,
  isOwnSubmission,
  isOwnSupplement,
  shouldIncludeChapter,
  shouldIncludePart,
  shouldIncludeRelationship,
  shouldIncludeSubmission,
  type ExportContext,
  type ExportMode,
  type ExportNode,
  type ExportPart,
} from "./policy.ts";

const WORLD = { id: "w", is_solo: false };

const MEMBERSHIPS = [
  { world_id: "w", user_id: "host", role: "admin", status: "active" },
  { world_id: "w", user_id: "editor", role: "editor", status: "active" },
  { world_id: "w", user_id: "jia", role: "member", status: "active" },
  { world_id: "w", user_id: "yi", role: "member", status: "active" },
  { world_id: "w", user_id: "bing", role: "member", status: "active" },
  { world_id: "w", user_id: "banned", role: "admin", status: "banned" },
  { world_id: "other", user_id: "outsider", role: "admin", status: "active" },
];

const USAGE_GRANTS = [{ node_id: "granted", user_id: "yi" }];
const VIEW_GRANTS = [
  { node_id: "listed", section_id: null, attachment_id: null, user_id: "yi" },
  { node_id: "open", section_id: "secret", attachment_id: null, user_id: "yi" },
  { node_id: "open", section_id: null, attachment_id: "file", user_id: "yi" },
];

function contextOf(userId: string, world = WORLD, mode: ExportMode = "world"): ExportContext {
  const ctx = createExportContext({
    userId,
    world,
    memberships: MEMBERSHIPS,
    usageGrants: USAGE_GRANTS,
    viewGrants: VIEW_GRANTS,
    mode,
  });
  assert.ok(ctx, `${userId} 應該可以匯出`);
  return ctx;
}

const CTX = contextOf("yi");

function node(overrides: Partial<ExportNode> = {}): ExportNode {
  return {
    id: "n",
    node_type: "location",
    status: "approved",
    is_placeholder: false,
    visibility: "public",
    is_official: false,
    usage_permission: "closed",
    creator_id: "jia",
    owner_id: null,
    ...overrides,
  };
}

function part(overrides: Partial<ExportPart> = {}): ExportPart {
  return {
    kind: "section",
    id: "p",
    node_id: "open",
    visibility: "public",
    author_id: "jia",
    ...overrides,
  };
}

/** 依序是甲、乙、丙、主辦、編輯。 */
const PEOPLE = ["jia", "yi", "bing", "host", "editor"];
const includedFor = (n: ExportNode) => PEOPLE.filter((p) => decideNode(n, contextOf(p)).included);
const partIncludedFor = (p: ExportPart, n: ExportNode) =>
  PEOPLE.filter((who) => shouldIncludePart(p, n, contextOf(who)));

test("只有有效成員能匯出", () => {
  for (const userId of ["banned", "outsider", "nobody"]) {
    assert.equal(
      createExportContext({
        userId,
        world: WORLD,
        memberships: MEMBERSHIPS,
        usageGrants: [],
        viewGrants: [],
      }),
      null,
    );
  }
});

test("被封鎖的主辦不算主辦", () => {
  const ctx = contextOf("host");
  assert.deepEqual([...ctx.staffIds].sort(), ["editor", "host"]);
});

test("別人的授權和名單不會算到匯出者身上", () => {
  const ctx = contextOf("host");
  assert.equal(ctx.usageGrantedNodeIds.size, 0);
  assert.equal(ctx.viewGranted.nodeIds.size, 0);
  assert.equal(ctx.viewGranted.sectionIds.size, 0);
});

test("區塊和附件的名單不能當成整個條目的名單", () => {
  const { viewGranted } = contextOf("yi");
  assert.deepEqual([...viewGranted.nodeIds], ["listed"]);
  assert.deepEqual([...viewGranted.sectionIds], ["secret"]);
  assert.deepEqual([...viewGranted.attachmentIds], ["file"]);
});

test("官方條目所有成員都收,限主辦的只有主辦/編輯收", () => {
  const official = { is_official: true, creator_id: "host" };
  assert.deepEqual(includedFor(node(official)), PEOPLE);
  assert.deepEqual(includedFor(node({ ...official, visibility: "staff" })), ["host", "editor"]);
});

test("非官方條目依授權決定", () => {
  assert.deepEqual(includedFor(node({ usage_permission: "open" })), PEOPLE);
  assert.deepEqual(includedFor(node({ id: "granted", usage_permission: "granted" })), ["jia", "yi"]);
  assert.deepEqual(includedFor(node({ usage_permission: "closed" })), ["jia"]);
});

test("授權改回未開放之後,留在名單上的人也收不到", () => {
  assert.deepEqual(includedFor(node({ id: "granted", usage_permission: "closed" })), ["jia"]);
});

test("限指定玩家的條目,要在名單上又有授權才收", () => {
  const listed = { id: "listed", visibility: "selected" as const };
  assert.deepEqual(includedFor(node({ ...listed, usage_permission: "open" })), [
    "jia",
    "yi",
    "host",
    "editor",
  ]);
  assert.deepEqual(includedFor(node({ ...listed, usage_permission: "closed" })), ["jia"]);
});

test("待審、駁回、佔位條目都不收,作者自己也一樣", () => {
  assert.deepEqual(includedFor(node({ status: "pending", usage_permission: "open" })), []);
  assert.deepEqual(includedFor(node({ status: "rejected", usage_permission: "open" })), []);
  assert.deepEqual(includedFor(node({ is_placeholder: true, usage_permission: "open" })), []);
});

test("主辦/編輯互相收錄彼此的角色,不含一般成員的角色", () => {
  const npc = { node_type: "character", creator_id: "editor" };
  assert.deepEqual(includedFor(node(npc)), ["host", "editor"]);
  assert.deepEqual(includedFor(node({ ...npc, creator_id: "jia", owner_id: "jia" })), ["jia"]);
  // 只限角色,其他類型照授權。
  assert.deepEqual(includedFor(node({ creator_id: "editor" })), ["editor"]);
});

test("已卸任主辦的角色回到一般授權規則", () => {
  const former = node({ node_type: "character", creator_id: "former" });
  assert.deepEqual(includedFor(former), []);
  assert.deepEqual(includedFor({ ...former, usage_permission: "open" }), PEOPLE);
});

test("擁有者和建立者不同時以擁有者為準,不採用授權設定", () => {
  const converted = node({
    node_type: "character",
    creator_id: "host",
    owner_id: "jia",
    usage_permission: "open",
  });
  assert.deepEqual(includedFor(converted), ["jia"]);
  assert.deepEqual(includedFor({ ...converted, owner_id: "editor" }), ["host", "editor"]);
});

test("個人創作沒有官方條目,作者自己的都收", () => {
  const ctx = contextOf("host", { id: "w", is_solo: true });
  assert.deepEqual(decideNode(node({ creator_id: "host", is_official: true }), ctx), {
    included: true,
    reason: "own",
  });
  assert.equal(decideNode(node({ is_official: true }), ctx).included, false);
});

test("未收錄的原因", () => {
  const ctx = contextOf("bing");
  const reasonOf = (n: ExportNode) => decideNode(n, ctx).reason;
  assert.equal(reasonOf(node({ is_placeholder: true, status: "pending" })), "placeholder");
  assert.equal(reasonOf(node({ status: "pending" })), "not_approved");
  assert.equal(reasonOf(node({ visibility: "staff" })), "not_visible");
  assert.equal(reasonOf(node({ usage_permission: "granted" })), "not_granted");
  assert.equal(reasonOf(node()), "closed");
});

test("不認得的值一律不收", () => {
  const open = { usage_permission: "open" as const };
  assert.deepEqual(includedFor(node({ ...open, status: "archived" })), []);
  assert.equal(
    decideNode(node({ ...open, visibility: "friends" as never }), contextOf("bing")).included,
    false,
  );
  assert.deepEqual(includedFor(node({ usage_permission: "everyone" as never })), ["jia"]);
  assert.deepEqual(
    partIncludedFor(part({ visibility: "friends" as never }), node({ id: "open", ...open })),
    [],
  );
  assert.equal(shouldIncludeChapter({ scope: "side", character_id: null, creator_id: "x" }, new Set(), CTX), false);
});

test("區塊:公開和限成員的跟著條目", () => {
  const open = node({ id: "open", usage_permission: "open" });
  assert.deepEqual(partIncludedFor(part(), open), PEOPLE);
  assert.deepEqual(partIncludedFor(part({ visibility: "members" }), open), PEOPLE);
  assert.deepEqual(partIncludedFor(part(), { ...open, usage_permission: "closed" }), ["jia"]);
});

test("區塊:玩家的限指定玩家只給作者和名單上的人,主辦看得到也不收", () => {
  const open = node({ id: "open", usage_permission: "open" });
  assert.deepEqual(partIncludedFor(part({ id: "secret", visibility: "selected" }), open), [
    "jia",
    "yi",
  ]);
  assert.deepEqual(
    partIncludedFor(part({ kind: "attachment", id: "file", visibility: "selected" }), open),
    ["jia", "yi"],
  );
  // 區塊名單不能拿來開附件。
  assert.deepEqual(
    partIncludedFor(part({ kind: "attachment", id: "secret", visibility: "selected" }), open),
    ["jia"],
  );
});

test("區塊:主辦加的限主辦區塊只有主辦/編輯收,條目作者不收", () => {
  const open = node({ id: "open", usage_permission: "open" });
  assert.deepEqual(partIncludedFor(part({ visibility: "staff", author_id: "host" }), open), [
    "host",
    "editor",
  ]);
  assert.deepEqual(partIncludedFor(part({ visibility: "staff", author_id: "jia" }), open), ["jia"]);
});

test("區塊:沒有記錄作者的視為條目擁有者寫的", () => {
  const open = node({ id: "open", usage_permission: "open" });
  assert.deepEqual(partIncludedFor(part({ visibility: "staff", author_id: null }), open), ["jia"]);
});

test("區塊:不屬於這個條目就不收", () => {
  const open = node({ id: "open", usage_permission: "open" });
  assert.deepEqual(partIncludedFor(part({ node_id: "closed" }), open), []);
});

test("關係線:兩端都收錄而且生效中才收", () => {
  const line = { node_a_id: "a", node_b_id: "b", status: "active" };
  assert.equal(shouldIncludeRelationship(line, new Set(["a", "b"])), true);
  assert.equal(shouldIncludeRelationship(line, new Set(["a"])), false);
  assert.equal(shouldIncludeRelationship(line, new Set(["b"])), false);
  assert.equal(
    shouldIncludeRelationship({ ...line, status: "revoked" }, new Set(["a", "b"])),
    false,
  );
});

test("章節:主線都收,角色專屬章節跟著角色", () => {
  assert.equal(shouldIncludeChapter({ scope: "official", character_id: null, creator_id: "x" }, new Set(), CTX), true);
  const own = { scope: "character", character_id: "c", creator_id: "jia" };
  assert.equal(shouldIncludeChapter(own, new Set(["c"]), CTX), true);
  assert.equal(shouldIncludeChapter(own, new Set(), CTX), false);
  assert.equal(shouldIncludeChapter({ ...own, character_id: null }, new Set(["c"]), CTX), false);
});

test("個人投稿:角色有收錄,或投稿者是匯出者", () => {
  const ctx = contextOf("jia");
  const mine = { status: "approved", character_node_id: "c", submitted_by: "jia" };
  const others = { ...mine, submitted_by: "yi" };
  assert.equal(shouldIncludeSubmission(mine, [], new Set(), ctx), true);
  assert.equal(shouldIncludeSubmission(others, [], new Set(), ctx), false);
  assert.equal(shouldIncludeSubmission(others, [], new Set(["c"]), ctx), true);
  assert.equal(
    shouldIncludeSubmission({ ...mine, status: "pending" }, [], new Set(["c"]), ctx),
    false,
  );
});

test("共同投稿:所有參與角色都收錄才收", () => {
  const ctx = contextOf("jia");
  const group = { status: "approved", character_node_id: null, submitted_by: "jia" };
  assert.equal(shouldIncludeSubmission(group, ["a", "b"], new Set(["a", "b"]), ctx), true);
  assert.equal(shouldIncludeSubmission(group, ["a", "b"], new Set(["a"]), ctx), false);
  assert.equal(shouldIncludeSubmission(group, [], new Set(["a"]), ctx), false);
});

test("只匯出我的創作:只收自己的條目,不論審核狀態,主辦也一樣", () => {
  const mine = contextOf("jia", WORLD, "mine");
  for (const status of ["pending", "approved", "rejected"]) {
    assert.deepEqual(decideNode(node({ status }), mine), { included: true, reason: "own" });
  }
  assert.equal(decideNode(node({ visibility: "staff" }), mine).included, true);
  assert.equal(decideNode(node({ is_placeholder: true }), mine).included, false);
  // 自己建立、但已經是別人角色的條目不算自己的;反過來就算。
  assert.equal(decideNode(node({ owner_id: "yi" }), mine).included, false);
  assert.equal(decideNode(node({ creator_id: "host", owner_id: "jia" }), mine).included, true);

  const others = [
    node({ usage_permission: "open" }),
    node({ is_official: true }),
    node({ id: "granted", usage_permission: "granted" }),
    node({ node_type: "character", creator_id: "editor" }),
  ];
  for (const person of ["host", "yi"]) {
    for (const n of others) {
      assert.deepEqual(decideNode(n, contextOf(person, WORLD, "mine")), {
        included: false,
        reason: "not_mine",
      });
    }
  }
});

test("只匯出我的創作:別人加在我條目上的不收,我寫在別人條目上的另外收", () => {
  const mine = contextOf("jia", WORLD, "mine");
  const open = node({ id: "open" });
  assert.equal(shouldIncludePart(part({ visibility: "staff" }), open, mine), true);
  assert.equal(shouldIncludePart(part({ author_id: null }), open, mine), true);
  assert.equal(shouldIncludePart(part({ author_id: "host" }), open, mine), false);

  const theirs = node({ id: "open", creator_id: "yi", usage_permission: "open" });
  assert.equal(shouldIncludePart(part(), theirs, mine), false);
  assert.equal(isOwnSupplement(part(), theirs, mine), true);
  assert.equal(isOwnSupplement(part({ author_id: "yi" }), theirs, mine), false);
  assert.equal(isOwnSupplement(part({ author_id: null }), theirs, mine), false);
  assert.equal(isOwnSupplement(part(), open, mine), false);
  assert.equal(isOwnSupplement(part({ node_id: "other" }), theirs, mine), false);
  // 整包匯出沒有「補充」這回事,不能用它繞過授權。
  assert.equal(isOwnSupplement(part(), theirs, contextOf("jia")), false);
});

test("只匯出我的創作:投稿看投稿者,草稿看最後編輯的人", () => {
  const mine = contextOf("jia", WORLD, "mine");
  assert.equal(isOwnSubmission({ submitted_by: "jia", updated_by: "host" }, mine), true);
  assert.equal(isOwnSubmission({ submitted_by: null, updated_by: "jia" }, mine), true);
  assert.equal(isOwnSubmission({ submitted_by: "yi", updated_by: "jia" }, mine), false);
  assert.equal(isOwnSubmission({ submitted_by: null, updated_by: null }, mine), false);
});

test("只匯出我的創作:章節只收自己替自己角色寫的", () => {
  const mine = contextOf("jia", WORLD, "mine");
  const chapter = { scope: "character", character_id: "c", creator_id: "jia" };
  assert.equal(shouldIncludeChapter(chapter, new Set(["c"]), mine), true);
  assert.equal(shouldIncludeChapter(chapter, new Set(), mine), false);
  assert.equal(shouldIncludeChapter({ ...chapter, creator_id: "host" }, new Set(["c"]), mine), false);
  assert.equal(shouldIncludeChapter({ ...chapter, scope: "official" }, new Set(["c"]), mine), false);
});
