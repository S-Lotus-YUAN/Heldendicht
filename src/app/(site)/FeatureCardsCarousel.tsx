import { MarkdownText } from "@/components/MarkdownText";
import { WorldCard } from "@/components/WorldCard";
import type { SiteFeatureCardItem, FeaturedWorldCardItem } from "@/lib/siteSettings";

/**
 * 首頁「推薦與分享」區塊——跟世界觀公告(WorldAnnouncementsSection)同一種
 * sticky-note 卡片質感,用意是科普站內梗、推薦新入世界觀、分享一個外部
 * 網址,不是制式的「更新日誌」。
 *
 * 兩種卡片各自成一塊,不交錯排列(各自獨立排序,見 siteFeatureCards.ts
 * 的說明):
 *   1. 文字卡片(site_feature_cards,card_type='text')——內容支援
 *      MarkdownText 的 [文字](網址) 連結語法,也支援 ![說明](圖片網址)
 *      外部圖片語法(見 MarkdownText 的 url-image 區塊)。
 *   2. 世界觀卡片(card_type='world')——站務勾選的公開世界觀,跟個人
 *      頁面同一套 WorldCard 外觀(橫幅+頭貼+一句話介紹)。
 */
export function FeatureCardsCarousel({
  cards,
  worldCards,
}: {
  cards: SiteFeatureCardItem[];
  worldCards: FeaturedWorldCardItem[];
}) {
  if (cards.length === 0 && worldCards.length === 0) return null;

  return (
    <div className="mt-6 flex flex-col gap-8">
      {cards.length > 0 && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {cards.map((card) => (
            <div
              key={card.id}
              className="sticky-note readable-note rounded-lg border border-border bg-surface p-4"
            >
              <h3 className="font-display text-base font-semibold">{card.label}</h3>
              <div className="mt-2 text-sm text-muted-foreground [&_p]:mt-0">
                <MarkdownText text={card.content} />
              </div>
            </div>
          ))}
        </div>
      )}

      {worldCards.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-muted-foreground">推薦世界觀</h3>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {worldCards.map((world) => (
              <WorldCard
                key={world.id}
                slug={world.slug}
                name={world.name}
                tagline={world.tagline}
                bannerUrl={world.bannerUrl}
                iconUrl={world.iconUrl}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
