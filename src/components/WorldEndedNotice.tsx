import type { WorldDeadline } from "@/lib/worldDeadline";

/** 企劃已經結束時,取代一般成員的新增表單。 */
export function WorldEndedNotice({ deadline }: { deadline: WorldDeadline }) {
  return (
    <div className="mt-6 max-w-xl rounded-lg border border-border bg-surface p-4 text-sm text-muted-foreground">
      <p>這個企劃{deadline.label},不再開放新增內容。原本的內容仍然可以修改。</p>
    </div>
  );
}
