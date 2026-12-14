"use client";

import Link from "next/link";
import * as motion from "motion/react-client";
import { useReducedMotion } from "motion/react";
import { formatRelativeTime } from "@/lib/formatRelativeTime";
import { NODE_TYPE_LABEL } from "@/lib/nodeTypeLabels";
import type { NodeType } from "@/lib/supabase/database.types";

export type RecentActivityItem = {
  id: string;
  title: string;
  nodeSlug: string;
  nodeType: NodeType;
  worldName: string;
  worldSlug: string;
  updaterLabel: string;
  updatedAt: string;
};

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};

const rowVariants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0 },
};

/**
 * 首頁「全站最新動態」——改成日誌(log)排版:時間/分類/標題/世界觀
 * 橫向一列,取代原本卡片+分隔線清單的外觀(那種「圓角卡片包一串分隔線
 * 項目」的樣子哪個網站都長一樣,跟首頁其他地方的罐頭排版是同一個問題)。
 *
 * 進場用 Motion 的 staggerChildren,讓每一列依序浮現而不是整塊蹦出來;
 * 筆數本來就會隨資料變動,比起手動排一串固定的 CSS animation-delay
 * class(預覽原型那樣),用 Motion 的 stagger 對任意長度的清單都通用。
 * `useReducedMotion` 偵測到使用者關閉動態效果時,initial 直接設
 * false,元件從一開始就以「show」那組最終狀態渲染,不會有初始
 * opacity:0 又沒有動畫把它補回來的殘影。
 */
export function RecentActivityList({ items }: { items: RecentActivityItem[] }) {
  const shouldReduceMotion = useReducedMotion();

  if (items.length === 0) {
    return <p className="mt-4 text-sm text-muted-foreground">目前還沒有任何動態。</p>;
  }

  return (
    <motion.ul
      className="mt-4 flex flex-col divide-y divide-border border-t border-border"
      initial={shouldReduceMotion ? false : "hidden"}
      animate="show"
      variants={listVariants}
    >
      {items.map((item, index) => (
        <motion.li
          key={item.id}
          variants={rowVariants}
          className="relative"
          data-node-type={item.nodeType}
        >
          {index === 0 && (
            <span
              aria-hidden
              className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary"
            />
          )}
          <Link
            href={`/worlds/${item.worldSlug}/nodes/${item.nodeSlug}`}
            className="flex flex-wrap items-baseline gap-2 rounded-md px-3 py-3 transition hover:bg-muted"
          >
            <span className="w-16 shrink-0 text-xs tabular-nums text-muted-foreground">
              {formatRelativeTime(item.updatedAt)}
            </span>
            <span className="badge-neutral-like rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg">
              {NODE_TYPE_LABEL[item.nodeType]}
            </span>
            <span className="font-medium">{item.title}</span>
            <span className="text-sm text-muted-foreground">・{item.worldName}</span>
            <span className="ml-auto text-xs text-muted-foreground">
              {item.updaterLabel} 更新
            </span>
          </Link>
        </motion.li>
      ))}
    </motion.ul>
  );
}
