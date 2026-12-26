"use client";

import { useState, useTransition } from "react";
import { updateMemberDutyNote } from "@/lib/actions/memberships";
import { DUTY_NOTE_MAX_LENGTH } from "@/lib/dutyNote";

/** 主辦替主辦/編輯填寫分工說明,會顯示在世界觀首頁的「管理團隊」。 */
export function DutyNoteForm({
  membershipId,
  worldSlug,
  memberLabel,
  currentNote,
}: {
  membershipId: string;
  worldSlug: string;
  memberLabel: string;
  currentNote: string;
}) {
  const [note, setNote] = useState(currentNote);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const isDirty = note.trim() !== currentNote;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await updateMemberDutyNote(membershipId, worldSlug, note);
          setError(result?.error ?? null);
        });
      }}
      className="flex w-full flex-wrap items-center gap-2"
    >
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={DUTY_NOTE_MAX_LENGTH}
        aria-label={`${memberLabel} 的分工`}
        placeholder="分工,例如:審核角色、管理地圖"
        className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
      />
      <button
        type="submit"
        disabled={isPending || !isDirty}
        className="text-sm text-primary underline disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
      >
        {isPending ? "儲存中…" : "儲存分工"}
      </button>
      {error && <p className="w-full text-sm text-danger">{error}</p>}
    </form>
  );
}
