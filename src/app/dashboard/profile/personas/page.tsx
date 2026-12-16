import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { CreatePersonaForm } from "../CreatePersonaForm";
import { PersonaCard, type PersonaLink } from "../PersonaCard";
import { ProfileHeader } from "../ProfileHeader";
import type { PersonaField } from "@/lib/actions/personas";
import { unwrapRelation, toRelationArray } from "@/lib/unwrapRelation";

export const metadata: Metadata = { title: "角色身分 ｜ 個人頁面" };

export default async function ProfilePersonasPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: profile }, { data: personas }] = await Promise.all([
    supabase.from("profiles").select("username").eq("id", user.id).single(),
    supabase
      .from("character_personas")
      .select(
        "id, name, tagline, bio, fields, avatar_path, characters(node_id, nodes(slug, title, status, worlds(slug, name)))",
      )
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true }),
  ]);

  const personaCards = (personas ?? []).map((p) => {
    const characterRows = toRelationArray(p.characters);
    const links: PersonaLink[] = characterRows.flatMap((c) => {
      const node = unwrapRelation(c.nodes);
      if (!node) return [];
      const world = unwrapRelation(node.worlds);
      if (!world) return [];
      return [
        {
          nodeId: c.node_id,
          nodeSlug: node.slug,
          title: node.title,
          worldSlug: world.slug,
          worldName: world.name,
          status: node.status,
        },
      ];
    });
    return {
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      bio: p.bio,
      fields: (Array.isArray(p.fields) ? p.fields : []) as PersonaField[],
      avatarUrl: getProfileMediaPublicUrl(p.avatar_path),
      links,
    };
  });

  return (
    <div>
      <ProfileHeader username={profile?.username ?? null} />

      <section className="mt-6">
        <h2 className="text-lg font-semibold">你的跨世界觀角色(PC)</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          同一隻角色如果在好幾個世界觀都有正式的角色條目,可以在這裡把它們連結成同一個身分,公開頁面上會合併展示。要連結某個世界觀的角色條目,到那個條目的頁面操作。
        </p>
        <CreatePersonaForm />
        <div className="mt-4 flex flex-col gap-3">
          {personaCards.map((p) => (
            <PersonaCard
              key={p.id}
              id={p.id}
              name={p.name}
              tagline={p.tagline}
              bio={p.bio}
              fields={p.fields}
              avatarUrl={p.avatarUrl}
              links={p.links}
            />
          ))}
          {personaCards.length === 0 && (
            <p className="text-sm text-muted-foreground">你還沒有建立任何跨世界觀角色身分。</p>
          )}
        </div>
      </section>
    </div>
  );
}
