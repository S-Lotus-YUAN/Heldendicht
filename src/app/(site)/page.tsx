import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/dal";
import { RecentActivityList, type RecentActivityItem } from "./RecentActivityList";
import { RecentActivityExcerpt } from "./RecentActivityExcerpt";
import { FeatureCardsCarousel } from "./FeatureCardsCarousel";
import { MarkdownText } from "@/components/MarkdownText";
import { OnboardingTour } from "@/components/OnboardingTour";
import { unwrapRelation } from "@/lib/unwrapRelation";
import {
  fetchSiteSettings,
  fetchSiteFeatureCards,
  fetchFeaturedWorldCards,
} from "@/lib/siteSettings";

// 首頁的 <title> 不走 RootLayout 的 "%s ｜ Heldendicht" 樣板(那是給
// 其他頁面用的,首頁本身就是品牌名稱+標語,不需要再疊一次站名),用
// absolute 直接蓋掉樣板。
export const metadata: Metadata = {
  title: { absolute: "Heldendicht｜多世界觀企劃介紹與玩家共筆平台" },
};

/**
 * 首頁——平台概覽與動態樞紐,不重複維護 /worlds 那份完整的世界觀卡片
 * 網格,只負責:Hero 導引、全站最新動態、平台特色介紹、註冊 CTA。
 *
 * 不需要登入就能看——「全站最新動態」故意只抓 is_public 世界觀底下的
 * 節點,不透過一般的 RLS-gated 可見度(那會因為訪客是不是某個私人世界觀
 * 成員而顯示不同內容),讓這份「全站」動態對每個人都一樣。
 */
export default async function Home() {
  const user = await getCurrentUser();
  const supabase = await createClient();

  const [siteSettings, featureCards, featuredWorldCards] = await Promise.all([
    fetchSiteSettings(supabase),
    fetchSiteFeatureCards(supabase),
    fetchFeaturedWorldCards(supabase),
  ]);

  const { data: recentNodes } = await supabase
    .from("nodes")
    .select(
      "id, title, slug, node_type, updated_at, creator_id, world:worlds!inner(name, slug, is_public)",
    )
    .eq("world.is_public", true)
    .eq("status", "approved")
    .eq("is_placeholder", false)
    .order("updated_at", { ascending: false })
    .limit(6);

  const nodeIds = (recentNodes ?? []).map((n) => n.id);

  // 找每個節點「最後一次被誰更新」——node_revisions 是 trigger 在每次
  // UPDATE 前自動存的舊版快照,editor_id 就是觸發這次更新的人;同一個
  // node_id 取 created_at 最新的一筆即可。從來沒被編輯過(只有建立時的
  // 那一版)的節點不會有任何 revision,這時就落回 creator_id。
  const { data: revisions } =
    nodeIds.length > 0
      ? await supabase
          .from("node_revisions")
          .select("node_id, editor_id, created_at")
          .in("node_id", nodeIds)
          .order("created_at", { ascending: false })
      : { data: [] };

  const lastEditorByNode = new Map<string, string>();
  for (const r of revisions ?? []) {
    if (!lastEditorByNode.has(r.node_id)) {
      lastEditorByNode.set(r.node_id, r.editor_id);
    }
  }

  const updaterIds = [
    ...new Set(
      (recentNodes ?? []).map((n) => lastEditorByNode.get(n.id) ?? n.creator_id),
    ),
  ];
  const { data: updaterProfiles } =
    updaterIds.length > 0
      ? await supabase.from("profiles").select("id, username, display_name").in("id", updaterIds)
      : { data: [] };
  const profileById = new Map((updaterProfiles ?? []).map((p) => [p.id, p]));

  const recentActivity: RecentActivityItem[] = (recentNodes ?? []).map((node) => {
    const world = unwrapRelation(node.world);
    const updaterId = lastEditorByNode.get(node.id) ?? node.creator_id;
    const updater = profileById.get(updaterId);
    return {
      id: node.id,
      title: node.title,
      nodeSlug: node.slug,
      nodeType: node.node_type,
      worldName: world?.name ?? "",
      worldSlug: world?.slug ?? "",
      updaterLabel: updater?.username || updater?.display_name || "匿名玩家",
      updatedAt: node.updated_at,
    };
  });

  return (
    <div className="flex flex-1 flex-col bg-background">
      <OnboardingTour />
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-12">
        {/* Hero 改成不對稱雙欄,取代原本「整頁置中」的排版——那種置中大
            標題+往下堆疊區塊的樣子是最通用的罐頭排版,跟六套手工美術
            主題的細膩程度不搭。左邊文案,右邊放「即時動態摘錄」卡,
            讓使用者一打開首頁就感覺到「這裡是活的」,不用先滑到下面
            才看到動態——把「有 Hero」跟「網站有人在動」合成同一屏。 */}
        <section className="grid grid-cols-1 items-center gap-10 py-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="text-xs tracking-wide text-muted-foreground">多世界觀共筆平台</p>
            <h1 className="hero-title-flourish mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
              {siteSettings.hero_title}
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">{siteSettings.hero_tagline}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/worlds"
                data-tour="explore-worlds"
                className="btn-ink rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-lg"
              >
                探索公開世界觀
              </Link>
              {user ? (
                <Link
                  href="/dashboard"
                  className="btn-ink rounded-lg border border-border px-5 py-2.5 text-sm font-medium transition hover:-translate-y-0.5 hover:bg-surface"
                >
                  前往工作台
                </Link>
              ) : (
                <Link
                  href="/signup"
                  className="btn-ink rounded-lg border border-border px-5 py-2.5 text-sm font-medium transition hover:-translate-y-0.5 hover:bg-surface"
                >
                  註冊帳號
                </Link>
              )}
            </div>
            <div className="sticky-note mt-4 max-w-2xl text-xs text-muted-foreground [&_p]:mt-0 [&_p]:text-xs">
              <MarkdownText text={siteSettings.disclaimer_content} />
            </div>
            {!user && (
              <p className="mt-3 text-xs text-muted-foreground">
                目前採邀請制,註冊需要邀請碼——還沒有的話,歡迎洽{" "}
                <Link href="/staff" className="underline underline-offset-2">
                  站務人員
                </Link>
                。
              </p>
            )}
          </div>
          <RecentActivityExcerpt items={recentActivity.slice(0, 3)} />
        </section>

        <section className="mt-12">
          <h2 id="recent-activity" className="scroll-mt-20 text-xl font-semibold">
            全站最新動態
          </h2>
          <RecentActivityList items={recentActivity} />
        </section>

        {(featureCards.length > 0 || featuredWorldCards.length > 0) && (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">What&apos;s New</h2>
            <FeatureCardsCarousel cards={featureCards} worldCards={featuredWorldCards} />
          </section>
        )}

        {/* 底部 CTA 跟 Hero 的訴求做出區別——Hero 已經問過「探索/註冊」,
            這裡換個角度:已登入的人問要不要建立新世界觀,訪客則是問
            「已經有邀請碼了嗎,直接登入」,不重複 Hero 的註冊按鈕,
            免責聲明也只在 Hero 出現一次,這裡不重複貼一次。 */}
        <section className="mt-12 rounded-lg border border-border bg-surface p-8 text-center">
          <h2 className="text-2xl font-semibold">{siteSettings.cta_heading}</h2>
          <p className="mt-2 text-muted-foreground">
            {user ? siteSettings.cta_description_member : siteSettings.cta_description_guest}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {user ? (
              <Link
                href="/dashboard/worlds/new"
                className="btn-ink rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-lg"
              >
                建立新的世界觀
              </Link>
            ) : (
              <Link
                href="/login"
                className="btn-ink rounded-lg border border-border px-5 py-2.5 text-sm font-medium transition hover:-translate-y-0.5 hover:bg-background"
              >
                已有邀請碼?登入
              </Link>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
