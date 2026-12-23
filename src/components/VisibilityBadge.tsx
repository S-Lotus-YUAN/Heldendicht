import { visibilityLabel, type ContentVisibility } from "@/lib/contentVisibility";

/** 非公開內容的標籤。公開是常態,不顯示。 */
export function VisibilityBadge({
  visibility,
  isSolo,
}: {
  visibility: ContentVisibility;
  isSolo: boolean;
}) {
  if (visibility === "public") return null;
  return (
    <span className="rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs font-normal text-badge-neutral-fg">
      {visibilityLabel(visibility, isSolo)}
    </span>
  );
}
