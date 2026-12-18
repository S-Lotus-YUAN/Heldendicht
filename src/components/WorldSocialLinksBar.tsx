import {
  WORLD_SOCIAL_PLATFORMS,
  parseWorldSocialLinks,
  resolveWorldSocialHref,
} from "@/lib/socialLinks";

/**
 * 世界觀主頁（公開頁／後台頁共用）的外部社群連結列。
 */
export function WorldSocialLinksBar({ socialLinks }: { socialLinks: unknown }) {
  const links = parseWorldSocialLinks(socialLinks);
  const entries = WORLD_SOCIAL_PLATFORMS.filter((p) => links[p.key]);
  if (entries.length === 0) return null;

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {entries.map((p) => {
        const raw = links[p.key]!;
        const href = resolveWorldSocialHref(p.key, raw);
        if (!href) return null;
        return (
          <a
            key={p.key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-border bg-surface px-3 py-1 text-xs transition hover:bg-muted"
          >
            {p.key === "instagram" && !raw.startsWith("http")
              ? `${p.label}（${raw.startsWith("@") ? raw : `@${raw}`}）`
              : p.label}
          </a>
        );
      })}
    </div>
  );
}
