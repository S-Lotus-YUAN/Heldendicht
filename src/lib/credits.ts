/** 感謝名單(/credits)的內容。換字型或有新的協助者時改這裡就好。 */

export type Contributor = {
  /** 本人同意公開的稱呼。 */
  name: string;
  /** 選填,站上的網址代號,有填就連到對方的個人頁面。 */
  username?: string;
  /** 選填,一句話說明幫了什麼。 */
  note?: string;
};

/** 不點名、但想謝謝的人:曾經一起創作、現在已不常聯絡的夥伴。
 * 這段文字直接顯示在頁面上,不列名字。 */
export const ANONYMOUS_THANKS =
  "也謝謝那些曾經一起創作、一起成長的人們。\n道路不同、志向不同，我也會永遠銘記曾經一同前進的歲月。";

/** 協助測試網站的人。 */
export const TESTERS: Contributor[] = [{ name: "梅娜莉", username: "menalii" }];

/** 協助制定邏輯、科普創作規則的人。 */
export const RULE_ADVISORS: Contributor[] = [
  { name: "醉裡挑燈" },
  { name: "白樺" },
  { name: "月璽" },
  { name: "千津" },
];

const OFL = { label: "SIL OFL 1.1", url: "https://openfontlicense.org" };

export type FontCredit = {
  name: string;
  author: string;
  usedFor: string;
  url: string;
  /** 查不到作者公布的授權條款時留空,不要自己猜。 */
  license?: { label: string; url: string };
};

// 作者與授權取自字型檔內建的資訊、各字型的官方頁面,以及 Google Fonts 的
// METADATA.pb;用在哪裡對照 app/layout.tsx 與 globals.css。
export const CJK_FONTS: FontCredit[] = [
  {
    name: "霞鶩文楷 TC",
    author: "LXGW",
    usedFor: "多數主題的內文",
    url: "https://github.com/lxgw/LxgwWenkaiTC",
    license: OFL,
  },
  {
    name: "思源宋體(Noto Serif TC)",
    author: "Adobe、Google",
    usedFor: "劇本手稿、製圖師手記的標題",
    url: "https://fonts.google.com/noto/specimen/Noto+Serif+TC",
    license: OFL,
  },
  {
    name: "館閣楷",
    author: "The GuanGe Kai Project Authors",
    usedFor: "東方玄幻的中文標題",
    url: "https://github.com/wainshine/guangeti",
    license: OFL,
  },
  {
    name: "芫荽",
    author: "But Ko",
    usedFor: "東方玄幻的內文",
    url: "https://github.com/ButTaiwan/iansui",
    license: OFL,
  },
  {
    name: "朝華打字機",
    author: "王廷瑞(特里字藝)",
    usedFor: "羊皮紙卷軸、占星曆書、報紙手帳的標題",
    url: "https://www.maoken.com/freefonts/27677.html",
    license: { label: "作者聲明免費商用", url: "https://www.maoken.com/freefonts/27677.html" },
  },
  {
    name: "佮逸體等寬",
    author: "逸嘉 YiCHiA(字型製作:字嗨 zi-hi.com)",
    usedFor: "田野筆記的標題",
    url: "https://www.instagram.com/yichia_kawa/",
    license: OFL,
  },
];

const google = (name: string, author: string, usedFor: string): FontCredit => ({
  name,
  author,
  usedFor,
  url: `https://fonts.google.com/specimen/${name.replaceAll(" ", "+")}`,
  license: OFL,
});

export const LATIN_FONTS: FontCredit[] = [
  google(
    "Geist",
    "Andrés Briganti、Mateo Zaragoza、Guillermo Rauch、Evil Rabbit、José Rago、Facundo Santana",
    "多數主題的內文",
  ),
  google(
    "Geist Mono",
    "Andrés Briganti、Mateo Zaragoza、Guillermo Rauch、Evil Rabbit、José Rago、Facundo Santana",
    "代號等等寬文字",
  ),
  google("Allura", "Robert Leuschke", "首頁大標題"),
  google("Courier Prime", "Alan Dague-Greene", "劇本手稿的標題"),
  google("Kalam", "Indian Type Foundry", "田野筆記的標題"),
  google("IM Fell English SC", "Igino Marini", "羊皮紙卷軸的標題、東方玄幻的英文標題"),
  google("Playfair Display", "Claus Eggers Sørensen", "製圖師手記、報紙手帳的標題"),
  google("Cormorant Garamond", "Christian Thalmann", "占星曆書的標題"),
  google("Space Mono", "Colophon Foundry", "報紙手帳的標籤"),
  google("Caveat", "Impallari Type", "報紙手帳的手寫字"),
];
