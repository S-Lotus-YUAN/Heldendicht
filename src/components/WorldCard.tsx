import { CroppedImage } from "@/components/CroppedImage";
import Link from "next/link";

/**
 * 世界觀展示卡片——個人頁面「參加的企劃」區塊、跟 /u/[username]/worlds
 * 整頁展示共用同一張卡片,不重複刻兩份版面。純展示用,沒有橫幅/Icon
 * 就退回跟個人頁面橫幅同一套的漸層色塊/純色圓框,不佔位失敗。
 *
 * viewable 預設 true;傳 false 時不渲染成連結——這是給「追蹤者例外」
 * 用的:public_world_memberships() 會讓追蹤者看到被追蹤者參加了某個
 * 非公開世界觀(這筆資格本身),但那個世界觀對這位訪客而言未必看得到
 * 內容,渲染成連結點下去只會是 404,所以改成不能點的純展示卡片。
 */
export function WorldCard({
  slug,
  name,
  tagline,
  bannerUrl,
  iconUrl,
  badge,
  stats,
  viewable = true,
}: {
  slug: string;
  name: string;
  tagline?: string | null;
  bannerUrl?: string | null;
  iconUrl?: string | null;
  badge?: string;
  /** 選填的額外資訊列(例如條目數/參與人數/最後更新時間),顯示在簡介
   * 下方——只有 /worlds 列表頁會傳,個人頁面的展示卡片維持原本的簡潔版面。 */
  stats?: React.ReactNode;
  viewable?: boolean;
}) {
  const content = (
    <>
      {bannerUrl ? (
        <CroppedImage src={bannerUrl} className="aspect-[16/6] w-full object-cover" />
      ) : (
        <div
          className="aspect-[16/6] w-full"
          style={{ background: "linear-gradient(135deg, var(--primary), var(--muted))" }}
        />
      )}
      {/* relative:放大過的橫幅會自成一層,Icon 要疊在它上面。 */}
      <div className="relative flex items-start gap-3 p-4">
        {iconUrl ? (
          <CroppedImage
            src={iconUrl}
            alt=""
            className="-mt-8 h-12 w-12 shrink-0 rounded-full border-2 border-surface object-cover shadow-sm"
          />
        ) : (
          <div className="-mt-8 h-12 w-12 shrink-0 rounded-full border-2 border-surface bg-muted shadow-sm" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`truncate font-medium ${viewable ? "group-hover:underline" : ""}`}>
              {name}
            </span>
            {badge && (
              <span className="shrink-0 text-xs text-muted-foreground">{badge}</span>
            )}
          </div>
          {tagline && (
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{tagline}</p>
          )}
          {stats && <div className="mt-1.5 text-xs text-muted-foreground">{stats}</div>}
          {!viewable && (
            <p className="mt-0.5 text-xs text-muted-foreground">私人世界觀,你目前看不到內容</p>
          )}
        </div>
      </div>
    </>
  );

  if (!viewable) {
    return (
      <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface opacity-70">
        {content}
      </div>
    );
  }

  return (
    <Link
      href={`/worlds/${slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-border bg-surface transition hover:border-primary/50"
    >
      {content}
    </Link>
  );
}
