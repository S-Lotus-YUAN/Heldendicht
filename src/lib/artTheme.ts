/**
 * 七種主題(對應紋章三稿~五稿的提案,已淘汰泥金手抄本/角色卡牌兩種,
 * 第七種「報紙手帳」是試裝中的新方向,先跟其他六種並列讓使用者自己
 * 選、比較,還沒決定要不要取代其他六種),讓訪客自己選,存在瀏覽器
 * localStorage——只是顯示偏好,不是帳號設定,不需要登入也能切換。
 * 「劇本手稿」是預設值。
 */
export const ART_THEMES = [
  { id: "script", label: "劇本手稿" },
  { id: "field", label: "田野筆記" },
  { id: "wuxia", label: "東方玄幻" },
  { id: "scroll", label: "羊皮紙卷軸" },
  { id: "cartographer", label: "製圖師手記" },
  { id: "almanac", label: "占星曆書" },
  { id: "gazette", label: "報紙手帳" },
] as const;

export type ArtTheme = (typeof ART_THEMES)[number]["id"];

export const ART_THEME_IDS = ART_THEMES.map((t) => t.id) as ArtTheme[];

export const ART_THEME_STORAGE_KEY = "heldendicht-art-theme";

export const ART_THEME_ATTR = "data-art-theme";

/** 使用者在切換器選了一種主題時,在 window 上發出的事件(新手導覽靠它接著往下走)。 */
export const ART_THEME_CHOSEN_EVENT = "heldendicht:art-theme-chosen";
