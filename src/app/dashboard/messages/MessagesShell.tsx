"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

/**
 * 左側對話清單 + 右側訊息串的雙欄外殼。兩欄都掛在同一個 /dashboard/messages
 * layout 底下,切換對話只是換 layout 的 children,不是整頁導向——跟現行
 * 通訊軟體「點對話,右邊內容換掉,左邊清單不動」的體驗一致。
 *
 * 手機寬度要收成單欄,靠的是「目前有沒有選到對話」這個路由狀態(而不是
 * window 寬度),所以不需要 resize listener:用 useSelectedLayoutSegment()
 * 讀這個 layout 底下目前走到哪個子路由段(有選對話就是 [userId] 那段的值,
 * 沒選到就是 null),配上 Tailwind 的 md: 斷點,窄螢幕時兩欄二選一顯示,
 * 到了桌面寬度兩欄一律都顯示。用這個 hook 而不是自己解析 pathname 字串,
 * 是因為它本來就是 Next.js 設計來回答「這個 layout 現在有沒有被選到的
 * 子路由」這個問題,不用自己硬寫死 "/dashboard/messages" 這段路徑。
 */
export function MessagesShell({
  sidebar,
  children,
}: {
  sidebar: ReactNode;
  children: ReactNode;
}) {
  const activeSegment = useSelectedLayoutSegment();
  const hasActiveThread = activeSegment !== null;

  return (
    <div className="flex h-[75vh] min-h-[30rem] gap-4">
      <aside
        className={
          "h-full w-full shrink-0 overflow-hidden md:w-80 " +
          (hasActiveThread ? "hidden md:block" : "block")
        }
      >
        {sidebar}
      </aside>
      <div
        className={
          "h-full min-w-0 flex-1 overflow-hidden " +
          (hasActiveThread ? "block" : "hidden md:block")
        }
      >
        {children}
      </div>
    </div>
  );
}
