import Link from "next/link";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import type { RecentActivityItem } from "./RecentActivityList";

/**
 * Hero 右側的「即時動態摘錄」卡——取全站最新動態的前幾筆塞進 Hero
 * 第一屏,讓使用者一打開首頁就感覺到「這裡是活的」,不用先滑到下面
 * 才看到完整清單(把「有 Hero」跟「網站有在動」這兩件事合成同一屏)。
 *
 * 跳動的提示點是純 CSS(見 globals.css 的 .live-dot/@keyframes
 * live-ping),一個單純的裝飾性無限循環動畫不需要為了它載入 Motion;
 * 清單本身的進場動畫(筆數會隨資料變動)才在 RecentActivityList 用
 * Motion 的 stagger API 處理。
 */
export function RecentActivityExcerpt({ items }: { items: RecentActivityItem[] }) {
  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="live-dot" aria-hidden="true" />
          即時動態
        </span>
        <span>最新 {items.length} 筆</span>
      </div>
      <ul className="mt-2 divide-y divide-dashed divide-border">
        {items.map((item, index) => (
          <li key={item.id} className="py-2.5 first:pt-1">
            <Link
              href={`/worlds/${item.worldSlug}/nodes/${item.nodeSlug}`}
              className="-mx-2 block rounded-md px-2 transition hover:bg-muted"
            >
              <p className="font-medium">{item.title}</p>
              <p className="text-xs text-muted-foreground">
                {item.worldName}・{item.updaterLabel} 更新・
                <span className={index === 0 ? "font-semibold text-primary" : undefined}>
                  {formatRelativeTime(item.updatedAt)}
                </span>
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href="#recent-activity"
        className="mt-2 block border-t border-border pt-2 text-xs text-primary hover:underline"
      >
        查看全站最新動態 →
      </Link>
    </div>
  );
}
