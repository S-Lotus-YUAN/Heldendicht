import type { Metadata } from "next";
import Link from "next/link";
import {
  ANONYMOUS_THANKS,
  CJK_FONTS,
  LATIN_FONTS,
  RULE_ADVISORS,
  TESTERS,
  type Contributor,
  type FontCredit,
} from "@/lib/credits";

export const metadata: Metadata = {
  title: "感謝名單",
  description: "協助 Heldendicht 的人,以及網站使用的字體與作者。",
};

/** 感謝名單——內容都在 lib/credits.ts,頁尾會連來這裡。 */
export default function CreditsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-2xl font-semibold">感謝名單</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Heldendicht 是靠這些人的時間與作品做出來的,謝謝你們。
      </p>

      <PeopleSection title="協助測試" people={TESTERS} />
      <PeopleSection
        title="規則與邏輯"
        description="協助制定邏輯、科普創作規則。"
        people={RULE_ADVISORS}
      />

      <FontSection title="中文字體" fonts={CJK_FONTS} />
      <FontSection title="英文字體" fonts={LATIN_FONTS} />

      <p className="mt-12 whitespace-pre-line text-center text-sm">{ANONYMOUS_THANKS}</p>
    </div>
  );
}

function PeopleSection({
  title,
  description,
  people,
}: {
  title: string;
  description?: string;
  people: Contributor[];
}) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <ul className="mt-3 grid grid-cols-2 gap-3">
        {people.map((p) => (
          <li key={p.name} className="rounded-lg border border-border bg-surface px-4 py-3">
            {p.username ? (
              <Link
                href={`/u/${p.username}`}
                className="font-medium underline underline-offset-2"
              >
                {p.name}
              </Link>
            ) : (
              <p className="font-medium">{p.name}</p>
            )}
            {p.note && <p className="mt-0.5 text-sm text-muted-foreground">{p.note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function FontSection({ title, fonts }: { title: string; fonts: FontCredit[] }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="mt-3 flex flex-col divide-y divide-border rounded-lg border border-border bg-surface px-4">
        {fonts.map((f) => (
          <li key={f.name} className="py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <a
                href={f.url}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline underline-offset-2"
              >
                {f.name}
              </a>
              {f.license && (
                <a
                  href={f.license.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  {f.license.label}
                </a>
              )}
            </div>
            <p className="mt-0.5 text-sm">{f.author}</p>
            <p className="text-sm text-muted-foreground">用在{f.usedFor}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
