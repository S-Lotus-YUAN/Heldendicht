import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getWorldMediaSignedUrl } from "@/lib/worldMedia";
import { getWorldMapSignedUrl } from "@/lib/worldmap";
import { WorldHero } from "./WorldHero";
import { WorldStatCards } from "./WorldStatCards";
import { WorldTeam } from "@/components/WorldTeam";
import { WorldMainTabs } from "@/components/WorldMainTabs";
import { Badge } from "@/components/Badge";
import { EmptyState } from "@/components/EmptyState";
import { NodeTabs, type NodeTab } from "@/app/(site)/worlds/[slug]/nodes/[nodeSlug]/NodeTabs";
import { WorldRulesTab } from "@/app/(site)/worlds/[slug]/WorldRulesTab";
import { WorldRecentChangesTab } from "@/app/(site)/worlds/[slug]/WorldRecentChangesTab";
import { WorldSidebar } from "@/app/(site)/worlds/[slug]/WorldSidebar";
import { WorldQuickBar } from "@/app/(site)/worlds/[slug]/WorldQuickBar";
import { WorldSocialLinksBar } from "@/components/WorldSocialLinksBar";
import { NewWorldOnboarding } from "./NewWorldOnboarding";
import { WorldAdminLinks } from "./WorldAdminLinks";
import { WorldAnnouncementsEditor } from "./WorldAnnouncementsEditor";
import { WorldAnnouncementsSection } from "@/app/(site)/worlds/[slug]/WorldAnnouncementsSection";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { resolveAnnouncementImages } from "@/lib/announcementImages";
import { deriveWorldType, WORLD_TYPE_LABEL } from "@/lib/worldType";
import { getWorldDeadline } from "@/lib/worldDeadline";

const RECENT_CHANGES_LIMIT = 8;

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: world.name };
}

export default async function WorldDashboardPage({
  params,
  searchParams,
}: PageProps<"/dashboard/worlds/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const isNewlyCreated = sp.new === "1";
  // 新手導覽帶使用者看自己既有的世界觀(見 lib/onboardingTour/steps.ts)。
  const isGuided = sp.guide === "1";
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select(
      "id, slug, name, tagline, description, default_pc_quota, is_public, is_solo, pc_auto_approve, npc_auto_approve, banner_path, icon_path, social_links, owner_id, profiles!worlds_owner_id_fkey(display_name, username)",
    )
    .eq("slug", slug)
    .maybeSingle();

  if (!world) notFound();

  const owner = unwrapRelation(world.profiles);

  // 電腦版把「世界導讀/企劃規則與手冊/近期變更」收回同一頁用 client tab
  // 切換(維持改版前的做法,不用整頁換頁)。「條目目錄」這份內容已經
  // 併入「世界觀百科」(/directory 路由,見 WorldAdminLinks 旁的
  // managementNavMenu 連結),不在這裡重複撈一次分類/關係線資料。
  const [
    { data: isStaff },
    { data: isAdmin },
    { data: nodes },
    { data: worldRules },
    { data: recentNodes },
    { data: firstMapLayer },
    { data: announcements },
    { data: team },
    bannerUrl,
    iconUrl,
    deadline,
  ] = await Promise.all([
    supabase.rpc("is_world_staff", { p_world_id: world.id }),
    supabase.rpc("is_world_admin", { p_world_id: world.id }),
    supabase
      .from("nodes")
      .select(
        "id, title, slug, node_type, status, is_placeholder, creator_id, category_id, edit_mode, characters(character_type, owner_id, profiles(display_name, username))",
      )
      .eq("world_id", world.id)
      .order("node_type")
      .order("title"),
    supabase
      .from("world_rule_fields")
      .select("id, label, content")
      .eq("world_id", world.id)
      .order("order_index", { ascending: true }),
    supabase
      .from("nodes")
      .select("id, title, slug, node_type, status, updated_at")
      .eq("world_id", world.id)
      .eq("is_placeholder", false)
      .order("updated_at", { ascending: false })
      .limit(RECENT_CHANGES_LIMIT),
    supabase
      .from("world_map_layers")
      .select("image_path")
      .eq("world_id", world.id)
      .order("order_index", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("world_announcements")
      .select("id, title, content, created_at, updated_at")
      .eq("world_id", world.id)
      .order("created_at", { ascending: false }),
    supabase.rpc("world_team", { p_world_id: world.id }),
    getWorldMediaSignedUrl(world.banner_path),
    getWorldMediaSignedUrl(world.icon_path),
    getWorldDeadline(supabase, world.id),
  ]);

  const mapPreviewUrl = firstMapLayer
    ? await getWorldMapSignedUrl(firstMapLayer.image_path)
    : null;
  const announcementImages = await resolveAnnouncementImages(
    supabase,
    (announcements ?? []).map((a) => a.id),
  );

  const nodeRows = nodes ?? [];
  const totalNodeCount = nodeRows.length;
  const collaborativeCount = nodeRows.filter((n) => n.edit_mode === "collaborative").length;
  const collaborativePercent =
    totalNodeCount === 0 ? null : Math.round((collaborativeCount / totalNodeCount) * 100);
  const pcCount = nodeRows.filter(
    (n) => n.node_type === "character" && unwrapRelation(n.characters)?.character_type === "pc",
  ).length;

  const descriptionContent = world.description ? (
    <p className="max-w-2xl whitespace-pre-wrap text-sm text-muted-foreground">
      {world.description}
    </p>
  ) : (
    <EmptyState
      title="這個世界觀還沒有介紹文字"
      description="寫一段導讀,讓來訪的人快速了解這個世界觀的樣貌。"
      actionHref={isStaff ? `/dashboard/worlds/${world.slug}/settings` : undefined}
      actionLabel={isStaff ? "撰寫第一篇導讀" : undefined}
    />
  );

  // 公告——介紹文字維持置頂,下面另外給多人共筆世界觀的主辦一個能發布
  // 近況/活動的地方(像部落格文章)。isStaff 一律顯示編輯器(含發布表單),
  // 其他人只顯示唯讀清單,沒有公告就整塊不顯示。
  const announcementsContent = (
    <div data-tour="announcement-editor">
      {isStaff ? (
        <WorldAnnouncementsEditor
          worldId={world.id}
          worldSlug={world.slug}
          announcements={announcements ?? []}
          images={announcementImages}
        />
      ) : (
        <WorldAnnouncementsSection
          worldSlug={world.slug}
          announcements={announcements ?? []}
          images={announcementImages}
        />
      )}
    </div>
  );

  const overviewTabContent = (
    <div className="flex flex-col gap-4">
      {descriptionContent}
      {announcementsContent}
      {mapPreviewUrl && (
        <Link
          href={`/dashboard/worlds/${world.slug}/worldmap`}
          className="group relative block overflow-hidden rounded-lg border border-border"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域 */}
          <img
            src={mapPreviewUrl}
            alt=""
            className="h-48 w-full object-cover transition group-hover:opacity-90"
          />
          <span className="absolute right-2 top-2 rounded bg-surface/90 px-2 py-1 text-xs text-foreground shadow-sm">
            世界地圖預覽
          </span>
        </Link>
      )}
    </div>
  );

  // 管理功能連結——之前分散掛在側邊欄的一排文字連結裡,跟公開頁面/
  // 故事時間軸這些一般成員也會用的導覽混在一起,主辦容易找不到。現在
  // 收成一個獨立的「設定」分頁(電腦版)/ /admin 路由(手機版),側邊欄
  // 只留給所有成員共用的導覽連結——清單本身抽成 WorldAdminLinks,
  // 兩邊共用同一份。
  const adminTabContent = (
    <WorldAdminLinks worldSlug={world.slug} isAdmin={Boolean(isAdmin)} isSolo={world.is_solo} />
  );

  const desktopTabs: NodeTab[] = [
    { key: "overview", label: "世界導讀", content: overviewTabContent },
    {
      key: "recent",
      label: "近期變更",
      content: (
        <WorldRecentChangesTab
          nodes={recentNodes}
          basePath={`/dashboard/worlds/${world.slug}/nodes`}
        />
      ),
    },
    {
      key: "rules",
      label: "規則",
      content: (
        <WorldRulesTab
          worldRules={worldRules}
          manageHref={isStaff ? `/dashboard/worlds/${world.slug}/rules` : undefined}
        />
      ),
    },
    ...(isStaff ? [{ key: "admin", label: "設定", content: adminTabContent }] : []),
  ];

  const managementNavMenu = (
    <>
      <Link href={`/worlds/${world.slug}`} className="hover:underline">
        公開頁面
      </Link>
      <Link href={`/dashboard/worlds/${world.slug}/directory`} className="hover:underline">
        世界觀百科
      </Link>
      <Link href={`/dashboard/worlds/${world.slug}/story`} className="hover:underline">
        故事時間軸
      </Link>
      <Link href={`/dashboard/worlds/${world.slug}/map`} className="hover:underline">
        關係圖譜
      </Link>
      <Link href={`/dashboard/worlds/${world.slug}/worldmap`} className="hover:underline">
        世界地圖
      </Link>
      <Link href={`/dashboard/worlds/${world.slug}/export`} className="hover:underline">
        匯出世界觀
      </Link>
    </>
  );

  return (
    <div>
      <Link href="/dashboard" className="text-sm text-muted-foreground hover:underline">
        ← 我的世界觀
      </Link>

      <div className="mt-2">
        <WorldHero name={world.name} tagline={world.tagline} bannerUrl={bannerUrl} iconUrl={iconUrl} />
      </div>

      <div className="mt-3 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={world.is_public ? "info" : "neutral"}>
            {world.is_public ? "公開" : "私人"}
          </Badge>
          <Badge variant="neutral">{WORLD_TYPE_LABEL[deriveWorldType(world)]}</Badge>
          {deadline && (
            <Badge variant={deadline.hasEnded ? "neutral" : "pending"}>{deadline.label}</Badge>
          )}
          {collaborativePercent !== null && (
            <span className="hidden lg:inline-flex">
              <Badge variant="info">共筆比例 {collaborativePercent}%</Badge>
            </span>
          )}
        </div>

        {(!deadline?.hasEnded || isStaff) && (
          <WorldQuickBar worldSlug={world.slug} />
        )}
      </div>

      <WorldSocialLinksBar socialLinks={world.social_links} />

      {(isNewlyCreated || (isGuided && isStaff)) && (
        <div data-tour="new-world-onboarding">
          <NewWorldOnboarding worldSlug={world.slug} isSolo={world.is_solo} isNew={isNewlyCreated} />
        </div>
      )}

      {/* 電腦版把這幾個數字挪回側邊欄用文字列呈現,這裡的卡片只在手機版顯示。 */}
      <div className="mt-6 flex flex-col gap-6 lg:hidden">
        <WorldStatCards
          owner={owner}
          collaborativePercent={collaborativePercent}
          totalNodeCount={totalNodeCount}
          pcCount={pcCount}
          defaultPcQuota={world.default_pc_quota}
        />
        <WorldTeam members={team} />
      </div>

      {/* 手機版(< lg):維持路由式的單一階層主分頁,這塊先不要動。 */}
      <div className="lg:hidden">
        <div className="mt-8">
          <WorldMainTabs
            basePath={`/dashboard/worlds/${world.slug}`}
            showAdminTab={Boolean(isStaff)}
          />
        </div>

        <div className="mt-6 flex flex-col gap-8">
          {descriptionContent}

          {announcementsContent}

          <WorldRulesTab
            worldRules={worldRules}
            manageHref={isStaff ? `/dashboard/worlds/${world.slug}/rules` : undefined}
          />

          <WorldRecentChangesTab
            nodes={recentNodes}
            basePath={`/dashboard/worlds/${world.slug}/nodes`}
          />

          <Link
            href={`/dashboard/worlds/${world.slug}/export`}
            className="flex min-h-11 items-center text-sm text-muted-foreground hover:underline"
          >
            匯出世界觀
          </Link>
        </div>
      </div>

      {/* 電腦版(lg 以上):維持改版前的左右兩欄——右側邊欄放導覽/管理連結,
          左側內容用 client tab 切換(不換頁),不用手機版那套路由式主分頁。 */}
      <div className="mt-8 hidden lg:grid lg:grid-cols-12 lg:gap-8">
        <div className="lg:order-2 lg:col-span-3">
          <WorldSidebar
            owner={owner}
            team={<WorldTeam members={team} />}
            defaultPcQuota={world.default_pc_quota}
            navMenu={managementNavMenu}
          />
        </div>

        <div className="lg:order-1 lg:col-span-9 lg:min-w-0">
          {/* 導覽開始時換 key,回到第一個分頁——公告編輯器在那裡,停在別的
              分頁的話導覽會找不到。 */}
          <NodeTabs key={isGuided ? "guided" : "default"} tabs={desktopTabs} syncParam="tab" />
        </div>
      </div>
    </div>
  );
}
