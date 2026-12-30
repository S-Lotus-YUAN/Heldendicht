import Link from "next/link";

/**
 * 全站固定頁尾——版權+聯絡方式,掛在 Root Layout 裡,所有頁面(對外
 * 頁面跟後台)都會看到,不用在每個 layout 各自重複一份。
 *
 * 測試版聲明/備份提醒已經搬到首頁的 Hero 區塊(site_settings.
 * disclaimer_content,站務可自行編輯),這裡不重複講一次同樣的內容——
 * 首頁是訪客第一個會看到的頁面,頁尾這段只保留「找得到人」需要的聯絡
 * 方式就好。
 */
export function SiteFooter() {
  return (
    <footer className="border-t border-border px-6 pt-4 pb-16 text-center text-xs text-muted-foreground sm:pb-4">
      <p>
        © 2026 Heldendicht。若發現違規條目或系統錯誤,請到{" "}
        <Link href="/feedback" className="underline underline-offset-2 hover:text-foreground">
          意見反映
        </Link>
        {" "}告訴我們,或洽{" "}
        <a
          href="mailto:heldendicht.cit@gmail.com"
          className="underline underline-offset-2 hover:text-foreground"
        >
          站務人員信箱
        </a>
        {" "}或聯繫{" "}
        <Link href="/staff" className="underline underline-offset-2 hover:text-foreground">
          站務人員
        </Link>
        。
      </p>
      <p className="mt-1">
        {/* 故意用一般 <a> 而不是 next/link 的 Link——同一頁只改 query
            string 的 client-side 轉場沒辦法讓 OnboardingTour 可靠地重新
            顯示(見 OnboardingTour.tsx 的說明),用 <a> 強制整頁重新載入,
            保證每次點擊都是乾淨的掛載。 */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 刻意要整頁重新載入,見上面的註解 */}
        <a href="/?tour=1" className="underline underline-offset-2 hover:text-foreground">
          重新看新手導覽
        </a>
        <span aria-hidden="true"> ‧ </span>
        <Link href="/credits" className="underline underline-offset-2 hover:text-foreground">
          感謝名單
        </Link>
      </p>
    </footer>
  );
}
