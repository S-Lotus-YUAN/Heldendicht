import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import * as z from "zod";
import { MarkdownText } from "@/components/MarkdownText";
import { buildAnnouncementExcerpt } from "@/lib/announcementExcerpt";
import { firstImageUrl } from "@/lib/featureCard";
import { createClient } from "@/lib/supabase/server";

const fetchPost = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("site_feature_cards")
    .select("label, content, created_at")
    .eq("id", id)
    .eq("card_type", "text")
    .maybeSingle();
  return data;
});

export async function generateMetadata({ params }: PageProps<"/posts/[id]">): Promise<Metadata> {
  const post = await fetchPost((await params).id);
  if (!post) return {};
  const description = buildAnnouncementExcerpt(post.content) || undefined;
  return {
    title: post.label,
    description,
    openGraph: {
      title: post.label,
      description,
      type: "article",
      images: [firstImageUrl(post.content) ?? "/og-default.png"],
    },
  };
}

/** 首頁「推薦與分享」文字卡片的全文頁。 */
export default async function PostPage({ params }: PageProps<"/posts/[id]">) {
  const post = await fetchPost((await params).id);
  if (!post) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:underline">
        ← 返回首頁
      </Link>
      <article className="mt-6">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{post.label}</h1>
        <time dateTime={post.created_at} className="mt-2 block text-sm text-muted-foreground">
          {new Intl.DateTimeFormat("zh-TW", {
            timeZone: "Asia/Taipei",
            year: "numeric",
            month: "long",
            day: "numeric",
          }).format(new Date(post.created_at))}
        </time>
        <div className="mt-6 leading-relaxed [&_img]:mx-auto [&_img]:my-6 [&_img]:max-h-[80vh]">
          <MarkdownText text={post.content} size="base" />
        </div>
      </article>
    </main>
  );
}
