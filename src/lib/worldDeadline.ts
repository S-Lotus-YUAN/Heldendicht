import type { createClient } from "@/lib/supabase/server";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";

/**
 * 企劃期限(worlds.ends_at)——選填,空的代表沒有期限。有沒有結束是依現在
 * 時間即時算的,不存狀態欄位。過期後擋一般成員新增內容、報名的是資料庫的
 * guard_node_world_ended / guard_event_entry_world_ended,這裡只管畫面。
 */
export type WorldDeadline = { endsAt: string; label: string; hasEnded: boolean };

export function toWorldDeadline(endsAt: string | null | undefined): WorldDeadline | null {
  if (!endsAt) return null;
  const hasEnded = Date.now() >= new Date(endsAt).getTime();
  const time = formatTaipeiDateTime(endsAt);
  return { endsAt, hasEnded, label: hasEnded ? `已結束(${time})` : `開放到 ${time}` };
}

/** 分開查:資料庫還沒加上這個欄位時,當成沒有期限,不要讓整頁壞掉。 */
export async function getWorldDeadline(
  supabase: Awaited<ReturnType<typeof createClient>>,
  worldId: string,
): Promise<WorldDeadline | null> {
  const { data } = await supabase.from("worlds").select("ends_at").eq("id", worldId).maybeSingle();
  return toWorldDeadline(data?.ends_at);
}
