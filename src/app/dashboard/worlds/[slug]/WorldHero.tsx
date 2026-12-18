/**
 * 世界觀頁面的 hero 區塊,公開頁面(/worlds/[slug])跟後台頁面
 * (/dashboard/worlds/[slug])共用——跟 worldmap/WorldMapView.tsx 一樣的
 * 「元件放在 dashboard 底下、公開頁面跨路徑 import」慣例。
 *
 * 六個 <div> 都會渲染,實際顯示哪一個交給 globals.css 依
 * <html data-art-theme> 用 CSS 切換(見「Hero 依美術方向切換」那段)——
 * 這樣切換美術方向不用重新整理頁面,也不用在這裡多寫一次 client
 * component 去讀 localStorage。
 *
 * tagline 是世界觀設定頁本來就有的「一句話介紹」欄位,主辦自己填、
 * 自己可以清空——劇本手稿跟東方玄幻的標題副文字直接顯示這個真資料,
 * 不是寫死的文案,主辦不填就不顯示那一行。
 *
 * 徽章列(公開/私人、多人共筆/paro、共筆比例)一律是頁面自己在 Hero
 * 外面另外畫一排(見 page.tsx 的徽章列),六個主題都一樣,不在這裡畫。
 */

// 東方玄幻沒有自訂 icon 時的預留印章圖——8 張現成的硃砂印章素材,依
// 世界觀名稱算一個穩定的雜湊值來挑,同一個世界觀每次看到的印章都一樣,
// 不同世界觀之間看起來會不一樣,不用另外存欄位、也不用讀 localStorage。
const WUXIA_SEAL_COUNT = 8;
function pickWuxiaSeal(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % WUXIA_SEAL_COUNT;
}

export function WorldHero({
  name,
  tagline,
  bannerUrl,
  iconUrl,
}: {
  name: string;
  tagline: string | null;
  bannerUrl: string | null;
  iconUrl: string | null;
}) {
  return (
    <>
      {/* ---------- 01 劇本手稿:標題頁(預設) ---------- */}
      <div className="hero-variant hero-script rounded-lg border border-border bg-surface px-6 py-10 text-left">
        {iconUrl && !bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            src={iconUrl}
            alt=""
            className="mb-4 h-14 w-14 rounded-full border border-border object-cover"
          />
        )}
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Heldendicht</p>
        <h1 className="font-display mt-3 text-3xl sm:text-4xl font-bold uppercase tracking-wide">{name}</h1>
        {tagline && <p className="mt-3 text-xs italic text-muted-foreground">{tagline}</p>}
        {bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            src={bannerUrl}
            alt=""
            className="mt-6 max-h-56 rounded border border-border object-cover"
          />
        )}
      </div>

      {/* ---------- 02 田野筆記:點格紙扉頁 ---------- */}
      <div className="hero-variant hero-field hero-field-dots rounded-lg border border-border px-6 py-8">
        <div className="flex items-center gap-4">
          {iconUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
            <img
              src={iconUrl}
              alt=""
              className="h-14 w-14 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <svg
              width="44"
              height="44"
              viewBox="0 0 46 46"
              className="shrink-0 text-muted-foreground"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.3"
            >
              <circle cx="23" cy="23" r="18" />
              <path d="M23 23 L30 12" />
              <circle cx="23" cy="23" r="2" fill="currentColor" stroke="none" />
            </svg>
          )}
          <h1 className="font-display text-3xl sm:text-4xl">{name}</h1>
        </div>
        {bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            src={bannerUrl}
            alt=""
            className="mt-5 max-h-48 w-auto -rotate-1 rounded border border-border object-cover"
          />
        )}
      </div>

      {/* ---------- 03 東方玄幻:硃砂印 ---------- */}
      <div className="hero-variant hero-wuxia">
        <div className="hero-wuxia-wrap">
          {bannerUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
            <img src={bannerUrl} alt="" className="hero-wuxia-banner" />
          )}
          <div className="hero-wuxia-row">
            {iconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
              <img
                src={iconUrl}
                alt=""
                className="h-11 w-11 shrink-0 rounded-full border border-border object-cover"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- 固定的公開靜態小圖,不需要 next/image 最佳化
              <img
                src={`/wuxia-seals/seal-${pickWuxiaSeal(name)}.png`}
                alt=""
                className="hero-wuxia-seal"
              />
            )}
            <div>
              <h1 className="font-display text-3xl sm:text-4xl">{name}</h1>
              {tagline && <p className="hero-wuxia-tagline">{tagline}</p>}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- 04 羊皮紙卷軸:不用卡片外框,標題區直接鋪在頁面背景上,
          只用下邊框當分隔線——「攤開卷軸」的木軸意象是整頁背景的裝飾
          (見 globals.css 的 body::before/::after),不用再框住標題本身。 ---------- */}
      <div className="hero-variant hero-scroll border-b border-border pb-6">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold italic text-primary">
              {name}
            </h1>
            {tagline && <p className="mt-2 text-sm italic text-muted-foreground">{tagline}</p>}
          </div>
          {iconUrl && (
            <div className="scroll-wax-glow h-14 w-14 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域 */}
              <img src={iconUrl} alt="" className="h-full w-full object-cover" />
            </div>
          )}
        </div>
        {bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            src={bannerUrl}
            alt=""
            className="mt-5 max-h-56 w-full rounded object-cover"
          />
        )}
      </div>

      {/* ---------- 05 製圖師手記:方格野帳 + 羅盤(拿掉座標刻度尺,
          使用者反應那排數字看起來像亂碼,不需要) ---------- */}
      <div className="hero-variant hero-cartographer hero-cartographer-grid relative rounded-lg border-2 border-border px-6 py-8">
        <svg
          className="hero-cartographer-compass"
          viewBox="0 0 34 34"
          fill="none"
          stroke="currentColor"
        >
          <circle cx="17" cy="17" r="14" strokeWidth="1" />
          <path d="M17 4 L20 17 L17 30 L14 17 Z" fill="currentColor" stroke="none" opacity=".7" />
          <path d="M4 17 L17 15 L30 17 L17 19 Z" fill="currentColor" stroke="none" opacity=".35" />
        </svg>
        <div className="flex items-center gap-4">
          {iconUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
            <img
              src={iconUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
            />
          )}
          <h1 className="font-display text-3xl sm:text-4xl uppercase tracking-wide">{name}</h1>
        </div>
        {tagline && (
          <p className="mt-2 text-xs uppercase tracking-[0.15em] text-muted-foreground">
            {tagline}
          </p>
        )}
        {bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
          <img
            src={bannerUrl}
            alt=""
            className="mt-5 max-h-52 w-full rounded border border-border object-cover"
          />
        )}
      </div>

      {/* ---------- 06 占星曆書:星圖 ---------- */}
      <div className="hero-variant hero-almanac">
        <div className="hero-almanac-sky">
          {bannerUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
            <img src={bannerUrl} alt="" className="hero-almanac-banner" />
          )}
          <div className="hero-almanac-row">
            {iconUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
              <img
                src={iconUrl}
                alt=""
                className="h-11 w-11 shrink-0 rounded-full border border-border object-cover"
              />
            ) : (
              <span className="hero-almanac-star">✦</span>
            )}
            <div>
              <h1 className="font-display text-3xl sm:text-4xl italic">{name}</h1>
              {tagline && <p className="hero-almanac-tagline">{tagline}</p>}
            </div>
          </div>
        </div>
      </div>

      {/* ---------- 07 報紙手帳:報頭專刊 ---------- */}
      <div className="hero-variant hero-gazette border-y-2 border-border bg-surface px-6 py-7">
        <div className="flex items-center justify-between border-b border-border pb-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground [font-family:var(--font-gazette-mono),ui-monospace,monospace]">
          <span>Heldendicht · World Edition</span>
          <span className="text-primary font-bold">頭版專刊</span>
        </div>
        <div className="mt-4 flex items-center gap-4">
          {iconUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域
            <img
              src={iconUrl}
              alt=""
              className="h-14 w-14 shrink-0 border border-border object-cover"
            />
          )}
          <div>
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{name}</h1>
            {tagline && (
              <p className="mt-2 border-l-2 border-primary pl-3 text-sm italic text-muted-foreground">
                {tagline}
              </p>
            )}
          </div>
        </div>
        {bannerUrl && (
          <div className="mt-5 border border-border bg-background p-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL,無法用 next/image 白名單網域 */}
            <img src={bannerUrl} alt="" className="max-h-56 w-full object-cover" />
          </div>
        )}
      </div>
    </>
  );
}
