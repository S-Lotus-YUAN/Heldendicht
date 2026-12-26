import { ProfileNameLink } from "@/components/ProfileNameLink";
import type { Database } from "@/lib/supabase/database.types";

type WorldTeamMember = Database["public"]["Functions"]["world_team"]["Returns"][number];

/**
 * 世界觀首頁的「管理團隊」——列出主辦與編輯,附上主辦在成員頁填的分工。
 * 名單來自 world_team(),看得到這個世界觀的人才讀得到。只有一個人時跟
 * 「所屬創作者」重複,不顯示。
 */
export function WorldTeam({ members }: { members: WorldTeamMember[] | null }) {
  if (!members || members.length < 2) return null;
  return (
    <section>
      <h2 className="text-sm text-muted-foreground">管理團隊</h2>
      <ul className="mt-2 flex flex-col gap-2 text-sm">
        {members.map((m) => (
          <li key={m.user_id}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 break-words">
                <ProfileNameLink profile={m} />
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {m.role === "admin" ? "主辦" : "編輯"}
              </span>
            </div>
            {m.duty_note && (
              <p className="break-words text-xs text-muted-foreground">{m.duty_note}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
