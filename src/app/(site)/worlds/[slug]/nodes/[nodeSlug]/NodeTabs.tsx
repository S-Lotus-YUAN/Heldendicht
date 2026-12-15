"use client";

import { useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";

export type NodeTab = {
  key: string;
  label: string;
  content: ReactNode;
};

/**
 * 節點主內容區的分頁切換——最多 4 個分頁。樣式只綁
 * border-primary/text-primary/text-muted-foreground 這些 CSS 變數 token,
 * 自然跟著 <html data-art-theme> 換色,不用像 NodeHero/CharacterTimelineDisplay
 * 那樣手刻各主題版型。
 *
 * 預設只是本地 state,不同步 URL——節點詳細頁目前還是這樣用。`syncParam`
 * 是選用的:傳了的話(目前只有世界觀首頁的分頁用到),切換分頁會同步寫入
 * 這個名字的 query string(例如 ?tab=rules),分享連結/重新整理都能回到
 * 同一個分頁。這裡故意用 history.replaceState 直接改網址,不用
 * router.replace——世界觀首頁是讀 cookie 的動態頁,router.replace 會讓
 * App Router 整頁重新打一次 RSC(重跑全部 Supabase 查詢),單純切換已經
 * 在本地的分頁內容卻要等一次伺服器來回,切分頁感覺變很慢。
 */
export function NodeTabs({ tabs, syncParam }: { tabs: NodeTab[]; syncParam?: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const urlKey = syncParam ? searchParams.get(syncParam) : null;
  const initialKey =
    (urlKey && tabs.some((t) => t.key === urlKey) ? urlKey : undefined) ?? tabs[0]?.key;
  const [activeKey, setActiveKey] = useState(initialKey);

  if (tabs.length === 0) return null;

  const activeTab = tabs.find((tab) => tab.key === activeKey) ?? tabs[0];

  function selectTab(key: string) {
    setActiveKey(key);
    if (syncParam) {
      const params = new URLSearchParams(searchParams.toString());
      params.set(syncParam, key);
      window.history.replaceState(null, "", `${pathname}?${params.toString()}`);
    }
  }

  return (
    <div>
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={tab.key === activeTab.key}
            onClick={() => selectTab(tab.key)}
            className={
              "shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition " +
              (tab.key === activeTab.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground")
            }
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-4">
        {activeTab.content}
      </div>
    </div>
  );
}
