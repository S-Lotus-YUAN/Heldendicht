"use client";

import { useActionState } from "react";
import { updateShowPrivateWorlds } from "@/lib/actions/profile";

export function PrivateWorldsForm({ showPrivateWorlds }: { showPrivateWorlds: boolean }) {
  const [state, formAction, pending] = useActionState(updateShowPrivateWorlds, undefined);

  return (
    <form action={formAction} className="mt-3 flex flex-col items-start gap-3">
      <label className="flex items-start gap-2 text-sm">
        {/* key:儲存後 React 會重設表單,換 key 才會套用剛存好的預設值。 */}
        <input
          key={String(showPrivateWorlds)}
          type="checkbox"
          name="showPrivateWorlds"
          defaultChecked={showPrivateWorlds}
          className="mt-0.5"
        />
        在個人頁面顯示我參加的非公開世界觀
      </label>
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
