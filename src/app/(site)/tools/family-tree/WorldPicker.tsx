"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

export function WorldPicker({
  worlds,
  current,
}: {
  worlds: { slug: string; name: string }[];
  current: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="family-tree-world" className="font-medium">
        角色來源
      </label>
      <select
        id="family-tree-world"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const slug = e.target.value;
          startTransition(() =>
            router.push(
              slug ? `/tools/family-tree?world=${encodeURIComponent(slug)}` : "/tools/family-tree",
            ),
          );
        }}
        className="min-h-11 min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-2 disabled:opacity-50"
      >
        <option value="">不使用世界觀,從空白開始</option>
        {worlds.map((w) => (
          <option key={w.slug} value={w.slug}>
            {w.name}
          </option>
        ))}
      </select>
      {pending && <span className="text-muted-foreground">載入中…</span>}
    </div>
  );
}
