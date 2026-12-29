"use client";

import { useRef, useState, type ReactNode } from "react";

export type ShowcaseSlide = { id: string; label: string; content: ReactNode };

/**
 * 展示輪播:中間一張放大的主卡,前後兩張縮小、
 * 變淡的卡片從兩側探出來,左右箭頭或下方圓點切換(點兩側的卡片也可以)。
 * 只負責位置與切換,卡片內容由伺服器端組好後從 slides 傳進來。
 *
 * 非目前這張的卡片加上 inert,鍵盤與螢幕閱讀器不會跑進被藏起來的卡片裡;
 * 使用者設定「減少動態效果」時不做位移動畫。
 */
export function FeatureShowcase({
  slides,
  label = "推薦與分享",
  wide = false,
}: {
  slides: ShowcaseSlide[];
  label?: string;
  /**
   * 以橫幅圖片為主的卡片用固定比例:主卡在手機 3:2、平板 2:1、電腦約 2.9:1,
   * 同一張橫幅在各裝置看到的範圍才不會差太多。預設是固定高度,給文字較多的卡片。
   */
  wide?: boolean;
}) {
  const [active, setActive] = useState(0);
  const count = slides.length;
  const go = (index: number) => setActive(Math.min(count - 1, Math.max(0, index)));
  // 手機沒有滑鼠:左右滑動超過 40px 就換一張(垂直捲動不受影響,見 touch-pan-y)
  const touchStartX = useRef<number | null>(null);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      className="relative mt-6 w-full select-none"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(active - 1);
        if (e.key === "ArrowRight") go(active + 1);
      }}
    >
      <div
        className={`relative touch-pan-y overflow-hidden ${
          wide ? "aspect-[5/3] sm:aspect-[8/3] lg:aspect-[80/21]" : "h-96 sm:h-80"
        }`}
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartX.current;
          touchStartX.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (start === null || end === undefined) return;
          if (end - start > 40) go(active - 1);
          else if (start - end > 40) go(active + 1);
        }}
      >
        {slides.map((slide, i) => {
          const offset = i - active;
          const visible = Math.abs(offset) <= 1;
          return (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}:${slide.label}`}
              inert={offset !== 0}
              onClick={offset !== 0 && visible ? () => go(i) : undefined}
              className={`absolute inset-y-0 ${wide ? "left-[5%] w-[90%]" : "left-[10%] w-4/5"} transition-all sm:left-[12.5%] sm:w-3/4 duration-500 ease-out motion-reduce:transition-none ${
                offset !== 0 && visible ? "cursor-pointer" : ""
              }`}
              style={{
                transform: `translateX(${offset * 68}%) scale(${offset === 0 ? 1 : 0.86})`,
                opacity: offset === 0 ? 1 : visible ? 0.5 : 0,
                zIndex: 10 - Math.abs(offset),
                pointerEvents: visible ? "auto" : "none",
              }}
            >
              <div className="h-full overflow-hidden rounded-2xl border border-border bg-surface shadow-lg">
                {slide.content}
              </div>
            </div>
          );
        })}
      {count > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(active - 1)}
            disabled={active === 0}
            aria-label="上一張"
            className="absolute left-0 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center sm:flex justify-center rounded-full border border-border bg-surface text-lg shadow transition hover:bg-muted disabled:opacity-30"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(active + 1)}
            disabled={active === count - 1}
            aria-label="下一張"
            className="absolute right-0 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center sm:flex justify-center rounded-full border border-border bg-surface text-lg shadow transition hover:bg-muted disabled:opacity-30"
          >
            ›
          </button>
        </>
      )}
      </div>

      {count > 1 && (
        <>
          <div className="mt-4 flex justify-center gap-2">
            {slides.map((slide, i) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => go(i)}
                aria-label={`第 ${i + 1} 張:${slide.label}`}
                aria-current={i === active}
                className={`h-2 rounded-full transition-all ${
                  i === active ? "w-6 bg-primary" : "w-2 bg-muted-foreground/40"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
