import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NODE_TYPE_LABEL } from "@/lib/nodeTypeLabels";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { ReviewQueueList, type ReviewQueueNode, type StubQueueNode } from "./ReviewQueueList";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/reviews">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: `${world.name} ｜ 審核佇列` };
}

function buildPreview(content: string): string {
  const flat = content.replace(/\s+/g, " ").trim();
  return flat.length > 140 ? `${flat.slice(0, 140)}…` : flat;
}

/**
 * 世界觀的審核佇列——列出所有未正式過審的節點(排除 WikiLink 自動建立、
 * 還沒補完類型/內文的待撰寫佔位節點,那些另外列在下面的「待撰寫」區塊,
 * 不能核准),可以個別或批次核准/駁回。通知鈴鐺的「N 個節點待審核」
 * 現在會直接連到這一頁,不再只是回到世界觀首頁。
 */
export default async function WorldReviewsPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/reviews">) {
  const { slug } = await params;
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const { data: isStaff } = await supabase.rpc("is_world_staff", { p_world_id: world.id });

  if (!isStaff) {
    return (
      <div>
        <Link
          href={`/dashboard/worlds/${world.slug}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← 返回世界觀
        </Link>
        <p className="mt-4 text-sm text-muted-foreground">
          只有這個世界觀的主辦/編輯者能使用審核佇列。
        </p>
      </div>
    );
  }

  const [{ data: nodes }, { data: assignmentRequests }] = await Promise.all([
    supabase
      .from("nodes")
      .select("id, title, slug, node_type, content, is_placeholder, creator_id, created_at, reviewed_at")
      .eq("world_id", world.id)
      .eq("status", "pending")
      .order("created_at", { ascending: true }),
    // 資料庫還沒有指派功能時查詢會失敗,data 是 null,這一段就不顯示。
    supabase
      .from("node_assignments")
      .select(
        "id, node:nodes(title, slug), profiles!node_assignments_user_id_fkey(display_name, username)",
      )
      .eq("world_id", world.id)
      .eq("status", "requested")
      .order("created_at", { ascending: true }),
  ]);

  const allNodes = nodes ?? [];
  // nodes.creator_id 沒有宣告外鍵(PostgREST 沒辦法直接 embed join),
  // 另外查一次建立者資料,用 id 對照回去。
  const creatorIds = [...new Set(allNodes.map((n) => n.creator_id))];
  const { data: creators } =
    creatorIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, display_name, username")
          .in("id", creatorIds)
      : { data: [] };
  const creatorMap = new Map((creators ?? []).map((c) => [c.id, c]));
  const creatorLabel = (id: string) => {
    const c = creatorMap.get(id);
    return c?.display_name || c?.username || "未知使用者";
  };

  const reviewNodes: ReviewQueueNode[] = [];
  const stubNodes: StubQueueNode[] = [];
  for (const n of allNodes) {
    if (n.is_placeholder) {
      stubNodes.push({
        id: n.id,
        title: n.title,
        slug: n.slug,
        creatorLabel: creatorLabel(n.creator_id),
        createdAt: n.created_at,
      });
    } else {
      reviewNodes.push({
        id: n.id,
        title: n.title,
        slug: n.slug,
        nodeTypeLabel: NODE_TYPE_LABEL[n.node_type],
        preview: buildPreview(n.content),
        content: n.content,
        creatorLabel: creatorLabel(n.creator_id),
        createdAt: n.created_at,
        reviewedBefore: n.reviewed_at !== null,
      });
    }
  }

  return (
    <div>
      <Link
        href={`/dashboard/worlds/${world.slug}`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← 返回世界觀
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">審核佇列</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        列出所有未正式過審的條目,可以預覽內容並個別或批次核准/駁回。
      </p>

      {assignmentRequests && assignmentRequests.length > 0 && (
        <section className="mt-6 rounded-lg border border-border bg-surface p-4 text-sm">
          <h2 className="font-medium">填寫申請</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {assignmentRequests.map((r) => {
              const node = unwrapRelation(r.node);
              const applicant = unwrapRelation(r.profiles);
              if (!node) return null;
              return (
                <li key={r.id}>
                  {applicant?.display_name || applicant?.username || "未知使用者"} 申請填寫{" "}
                  <Link
                    href={`/dashboard/worlds/${world.slug}/nodes/${node.slug}`}
                    className="underline"
                  >
                    {node.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <ReviewQueueList worldSlug={world.slug} nodes={reviewNodes} stubNodes={stubNodes} />
    </div>
  );
}
