import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { STAGE_STATUS_LABEL, STAGE_TARGET_LABEL } from "@/lib/storyStages";
import {
  AddToStageForm,
  RemoveStageItemButton,
  StageRequestCard,
  type StageContent,
} from "@/components/StageControls";

/**
 * 條目頁的劇情階段區塊。主辦/編輯在這裡排內容;內容作者在這裡同意、拒絕
 * 或撤回。資料庫還沒有劇情階段時查詢會失敗,整塊不顯示。
 */
export async function NodeStagePanel({
  world,
  node,
  isStaff,
  contents,
}: {
  world: { id: string; slug: string; isSolo: boolean };
  node: { id: string; slug: string };
  isStaff: boolean;
  contents: StageContent[];
}) {
  const supabase = await createClient();
  // RLS:主辦/編輯看得到整份清單,其他人只看得到自己寫的內容。
  const [items, stages] = await Promise.all([
    supabase
      .from("story_stage_items")
      .select("id, section_id, attachment_id, target, status, note, stage:story_stages(name)")
      .eq("node_id", node.id)
      .is("released_at", null)
      .order("created_at", { ascending: true }),
    isStaff
      ? supabase
          .from("story_stages")
          .select("id, name")
          .eq("world_id", world.id)
          .is("unlocked_at", null)
          .order("order_index", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (items.error || stages.error) return null;

  const rows = items.data.map((item) => {
    const partId = item.section_id ?? item.attachment_id ?? node.id;
    return { ...item, partId, content: contents.find((c) => c.id === partId) };
  });
  // 主辦/編輯自己已排入的內容直接列在清單裡(看得到階段名稱);待同意的才需要卡片。
  const mine = rows.filter(
    (r) => r.content?.isAuthor && (r.status === "pending" || (!isStaff && r.status === "approved")),
  );
  const others = isStaff ? rows.filter((r) => !mine.includes(r)) : [];
  const taken = new Set(rows.filter((r) => r.status !== "rejected").map((r) => r.partId));
  const available = contents.filter((c) => !taken.has(c.id));

  if (!isStaff && mine.length === 0) return null;

  return (
    <section className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-medium">劇情階段</h2>
        {isStaff && (
          <Link href={`/dashboard/worlds/${world.slug}/stages`} className="text-xs underline">
            管理階段 →
          </Link>
        )}
      </div>

      {mine.map((r) => (
        <StageRequestCard
          key={r.id}
          worldSlug={world.slug}
          itemId={r.id}
          contentLabel={r.content?.label ?? "內容"}
          target={r.target}
          status={r.status === "approved" ? "approved" : "pending"}
          note={r.note}
        />
      ))}

      {others.length > 0 && (
        <ul className="flex flex-col gap-1">
          {others.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {r.content?.label ?? "內容"} → {unwrapRelation(r.stage)?.name ?? "階段"}(
                {STAGE_TARGET_LABEL[r.target]},{STAGE_STATUS_LABEL[r.status]})
              </span>
              <RemoveStageItemButton worldSlug={world.slug} itemId={r.id} label="移出" />
            </li>
          ))}
        </ul>
      )}

      {isStaff &&
        (stages.data.length === 0 ? (
          <p className="text-muted-foreground">還沒有未開放的階段,先到「管理階段」建立一個。</p>
        ) : (
          <AddToStageForm
            worldSlug={world.slug}
            nodeId={node.id}
            stages={stages.data}
            contents={available}
            isSolo={world.isSolo}
          />
        ))}
    </section>
  );
}
