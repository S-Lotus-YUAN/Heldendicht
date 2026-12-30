import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { detectFamilyRelations } from "@/lib/familyTree/relations";
import { FamilyTreeTool, type WorldPerson } from "./FamilyTreeTool";
import { WorldPicker } from "./WorldPicker";

export const metadata: Metadata = {
  title: "家族樹產生器",
  description: "從世界觀的角色與關係線產生家族樹,也可以自己加人物,並下載成圖片。",
};

/**
 * 家族樹產生器。帶 ?world=代稱 時,用目前這位讀者看得到的角色跟關係線
 * 起一份草稿(可見度交給 RLS);不帶就是空白的,人物全部自己加。
 * 這一頁只讀資料,在工具裡的修改都留在使用者自己的瀏覽器,不會寫回世界觀。
 */
export default async function FamilyTreePage({ searchParams }: PageProps<"/tools/family-tree">) {
  const { world: param } = await searchParams;
  const slug = typeof param === "string" ? param : null;
  const supabase = await createClient();

  const { data: worlds } = await supabase.from("worlds").select("slug, name").order("name");

  const world = slug ? await loadWorld(supabase, slug) : null;
  if (slug && !world) notFound();

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-6 py-12">
      <p className="text-sm text-muted-foreground">
        <Link href="/tools" className="underline underline-offset-2 hover:text-foreground">
          小工具
        </Link>
      </p>
      <h1 className="mt-1 text-2xl font-semibold">家族樹產生器</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        選一個世界觀,會用關係線裡的稱呼(父親、女兒、妻子、弟弟…)排出家族樹。
        也可以自己加人物和關係,排好後下載成圖片。
      </p>

      <WorldPicker worlds={worlds ?? []} current={world?.slug ?? ""} />
      {world && (
        <Link
          href={`/worlds/${world.slug}/map`}
          className="mt-2 inline-block text-sm text-muted-foreground hover:underline"
        >
          ← 回到{world.name}的關係圖譜
        </Link>
      )}

      <FamilyTreeTool
        key={world?.slug ?? ""}
        worldSlug={world?.slug ?? null}
        worldName={world?.name ?? null}
        people={world?.people ?? []}
        detected={world?.detected ?? { relations: [], unplaced: [] }}
      />
    </div>
  );
}

async function loadWorld(supabase: Awaited<ReturnType<typeof createClient>>, slug: string) {
  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return null;

  const [{ data: nodes }, { data: relationships }] = await Promise.all([
    supabase
      .from("nodes")
      .select("id, title, slug, status, visibility, characters(character_type)")
      .eq("world_id", world.id)
      .eq("node_type", "character")
      .order("title"),
    supabase
      .from("relationships")
      .select("node_a_id, node_b_id, label, label_reverse")
      .eq("world_id", world.id)
      .eq("status", "active")
      .order("created_at"),
  ]);

  const people: WorldPerson[] = (nodes ?? []).map((n) => ({
    id: n.id,
    name: n.title,
    slug: n.slug,
    characterType: unwrapRelation(n.characters)?.character_type ?? null,
    isRestricted: n.visibility !== "public" || n.status !== "approved",
  }));
  // 只看角色跟角色之間的線;另一端是讀者看不到的角色時也會在這裡濾掉。
  const ids = new Set(people.map((p) => p.id));
  const detected = detectFamilyRelations(
    (relationships ?? [])
      .filter((r) => ids.has(r.node_a_id) && ids.has(r.node_b_id))
      .map((r) => ({
        aId: r.node_a_id,
        bId: r.node_b_id,
        label: r.label,
        labelReverse: r.label_reverse,
      })),
  );
  return { slug: world.slug, name: world.name, people, detected };
}
