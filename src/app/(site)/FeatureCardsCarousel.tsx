import { CroppedImage } from "@/components/CroppedImage";
import { MarkdownText } from "@/components/MarkdownText";
import Link from "next/link";
import { FeatureShowcase, type ShowcaseSlide } from "./FeatureShowcase";
import type { SiteFeatureCardItem, FeaturedWorldCardItem } from "@/lib/siteSettings";

/**
 * 首頁「推薦與分享」區塊——跟世界觀公告(WorldAnnouncementsSection)同一種
 * sticky-note 卡片質感,用意是科普站內梗、推薦新入世界觀、分享一個外部
 * 網址,不是制式的「更新日誌」。
 *
 * 全尺寸都用展示輪播(FeatureShowcase):主卡放大置中、兩側探出縮小的
 * 卡片,世界觀卡片(有橫幅圖)排在前面,文字卡片接在後面;手機可左右滑動。
 *
 * 兩種卡片各自成一塊,不交錯排列(各自獨立排序,見 siteFeatureCards.ts
 * 的說明):
 *   1. 文字卡片(site_feature_cards,card_type='text')——內容支援
 *      MarkdownText 的 [文字](網址) 連結語法,也支援 ![說明](圖片網址)
 *      圖片語法(見 MarkdownText 的 url-image 區塊)。整張卡片可以點開,
 *      放不下的部分在底部淡出,全文在 /posts/[id]。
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

  const slides: ShowcaseSlide[] = [
    ...worldCards.map((world) => ({
      id: `world-${world.id}`,
      label: world.name,
      content: (
        <Link
          href={`/worlds/${world.slug}`}
          className="group relative flex h-full flex-col justify-end p-5 text-white sm:p-8"
          style={
            world.bannerUrl
              ? undefined
              : { background: "linear-gradient(135deg, var(--primary), var(--muted))" }
          }
        >
          {world.bannerUrl && (
            <CroppedImage
              src={world.bannerUrl}
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"
          />
          <span className="relative">
            <span className="block font-display text-2xl font-semibold group-hover:underline sm:text-3xl">
              {world.name}
            </span>
            {world.tagline && (
              <span className="mt-2 block text-sm text-white/85">{world.tagline}</span>
            )}
          </span>
        </Link>
      ),
    })),
    ...cards.map((card) => ({
      id: `text-${card.id}`,
      label: card.label,
      content: <TextCard card={card} />,
    })),
  ];

  return <FeatureShowcase slides={slides} wide />;
}

function TextCard({ card }: { card: SiteFeatureCardItem }) {
  return (
    <div className="group sticky-note readable-note relative flex h-full flex-col p-5 sm:p-8">
      <h3 className="shrink-0 font-display text-2xl font-semibold">
        {/* 標題連結撐滿整張卡片;內文讓點擊穿過去,只有它自己的連結可以個別點。 */}
        <Link
          href={`/posts/${card.id}`}
          className="after:absolute after:inset-0 group-hover:underline"
        >
          {card.label}
        </Link>
      </h3>
      <div className="pointer-events-none mt-3 min-h-0 flex-1 overflow-hidden text-sm text-muted-foreground [mask-image:linear-gradient(to_bottom,black_calc(100%-2rem),transparent)] [&_a]:pointer-events-auto [&_p]:mt-0">
        <MarkdownText text={card.content} />
      </div>
      <span aria-hidden="true" className="shrink-0 pt-1 text-sm text-primary">
        閱讀全文 →
      </span>
    </div>
  );
}
