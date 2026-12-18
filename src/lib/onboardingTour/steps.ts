import type { TourWorld } from "@/lib/actions/tour";

export type TourRole = "creator" | "participant";

export type ChecklistKey =
  | "explore"
  | "directory"
  | "follow"
  | "signup"
  | "messages"
  | "theme"
  | "create"
  | "announce"
  | "invite";

export type TourRuntimeContext = {
  isLoggedIn: boolean;
  currentUsername: string | null;
  tourWorld: TourWorld | null;
  createdWorldSlug: string | null;
};

export type TourStep = {
  id: string;
  title: string;
  titleByRole?: Partial<Record<TourRole, string>>;
  text: string;
  textByRole?: Partial<Record<TourRole, string>>;
  selector: string;
  /** 這一步要先帶使用者去哪個真實網址;已經在那一頁就不會再導一次。 */
  href: (ctx: TourRuntimeContext) => string;
  /**
   * 這一步在目前的狀態下算不算「可用」——預設都可用。大部分「資料不存在
   * 就跳過」的情況改用底下 selector 真的在頁面上找不到時自動跳過的機制
   * 處理,這裡只攔「不用真的導過去試就能先判斷」的廉價情況(例如沒登入
   * 就不用跳去私訊頁)。
   */
  available?: (ctx: TourRuntimeContext) => boolean;
  checklistItem?: ChecklistKey;
  /**
   * 標記「建立世界觀」表單那一步——沒有「下一步」按鈕,導覽引擎改成
   * 監看網址,等使用者真的送出表單、頁面轉址到新世界觀首頁(?new=1)
   * 才自動接著繼續,見 OnboardingTour.tsx 的 waitForCreation 處理。
   */
  waitForCreation?: boolean;
  widgetTarget?: boolean;
};

/** 第一篇「探索與社交」——不分身份,所有人看到的內容一樣。 */
export const CH1_STEPS: TourStep[] = [
  {
    id: "explore-worlds",
    title: "先逛逛別人打造的世界",
    text: "公開世界觀都在這裡,看看別人怎麼寫規則跟設定,找找靈感。",
    selector: '[data-tour="explore-worlds"]',
    href: () => "/",
    checklistItem: "explore",
  },
  {
    id: "recent-activity",
    title: "全站最新動態",
    text: "不管哪個世界觀,只要有人更新條目或建立新世界觀,這裡都看得到。",
    selector: "#recent-activity",
    href: () => "/",
  },
  {
    id: "world-directory-tab",
    title: "每個世界觀都有自己的百科",
    text: "點進一個世界觀,「世界觀百科」分頁就是所有條目(人物、地點、物產⋯⋯)的清單,像一本維基百科;旁邊的「故事時間軸」「活動報名」分頁則是連載劇情跟揪團活動。",
    selector: '[data-tour="world-directory-tab"]',
    href: (ctx) => (ctx.tourWorld ? `/worlds/${ctx.tourWorld.slug}` : "/"),
    available: (ctx) => Boolean(ctx.tourWorld),
    checklistItem: "directory",
  },
  {
    id: "follow-creator",
    title: "追蹤喜歡的世界觀創作者",
    text: "按下追蹤,之後對方更新這個世界觀,都會通知你,不用每次手動回來看。",
    selector: '[data-tour="follow-creator"]',
    href: (ctx) => (ctx.tourWorld?.ownerUsername ? `/u/${ctx.tourWorld.ownerUsername}` : "/"),
    available: (ctx) =>
      Boolean(ctx.tourWorld?.ownerUsername) && ctx.tourWorld?.ownerUsername !== ctx.currentUsername,
    checklistItem: "follow",
  },
  {
    id: "signup-btn",
    title: "還沒有帳號?先註冊",
    text: "註冊之後才能追蹤、傳私訊、建立自己的世界觀,身分也會留著方便之後編輯。",
    selector: '[data-tour="signup-btn"]',
    href: () => "/",
    available: (ctx) => !ctx.isLoggedIn,
    checklistItem: "signup",
  },
  {
    id: "messages-icon",
    title: "私訊與群組:站內訊息",
    text: "想跟創作者或玩家一對一私訊、或開群組討論,不想留公開留言的話,可以用訊息——後台首頁的「訊息」卡片就是入口。",
    selector: '[data-tour="messages-icon"]',
    href: () => "/dashboard",
    available: (ctx) => ctx.isLoggedIn,
    checklistItem: "messages",
  },
  {
    id: "notifications",
    title: "通知中心",
    text: "追蹤更新、協作邀請——所有跟你有關的動態都會集中在這個鈴鐺裡。",
    selector: '[data-tour="notifications"]',
    href: () => "/dashboard",
    available: (ctx) => ctx.isLoggedIn,
  },
  {
    id: "theme-switcher",
    title: "換一套排版風格",
    text: "喜歡的字體跟配色不一樣?這裡隨時可以切換,設定會記住你的選擇。",
    selector: '[data-tour="theme-switcher"]',
    href: () => "/",
    checklistItem: "theme",
  },
];

/** 第二篇「建立與協作」——創作者視角:真的走一次建立世界觀的流程。 */
export const CH2_CREATOR_STEPS: TourStep[] = [
  {
    id: "create-world",
    title: "建立你的第一個世界觀",
    text: "這是你專屬的創作後台。按「下一步」去填建立世界觀的表單。",
    selector: '[data-tour="create-world"]',
    href: () => "/dashboard",
  },
  {
    id: "create-world-submit",
    title: "填好之後送出",
    text: "名稱、slug 填好,世界觀類型記得照實際情況選:企劃(共筆者的角色跟條目都要你審核過才生效)、Paro(共筆者建立角色直接生效,不用審核)、個人創作(不開放別人加入)。其他欄位可以先留預設值,按下面的「建立世界觀」送出——我們會在新世界觀頁面自動接著繼續導覽。",
    selector: '[data-tour="create-world-submit"]',
    href: () => "/dashboard/worlds/new",
    waitForCreation: true,
  },
  {
    id: "new-world-onboarding",
    title: "建立完成,接下來可以做這些",
    text: "這幾張卡片都是建立完世界觀後可以做的事——補基本資料、設定角色卡格式、規劃分類,點進去照著做就對了。",
    selector: '[data-tour="new-world-onboarding"]',
    href: (ctx) => (ctx.createdWorldSlug ? `/dashboard/worlds/${ctx.createdWorldSlug}?new=1` : "/dashboard"),
  },
  {
    id: "invite-members",
    title: "邀請其他人共同創作",
    text: "世界觀可以多人協作。邀請共同編輯者一起寫條目,或讓訪客瀏覽你的設定。",
    selector: '[data-tour="invite-members-card"]',
    href: (ctx) => (ctx.createdWorldSlug ? `/dashboard/worlds/${ctx.createdWorldSlug}?new=1` : "/dashboard"),
    checklistItem: "invite",
  },
  {
    id: "announcement-editor",
    title: "發布公告,讓大家知道最新進度",
    text: "世界觀首頁可以發公告——更新進度、招募共編,都會出現在這裡跟全站的最新動態中。",
    selector: '[data-tour="announcement-editor"]',
    href: (ctx) => (ctx.createdWorldSlug ? `/dashboard/worlds/${ctx.createdWorldSlug}?new=1` : "/dashboard"),
    checklistItem: "announce",
  },
  {
    id: "checklist-widget",
    title: "新手任務清單會一路跟著你",
    text: "導覽結束後,這個小工具還會留在畫面上,提醒你還沒做完的事。",
    selector: "#onboarding-checklist-widget",
    href: (ctx) => (ctx.createdWorldSlug ? `/dashboard/worlds/${ctx.createdWorldSlug}` : "/dashboard"),
    widgetTarget: true,
  },
];

/** 第二篇「建立與協作」——參與者視角:主要想共編別人的世界觀,不強迫真的建立一個。 */
export const CH2_PARTICIPANT_STEPS: TourStep[] = [
  {
    id: "joined-worlds",
    title: "被邀請加入別人的世界觀",
    text: "如果有創作者邀請你當共同編輯者,對方的世界觀就會出現在這個「我參與的世界觀」區塊,可以直接點進去編輯條目內容,不用自己從零開始建立世界觀。",
    selector: '[data-tour="joined-worlds-section"]',
    href: () => "/dashboard",
  },
  {
    id: "checklist-widget",
    title: "新手任務清單會一路跟著你",
    text: "導覽結束後,這個小工具還會留在畫面上,提醒你還沒做完的事。",
    selector: "#onboarding-checklist-widget",
    href: () => "/dashboard",
    widgetTarget: true,
  },
];

export const CHECKLIST_DEFS: Record<1 | 2, { title: string; items: { key: ChecklistKey; label: string }[] }> = {
  1: {
    title: "① 探索與社交",
    items: [
      { key: "explore", label: "瀏覽一個世界觀" },
      { key: "directory", label: "打開百科目錄看一篇條目" },
      { key: "follow", label: "追蹤一個創作者" },
      { key: "signup", label: "註冊帳號" },
      { key: "messages", label: "傳一則私訊" },
      { key: "theme", label: "切換排版風格" },
    ],
  },
  2: {
    title: "② 建立與協作",
    items: [
      { key: "create", label: "建立你的第一個世界觀" },
      { key: "announce", label: "發布第一篇公告" },
      { key: "invite", label: "邀請一位共同編輯者" },
    ],
  },
};
