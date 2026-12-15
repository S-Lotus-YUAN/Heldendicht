"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";

const SEEN_STORAGE_KEY = "heldendicht-onboarding-tour-seen";
const FORCE_QUERY_PARAM = "tour";

type TourStep = {
  selector: string;
  title: string;
  description: string;
};

const STEPS: TourStep[] = [
  {
    selector: '[data-tour="explore-worlds"]',
    title: "先逛逛別人的世界觀",
    description: "每個世界觀都是獨立的企劃,點這裡可以瀏覽所有公開的世界觀,看看別人怎麼玩。",
  },
  {
    selector: '[data-tour="theme-switcher"]',
    title: "換一套排版風格",
    description:
      "整個網站有七種不同的美術方向(手稿、田野筆記、東方玄幻……),選你喜歡的風格,隨時可以換。",
  },
];

const SPOTLIGHT_PADDING = 8;
const TOOLTIP_WIDTH = 288;
const TOOLTIP_GAP = 12;
const VIEWPORT_MARGIN = 16;

/**
 * 首頁新手導覽——聚光燈式(背景暗化+目標元素挖一個洞)依序介紹「探索
 * 世界觀連結」「主題切換器」這兩個全站都看得到的入口。只掛在首頁(見
 * (site)/page.tsx),因為「探索公開世界觀」連結只在首頁出現;主題切換器
 * 雖然是全站固定顯示的元件(ArtThemeSwitcher,掛在 RootLayout),但首頁
 * 一樣看得到,兩個目標都在同一頁才能一次導覽完。
 *
 * localStorage 記錄「看過了」,下次造訪不會自動再跳出來;頁尾的「重新看
 * 新手導覽」連結(SiteFooter.tsx)用 `/?tour=1` 強制重新觸發一次。這裡
 * 故意只在「掛載當下」讀一次網址上的 query param(不是用 next/navigation
 * 的 useSearchParams() 追蹤後續變化)——實測發現同一頁只改 query string
 * 的 client-side 轉場,useSearchParams() 回傳的新值不會確實地讓這個元件
 * 重新顯示導覽(Next.js App Router 對「同頁只改 query」這種轉場的處理
 * 細節跟預期不一致),所以 SiteFooter.tsx 的重新導覽連結改成普通
 * `<a>` 標籤,強制瀏覽器整頁重新載入,保證每次都是乾淨的掛載,行為可預期。
 */
export function OnboardingTour() {
  const shouldReduceMotion = useReducedMotion();

  const [stepIndex, setStepIndex] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const forced = new URLSearchParams(window.location.search).get(FORCE_QUERY_PARAM) === "1";
    if (forced) return 0;
    try {
      return localStorage.getItem(SEEN_STORAGE_KEY) === "1" ? null : 0;
    } catch {
      return 0;
    }
  });
  const [rect, setRect] = useState<DOMRect | null>(null);

  // 網址上的 `?tour=1` 只是用來觸發一次性的動作,不是這個頁面真正的狀態,
  // 跟 NodeTabs.tsx 一樣用 history.replaceState 清掉,不留在網址上。
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(FORCE_QUERY_PARAM)) return;
    url.searchParams.delete(FORCE_QUERY_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);

  useEffect(() => {
    if (stepIndex === null) return;

    function updateRect() {
      if (stepIndex === null) return;
      const el = document.querySelector(STEPS[stepIndex].selector);
      setRect(el?.getBoundingClientRect() ?? null);
    }

    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [stepIndex]);

  useEffect(() => {
    if (stepIndex === null) return;
    function handleKeydown(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [stepIndex]);

  function finish() {
    setStepIndex(null);
    setRect(null);
    try {
      localStorage.setItem(SEEN_STORAGE_KEY, "1");
    } catch {
      // 存不進去就算了,下次造訪頂多再看到一次導覽,不影響功能。
    }
  }

  function next() {
    if (stepIndex === null) return;
    if (stepIndex + 1 >= STEPS.length) {
      finish();
      return;
    }
    setStepIndex(stepIndex + 1);
  }

  const active = stepIndex !== null && rect !== null;
  const transition = shouldReduceMotion
    ? { duration: 0 }
    : { type: "spring" as const, stiffness: 300, damping: 30 };

  // 工具提示卡預設貼在目標元素正下方、靠左對齊;下面空間不夠就翻到上面。
  // 卡片高度會隨文字內容變動,翻到上面時用 `bottom` 定位(量到視窗底部的
  // 距離)而不是 `top` 減掉一個猜測的高度,才不會因為算錯高度而讓卡片
  // 蓋住目標元素。
  let showAbove = false;
  let tooltipLeft = 0;
  let tooltipPosition: { top: number } | { bottom: number } = { top: 0 };
  if (active && rect) {
    const spaceBelow = window.innerHeight - rect.bottom;
    showAbove = spaceBelow < 160 && rect.top > 160;
    tooltipLeft = Math.min(
      Math.max(rect.left, VIEWPORT_MARGIN),
      window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN,
    );
    tooltipPosition = showAbove
      ? { bottom: window.innerHeight - rect.top + TOOLTIP_GAP }
      : { top: rect.bottom + TOOLTIP_GAP };
  }

  // AnimatePresence 本身要一直掛著不能被整個 unmount(例如直接 `return
  // null`)——那樣會讓 React 瞬間把 DOM 拔掉,exit 動畫完全沒機會播放。
  // 要讓「跳過導覽/完成」那一刻的淡出動畫生效,得讓 AnimatePresence
  // 持續存在,只切換它底下子元素有沒有渲染。
  return (
    <AnimatePresence>
      {active && rect && (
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
      {active && stepIndex !== null && (
        <motion.div
          key={`onboarding-tour-tooltip-${stepIndex}`}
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
          <p className="text-xs text-muted-foreground">
            {stepIndex + 1} / {STEPS.length}
          </p>
          <p className="mt-1 font-semibold">{STEPS[stepIndex].title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{STEPS[stepIndex].description}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={finish}
              className="text-sm text-muted-foreground underline"
            >
              跳過導覽
            </button>
            <button
              type="button"
              onClick={next}
              className="btn-ink rounded-lg bg-primary px-3 py-1 text-sm text-primary-foreground hover:bg-primary-hover"
            >
              {stepIndex + 1 >= STEPS.length ? "完成" : "下一步"}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
