import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import { MarkdownText } from "@/components/MarkdownText";
import { WorldMainTabs } from "@/components/WorldMainTabs";
import { resolveAnnouncementImages } from "@/lib/announcementImages";
import { buildAnnouncementExcerpt } from "@/lib/announcementExcerpt";

export async function generateMetadata({
  params,
}: PageProps<"/worlds/[slug]/announcements/[announcementId]">): Promise<Metadata> {
  const { slug, announcementId } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};

  const { data: announcement } = await supabase
    .from("world_announcements")
    .select("title, content")
    .eq("id", announcementId)
    .maybeSingle();
  if (!announcement) return {};

  return {
    title: `${announcement.title} ｜ ${world.name}`,
    description: buildAnnouncementExcerpt(announcement.content) || undefined,
  };
}

/**
 * 公告的部落格文章式詳細頁——公告內文太長時,清單頁(WorldAnnouncementsSection
 * 公開版/WorldAnnouncementsEditor 後台版共用這個路由)只顯示標題+摘要+
 * 「閱讀全文」連結,完整內容在這裡才整篇顯示。可見度完全交給
 * world_announcements 本身的 RLS(跟清單頁查到的是同一張表、同一份
 * policy),不額外判斷——查得到就代表看得到。
 */
export default async function AnnouncementDetailPage({
  params,
}: PageProps<"/worlds/[slug]/announcements/[announcementId]">) {
  const { slug, announcementId } = await params;
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const { data: announcement } = await supabase
    .from("world_announcements")
    .select("id, title, content, created_at, updated_at")
    .eq("id", announcementId)
    .eq("world_id", world.id)
    .maybeSingle();
  if (!announcement) notFound();

  const images = await resolveAnnouncementImages(supabase, [announcement.id]);
  const edited = announcement.updated_at !== announcement.created_at;

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-6 py-12">
      <WorldMainTabs basePath={`/worlds/${world.slug}`} />

      <Link
        href={`/worlds/${world.slug}`}
        className="mt-4 inline-block text-sm text-muted-foreground hover:underline"
      >
        ← 返回世界概覽
      </Link>

      <article className="sticky-note announcement-note mt-4 rounded-lg border border-border bg-surface p-6">
        <div className="flex flex-wrap items-baseline gap-2">
          <h1 className="font-display text-xl font-semibold">{announcement.title}</h1>
          <span className="text-xs text-muted-foreground">
            {formatRelativeTime(announcement.created_at)}
            {edited && " (已編輯)"}
          </span>
        </div>
        <div className="mt-3">
          <MarkdownText text={announcement.content} images={images} size="base" />
        </div>
      </article>
    </div>
  );
}
