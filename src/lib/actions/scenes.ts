"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal";
import { SCENE_LINE_MAX } from "@/lib/scene";
import { userFacingError } from "@/lib/userFacingError";

/** 誰能開場次、開幕、寫哪一種台詞,都由資料庫的 RLS 與 trigger 把關(migration 24)。 */

export type SceneFormState = { error: string } | { sentAt: number } | undefined;

function scenePath(worldSlug: string, eventId: string) {
  return `/dashboard/worlds/${worldSlug}/events/${eventId}/scene`;
}

export async function openScene(eventId: string, worldId: string, worldSlug: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("scene_sessions")
    .insert({ event_id: eventId, world_id: worldId });
  // 23505:已經開過了,直接進去。
  if (error && error.code !== "23505") throw new Error("沒辦法開劇情場次");
  redirect(scenePath(worldSlug, eventId));
}

const ActSchema = z.object({
  sessionId: z.uuid(),
  eventId: z.uuid(),
  worldSlug: z.string().min(1),
  title: z.string().trim().min(1, { error: "請填這一幕的標題" }).max(100, { error: "標題最多 100 字" }),
});

export async function createAct(
  _prevState: SceneFormState,
  formData: FormData,
): Promise<SceneFormState> {
  await requireUser();
  const parsed = ActSchema.safeParse({
    sessionId: formData.get("sessionId"),
    eventId: formData.get("eventId"),
    worldSlug: formData.get("worldSlug"),
    title: formData.get("title"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "資料不完整" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("scene_acts")
    .insert({ session_id: parsed.data.sessionId, title: parsed.data.title });
  if (error) return { error: "開幕失敗,請稍後再試" };

  revalidatePath(scenePath(parsed.data.worldSlug, parsed.data.eventId));
  return { sentAt: Date.now() };
}

const LineSchema = z.object({
  actId: z.uuid(),
  eventId: z.uuid(),
  worldSlug: z.string().min(1),
  kind: z.enum(["narration", "npc", "say", "act", "think"]),
  characterNodeId: z.union([z.uuid(), z.literal("")]),
  speakerName: z.string().trim().max(100, { error: "名字最多 100 字" }),
  content: z
    .string()
    .trim()
    .min(1, { error: "內容不能是空的" })
    .max(SCENE_LINE_MAX, { error: `一次最多 ${SCENE_LINE_MAX} 字` }),
});

export async function addSceneLine(
  _prevState: SceneFormState,
  formData: FormData,
): Promise<SceneFormState> {
  await requireUser();
  const parsed = LineSchema.safeParse({
    actId: formData.get("actId"),
    eventId: formData.get("eventId"),
    worldSlug: formData.get("worldSlug"),
    kind: formData.get("kind"),
    characterNodeId: formData.get("characterNodeId") ?? "",
    speakerName: formData.get("speakerName") ?? "",
    content: formData.get("content") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "資料不完整" };

  const supabase = await createClient();
  const { error } = await supabase.from("scene_lines").insert({
    act_id: parsed.data.actId,
    kind: parsed.data.kind,
    character_node_id: parsed.data.characterNodeId || null,
    speaker_name: parsed.data.speakerName,
    content: parsed.data.content,
  });
  if (error) return { error: userFacingError(error, "送出失敗,請稍後再試") };

  revalidatePath(scenePath(parsed.data.worldSlug, parsed.data.eventId));
  return { sentAt: Date.now() };
}

export async function deleteSceneLine(lineId: string, eventId: string, worldSlug: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("scene_lines")
    .delete({ count: "exact" })
    .eq("id", lineId);
  if (error || count === 0) throw new Error("沒辦法收回這一句");
  revalidatePath(scenePath(worldSlug, eventId));
}

export async function closeAct(actId: string, eventId: string, worldSlug: string): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("scene_acts")
    .update({ closed_at: new Date().toISOString() }, { count: "exact" })
    .eq("id", actId);
  if (error || count === 0) throw new Error("沒辦法結束這一幕");
  revalidatePath(scenePath(worldSlug, eventId));
}

/** 落幕與重新開放。 */
export async function setSceneEnded(
  sessionId: string,
  ended: boolean,
  eventId: string,
  worldSlug: string,
): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("scene_sessions")
    .update({ ended_at: ended ? new Date().toISOString() : null }, { count: "exact" })
    .eq("id", sessionId);
  if (error || count === 0) throw new Error("沒辦法變更場次狀態");
  revalidatePath(scenePath(worldSlug, eventId));
}
