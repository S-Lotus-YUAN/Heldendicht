"use client";

import { useActionState } from "react";
import Link from "next/link";
import { updateShownWorlds } from "@/lib/actions/profile";

export type ProfileWorldRow = {
  id: string;
  slug: string;
  name: string;
  role: string;
  isPublic: boolean;
  /** 目前有沒有顯示在個人頁面;null 表示這一列不能設定。 */
  shown: boolean | null;
};

export function ShownWorldsForm({ worlds }: { worlds: ProfileWorldRow[] }) {
  const [state, formAction, pending] = useActionState(updateShownWorlds, undefined);
  const editable = worlds.some((w) => w.shown !== null);

  return (
    <form action={formAction} className="mt-3 flex flex-col items-start gap-3">
      <ul className="flex w-full flex-col gap-2">
        {worlds.map((w) => (
          <li
            key={w.id}
            className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3"
          >
            {w.shown !== null && (
              <>
                {/* 畫面上列出時是公開還是非公開:儲存時照這個判斷,世界觀中途改設定也不會誤開。 */}
                <input
                  type="hidden"
                  name={w.isPublic ? "listedPublic" : "listedPrivate"}
                  value={w.id}
                />
                {/* key:儲存後 React 會重設表單,換 key 才會套用剛存好的預設值。 */}
                <input
                  key={String(w.shown)}
                  type="checkbox"
                  name="worldId"
                  value={w.id}
                  defaultChecked={w.shown}
                  aria-label={`在個人頁面顯示「${w.name}」`}
                  className="h-4 w-4 shrink-0"
                />
              </>
            )}
            <Link
              href={`/dashboard/worlds/${w.slug}`}
              className="min-w-0 flex-1 break-words font-medium hover:underline"
            >
              {w.name}
            </Link>
            <span className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
              {!w.isPublic && (
                <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg">
                  私人
                </span>
              )}
              {w.role}
            </span>
          </li>
        ))}
      </ul>
      {editable && (
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
        >
          {pending ? "儲存中…" : "儲存"}
        </button>
      )}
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
