import type { OwnTourWorld, TourWorld } from "@/lib/actions/tour";

export type TourRole = "creator" | "participant";

export type ChecklistKey =
  | "explore"
  | "directory"
  | "theme"
  | "signup"
  | "follow"
  | "feed"
  | "messages"
  | "create"
  | "announce"
  | "invite";

export type TourRuntimeContext = {
  isLoggedIn: boolean;
  currentUsername: string | null;
  tourWorld: TourWorld | null;
  /** 使用者自己建立的世界觀;有的話,介紹世界觀的步驟優先導到這裡。 */
  ownWorld: OwnTourWorld | null;
  createdWorldSlug: string | null;
};

export type TourStep = {
  id: string;
  title: string;
  titleByRole?: Partial<Record<TourRole, string>>;
  text: string;
  textByRole?: Partial<Record<TourRole, string>>;
  /** 有自己的世界觀時改用這份文字(例如把「別人的百科」換成「你的百科」)。 */
  ownWorldText?: (world: OwnTourWorld) => { title: string; text: string };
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
   * 才自動接著繼續,見 OnboardingTour.tsx 的 waitForCreation 處理。就算
   * 這樣,使用者還是可以按「跳過這步」直接結束導覽,不強迫一定要送出
   * 表單才能繼續看完整趟導覽。
   */
  waitForCreation?: boolean;
  /** 手機寬度時提示框固定貼在畫面下方,不蓋住表單上方的選項(表單比畫面高時用)。 */
  dockBottomOnSmall?: boolean;
  widgetTarget?: boolean;
  /** 使用者選好一種主題後,自動接著下一步(還是可以直接按「下一步」)。 */
  advanceOnThemeChosen?: boolean;
};

export type TourChapterNumber = 1 | 2 | 3;

/**
 * 第①篇「首頁與公開世界觀」——不需要登入就能看的部分,訪客也能走完整篇。
 */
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
    ownWorldText: (world) => ({
      title: "這是你的世界觀的百科",
      text: `這是「${world.name}」的公開頁面。「世界觀百科」分頁會列出所有條目(人物、地點、物產⋯⋯),像一本維基百科;旁邊還有「故事時間軸」等分頁。`,
    }),
    href: (ctx) => {
      const world = ctx.ownWorld ?? ctx.tourWorld;
      return world ? `/worlds/${world.slug}` : "/";
    },
    available: (ctx) => Boolean(ctx.ownWorld ?? ctx.tourWorld),
    checklistItem: "directory",
  },
  {
    id: "theme-switcher",
    title: "換一套排版風格",
    text: "點「主題」挑一種喜歡的字體跟配色,選好會自動繼續。設定會記住你的選擇,之後隨時可以再換。",
    advanceOnThemeChosen: true,
    selector: '[data-tour="theme-switcher"]',
    href: () => "/",
    checklistItem: "theme",
  },
];

/**
 * 第②篇「註冊與社交」——需要登入才能真的操作,所以導覽引擎會在使用者
 * 還沒登入時,先用一個 checkpoint 導去註冊,再進來這篇(見
 * OnboardingTour.tsx 的 chapter gate 處理)。內容是登入後才有意義的社交
 * 功能:追蹤、動態牆、私訊、通知。
 */
export const CH2_STEPS: TourStep[] = [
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
    id: "feed-card",
    title: "動態牆:一次看完所有追蹤更新",
    text: "追蹤的人跟世界觀一有更新,都會集中在這裡,不用一個一個點進去看。",
    selector: '[data-tour="feed-card"]',
    href: () => "/dashboard",
    checklistItem: "feed",
  },
  {
    id: "messages-icon",
    title: "私訊與群組:站內訊息",
    text: "想跟創作者或玩家一對一私訊、或開群組討論,不想留公開留言的話,可以用訊息——後台首頁的「訊息」卡片就是入口。",
    selector: '[data-tour="messages-icon"]',
    href: () => "/dashboard",
    checklistItem: "messages",
  },
  {
    id: "notifications",
    title: "通知中心",
    text: "追蹤更新、協作邀請——所有跟你有關的動態都會集中在這個鈴鐺裡。",
    selector: '[data-tour="notifications"]',
    href: () => "/dashboard",
  },
];

/**
 * 第③篇後半段要在哪個世界觀的後台示範:剛在導覽裡建立的優先,其次是原本
 * 就有的。網址參數決定後台頁面要不要顯示「接下來可以做這些」卡片
 * (?new=1 是剛建立完成,?guide=1 是帶既有的世界觀看一次)。
 */
function worldDashboardHref(ctx: TourRuntimeContext): string {
  if (ctx.createdWorldSlug) return `/dashboard/worlds/${ctx.createdWorldSlug}?new=1`;
  if (ctx.ownWorld) return `/dashboard/worlds/${ctx.ownWorld.slug}?guide=1`;
  return "/dashboard";
}

const hasWorldDashboard = (ctx: TourRuntimeContext) => Boolean(ctx.createdWorldSlug ?? ctx.ownWorld);

/** 第③篇「建立與協作」——創作者視角:真的走一次建立世界觀的流程。 */
export const CH3_CREATOR_STEPS: TourStep[] = [
  {
    id: "create-world",
    title: "建立你的第一個世界觀",
    text: "這裡是你的創作後台。按「下一步」，去填建立世界觀的表單。",
    selector: '[data-tour="create-world"]',
    href: () => "/dashboard",
  },
  {
    id: "create-world-submit",
    title: "填好之後送出",
    text: "填好名稱和 slug，選好類型，按這裡建立。類型的說明在表單上。不想現在建立，按「跳過這步」。",
    selector: '[data-tour="create-world-submit"]',
    href: () => "/dashboard/worlds/new",
    waitForCreation: true,
    dockBottomOnSmall: true,
  },
  {
    id: "new-world-onboarding",
    title: "建立完成,接下來可以做這些",
    text: "這幾張卡片是建立後可以做的事，建議先寫導讀，再建立第一個角色或條目。點卡片會先離開這一頁，之後可以從頁尾的「重新看新手導覽」再回來。",
    ownWorldText: (world) => ({
      title: "從你的世界觀接著做",
      text: `這是「${world.name}」的後台。這幾張卡片是接下來可以做的事，還沒寫導讀的話建議先寫。點卡片會先離開這一頁，之後可以從頁尾的「重新看新手導覽」再回來。`,
    }),
    selector: '[data-tour="new-world-onboarding"]',
    available: hasWorldDashboard,
    href: worldDashboardHref,
  },
  {
    id: "invite-members",
    title: "邀請其他人共同創作",
    text: "在「成員管理」輸入對方的暱稱或網址代號，選好身分就會直接加入。一般成員可以投稿，編輯可以協助審核，主辦可以管理整個世界觀。對方不會收到通知，記得跟他說一聲。",
    selector: '[data-tour="invite-members-card"]',
    // 「個人創作」沒有成員管理,卡片不會出現。
    available: (ctx) => hasWorldDashboard(ctx) && (Boolean(ctx.createdWorldSlug) || !ctx.ownWorld?.isSolo),
    href: worldDashboardHref,
    checklistItem: "invite",
  },
  {
    id: "announcement-editor",
    title: "發布公告,讓大家知道最新進度",
    text: "在這裡發布更新進度或招募訊息，會顯示在世界觀首頁。",
    selector: '[data-tour="announcement-editor"]',
    available: hasWorldDashboard,
    href: worldDashboardHref,
    checklistItem: "announce",
  },
  {
    id: "checklist-widget",
    title: "新手任務清單會一路跟著你",
    text: "這份清單會留著，方便你接著做。關掉之後，可以從頁尾的「重新看新手導覽」再打開。",
    selector: "#onboarding-checklist-widget",
    href: (ctx) => worldDashboardHref(ctx).split("?")[0],
    widgetTarget: true,
  },
];

/**
 * 第③篇「建立與協作」——已經有自己世界觀的創作者:不用再走一次建立表單,
 * 直接從自己世界觀的後台開始。
 */
export const CH3_OWN_WORLD_STEPS: TourStep[] = CH3_CREATOR_STEPS.filter(
  (step) => step.id !== "create-world" && step.id !== "create-world-submit",
);

/** 第③篇「建立與協作」——參與者視角:主要想共編別人的世界觀,不強迫真的建立一個。 */
export const CH3_PARTICIPANT_STEPS: TourStep[] = [
  {
    id: "joined-worlds",
    title: "被邀請加入別人的世界觀",
    text: "被邀請後，對方的世界觀會出現在「我參與的世界觀」區塊，點進去就能編輯條目。要先到「個人頁面」設定暱稱或網址代號，對方才搜尋得到你。",
    selector: '[data-tour="joined-worlds-section"]',
    href: () => "/dashboard",
  },
  {
    id: "checklist-widget",
    title: "新手任務清單會一路跟著你",
    text: "這份清單會留著，方便你接著做。關掉之後，可以從頁尾的「重新看新手導覽」再打開。",
    selector: "#onboarding-checklist-widget",
    href: () => "/dashboard",
    widgetTarget: true,
  },
];

export const CHAPTER_TITLES: Record<TourChapterNumber, string> = {
  1: "① 首頁與公開世界觀",
  2: "② 註冊與社交",
  3: "③ 建立與協作",
};

export const CHAPTER_SUBTITLES: Record<TourChapterNumber, string> = {
  1: "不用登入就能逛——公開世界觀、百科目錄、排版風格切換。",
  2: "註冊之後的社交功能——追蹤創作者、動態牆、私訊、通知。",
  3: "選擇你比較想做的事——動手建立世界觀,或是加入別人的企劃。",
};

export const CHECKLIST_DEFS: Record<TourChapterNumber, { title: string; items: { key: ChecklistKey; label: string }[] }> = {
  1: {
    title: CHAPTER_TITLES[1],
    items: [
      { key: "explore", label: "瀏覽一個世界觀" },
      { key: "directory", label: "打開百科目錄看一篇條目" },
      { key: "theme", label: "切換排版風格" },
    ],
  },
  2: {
    title: CHAPTER_TITLES[2],
    items: [
      { key: "signup", label: "註冊帳號" },
      { key: "follow", label: "追蹤一個創作者" },
      { key: "feed", label: "看一次動態牆" },
      { key: "messages", label: "傳一則私訊" },
    ],
  },
  3: {
    title: CHAPTER_TITLES[3],
    items: [
      { key: "create", label: "建立你的第一個世界觀" },
      { key: "announce", label: "發布第一篇公告" },
      { key: "invite", label: "邀請一位共同編輯者" },
    ],
  },
};
