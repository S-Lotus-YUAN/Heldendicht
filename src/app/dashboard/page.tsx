import type { Metadata } from "next";
import Link from "next/link";
import { requireUser, getCurrentProfile } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { DashboardIdentityCard } from "./DashboardIdentityCard";
import { DashboardPreferencesPanel } from "./DashboardPreferencesPanel";
import { DashboardWorldsSection, type DashboardWorldItem } from "./DashboardWorldsSection";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { getStaffReviewSummary } from "@/lib/reviewSummary";

export const metadata: Metadata = { title: "後台首頁" };

/**
 * 工作台首頁動線:先個人身分資訊、版面偏好,再進入世界觀選擇——不是一
 * 進來就直接丟一串世界觀清單。三個區塊都是 Server Component 直接 SSR。
 */
export default async function DashboardPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [
    profile,
    { data: memberships },
    { count: unreadNotificationCount },
    { count: unreadDmCount },
    { data: groupMemberships },
    { data: isSiteAdmin },
    reviewSummary,
  ] = await Promise.all([
    getCurrentProfile(),
    // RLS 的 memberships_select policy 已經保證這裡只會拿到自己的成員資格,
    // 不需要再手動加一次 .eq("user_id", user.id)。多 select owner_id 用來
    // 分辨「我發起的」跟「我參與的」——建立世界觀時會自動幫 owner 建一筆
    // role='admin' 的 membership(見 schema.sql 的 trigger),所以不用另外
    // 查 worlds.owner_id = user.id,world_memberships 本身就涵蓋所有情況。
    supabase
      .from("world_memberships")
      .select("role, worlds(id, slug, name, owner_id)")
      .eq("user_id", user.id),
    supabase
      .from("notifications")
      .select("*", { count: "exact", head: true })
      .eq("is_read", false),
    supabase
      .from("direct_messages")
      .select("*", { count: "exact", head: true })
      .eq("recipient_id", user.id)
      .is("read_at", null),
    supabase
      .from("message_group_members")
      .select("group_id, last_read_at")
      .eq("user_id", user.id),
    supabase.rpc("is_site_admin"),
    // 跟頁首通知鈴鐺共用同一份待審核統計(見 lib/reviewSummary.ts),
    // 不要各自查一次、算出不一致的數字。
    getStaffReviewSummary(supabase, user.id),
  ]);

  let unreadGroupCount = 0;
  const groupIds = (groupMemberships ?? []).map((m) => m.group_id);
  if (groupIds.length > 0) {
    const lastReadByGroup = new Map(
      (groupMemberships ?? []).map((m) => [m.group_id, m.last_read_at]),
    );
    const { data: gRows } = await supabase
      .from("group_messages")
      .select("group_id, sender_id, created_at")
      .in("group_id", groupIds)
      .neq("sender_id", user.id)
      .order("created_at", { ascending: false })
      .limit(500);
    for (const gm of gRows ?? []) {
      const lastRead = lastReadByGroup.get(gm.group_id);
      if (lastRead && gm.created_at > lastRead) {
        unreadGroupCount += 1;
      }
    }
  }
  const unreadMessageCount = (unreadDmCount ?? 0) + unreadGroupCount;

  const avatarUrl = getProfileMediaPublicUrl(profile?.avatar_path ?? null);

  const ownedWorlds: DashboardWorldItem[] = [];
  const joinedWorlds: DashboardWorldItem[] = [];
  for (const m of memberships ?? []) {
    const world = unwrapRelation(m.worlds);
    if (!world) continue;
    const item: DashboardWorldItem = { id: world.id, slug: world.slug, name: world.name, role: m.role };
    if (world.owner_id === user.id) {
      ownedWorlds.push(item);
    } else {
      joinedWorlds.push(item);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DashboardIdentityCard
            displayName={profile?.display_name ?? null}
            username={profile?.username ?? null}
            email={profile?.email ?? null}
            avatarUrl={avatarUrl}
          />
        </div>
        <DashboardPreferencesPanel
          unreadNotificationCount={unreadNotificationCount ?? 0}
          pendingReviewCount={reviewSummary.pendingNodesTotal + reviewSummary.openReportsTotal}
          stubNodesCount={reviewSummary.stubNodesTotal}
        />
      </div>

      <nav aria-label="快速入口" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/dashboard/feed"
          data-tour="feed-card"
          className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 hover:border-primary"
        >
          <span className="font-medium">📰 動態</span>
          <span className="text-sm text-muted-foreground">看你追蹤的人與世界觀的最新動態</span>
        </Link>
        <Link
          href="/dashboard/messages"
          data-tour="messages-icon"
          className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4 hover:border-primary"
        >
          <span className="font-medium">
            ✉️ 訊息
            {unreadMessageCount > 0 && (
              <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                {unreadMessageCount} 則未讀
              </span>
            )}
          </span>
          <span className="text-sm text-muted-foreground">跟創作者或其他玩家私下聊聊</span>
        </Link>
      </nav>

      <DashboardWorldsSection ownedWorlds={ownedWorlds} joinedWorlds={joinedWorlds} />

      {isSiteAdmin && (
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard/admin" className="underline">
            站務工具 →
          </Link>
        </p>
      )}
    </div>
  );
}
