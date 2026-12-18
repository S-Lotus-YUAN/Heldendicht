"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { suffix: "", label: "基本資料" },
  { suffix: "/security", label: "帳號安全" },
  { suffix: "/worlds", label: "世界觀" },
  { suffix: "/personas", label: "角色身分" },
  { suffix: "/posts", label: "我的動態" },
] as const;

const BASE_PATH = "/dashboard/profile";

/**
 * 個人頁面的分頁導覽,跟 WorldMainTabs 同一種作法——每個分頁是獨立路由,
 * 不是同一頁用 client state 切換,這裡只負責畫出分頁列+依網址判斷哪個
 * 分頁該亮起來。
 */
export function ProfileTabs() {
  const pathname = usePathname();

  return (
    <div
      role="tablist"
      className="flex gap-1 overflow-x-auto no-scrollbar border-b border-border"
    >
      {TABS.map((tab) => {
        const href = `${BASE_PATH}${tab.suffix}`;
        const isActive =
          tab.suffix === ""
            ? pathname === BASE_PATH
            : pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <Link
            key={tab.suffix}
            href={href}
            role="tab"
            aria-selected={isActive}
            className={
              "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 px-4 text-sm font-medium transition " +
              (isActive
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground")
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
