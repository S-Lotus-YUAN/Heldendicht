import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";
import { STAGE_STATUS_LABEL, STAGE_TARGET_LABEL } from "@/lib/storyStages";
import {
  NewStageForm,
  RemoveStageItemButton,
  StageRequestCard,
  StageToolbar,
} from "@/components/StageControls";

export const metadata: Metadata = { title: "劇情階段" };

export default async function StoryStagesPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/stages">) {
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

  const [stages, items] = await Promise.all([
    supabase
      .from("story_stages")
      .select("id, name, description, unlocked_at, unlocker:profiles!story_stages_unlocked_by_fkey(display_name, username)")
      .eq("world_id", world.id)
      .order("order_index", { ascending: true })
      .order("created_at", { ascending: true }),
    // RLS:主辦/編輯看得到整份清單,其他人只看得到自己寫的內容。
    supabase
      .from("story_stage_items")
      .select(
        "id, stage_id, node_id, section_id, attachment_id, target, status, note, released_at, node:nodes!inner(title, slug, world_id), section:node_sections(title), attachment:node_attachments(file_name)",
      )
      .eq("node.world_id", world.id)
      .order("created_at", { ascending: true }),
  ]);

  const nodeBase = `/dashboard/worlds/${world.slug}/nodes`;
  const header = (
    <>
      <Link href={`/dashboard/worlds/${world.slug}`} className="text-sm text-muted-foreground hover:underline">
        ← 返回世界觀
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">劇情階段</h1>
    </>
  );
  if (stages.error || items.error) {
    return (
      <div className="max-w-2xl">
        {header}
        <p className="mt-2 text-sm text-muted-foreground">劇情階段功能尚未啟用。</p>
      </div>
    );
  }

  const rows = items.data.map((item) => {
    const node = unwrapRelation(item.node);
    const part = item.section_id
      ? `區塊:${unwrapRelation(item.section)?.title || "未命名"}`
      : item.attachment_id
        ? `附件:${unwrapRelation(item.attachment)?.file_name ?? ""}`
        : "整個條目";
    return { ...item, slug: node?.slug, label: `${node?.title ?? "條目"}・${part}` };
  });

  if (!isStaff) {
    // 不是主辦/編輯:只列自己寫、還沒開放的內容。
    const mine = rows.filter((r) => !r.released_at && r.status !== "rejected");
    return (
      <div className="max-w-2xl">
        {header}
        <p className="mt-2 text-sm text-muted-foreground">主辦想排進劇情階段的你的內容會列在這裡。</p>
        <div className="mt-4 flex flex-col gap-3">
          {mine.length === 0 && <p className="text-sm">目前沒有。</p>}
          {mine.map((r) => (
            <div key={r.id} className="flex flex-col gap-1">
              <StageRequestCard
                worldSlug={world.slug}
                itemId={r.id}
                contentLabel={r.label}
                target={r.target}
                status={r.status === "approved" ? "approved" : "pending"}
                note={r.note}
              />
              {r.slug && (
                <Link href={`${nodeBase}/${r.slug}`} className="text-xs underline">
                  查看條目
                </Link>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 整個條目排在還沒開放的階段時,公開內文裡的 [[名稱]] 仍會露出名稱,列給主辦檢查。
  const hiddenNodeIds = rows
    .filter((r) => !r.released_at && !r.section_id && !r.attachment_id && r.status === "approved")
    .map((r) => r.node_id);
  const { data: links } = hiddenNodeIds.length
    ? await supabase
        .from("wikilinks")
        .select("target_node_id, source:nodes!wikilinks_source_node_id_fkey(title, visibility)")
        .in("target_node_id", hiddenNodeIds)
    : { data: [] };
  const mentionedIn = new Map<string, string[]>();
  for (const link of links ?? []) {
    const source = unwrapRelation(link.source);
    if (source?.visibility !== "public") continue;
    mentionedIn.set(link.target_node_id, [...(mentionedIn.get(link.target_node_id) ?? []), source.title]);
  }

  return (
    <div className="max-w-2xl">
      {header}
      <p className="mt-2 text-sm text-muted-foreground">
        先建立階段,再到條目頁把內容排進來。玩家看不到階段和名稱。
      </p>
      <div className="mt-4">
        <NewStageForm worldId={world.id} worldSlug={world.slug} />
      </div>

      {stages.data.map((stage, index) => {
        const stageRows = rows.filter((r) => r.stage_id === stage.id);
        const unlocker = unwrapRelation(stage.unlocker);
        return (
          <section key={stage.id} className="mt-4 rounded-lg border border-border bg-surface p-4">
            <h2 className="font-medium">{stage.name}</h2>
            {stage.unlocked_at && (
              <p className="text-xs text-muted-foreground">
                {formatTaipeiDateTime(stage.unlocked_at)} 由{" "}
                {unlocker?.display_name || unlocker?.username || "未知玩家"} 開放
              </p>
            )}
            {stage.description && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                {stage.description}
              </p>
            )}
            {stageRows.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">還沒有內容。</p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {stageRows.map((r) => (
                  <li key={r.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <Link href={`${nodeBase}/${r.slug}`} className="underline">
                          {r.label}
                        </Link>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {STAGE_TARGET_LABEL[r.target]}・
                          {r.released_at ? "已開放" : STAGE_STATUS_LABEL[r.status]}
                        </span>
                      </span>
                      {!stage.unlocked_at && (
                        <RemoveStageItemButton worldSlug={world.slug} itemId={r.id} label="移出" />
                      )}
                    </div>
                    {!r.released_at && !r.section_id && !r.attachment_id && mentionedIn.has(r.node_id) && (
                      <p className="text-xs text-danger">
                        公開條目「{mentionedIn.get(r.node_id)?.join("」「")}」提到了這個名稱。
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <StageToolbar
              worldId={world.id}
              worldSlug={world.slug}
              stageId={stage.id}
              stageName={stage.name}
              isUnlocked={Boolean(stage.unlocked_at)}
              approvedCount={stageRows.filter((r) => r.status === "approved").length}
              pendingCount={stageRows.filter((r) => r.status === "pending").length}
              isFirst={index === 0}
              isLast={index === stages.data.length - 1}
            />
          </section>
        );
      })}
    </div>
  );
}
