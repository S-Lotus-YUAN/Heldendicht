import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Geist,
  Geist_Mono,
  Courier_Prime,
  Kalam,
  IM_Fell_English_SC,
  Playfair_Display,
  Cormorant_Garamond,
  Allura,
  Space_Mono,
  Caveat,
} from "next/font/google";
import localFont from "next/font/local";
import { ArtThemeSwitcher } from "@/components/ArtThemeSwitcher";
import { SiteFooter } from "@/components/SiteFooter";
import { OnboardingTour } from "@/components/OnboardingTour";
import { getCurrentProfile } from "@/lib/dal";
import { ART_THEME_ATTR, ART_THEME_IDS, ART_THEME_STORAGE_KEY } from "@/lib/artTheme";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// 各主題各自的標題顯示字,只涵蓋拉丁字母——中文標題一律靠
// globals.css 裡的系統襯線字型堆疊(Songti TC / PMingLiU 等)接手顯示,
// 不特地為每個方向多載入一套大型中文 webfont。實際套用哪一個交給
// globals.css 的 --font-display 依 data-art-theme 切換。
const script = Courier_Prime({
  variable: "--font-script",
  subsets: ["latin"],
  weight: ["400", "700"],
});
const field = Kalam({
  variable: "--font-field",
  subsets: ["latin"],
  weight: ["400", "700"],
});
const scroll = IM_Fell_English_SC({
  variable: "--font-scroll",
  subsets: ["latin"],
  weight: ["400"],
});
const cartographer = Playfair_Display({
  variable: "--font-cartographer",
  subsets: ["latin"],
  weight: ["700"],
});
const almanac = Cormorant_Garamond({
  variable: "--font-almanac",
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["italic"],
});
// 第七種「報紙手帳」主題——標題字跟其他主題一樣只載拉丁字母(中文標題
// 照舊交給下面 h1/h2/h3 規則裡的系統襯線堆疊接手,不額外載入中文
// webfont,跟其他五個主題同一套做法)。另外多載等寬字(版號/時間戳)跟
// 手寫字(便利貼/紅筆批註)兩組拉丁 webfont。手寫便利貼裡的中文本該用
// 霞鶩文楷(LXGW WenKai TC),但 next/font/google 的目錄裡沒有這套字,
// Noto Serif TC 透過 next/font/google 又只給得出 cyrillic/latin/
// latin-ext/vietnamese 這幾種子集、沒有中文字——都要另外自行寄存字型檔
// 才能用,這次先不處理,便利貼等手寫元件裡的中文一律退回系統襯線字。
const gazetteDisplay = Playfair_Display({
  variable: "--font-gazette-display",
  subsets: ["latin"],
  weight: ["500", "700", "900"],
  style: ["normal", "italic"],
});
const gazetteMono = Space_Mono({
  variable: "--font-gazette-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
});
const gazetteHand = Caveat({
  variable: "--font-gazette-hand",
  subsets: ["latin"],
  weight: ["500", "700"],
});
// 首頁大標題專用的花體字——取代之前直接把標題文字寫成 Unicode 數學
// 花體字元(例如 𝓒𝓸𝓰𝓲𝓽𝓸)的做法(那樣會壞掉複製貼上、螢幕報讀器唸法,
// 也不保證每個裝置都有對應字型可顯示)。改成存一般文字,樣式交給這個
// CSS 字型,只影響首頁大標題,不跟六種美術方向的 --font-display 共用
// (那組是給各主題標題用的展示字,跟首頁大標題是獨立的裝飾需求)。
//
// 原本用 Pinyon Script,實測發現它配上 h1 共用規則的強制大寫
// (globals.css 的 `h1 { text-transform: uppercase }`)幾乎無法辨認——
// 連寫花體字的大寫字母本來就比小寫誇張很多,全部字母都用大寫字形時,
// 筆畫會互相纏繞成一團。換成 Allura(同樣是連寫花體,但筆畫比較纖細
// 流暢,辨識度更好),並且在 globals.css 讓這個標題不要被強制轉大寫、
// 字距也還原成正常值(見 .hero-title-flourish 那條規則)——花體字本來
// 就是靠筆畫互相連接成形,硬加字距也會把連接處拆開。Allura 只有一個
// 字重(400),沒有對應的 bold。
const heroTitleFont = Allura({
  variable: "--font-hero-title",
  subsets: ["latin"],
  weight: "400",
});

// 東方玄幻主題的中文字型——標題用館閣楷(自存 woff2,衍生自霞鶩文楷,
// OFL 授權),內文用芫荽(同樣自存,next/font/google 目錄裡的 Iansui
// 只給得出 latin/latin-ext/symbols2 子集、沒有 chinese-traditional,
// 所以用 @fontsource/iansui 包裡的字型檔自行寄存)。兩個都只在切換成
// 東方玄幻主題時才看得到,檔案偏大(館閣楷含全字庫、芫荽含常用繁中),
// 不設 preload,避免拖慢其他主題的首次載入。
// 館閣楷沒有拉丁字母。next/font 預設會在字型後面自動接一個
// local("Arial") 的備援,站名的英文就會落到訪客電腦裡的 Arial,
// 所以這三個都關掉(adjustFontFallback: false),英文標題交給 wuxiaLatin
// (IM Fell English SC,仿 17 世紀活字,跟羊皮紙卷軸主題同一款)。
const wuxiaTitle = localFont({
  src: "./fonts/GuanGeKai-Regular.woff2",
  variable: "--font-wuxia-title",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});
const wuxiaLatin = IM_Fell_English_SC({
  variable: "--font-wuxia-latin",
  subsets: ["latin"],
  weight: ["400"],
  preload: false,
  adjustFontFallback: false,
});
const wuxiaBody = localFont({
  src: "./fonts/Iansui-Regular.woff2",
  variable: "--font-wuxia-body",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

// 其餘六種主題(劇本手稿/田野筆記/羊皮紙卷軸/製圖師手記/占星曆書/
// 報紙手帳)共用一套中文字型:標題用思源宋體(--font-cjk-title),
// 內文/註解用霞鶩文楷 TC(--font-cjk-body)。跟東方玄幻一樣自存 woff2,
// 不走 next/font/google(它內建的子集清單沒有 chinese-traditional)。
const cjkTitle = localFont({
  src: [
    { path: "./fonts/NotoSerifTC-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/NotoSerifTC-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-cjk-title",
  display: "swap",
  preload: false,
});
const cjkBody = localFont({
  src: "./fonts/LxgwWenKaiTC-Regular.woff2",
  variable: "--font-cjk-body",
  display: "swap",
  preload: false,
});
// 報紙手帳、田野筆記兩個主題的中文標題改用佮逸體等寬(使用者自備字型檔,
// zi-hi.com 製作),取代共用的思源宋體——拉丁字母維持各主題原本的
// webfont(Playfair Display / Kalam)不變,只換中文字部分。
const kahik = localFont({
  src: "./fonts/Kahik-Regular.woff2",
  variable: "--font-kahik",
  display: "swap",
  preload: false,
});
// 羊皮紙卷軸、占星曆書、報紙手帳三個主題的中文標題改用朝華打字機
// (使用者自備字型檔,同一位設計師 Terry Wang 的「朝華」系列)——報紙
// 手帳因此從佮逸體等寬換成這款,拉丁字母依然維持各主題原本的 webfont。
const zhaohua = localFont({
  src: "./fonts/Zhaohua-Regular.woff2",
  variable: "--font-zhaohua",
  display: "swap",
  preload: false,
});

// 個別頁面(世界觀/條目/角色頁等)用 generateMetadata 把自己的標題塞進
// title.template,瀏覽器分頁、分享連結、搜尋引擎才看得出「這是哪個世界觀
// 的哪個條目」,不是每一頁都顯示同一個「Heldendicht」。
// openGraph.images 是全站預設的分享預覽圖——世界觀/條目頁等有自己橫幅
// 的頁面會在各自的 generateMetadata 回傳自己的 images 蓋掉這個預設值,
// 這裡只給「沒有自訂圖」的頁面(首頁、/worlds、登入/註冊等)一個有品牌
// 識別的預覽圖,不要讓分享連結整個沒有圖或退回瀏覽器自己的空白預覽。
// metadataBase 讓各頁面回傳的相對路徑圖片網址(例如 /og-default.png)能
// 正確組成完整網址——沒設定的話 Next.js 會回退用 http://localhost:3000,
// 分享連結在正式環境會指向錯的網址。VERCEL_PROJECT_PRODUCTION_URL 是
// Vercel 專案自動注入、固定指向正式網域的環境變數(不會隨每次部署的
// 預覽網址變動),本地開發沒有這個變數時才退回 localhost。
const metadataBase = new URL(
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000",
);

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: "Heldendicht",
    template: "%s ｜ Heldendicht",
  },
  description: "多世界觀企劃介紹與玩家共筆平台",
  openGraph: {
    siteName: "Heldendicht",
    images: ["/og-default.png"],
  },
};

// 在 hydrate 之前就把上次選的美術方向套到 <html> 上,避免畫面先閃一下
// 預設方向再跳成使用者選的方向。純讀 localStorage,沒有帳號層級的設定,
// 訪客不登入也能用。
//
// 故意不用 next/script 的 beforeInteractive——那是靠伺服器在 HTML 裡
// 輸出 self.__next_s.push(...) 來執行,只有真的走過這個 route 的完整
// SSR/RSC render 才會有這段。404(notFound())這種情況 Next.js 會直接
// 回傳 build time 就固定好的最小 error shell(<html id="__next_error__">),
// 不會重新跑一次完整的 layout render,beforeInteractive script 就完全
// 沒執行過,data-art-theme 也就永遠不會被設上去。改成直接塞一個原生
// <script> 標籤進 <head>,是 HTML 本身的一部分,不管 Next.js 走哪條
// render 路徑都一定會被瀏覽器解析、執行。
const bootstrapArtTheme = `(function(){try{var v=localStorage.getItem(${JSON.stringify(ART_THEME_STORAGE_KEY)});if(v&&${JSON.stringify(ART_THEME_IDS)}.indexOf(v)>-1){document.documentElement.setAttribute(${JSON.stringify(ART_THEME_ATTR)},v);}}catch(e){}})();`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // 新手導覽掛在這裡(不是只掛在首頁)——元件實例才能在 client-side 轉場
  // 之間不被卸載,跨頁的導覽狀態才能直接留在 React state 裡,細節見
  // OnboardingTour.tsx 開頭的說明。要讓它知道「現在是不是登入」「使用者
  // 是誰」才能決定哪幾步可以顯示,就在這裡順手查一次——跟 dashboard
  // layout.tsx 用的是同一個、有 React cache() 包過的 getCurrentProfile(),
  // 同一次 render pass 裡其他地方如果也查了,不會重複打資料庫。
  const profile = await getCurrentProfile();

  return (
    <html
      lang="zh-Hant"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${script.variable} ${field.variable} ${scroll.variable} ${cartographer.variable} ${almanac.variable} ${heroTitleFont.variable} ${gazetteDisplay.variable} ${gazetteMono.variable} ${gazetteHand.variable} ${wuxiaTitle.variable} ${wuxiaLatin.variable} ${wuxiaBody.variable} ${cjkTitle.variable} ${cjkBody.variable} ${kahik.variable} ${zhaohua.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootstrapArtTheme }} />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <SiteFooter />
        <ArtThemeSwitcher />
        {/* useSearchParams() 需要包在 Suspense 裡,不然會讓整個 route 被迫
            de-opt 成只能 client-side render。 */}
        <Suspense fallback={null}>
          <OnboardingTour currentUserId={profile?.id ?? null} currentUsername={profile?.username ?? null} />
        </Suspense>
      </body>
    </html>
  );
}
