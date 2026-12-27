"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ART_THEME_CHOSEN_EVENT } from "@/lib/artTheme";
import { getTourWorlds, type OwnTourWorld, type TourWorld } from "@/lib/actions/tour";
import {
  CH1_STEPS,
  CH2_STEPS,
  CH3_CREATOR_STEPS,
  CH3_OWN_WORLD_STEPS,
  CH3_PARTICIPANT_STEPS,
  CHECKLIST_DEFS,
  CHAPTER_TITLES,
  CHAPTER_SUBTITLES,
  type ChecklistKey,
  type TourChapterNumber,
  type TourRole,
  type TourRuntimeContext,
  type TourStep,
} from "@/lib/onboardingTour/steps";

const FORCE_QUERY_PARAM = "tour";
const STORAGE_PREFIX = "heldendicht-onboarding-tour:";
const AUTH_ROUTES = new Set(["/login", "/signup", "/forgot-password", "/reset-password"]);

/**
 * 同一個 data-tour 選字串可能同時對應手機版/電腦版兩份 DOM(用 CSS
 * display:none 互相隱藏,不是真的卸載),document.querySelector 只會抓到
 * DOM 順序中第一個,可能剛好抓到目前被隱藏的那份,getBoundingClientRect
 * 整組都是 0,框線跟提示框就會跑到畫面左上角。改成找「目前真的有在畫面
 * 上佔位置」的那一份。
 */
function findVisibleStepElement(selector: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(selector);
  for (const el of candidates) {
    if (el.offsetParent !== null) return el;
  }
  return candidates[0] ?? null;
}

const SPOTLIGHT_PADDING = 8;
const TOOLTIP_WIDTH = 288;
const TOOLTIP_GAP = 12;
/** 提示框大約需要的高度,目標上方/下方的空間不到這麼多就放不下。 */
const TOOLTIP_MIN_SPACE = 240;
const VIEWPORT_MARGIN = 16;
const FIND_RETRY_MS = 90;
/** 選好主題後停一下再往下走,讓使用者看到換過的樣子。 */
const THEME_ADVANCE_DELAY_MS = 900;
const FIND_MAX_ATTEMPTS = 20;
/** loading.tsx 骨架畫面上的標記,見 app/(site)/loading.tsx、app/dashboard/loading.tsx。 */
const ROUTE_LOADING_SELECTOR = "[data-route-loading]";

const subscribeNothing = () => () => {};

/** 伺服器端與 hydrate 的第一次 render 是 false,之後才是 true。 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
}

type StepPhase = { chapter: TourChapterNumber; index: number };
// "chapter-select"——遊戲新手教學常見的「章節選單」,可以隨時點進任何
// 一篇、重看已經看過的篇章,取代原本「只能從頭依序往下走」的線性流程。
// "checkpoint1"——點第②篇但還沒登入時的提示卡,導去註冊。
// "checkpoint3"——點第③篇但還沒登入時的提示卡。③的步驟都在後台,未登入會被轉去登入頁,導覽就卡住。
// "role-select"——點第③篇但還沒選過身份時的提示卡。
type Phase = "idle" | "chapter-select" | "checkpoint1" | "checkpoint3" | "role-select" | "outro" | StepPhase;

type PersistedState = {
  dismissed: boolean;
  phase: Phase;
  userRole: TourRole | null;
  createdWorldSlug: string | null;
  // undefined = 還沒抓過;null = 抓過但整站目前沒有公開世界觀。
  tourWorld?: TourWorld | null;
  // undefined = 還沒抓過;null = 抓過但使用者沒有自己建立的世界觀。
  ownWorld?: OwnTourWorld | null;
  checklist: Partial<Record<ChecklistKey, boolean>>;
  widgetDismissed: boolean;
};

function emptyState(): PersistedState {
  return {
    dismissed: false,
    phase: "idle",
    userRole: null,
    createdWorldSlug: null,
    tourWorld: undefined,
    ownWorld: undefined,
    checklist: {},
    widgetDismissed: false,
  };
}

function loadState(key: string): PersistedState {
  if (typeof window === "undefined") return emptyState();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return emptyState();
    return { ...emptyState(), ...(JSON.parse(raw) as Partial<PersistedState>) };
  } catch {
    return emptyState();
  }
}

function getSteps(
  chapter: TourChapterNumber,
  role: TourRole | null,
  ownWorld: OwnTourWorld | null | undefined,
): TourStep[] {
  if (chapter === 1) return CH1_STEPS;
  if (chapter === 2) return CH2_STEPS;
  if (role === "participant") return CH3_PARTICIPANT_STEPS;
  return ownWorld ? CH3_OWN_WORLD_STEPS : CH3_CREATOR_STEPS;
}

/** 網址目前的參數有沒有包含 href 要求的那些(多出來的參數不管,例如 ?tab=)。 */
function hasRequiredQuery(href: string, current: { get(name: string): string | null }): boolean {
  const required = new URLSearchParams(href.split("?")[1] ?? "");
  return [...required].every(([key, value]) => current.get(key) === value);
}

/**
 * 每次進入一篇都重新挑世界觀——進度存在 localStorage,不清掉的話,上次看完
 * 導覽之後才建立(或已經刪掉)的世界觀不會反映出來。
 */
const FRESH_WORLDS = { tourWorld: undefined, ownWorld: undefined, createdWorldSlug: null } as const;

function isStepPhase(phase: Phase): phase is StepPhase {
  return typeof phase === "object" && phase !== null;
}

/** 章節選單與各種提示卡,全螢幕遮罩會蓋住登入/註冊表單,在 AUTH_ROUTES 要收掉。 */
function isAuthBlockingPhase(phase: Phase): boolean {
  return (
    phase === "checkpoint1" || phase === "checkpoint3" || phase === "chapter-select" || phase === "role-select"
  );
}

/**
 * 全站新手導覽——三篇可以各自獨立點進去看的章節,像遊戲新手教學的章節
 * 選單一樣,不強迫使用者照順序從頭走到尾:
 *   ①「首頁與公開世界觀」——不用登入就能逛完。
 *   ②「註冊與社交」——需要登入(沒登入點進去會先提示去註冊),帶看
 *      追蹤、動態牆、私訊、通知這些社交功能。
 *   ③「建立與協作」——先選身份(創作者/參與者),創作者路線會真的陪
 *      使用者送出一次「建立世界觀」表單,但隨時可以按「跳過這步」不被
 *      卡住。已經有自己世界觀的人不用再建立一次,直接導到自己的後台。
 * 細節見 steps.ts 的註解。
 *
 * 掛在 RootLayout(見 layout.tsx),不是只掛在首頁——這樣元件實例在
 * client-side 轉場之間不會被卸載,跨頁的導覽狀態才能直接留在 React
 * state 裡,不用每次導頁都整個重新讀一次 localStorage。localStorage
 * 還是有在寫,只是用來撐住「整頁重新整理」或「真的關掉分頁再回來」這種
 * 會把 React state 砍掉的情況。
 */
export function OnboardingTour({
  currentUserId,
  currentUsername,
}: {
  currentUserId: string | null;
  currentUsername: string | null;
}) {
  const hydrated = useHydrated();
  const shouldReduceMotion = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const storageKey = `${STORAGE_PREFIX}${currentUserId ?? "anon"}`;

  const [state, setState] = useState<PersistedState>(() => {
    if (typeof window === "undefined") return loadState(storageKey);
    const forced = new URLSearchParams(window.location.search).get(FORCE_QUERY_PARAM) === "1";
    if (forced) return { ...emptyState(), phase: "chapter-select" };
    const loaded = loadState(storageKey);
    // 直接打開或重新整理登入/註冊頁時,pathname 從一開始就是這頁,下面
    // 「換頁時收掉提示卡」的判斷不會觸發,上次留在 localStorage 的選單/
    // 提示卡會整個蓋住表單,所以還原時就要先收掉。
    if (AUTH_ROUTES.has(pathname) && isAuthBlockingPhase(loaded.phase)) {
      return { ...loaded, phase: "idle" };
    }
    return loaded;
  });
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [widgetCollapsed, setWidgetCollapsed] = useState(false);
  // 手機上可收合的提示框:記住「目前這一步被展開了」,換一步就自動收回。
  const [expandedTipKey, setExpandedTipKey] = useState<string | null>(null);
  const fetchingWorldRef = useRef(false);
  const lastPushRef = useRef<string | null>(null);
  const hydratedRef = useRef(false);
  const lastStepKeyRef = useRef<string | null>(null);
  // 目前這一步「已經到過它要的頁面」——用來分辨使用者是自己點連結離開,
  // 還是導覽正要導過去。
  const arrivedStepKeyRef = useRef<string | null>(null);

  // 換帳號(storageKey 變了)要重新讀一次那個帳號自己的進度,不能沿用
  // 上一個帳號留在 state 裡的東西。這是 React 官方文件說的「換 prop 時
  // 調整 state」模式——直接在 render 當下比較、呼叫 setState,不是放進
  // useEffect 裡再觸發一次额外的渲染。
  const [lastStorageKey, setLastStorageKey] = useState(storageKey);
  if (storageKey !== lastStorageKey) {
    setLastStorageKey(storageKey);
    setState(loadState(storageKey));
  }

  // 「前往註冊」是一般連結,點了直接換到 /signup,但章節選單/提示卡的
  // 全螢幕遮罩還留在 state 裡,整頁蓋住註冊表單,使用者看得到頁面、卻點
  // 不了輸入框。換到登入/註冊這幾頁時,把這類提示卡收掉(照 React 官方
  // 的「props 變了就在 render 時調整 state」模式,不放進 useEffect)。
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (AUTH_ROUTES.has(pathname) && isAuthBlockingPhase(state.phase)) {
      setState((s) => ({ ...s, phase: "idle" }));
    }
  }

  // 網址上的 `?tour=1` 只是用來觸發一次性的動作,不是這個頁面真正的狀態,
  // 清掉但不留在網址上(是否要強制重來已經在上面 useState 的惰性初始值
  // 裡處理掉了,這裡純粹是清網址,不叫 setState)。
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(FORCE_QUERY_PARAM)) return;
    url.searchParams.delete(FORCE_QUERY_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // 存不進去就算了,下次造訪頂多重新問一次,不影響功能。
    }
  }, [state, storageKey]);

  // 像第一次造訪那樣,掛載後過一下子自動跳出章節選單——跟原本的行為
  // 一致。`?tour=1` 強制重來的情況下,上面 useState 的惰性初始值已經把
  // phase 設成 "chapter-select",這裡的檢查自然就不會再觸發一次。
  //
  // 登入/註冊這幾頁不要自動跳出來——這個全版面的選單會整個蓋住表單,
  // 使用者在填登入密碼的時候突然被擋住會以為頁面卡住了(選單剛好蓋住
  // 「登入」按鈕)。這幾頁依賴 pathname 重新判斷,所以離開這幾頁之後
  // (例如登入成功轉去 /dashboard)還是會正常跳出來。
  useEffect(() => {
    if (AUTH_ROUTES.has(pathname)) return;
    const t = setTimeout(() => {
      setState((s) => (!s.dismissed && s.phase === "idle" ? { ...s, phase: "chapter-select" } : s));
    }, 700);
    return () => clearTimeout(t);
  }, [pathname]);

  function goToStep(chapter: TourChapterNumber, index: number) {
    setState((s) => ({ ...s, phase: { chapter, index } }));
  }

  function showChapterSelect() {
    setRect(null);
    setState((s) => ({ ...s, phase: "chapter-select" }));
  }

  function enterChapter(chapter: TourChapterNumber) {
    setRect(null);
    // 上一次導頁可能還沒到就被中斷(跳過導覽、關掉導覽),留下的紀錄
    // 會讓同一個網址不再 push,導覽就停在「正在前往下一步」。
    lastPushRef.current = null;
    arrivedStepKeyRef.current = null;
    if (chapter === 2 && !currentUserId) {
      setState((s) => ({ ...s, phase: "checkpoint1" }));
      return;
    }
    if (chapter === 3 && !currentUserId) {
      setState((s) => ({ ...s, phase: "checkpoint3" }));
      return;
    }
    if (chapter === 3 && !state.userRole) {
      setState((s) => ({ ...s, ...FRESH_WORLDS, phase: "role-select" }));
      return;
    }
    setState((s) => ({
      ...s,
      ...FRESH_WORLDS,
      phase: { chapter, index: 0 },
      checklist: chapter === 2 ? { ...s.checklist, signup: true } : s.checklist,
    }));
  }

  function chooseRole(role: TourRole) {
    setRect(null);
    // 上一次導頁可能還沒到就被中斷(跳過導覽、關掉導覽),留下的紀錄
    // 會讓同一個網址不再 push,導覽就停在「正在前往下一步」。
    lastPushRef.current = null;
    arrivedStepKeyRef.current = null;
    setState((s) => ({ ...s, userRole: role, phase: { chapter: 3, index: 0 } }));
  }

  /** 抓導覽要用的世界觀,寫進 state;抓不到就當作沒有,不讓導覽卡住。 */
  async function loadTourWorlds() {
    if (fetchingWorldRef.current) return;
    fetchingWorldRef.current = true;
    const { ownWorld, publicWorld } = await getTourWorlds().catch(() => ({ ownWorld: null, publicWorld: null }));
    fetchingWorldRef.current = false;
    setState((s) => ({
      ...s,
      tourWorld: publicWorld,
      ownWorld,
      checklist: ownWorld ? { ...s.checklist, create: true } : s.checklist,
    }));
  }

  // 選身分的提示卡要知道使用者有沒有自己的世界觀,按鈕文字不一樣。
  useEffect(() => {
    if (state.phase === "role-select" && state.ownWorld === undefined) void loadTourWorlds();
  }, [state.phase, state.ownWorld]);

  function nextStep() {
    if (!isStepPhase(state.phase)) return;
    goToStep(state.phase.chapter, state.phase.index + 1);
  }

  function finishTour() {
    setRect(null);
    setState((s) => ({ ...s, phase: "outro", dismissed: true }));
  }

  function closeTour() {
    setRect(null);
    setState((s) => ({ ...s, phase: "idle", dismissed: true }));
  }

  function setChecklist(key: ChecklistKey, done: boolean) {
    setState((s) => ({ ...s, checklist: { ...s.checklist, [key]: done } }));
  }

  // 給不打算建立世界觀、只想自己逛逛的人一個明確的「不用再提醒」選項
  // ——跟單純關掉導覽視窗(closeTour)不一樣,這個會連帶把左下角的任務
  // 清單也收起來,不然光是略過導覽也沒辦法擺脫那塊浮動清單。
  function dismissWidget() {
    setState((s) => ({ ...s, widgetDismissed: true }));
  }

  // 導覽的核心驅動邏輯——每次「目前要顯示哪一步」「在哪一頁」或「身份/
  // 建立完的世界觀 slug」改變,就重新判斷一次:這步現在能不能用、需不需要
  // 先導頁、頁面上找不找得到要指的真實元素。找不到就重試幾次(有些內容
  // 是非同步載入的),還是找不到就直接跳過這一步,不讓整趟導覽卡住——
  // 真實頁面的內容本來就會因為使用者有沒有登入、有沒有追蹤對象、世界觀
  // 是不是單人模式等情況而不存在,不像原本的範例畫面全部都是假資料。
  useEffect(() => {
    if (!isStepPhase(state.phase)) return;
    const { chapter, index } = state.phase;
    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;

    async function run() {
      const steps = getSteps(chapter, state.userRole, state.ownWorld);
      if (index < 0) return;
      // ③ 的步驟都在後台,未登入會被轉去登入頁、永遠到不了下一步。(還原上次
      // 的導覽進度、或其他入口直接進來時,也要擋在這裡。)
      if (chapter === 3 && !currentUserId) {
        setState((s) => ({ ...s, phase: "checkpoint3" }));
        return;
      }
      // 换到新的一步(無論接下來是先換頁還是直接在原頁找元素)要馬上把
      // 舊的聚光燈/提示框收掉,不然使用者會看到框還停在上一步的位置,
      // 跟已經換掉的提示文字對不上,看起來導覽卡住、跟不上換頁速度。
      const stepKey = `${chapter}-${index}`;
      if (lastStepKeyRef.current !== stepKey) {
        lastStepKeyRef.current = stepKey;
        setRect(null);
      }

      // 「需要先抓真實世界觀」的步驟,要先把資料抓回來才能正確判斷
      // step.available(ctx)——fetch 之前 tourWorld/ownWorld 必定是
      // undefined,先檢查 available 會永遠判定成「不可用」而被誤跳過。
      // 第③篇創作者路線更早就需要:有沒有自己的世界觀會決定走哪一份步驟。
      const stepId = steps[index]?.id;
      const needsTourWorlds =
        stepId === "world-directory-tab" ||
        stepId === "follow-creator" ||
        (chapter === 3 && state.userRole !== "participant");
      if (needsTourWorlds && (state.tourWorld === undefined || state.ownWorld === undefined)) {
        await loadTourWorlds();
        return; // state 更新完 effect 會自己重跑一次
      }

      if (index >= steps.length) {
        if (chapter === 3) finishTour();
        else showChapterSelect();
        return;
      }
      const step = steps[index];

      const ctx: TourRuntimeContext = {
        isLoggedIn: Boolean(currentUserId),
        currentUsername,
        tourWorld: state.tourWorld ?? null,
        ownWorld: state.ownWorld ?? null,
        createdWorldSlug: state.createdWorldSlug,
      };

      if (step.available && !step.available(ctx)) {
        goToStep(chapter, index + 1);
        return;
      }

      // 「填好之後送出」這步:表單送出後 createWorld 會 redirect 到新世界觀
      // 首頁(?new=1),這時候 pathname 已經不是這步的 href(/dashboard/worlds/new)
      // 了。這個判斷一定要擺在下面「pathname 不對就 router.push 回 href」
      // 之前——之前擺在後面,redirect 一完成這個 effect 重跑,就先被當成
      // 「還沒到這步的頁面」又 push 回空白的建立表單,導覽整個卡住。
      if (step.waitForCreation) {
        const match = pathname.match(/^\/dashboard\/worlds\/([^/]+)$/);
        if (match && match[1] !== "new" && searchParams.get("new") === "1") {
          lastPushRef.current = null;
          setState((s) => ({
            ...s,
            createdWorldSlug: match[1],
            checklist: { ...s.checklist, create: true },
          }));
          goToStep(chapter, index + 1);
          return;
        }
      }

      const href = step.href(ctx);
      const targetPathname = href.split("?")[0];
      // 使用者沒按提示框的「下一步」,而是直接點了聚光燈框起來的連結
      // (例如第③篇第 1 步的「+ 建立新世界觀」),自己走到了下一步要去的
      // 頁面——這時候直接接著顯示下一步。之前會被下面的 router.push 當成
      // 「還沒到這步的頁面」又拉回上一頁,看起來就是導覽卡在同一步。
      // 只在「已經到過這一步的頁面、之後才離開」時判斷,剛點進章節、
      // 導頁都還沒開始的時候不能誤判成跳步。
      const followingStep = steps[index + 1];
      if (
        pathname !== targetPathname &&
        arrivedStepKeyRef.current === stepKey &&
        followingStep &&
        (!followingStep.available || followingStep.available(ctx)) &&
        followingStep.href(ctx).split("?")[0] === pathname
      ) {
        goToStep(chapter, index + 1);
        return;
      }
      // 參數也要比對:使用者可能本來就在自己世界觀的後台,只是少了
      // ?guide=1,頁面上沒有這一步要指的卡片。
      if (pathname !== targetPathname || !hasRequiredQuery(href, searchParams)) {
        if (lastPushRef.current !== href) {
          lastPushRef.current = href;
          router.push(href);
        }
        return; // 等網址真的換過去,pathname/searchParams 變了這個 effect 會自己重跑
      }
      lastPushRef.current = null;
      arrivedStepKeyRef.current = stepKey;

      // 「填好之後送出」這步(waitForCreation)一樣走找元素的重試迴圈,只是
      // 找到之後不勾任務清單;渲染端會切換成「沒有下一步、改成跳過這步」的
      // 等待樣式。之前這步只找一次,找不到就 setRect(null) 結束——後台加了
      // loading.tsx 之後,網址會比表單內容先換過去,這一刻按鈕還不在畫面上,
      // 導覽就永遠停在「正在前往下一步」。
      let attempts = 0;
      function tryFind() {
        if (cancelled) return;
        const el = findVisibleStepElement(step.selector);
        if (el) {
          // 自動把畫面捲到目標元素置中,不用使用者自己找聚光燈框在哪裡
          // ——block/inline 都用 "center",大螢幕橫向也會自動置中。表單
          // 通常比畫面高,「建立世界觀」按鈕一樣要捲到置中。
          el.scrollIntoView({ behavior: shouldReduceMotion ? "auto" : "smooth", block: "center", inline: "center" });
          setRect(el.getBoundingClientRect());
          // 目標自己變大變小(例如主題選單打開)時,框線跟提示框要跟著讓開。
          resizeObserver = new ResizeObserver(() => setRect(el.getBoundingClientRect()));
          resizeObserver.observe(el);
          if (step.checklistItem) setChecklist(step.checklistItem, true);
          return;
        }
        // 換頁時的骨架畫面(loading.tsx)還在,代表頁面內容根本還沒載入,
        // 不算一次嘗試——不然伺服器稍微慢一點,真的存在的步驟也會被跳過。
        if (!document.querySelector(ROUTE_LOADING_SELECTOR)) attempts += 1;
        if (attempts > FIND_MAX_ATTEMPTS) {
          goToStep(chapter, index + 1);
          return;
        }
        setTimeout(tryFind, FIND_RETRY_MS);
      }
      setRect(null);
      tryFind();
    }

    void run();
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase, state.userRole, state.tourWorld, state.ownWorld, state.createdWorldSlug, pathname, searchParams, currentUserId, currentUsername]);

  // 目前這一步顯示中的時候,視窗大小/捲動位置改變要跟著重新定位。
  useEffect(() => {
    if (!isStepPhase(state.phase)) return;
    const steps = getSteps(state.phase.chapter, state.userRole, state.ownWorld);
    const step = steps[state.phase.index];
    if (!step) return;
    function update() {
      const el = findVisibleStepElement(step.selector);
      setRect(el?.getBoundingClientRect() ?? null);
    }
    window.addEventListener("resize", update);
    // 用 capture phase:元素內部的捲動(例如可捲動的面板)不會冒泡到
    // window,只有 capture 抓得到。這個監聽只會 setRect,不影響導頁。
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [state.phase, state.userRole, state.ownWorld]);

  useEffect(() => {
    function onKeydown(e: KeyboardEvent) {
      if (e.key === "Escape" && state.phase !== "idle") closeTour();
    }
    window.addEventListener("keydown", onKeydown);
    return () => window.removeEventListener("keydown", onKeydown);
  }, [state.phase]);

  const activeSteps = isStepPhase(state.phase) ? getSteps(state.phase.chapter, state.userRole, state.ownWorld) : [];
  const activeStep = isStepPhase(state.phase) ? activeSteps[state.phase.index] : null;
  // 剛在導覽裡建立世界觀的人走的是「建立完成」的文字,不是「你的世界觀」。
  const ownWorldText =
    state.ownWorld && !state.createdWorldSlug ? activeStep?.ownWorldText?.(state.ownWorld) : undefined;
  const stepActive = Boolean(activeStep && rect);
  const stepTitle = activeStep ? ownWorldText?.title ?? activeStep.titleByRole?.[state.userRole ?? "creator"] ?? activeStep.title : "";
  const stepText = activeStep ? ownWorldText?.text ?? activeStep.textByRole?.[state.userRole ?? "creator"] ?? activeStep.text : "";
  const stepIndex = isStepPhase(state.phase) ? state.phase.index : 0;
  const stepCount = activeSteps.length;
  const activeChapter = isStepPhase(state.phase) ? state.phase.chapter : null;
  const chapterLabel = activeChapter ? CHAPTER_TITLES[activeChapter] : "";
  const isLastStep = stepIndex + 1 >= stepCount;
  const nextLabel = isLastStep ? (activeChapter === 3 ? "完成導覽" : "完成本篇") : "下一步";

  // 加快回應速度:改用固定時長的 tween,不用彈簧效果的「過沖再回彈」
  // ——使用者會覺得框跟著元素移動是「馬上到位」,不是悠悠晃過去。
  const transition = shouldReduceMotion ? { duration: 0 } : { type: "tween" as const, duration: 0.15, ease: "easeOut" as const };

  // 「換主題」那一步:選好就自動往下走。等待期間使用者自己按了按鈕、離開
  // 這一步,計時器會跟著清掉,不會多跳一步。
  const advanceOnThemeChosen = Boolean(activeStep?.advanceOnThemeChosen);
  useEffect(() => {
    if (!advanceOnThemeChosen) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function onThemeChosen() {
      clearTimeout(timer);
      timer = setTimeout(nextStep, THEME_ADVANCE_DELAY_MS);
    }
    window.addEventListener(ART_THEME_CHOSEN_EVENT, onThemeChosen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(ART_THEME_CHOSEN_EVENT, onThemeChosen);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [advanceOnThemeChosen, state.phase]);

  let showAbove = false;
  let tooltipLeft = 0;
  let tooltipPosition: { top: number } | { bottom: number } = { top: 0 };
  const dockBottom = Boolean(activeStep?.dockBottomOnSmall) && typeof window !== "undefined" && window.innerWidth < 640;
  // 這一步手機上預設收合,只留標題與按鈕,避免蓋住表單的選項。
  const collapsible = Boolean(activeStep?.dockBottomOnSmall) && dockBottom;
  const stepKeyNow = isStepPhase(state.phase) ? `${state.phase.chapter}-${state.phase.index}` : "";
  const tipExpanded = expandedTipKey === stepKeyNow;
  if (stepActive && rect && dockBottom) {
    tooltipLeft = VIEWPORT_MARGIN;
    tooltipPosition = { bottom: VIEWPORT_MARGIN };
  } else if (stepActive && rect) {
    const spaceBelow = window.innerHeight - rect.bottom;
    showAbove = spaceBelow < TOOLTIP_MIN_SPACE && rect.top >= TOOLTIP_MIN_SPACE;
    // 上下都放不下(例如手機上的「接下來可以做這些」卡片比畫面還高):貼在
    // 畫面邊緣,不然「下一步」會掉到畫面外、按不到。預設貼底部;目標本身
    // 就靠在畫面底部(例如矮螢幕上打開的主題選單)才改貼頂部,不要蓋住它。
    const noRoom = spaceBelow < TOOLTIP_MIN_SPACE && !showAbove;
    const targetAtBottom = rect.top > spaceBelow * 2;
    tooltipLeft = Math.min(Math.max(rect.left, VIEWPORT_MARGIN), window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN);
    tooltipPosition = noRoom
      ? targetAtBottom
        ? { top: VIEWPORT_MARGIN }
        : { bottom: VIEWPORT_MARGIN }
      : showAbove
      ? { bottom: window.innerHeight - rect.top + TOOLTIP_GAP }
      : { top: rect.bottom + TOOLTIP_GAP };
  }

  // 注意:這裡故意不用 state.dismissed——有些人一開始就點「略過,我自己
  // 摸索」,什麼進度都還沒有,不該因為「導覽視窗被關過一次」就從此一直
  // 浮著任務清單。真的有進度(勾過幾項任務,或導覽視窗現在開著)才需要
  // 顯示;想徹底不看清單的人可以直接在清單上按「不用再提醒」(widgetDismissed)。
  const hasEngaged =
    !state.widgetDismissed && (state.phase !== "idle" || Object.values(state.checklist).some(Boolean));

  // state 的初始值在瀏覽器端會讀 localStorage 跟 ?tour=1,伺服器端讀不到、
  // 一律輸出空的。hydrate 的第一次 render 要跟伺服器一樣什麼都不畫,不然
  // 有導覽進度的人每次整頁載入都會觸發 hydration mismatch(React #418)。
  if (!hydrated) return null;

  return (
    <>
      <AnimatePresence>
        {stepActive && rect && (
          <motion.div
            key="onboarding-tour-spotlight"
            aria-hidden
            className="fixed z-50 rounded-lg"
            style={{ boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.6)", pointerEvents: "none" }}
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{
              opacity: 1,
              left: rect.left - SPOTLIGHT_PADDING,
              top: rect.top - SPOTLIGHT_PADDING,
              width: rect.width + SPOTLIGHT_PADDING * 2,
              height: rect.height + SPOTLIGHT_PADDING * 2,
            }}
            exit={{ opacity: 0 }}
            transition={transition}
          />
        )}
        {stepActive && activeStep && (
          <motion.div
            key={`onboarding-tour-tooltip-${activeStep.id}`}
            role="dialog"
            aria-label="新手導覽"
            aria-live="polite"
            className="fixed z-50 rounded-lg border border-border bg-surface p-4 shadow-lg"
            style={{ width: TOOLTIP_WIDTH, left: tooltipLeft, ...tooltipPosition }}
            initial={shouldReduceMotion ? false : { opacity: 0, y: showAbove ? 8 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {chapterLabel} · {stepIndex + 1} / {stepCount}
                </p>
                <p className="mt-1 font-semibold">{stepTitle}</p>
              </div>
              {collapsible && (
                <button
                  type="button"
                  onClick={() => setExpandedTipKey(tipExpanded ? null : stepKeyNow)}
                  className="shrink-0 text-xs text-muted-foreground underline"
                >
                  {tipExpanded ? "收合" : "展開說明"}
                </button>
              )}
            </div>
            {(!collapsible || tipExpanded) && (
              <p className="mt-1 text-sm text-muted-foreground">{stepText}</p>
            )}
            <div className="mt-3 flex items-center justify-between gap-2">
              <button type="button" onClick={showChapterSelect} className="text-sm text-muted-foreground underline">
                跳過導覽
              </button>
              <div className="flex items-center gap-2">
                {/* 建立世界觀那一步沒有強迫一定要送出表單才能繼續——
                    隨時可以「跳過這步」直接往下看,不卡住整趟導覽。 */}
                {activeStep.waitForCreation && (
                  <button type="button" onClick={nextStep} className="text-sm text-muted-foreground underline">
                    跳過這步
                  </button>
                )}
                {!activeStep.waitForCreation && (
                  <button
                    type="button"
                    onClick={nextStep}
                    className="btn-ink rounded-lg bg-primary px-3 py-1 text-sm text-primary-foreground hover:bg-primary-hover"
                  >
                    {nextLabel}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
        {activeStep && !rect && (
          <motion.div
            key="onboarding-tour-loading"
            aria-live="polite"
            className="fixed left-1/2 top-6 z-50 -translate-x-1/2 rounded-full border border-border bg-surface px-4 py-2 text-sm text-muted-foreground shadow-lg"
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
          >
            正在前往下一步⋯⋯
          </motion.div>
        )}
      </AnimatePresence>

      <TourFullcard show={state.phase === "chapter-select"} wide>
        <span className="text-3xl">🗺️</span>
        <h2 className="text-lg font-semibold">歡迎來到 Heldendicht</h2>
        <p className="text-sm text-muted-foreground">
          導覽分成三篇,點一篇開始,看完也可以隨時回來點別篇——不用照順序走完。
        </p>
        <div className="mt-1 flex w-full flex-col gap-2">
          {([1, 2, 3] as const).map((chapterNum) => (
            <ChapterTile
              key={chapterNum}
              chapterNum={chapterNum}
              checklist={state.checklist}
              locked={chapterNum === 2 && !currentUserId}
              onClick={() => enterChapter(chapterNum)}
            />
          ))}
        </div>
        <button type="button" onClick={closeTour} className="text-sm text-muted-foreground underline">
          略過,我自己摸索
        </button>
      </TourFullcard>

      <TourFullcard show={state.phase === "checkpoint1"}>
        <span className="text-3xl">🔑</span>
        <h2 className="text-lg font-semibold">先註冊,才能繼續「{CHAPTER_TITLES[2]}」</h2>
        <p className="text-sm text-muted-foreground">
          追蹤、動態牆、私訊、通知都需要帳號。先去註冊,回來之後再從章節選單點進這一篇。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/signup"
            className="btn-ink rounded-lg bg-primary px-4 py-2 text-base text-primary-foreground hover:bg-primary-hover"
          >
            前往註冊
          </Link>
          <button type="button" onClick={showChapterSelect} className="btn-ink rounded-lg border border-border px-4 py-2 text-base hover:bg-muted">
            返回章節選單
          </button>
        </div>
      </TourFullcard>

      <TourFullcard show={state.phase === "checkpoint3"}>
        <span className="text-3xl">🔑</span>
        <h2 className="text-lg font-semibold">先登入,才能繼續「{CHAPTER_TITLES[3]}」</h2>
        <p className="text-sm text-muted-foreground">
          建立世界觀、邀請共編都需要帳號。先登入或註冊,回來之後再從章節選單點進這一篇。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/login"
            className="btn-ink rounded-lg bg-primary px-4 py-2 text-base text-primary-foreground hover:bg-primary-hover"
          >
            前往登入
          </Link>
          <Link href="/signup" className="btn-ink rounded-lg border border-border px-4 py-2 text-base hover:bg-muted">
            前往註冊
          </Link>
          <button type="button" onClick={showChapterSelect} className="btn-ink rounded-lg border border-border px-4 py-2 text-base hover:bg-muted">
            返回章節選單
          </button>
        </div>
      </TourFullcard>

      <TourFullcard show={state.phase === "role-select"}>
        <span className="text-3xl">🎭</span>
        <h2 className="text-lg font-semibold">你現在比較想⋯</h2>
        <p className="text-sm text-muted-foreground">
          「{CHAPTER_TITLES[3]}」接下來的內容,創作者跟參與者會看到不太一樣的重點,選一個最符合你現在狀態的。
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => chooseRole("creator")}
            className="btn-ink rounded-lg bg-primary px-4 py-2 text-base text-primary-foreground hover:bg-primary-hover"
          >
            {state.ownWorld ? "我想經營自己的世界觀" : "我想動手建立世界觀"}
          </button>
          <button
            type="button"
            onClick={() => chooseRole("participant")}
            className="btn-ink rounded-lg border border-border px-4 py-2 text-base hover:bg-muted"
          >
            我主要想參與/共編別人的
          </button>
        </div>
        <button type="button" onClick={showChapterSelect} className="text-sm text-muted-foreground underline">
          返回章節選單
        </button>
      </TourFullcard>

      <TourFullcard show={state.phase === "outro"}>
        <span className="text-3xl">🎉</span>
        <h2 className="text-lg font-semibold">三篇都導覽完成!</h2>
        <p className="text-sm text-muted-foreground">
          基本操作都走過一遍了。左下角的「新手任務清單」會留著,提醒你還有哪些任務沒完成,也可以隨時從那裡回到章節選單重看。
        </p>
        <button type="button" onClick={closeTour} className="btn-ink rounded-lg bg-primary px-4 py-2 text-base text-primary-foreground hover:bg-primary-hover">
          關閉導覽
        </button>
      </TourFullcard>

      {/* 導覽正在高亮別的元素時暫時藏起清單小工具,不然電腦版固定在左下角
          的這塊面板會剛好蓋住目標元素(例如世界觀卡片、追蹤按鈕這些本來
          就靠近畫面左下的東西)——「新手任務清單會一路跟著你」那一步本來
          就是要高亮這個小工具本身,所以那一步例外,不藏。 */}
      {hasEngaged && (!stepActive || activeStep?.widgetTarget) && (
        <OnboardingChecklistWidget
          checklist={state.checklist}
          collapsed={widgetCollapsed}
          onToggleCollapsed={() => setWidgetCollapsed((v) => !v)}
          onShowChapterSelect={showChapterSelect}
          onDismiss={dismissWidget}
        />
      )}
    </>
  );
}

function ChapterTile({
  chapterNum,
  checklist,
  locked,
  onClick,
}: {
  chapterNum: TourChapterNumber;
  checklist: Partial<Record<ChecklistKey, boolean>>;
  locked: boolean;
  onClick: () => void;
}) {
  const def = CHECKLIST_DEFS[chapterNum];
  const done = def.items.filter((i) => checklist[i.key]).length;
  const complete = done === def.items.length;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-col gap-1 rounded-lg border border-border bg-background p-3 text-left transition hover:-translate-y-0.5 hover:border-primary hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{CHAPTER_TITLES[chapterNum]}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {complete ? "✓ 已完成" : locked ? "🔒 需要先註冊" : `${done}/${def.items.length}`}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{CHAPTER_SUBTITLES[chapterNum]}</p>
    </button>
  );
}

function TourFullcard({ show, wide, children }: { show: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            role="dialog"
            aria-modal
            className={`flex ${wide ? "max-w-md" : "max-w-sm"} flex-col items-center gap-3 rounded-lg border border-border bg-surface p-6 text-center shadow-lg`}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function OnboardingChecklistWidget({
  checklist,
  collapsed,
  onToggleCollapsed,
  onShowChapterSelect,
  onDismiss,
}: {
  checklist: Partial<Record<ChecklistKey, boolean>>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onShowChapterSelect: () => void;
  onDismiss: () => void;
}) {
  const totalDone = Object.values(checklist).filter(Boolean).length;
  const totalAll = CHECKLIST_DEFS[1].items.length + CHECKLIST_DEFS[2].items.length + CHECKLIST_DEFS[3].items.length;

  return (
    <div
      id="onboarding-checklist-widget"
      className="fixed bottom-4 left-4 z-40 flex max-h-[calc(100vh-2rem)] w-72 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 bg-muted px-3 py-2">
        <span className="truncate text-sm font-semibold">
          🧭 新手任務清單 ({totalDone}/{totalAll})
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "展開任務清單" : "收合任務清單"}
            className="shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-xs"
          >
            {collapsed ? "🧭" : "—"}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="不用再提醒,我自己探索就好"
            title="不用再提醒,我自己探索就好"
            className="shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-xs"
          >
            ✕
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="flex flex-col gap-3 overflow-y-auto p-3">
          <button
            type="button"
            onClick={onShowChapterSelect}
            className="w-fit text-xs font-semibold text-badge-info-fg underline decoration-badge-info-fg/50"
          >
            🗺 查看章節選單
          </button>
          {([1, 2, 3] as const).map((chapterNum) => {
            const def = CHECKLIST_DEFS[chapterNum];
            const done = def.items.filter((i) => checklist[i.key]).length;
            const pct = Math.round((done / def.items.length) * 100);
            return (
              <div key={chapterNum} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                  <span>{def.title}</span>
                  <span>
                    {done}/{def.items.length}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                </div>
                {def.items.map((item) => {
                  const isDone = Boolean(checklist[item.key]);
                  return (
                    <div key={item.key} className="flex items-center gap-2 text-xs">
                      <span
                        className={
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] " +
                          (isDone ? "border-primary bg-primary text-primary-foreground" : "border-border")
                        }
                      >
                        {isDone ? "✓" : ""}
                      </span>
                      <span className={isDone ? "text-muted-foreground line-through" : ""}>{item.label}</span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
