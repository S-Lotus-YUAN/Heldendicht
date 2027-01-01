import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { getNodeMediaSignedUrls } from "@/lib/nodeMedia";
import { getWorldDeadline } from "@/lib/worldDeadline";
import { closeAct, setSceneEnded } from "@/lib/actions/scenes";
import type { SceneLine } from "@/lib/scene";
import { ScenePlayer, type ScenePortraits } from "./ScenePlayer";
import { HostComposer, NewActForm, PlayerComposer } from "./SceneForms";

export const metadata: Metadata = { title: "劇情場次" };

export default async function ScenePage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/events/[eventId]/scene">) {
  const { slug, eventId } = await params;
  const user = await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const { data: event } = await supabase
    .from("world_events")
    .select("id, title")
    .eq("id", eventId)
    .eq("world_id", world.id)
    .maybeSingle();
  if (!event) notFound();

  // 看不到場次(沒開,或不是主持人也沒抽中)一律當作不存在。
  const { data: session } = await supabase
    .from("scene_sessions")
    .select("id, ended_at")
    .eq("event_id", event.id)
    .maybeSingle();
  if (!session) notFound();

  const [{ data: isStaff }, { data: isSiteAdmin }, { data: actRows }, { data: entryRows }, deadline] =
    await Promise.all([
      supabase.rpc("is_world_staff", { p_world_id: world.id }),
      supabase.rpc("is_site_admin"),
      supabase
        .from("scene_acts")
        .select("id, title, closed_at")
        .eq("session_id", session.id)
        .order("order_index"),
      supabase
        .from("world_event_entries")
        .select("character_node_id, node:nodes(title)")
        .eq("event_id", event.id)
        .eq("account_id", user.id)
        .eq("status", "drawn"),
      getWorldDeadline(supabase, world.id),
    ]);
  const isHost = Boolean(isStaff || isSiteAdmin);
  const acts = actRows ?? [];

  const { data: lineRows } = acts.length
    ? await supabase
        .from("scene_lines")
        .select("id, seq, act_id, author_id, kind, character_node_id, speaker_name, content")
        .in(
          "act_id",
          acts.map((a) => a.id),
        )
        .order("seq")
    : { data: [] };

  // 依幕的順序排,同一幕內照送出順序。
  const lines: SceneLine[] = acts.flatMap((act) =>
    (lineRows ?? [])
      .filter((l) => l.act_id === act.id)
      .map((l) => ({
        id: l.id,
        actId: act.id,
        actTitle: act.title,
        kind: l.kind,
        characterId: l.character_node_id,
        speakerName: l.speaker_name,
        content: l.content,
        mine: l.author_id === user.id,
      })),
  );

  const myCharacters = (entryRows ?? []).map((e) => ({
    id: e.character_node_id,
    title: unwrapRelation(e.node)?.title ?? "(角色)",
  }));

  // 立繪:用使用者自己的權限查角色,看不到的角色就只顯示名字。
  const characterIds = [...new Set(lines.flatMap((l) => (l.characterId ? [l.characterId] : [])))];
  const portraits: ScenePortraits = {};
  if (characterIds.length > 0) {
    const { data: nodes } = await supabase
      .from("nodes")
      .select("id, title, characters(illustration_path, avatar_path)")
      .in("id", characterIds);
    const found = (nodes ?? []).map((n) => {
      const c = unwrapRelation(n.characters);
      return { id: n.id, name: n.title, path: c?.illustration_path ?? c?.avatar_path ?? null };
    });
    const urls = await getNodeMediaSignedUrls(found.map((f) => f.path));
    for (const f of found) {
      portraits[f.id] = { name: f.name, url: f.path ? (urls.get(f.path) ?? null) : null };
    }
  }

  const currentAct = acts.at(-1);
  const ended = session.ended_at != null;
  const playerCanWrite =
    !ended && !deadline?.hasEnded && currentAct != null && currentAct.closed_at == null;

  let npcs: Array<{ id: string; title: string }> = [];
  if (isHost) {
    const { data } = await supabase
      .from("characters")
      .select("node_id, nodes!inner(title, world_id)")
      .eq("character_type", "npc")
      .eq("nodes.world_id", world.id);
    npcs = (data ?? []).map((c) => ({ id: c.node_id, title: unwrapRelation(c.nodes)?.title ?? "" }));
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <Link
          href={`/dashboard/worlds/${world.slug}/events/${event.id}`}
          className="text-sm text-muted-foreground underline underline-offset-2"
        >
          回活動公告
        </Link>
        <h1 className="mt-1 text-xl font-semibold">{event.title}</h1>
        <p className="text-sm text-muted-foreground">
          {ended ? "已落幕" : currentAct ? `目前:${currentAct.title}` : "還沒開始"}
          {!ended && currentAct?.closed_at && "(這一幕已收件,等主持人開下一幕)"}
        </p>
      </div>

      <ScenePlayer
        lines={lines}
        portraits={portraits}
        eventId={event.id}
        worldSlug={world.slug}
        isHost={isHost}
        openActId={playerCanWrite ? currentAct.id : null}
      />

      {myCharacters.length > 0 && playerCanWrite && (
        <PlayerComposer
          actId={currentAct.id}
          eventId={event.id}
          worldSlug={world.slug}
          characters={myCharacters}
        />
      )}

      {isHost && (
        <section className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
          <h2 className="text-lg font-semibold">主持台</h2>
          {currentAct && (
            <>
              <HostComposer
                actId={currentAct.id}
                eventId={event.id}
                worldSlug={world.slug}
                npcs={npcs}
              />
              {currentAct.closed_at == null && (
                <form action={closeAct.bind(null, currentAct.id, event.id, world.slug)}>
                  <button type="submit" className="min-h-11 text-sm underline">
                    結束這一幕的收件
                  </button>
                </form>
              )}
            </>
          )}
          <NewActForm sessionId={session.id} eventId={event.id} worldSlug={world.slug} />
          <form action={setSceneEnded.bind(null, session.id, !ended, event.id, world.slug)}>
            <button type="submit" className="min-h-11 text-sm text-danger underline">
              {ended ? "重新開放場次" : "落幕(參與者不能再送出)"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
