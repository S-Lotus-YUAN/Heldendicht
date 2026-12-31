import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { deriveWorldType, membersCanCreateNonCharacterNodes } from "@/lib/worldType";
import { visibilityOptions } from "@/lib/contentVisibility";
import { getWorldDeadline } from "@/lib/worldDeadline";
import { WorldEndedNotice } from "@/components/WorldEndedNotice";
import { NewNodeForm } from "./NewNodeForm";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/nodes/new">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: `${world.name} ｜ 新增條目` };
}

export default async function NewNodePage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/nodes/new">) {
  const { slug } = await params;
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select(
      "id, slug, name, is_solo, pc_auto_approve, npc_auto_approve, member_items_open, unofficial_auto_publish",
    )
    .eq("slug", slug)
    .maybeSingle();

  if (!world) notFound();

  const [{ data: isStaff }, { data: categories }, { data: categoryFields }, { error: visibilityError }, deadline] =
    await Promise.all([
      supabase.rpc("is_world_staff", { p_world_id: world.id }),
      supabase
        .from("world_content_categories")
        .select("id, name, accepts_submissions, parent_id")
        .eq("world_id", world.id)
        .order("order_index", { ascending: true }),
      supabase
        .from("world_category_fields")
        .select(
          "id, category_id, label, example_value, is_required, field_type, options, range_min, range_max, range_step",
        )
        .eq("world_id", world.id)
        .order("order_index", { ascending: true }),
      // 只是確認資料庫已經有這個欄位,沒有就不顯示可見範圍。
      supabase.from("nodes").select("visibility").eq("world_id", world.id).limit(1),
      getWorldDeadline(supabase, world.id),
    ]);

  // 只列出使用者實際能選的分類:staff 什麼都能選,一般成員只能看到
  // 開放投稿的——避免選了一個送出去一定會被 guard_node_category 擋下的選項。
  const selectableCategories = (categories ?? []).filter(
    (c) => c.accepts_submissions || isStaff,
  );

  // 分組成 { categoryId: [欄位, ...] },給表單依選擇的分類即時顯示對應的
  // 必填/選填欄位輸入框,不用另外打 API。
  const fieldsByCategory: Record<
    string,
    {
      id: string;
      label: string;
      exampleValue: string;
      isRequired: boolean;
      fieldType: "text" | "select" | "range";
      options: string[];
      rangeMin: number | null;
      rangeMax: number | null;
      rangeStep: number | null;
    }[]
  > = {};
  for (const f of categoryFields ?? []) {
    (fieldsByCategory[f.category_id] ??= []).push({
      id: f.id,
      label: f.label,
      exampleValue: f.example_value,
      isRequired: f.is_required,
      fieldType: f.field_type,
      options: f.options,
      rangeMin: f.range_min,
      rangeMax: f.range_max,
      rangeStep: f.range_step,
    });
  }

  return (
    <div>
      <Link
        href={`/dashboard/worlds/${world.slug}`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← 返回世界觀
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">在「{world.name}」新增條目</h1>
      {deadline?.hasEnded && !isStaff ? (
        <WorldEndedNotice deadline={deadline} />
      ) : isStaff || membersCanCreateNonCharacterNodes(world) ? (
        <NewNodeForm
          worldId={world.id}
          worldSlug={world.slug}
          categories={selectableCategories}
          fieldsByCategory={fieldsByCategory}
          isStaff={Boolean(isStaff)}
          isSolo={world.is_solo}
          visibilityOptions={
            visibilityError
              ? []
              : visibilityOptions({
                  current: "public",
                  isAuthor: true,
                  isStaff: Boolean(isStaff),
                  isSolo: world.is_solo,
                })
          }
          canCreateItems={
            Boolean(isStaff) ||
            (deriveWorldType(world) === "paro"
              ? world.unofficial_auto_publish
              : world.member_items_open)
          }
        />
      ) : (
        <div className="mt-6 max-w-xl rounded-lg border border-border bg-surface p-4 text-sm text-muted-foreground">
          <p>這個世界觀是 Paro,一般成員只能建立 PC/NPC 角色,其他條目由主辦/編輯新增。</p>
          <Link
            href={`/dashboard/worlds/${world.slug}/characters/new`}
            className="mt-2 inline-block underline"
          >
            + 新增角色
          </Link>
        </div>
      )}
    </div>
  );
}
