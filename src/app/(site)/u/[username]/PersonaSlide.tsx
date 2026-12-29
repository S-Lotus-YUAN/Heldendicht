import { CroppedImage } from "@/components/CroppedImage";
import Link from "next/link";
import type { PersonaField } from "@/lib/actions/personas";

export type PersonaSlideData = {
  id: string;
  name: string;
  tagline: string | null;
  bio: string | null;
  fields: PersonaField[];
  avatarUrl: string | null;
  links: {
    title: string;
    nodeSlug: string;
    status: string;
    worldSlug: string;
    worldName: string;
  }[];
};

/** 個人頁 PC 角色身分輪播的單張卡片:左邊(手機是上方)大頭貼,右邊文字資訊。 */
export function PersonaSlide({
  persona: p,
  username,
}: {
  persona: PersonaSlideData;
  username: string;
}) {
  return (
    <div className="flex h-full flex-col sm:flex-row">
      <div
        className="relative h-28 w-full shrink-0 overflow-hidden sm:h-auto sm:w-2/5"
        style={
          p.avatarUrl
            ? undefined
            : { background: "linear-gradient(135deg, var(--primary), var(--muted))" }
        }
      >
        {p.avatarUrl && (
          <CroppedImage
            src={p.avatarUrl}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        {!p.avatarUrl && (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center font-display text-6xl text-white/90"
          >
            {p.name.slice(0, 1)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-4 sm:p-6">
        <Link
          href={`/u/${username}/personas/${p.id}`}
          className="font-display text-2xl font-semibold hover:underline"
        >
          {p.name}
        </Link>
        {p.tagline && (
          <p className="text-sm italic text-muted-foreground">「{p.tagline}」</p>
        )}
        {p.fields.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
            {p.fields.map((f, i) => (
              <div key={i} className="flex gap-1">
                <dt className="text-muted-foreground">{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {p.bio && (
          <p className="line-clamp-3 whitespace-pre-wrap text-sm text-muted-foreground">
            {p.bio}
          </p>
        )}
        <ul className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
          {p.links.map((link, i) => (
            <li key={i}>
              <Link
                href={`/worlds/${link.worldSlug}/nodes/${link.nodeSlug}`}
                className="hover:underline"
              >
                {link.worldName} ·{link.title}
                {link.status === "pending" && "(未正式過審)"}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
