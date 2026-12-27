"use client";

import { useActionState } from "react";
import { updateProfileSections } from "@/lib/actions/profile";
import { PROFILE_SECTIONS, type ProfileSectionKey } from "@/lib/profileSections";

export function ProfileSectionsForm({ hidden }: { hidden: ProfileSectionKey[] }) {
  const [state, formAction, pending] = useActionState(updateProfileSections, undefined);

  return (
    <form action={formAction} className="mt-3 flex flex-col items-start gap-3">
      <ul className="flex w-full flex-col gap-2">
        {PROFILE_SECTIONS.map((s) => {
          const shown = !hidden.includes(s.key);
          return (
            <li key={s.key}>
              <label className="flex items-start gap-3 rounded-lg border border-border bg-surface px-4 py-3">
                {/* key:儲存後 React 會重設表單,換 key 才會套用剛存好的預設值。 */}
                <input
                  key={String(shown)}
                  type="checkbox"
                  name="section"
                  value={s.key}
                  defaultChecked={shown}
                  className="mt-1"
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{s.label}</span>
                  <span className="block text-sm text-muted-foreground">{s.hint}</span>
                </span>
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
        {pending ? "儲存中…" : "儲存顯示區塊"}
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
