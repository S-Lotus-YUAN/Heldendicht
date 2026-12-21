/**
 * 換頁、等待伺服器查資料時顯示的骨架畫面,避免內容區整片空白。
 * 動畫只在使用者沒有要求「減少動態效果」時才播放。
 */
export default function Loading() {
  return (
    <div
      role="status"
      // 新手導覽靠這個標記判斷「頁面還在載入」,不要拿掉(見 OnboardingTour.tsx)
      data-route-loading
      aria-live="polite"
      className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6"
    >
      <span className="sr-only">載入中…</span>
      <div className="space-y-4 motion-safe:animate-pulse" aria-hidden="true">
        <div className="h-8 w-1/3 rounded-lg bg-muted" />
        <div className="h-4 w-2/3 rounded bg-muted" />
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <div className="h-32 rounded-lg bg-muted" />
          <div className="h-32 rounded-lg bg-muted" />
          <div className="h-32 rounded-lg bg-muted" />
          <div className="h-32 rounded-lg bg-muted" />
        </div>
      </div>
    </div>
  );
}
