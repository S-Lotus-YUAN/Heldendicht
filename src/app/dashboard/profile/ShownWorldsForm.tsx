"use client";

import { useActionState } from "react";
import { updateShownWorlds } from "@/lib/actions/profile";

export function ShownWorldsForm({
  worlds,
  shownWorldIds,
}: {
  worlds: { id: string; name: string; role: string }[];
  shownWorldIds: string[];
}) {
  const [state, formAction, pending] = useActionState(updateShownWorlds, undefined);

  if (worlds.length === 0) {
    return (
      <p className="mt-3 text-sm text-muted-foreground">你目前沒有參加非公開的世界觀。</p>
    );
  }

  return (
    <form action={formAction} className="mt-3 flex flex-col items-start gap-3">
      <ul className="flex w-full flex-col gap-2">
        {worlds.map((w) => {
          const shown = shownWorldIds.includes(w.id);
          return (
            <li key={w.id}>
              <label className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                {/* key:儲存後 React 會重設表單,換 key 才會套用剛存好的預設值。 */}
                <input
                  key={String(shown)}
                  type="checkbox"
                  name="worldId"
                  value={w.id}
                  defaultChecked={shown}
                />
                <span className="min-w-0 flex-1 break-words font-medium">{w.name}</span>
                <span className="text-sm text-muted-foreground">{w.role}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-primary px-4 py-2 text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "儲存中…" : "儲存"}
      </button>
      {state && "error" in state && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      {state && "success" in state && !pending && (
        <p role="status" className="text-sm text-muted-foreground">
          已儲存
        </p>
      )}
    </form>
  );
}
