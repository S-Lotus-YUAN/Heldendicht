"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/actions/notifications";
import { ART_THEME_ATTR, type ArtTheme } from "@/lib/artTheme";
import type { NotificationType } from "@/lib/supabase/database.types";
import { formatTaipei } from "@/lib/taipeiTime";

export type NotificationItem = {
  id: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
  actorLabel: string;
  actorUsername: string | null;
  nodeTitle: string | null;
  worldSlug: string | null;
  worldName: string | null;
  nodeSlug: string | null;
};

function describe(n: NotificationItem): { text: string; href: string | null } {
  switch (n.type) {
    case "new_follower":
      return {
        text: `${n.actorLabel} 開始追蹤你`,
        href: n.actorUsername ? `/u/${n.actorUsername}` : null,
      };
    case "followed_node":
      return {
        text: `你追蹤的 ${n.actorLabel} 建立了新條目「${n.nodeTitle ?? ""}」`,
        href: n.worldSlug && n.nodeSlug ? `/worlds/${n.worldSlug}/nodes/${n.nodeSlug}` : null,
      };
    case "followed_world_join":
      return {
        text: `你追蹤的 ${n.actorLabel} 加入了世界觀「${n.worldName ?? "?"}」`,
        href: n.worldSlug
          ? `/worlds/${n.worldSlug}`
          : n.actorUsername
            ? `/u/${n.actorUsername}`
            : null,
      };
    case "post_like":
      return { text: `${n.actorLabel} 幫你的動態按讚`, href: "/dashboard/profile/posts" };
    case "post_comment":
      return { text: `${n.actorLabel} 在你的動態留言`, href: "/dashboard/profile/posts" };
    case "stage_request":
      return {
        text: `${n.actorLabel} 想把你在「${n.nodeTitle ?? "條目"}」寫的內容排進劇情階段,等你決定`,
        href: !n.worldSlug
          ? null
          : n.nodeSlug
            ? `/dashboard/worlds/${n.worldSlug}/nodes/${n.nodeSlug}`
            : `/dashboard/worlds/${n.worldSlug}/stages`,
      };
    case "node_assign_request":
    case "node_assigned":
    case "node_assign_declined": {
      const title = n.nodeTitle ?? "條目";
      return {
        text:
          n.type === "node_assign_request"
            ? `${n.actorLabel} 申請填寫「${title}」,等你決定`
            : n.type === "node_assigned"
              ? `${n.actorLabel} 讓你填寫「${title}」`
              : `你對「${title}」的填寫申請沒有通過`,
        href:
          n.worldSlug && n.nodeSlug
            ? `/dashboard/worlds/${n.worldSlug}/nodes/${n.nodeSlug}`
            : null,
      };
    }
    case "stage_unlocked":
      return {
        text: `世界觀「${n.worldName ?? "?"}」開放了新的劇情內容`,
        href: n.worldSlug ? `/dashboard/worlds/${n.worldSlug}` : null,
      };
  }
}

export type ReviewWorldSummary = {
  worldSlug: string;
  worldName: string;
  pendingNodesCount: number;
  stubNodesCount: number;
  openReportsCount: number;
};

export function NotificationBell({
  notifications,
  unreadCount,
  reviewSummaries,
  openFeedbackCount,
}: {
  notifications: NotificationItem[];
  unreadCount: number;
  reviewSummaries: ReviewWorldSummary[];
  /** 還沒處理的意見反映,只有站務會大於 0。 */
  openFeedbackCount: number;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const reviewCount = reviewSummaries.reduce(
    (sum, w) => sum + w.pendingNodesCount + w.openReportsCount,
    0,
  );
  const badgeCount = unreadCount + reviewCount + openFeedbackCount;
  const isEmpty =
    reviewSummaries.length === 0 && notifications.length === 0 && openFeedbackCount === 0;
  const close = () => setOpen(false);

  // 下拉選單依主題切換版型——跟 Hero/Bell 外觀那套「六份都渲染,CSS 決定
  // 哪份可見」慣例不同:這裡面的連結/表單是真的互動元素,六份都渲染會讓
  // 同樣的「N 個節點待審核」連結在 DOM 裡重複 6 次(畫面上只看到一份)。
  // 這個元件本來就是 Client Component,改成只讀目前的 data-art-theme
  // 渲染「一份」,用 MutationObserver 監聽屬性變化,讓 ArtThemeSwitcher
  // 即時切換主題時這裡也跟著換,不用整頁重新整理。
  const [theme, setTheme] = useState<ArtTheme>(() => {
    if (typeof document === "undefined") return "script";
    return (document.documentElement.getAttribute(ART_THEME_ATTR) as ArtTheme) || "script";
  });

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  useEffect(() => {
    const el = document.documentElement;
    const observer = new MutationObserver(() => {
      setTheme((el.getAttribute(ART_THEME_ATTR) as ArtTheme) || "script");
    });
    observer.observe(el, { attributes: true, attributeFilter: [ART_THEME_ATTR] });
    return () => observer.disconnect();
  }, []);

  function onNotifClick(n: NotificationItem) {
    if (!n.isRead) void markNotificationRead(n.id);
    close();
  }

  // 不屬於任何世界觀,七種主題的清單都以世界觀分組,所以獨立放在清單上面。
  const feedbackLink = openFeedbackCount > 0 && (
    <Link
      href="/dashboard/admin/feedback"
      onClick={close}
      className="mt-2 block border-b border-border px-1 pb-2 text-sm hover:underline"
    >
      站務:{openFeedbackCount} 則意見反映待處理
    </Link>
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-tour="notifications"
        className="relative rounded-lg px-2 py-1.5 text-sm hover:bg-surface"
        aria-label="通知"
      >
        通知
        {badgeCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-badge-danger-bg px-1 text-[10px] font-medium text-badge-danger-fg">
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* ---------- 劇本手稿:場記表(預設) ---------- */}
          {theme === "script" && (
          <div className="bell-variant bell-script absolute right-0 z-20 mt-2 w-96 border border-border bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase tracking-wide">場記表</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="mt-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-2 max-h-96 overflow-y-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground">
                      <th className="border-b border-border pb-2 pr-2 font-normal">類別</th>
                      <th className="border-b border-border pb-2 pr-2 font-normal">內容</th>
                      <th className="border-b border-border pb-2 pr-2 font-normal">世界觀</th>
                      <th className="border-b border-border pb-2 font-normal">狀態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reviewSummaries.flatMap((w) => [
                      w.pendingNodesCount > 0 && (
                        <tr key={`${w.worldSlug}-nodes`} className="cursor-pointer hover:bg-muted">
                          <td className="border-b border-border py-2 pr-2">審核</td>
                          <td className="border-b border-border py-2 pr-2">
                            <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close}>
                              {w.pendingNodesCount} 個條目待審核
                            </Link>
                          </td>
                          <td className="border-b border-border py-2 pr-2 font-bold whitespace-nowrap">{w.worldName}</td>
                          <td className="border-b border-border py-2 text-primary">OPEN</td>
                        </tr>
                      ),
                      w.stubNodesCount > 0 && (
                        <tr key={`${w.worldSlug}-stubs`} className="cursor-pointer hover:bg-muted">
                          <td className="border-b border-border py-2 pr-2">待撰寫</td>
                          <td className="border-b border-border py-2 pr-2">
                            <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close}>
                              {w.stubNodesCount} 個條目待補完
                            </Link>
                          </td>
                          <td className="border-b border-border py-2 pr-2 font-bold whitespace-nowrap">{w.worldName}</td>
                          <td className="border-b border-border py-2 text-primary">OPEN</td>
                        </tr>
                      ),
                      w.openReportsCount > 0 && (
                        <tr key={`${w.worldSlug}-reports`} className="cursor-pointer hover:bg-muted">
                          <td className="border-b border-border py-2 pr-2">審核</td>
                          <td className="border-b border-border py-2 pr-2">
                            <Link href={`/dashboard/worlds/${w.worldSlug}/reports`} onClick={close}>
                              {w.openReportsCount} 個檢舉未結案
                            </Link>
                          </td>
                          <td className="border-b border-border py-2 pr-2 font-bold whitespace-nowrap">{w.worldName}</td>
                          <td className="border-b border-border py-2 text-primary">OPEN</td>
                        </tr>
                      ),
                    ])}
                    {notifications.map((n) => {
                      const { text, href } = describe(n);
                      return (
                        <tr
                          key={n.id}
                          className={"cursor-pointer hover:bg-muted" + (n.isRead ? " text-muted-foreground" : "")}
                          onClick={() => onNotifClick(n)}
                        >
                          <td className="border-b border-border py-2 pr-2">追蹤</td>
                          <td className="border-b border-border py-2 pr-2">
                            {href ? <Link href={href}>{text}</Link> : text}
                          </td>
                          <td className="border-b border-border py-2 pr-2 font-bold whitespace-nowrap">
                            {n.worldName ?? "—"}
                          </td>
                          <td className="border-b border-border py-2">—</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          )}

          {/* ---------- 田野筆記:標本標籤 ---------- */}
          {theme === "field" && (
          <div className="bell-variant bell-field absolute right-0 z-20 mt-2 w-80 rounded border border-border bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="font-display text-lg">待複查</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="mt-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="bell-field-tag">
                    <div className="bell-field-tag-k">採集地</div>
                    <div className="bell-field-tag-v">{w.worldName}</div>
                    {w.pendingNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="mt-1 block text-sm hover:underline">
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="mt-1 block text-sm hover:underline">
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="mt-1 block text-sm hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"bell-field-tag" + (n.isRead ? " opacity-60" : "")}>
                      <div className="bell-field-tag-k">追蹤動態</div>
                      <div className="bell-field-tag-v">{text}</div>
                      {n.worldName && <div className="mt-1 text-xs text-muted-foreground">來源 · {n.worldName}</div>}
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* ---------- 東方玄幻:手札 ---------- */}
          {theme === "wuxia" && (
          <div className="bell-variant bell-wuxia absolute right-0 z-20 mt-2 w-80 rounded border border-border bg-surface p-2 shadow-lg">
            <div className="flex items-center justify-between px-1 py-1">
              <span className="font-display text-lg">手札</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="px-2 py-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-1 flex max-h-96 flex-col gap-2 overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="bell-wuxia-note">
                    <span className="bell-wuxia-seal-badge">{w.worldName}</span>
                    {w.pendingNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="block text-sm hover:underline">
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="block text-sm hover:underline">
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="block text-sm hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"bell-wuxia-note" + (n.isRead ? " opacity-60" : "")}>
                      {n.worldName && <span className="bell-wuxia-seal-badge">{n.worldName}</span>}
                      <div className="text-sm">{text}</div>
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* ---------- 羊皮紙卷軸:捲軸紀事 ---------- */}
          {theme === "scroll" && (
          <div className="bell-variant bell-scroll absolute right-0 z-20 mt-2 w-80 border border-border bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <span className="font-display text-base italic">捲軸紀事</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="mt-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-2 flex max-h-96 flex-col divide-y divide-border overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="flex flex-col gap-1 py-2 text-sm">
                    <span className="text-xs font-semibold text-muted-foreground">{w.worldName}</span>
                    {w.pendingNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="hover:underline">
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="hover:underline">
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"flex flex-col gap-0.5 py-2 text-sm" + (n.isRead ? " text-muted-foreground" : "")}>
                      <span>{text}</span>
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {/* 這是 client component,SSR 跟 hydrate 都會跑這段格式化——
                            不指定 timeZone 的話,伺服器(通常是 UTC)跟使用者瀏覽器
                            (例如 UTC+8)算出來的文字會不一樣,觸發 hydration mismatch。 */}
                        {formatTaipei(n.createdAt)}
                        {n.worldName && <span className="italic">· {n.worldName}</span>}
                      </span>
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* ---------- 製圖師手記:探勘日誌 ---------- */}
          {theme === "cartographer" && (
          <div className="bell-variant bell-cartographer absolute right-0 z-20 mt-2 w-80 rounded border-2 border-border bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm uppercase tracking-wide">探勘日誌</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="mt-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="bell-cartographer-entry">
                    <span className="bell-cartographer-entry-tag">待勘查</span>
                    <div className="mt-1 text-sm font-semibold">{w.worldName}</div>
                    {w.pendingNodesCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reviews`}
                        onClick={close}
                        className="mt-1 block text-sm hover:underline"
                      >
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reviews`}
                        onClick={close}
                        className="mt-1 block text-sm hover:underline"
                      >
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="mt-1 block text-sm hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"bell-cartographer-entry" + (n.isRead ? " opacity-60" : "")}>
                      <span className="bell-cartographer-entry-tag">動態</span>
                      <div className="mt-1 text-sm">{text}</div>
                      {n.worldName && <div className="mt-1 text-xs text-muted-foreground">{n.worldName}</div>}
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* ---------- 占星曆書:星象紀事 ---------- */}
          {theme === "almanac" && (
          <div className="bell-variant bell-almanac absolute right-0 z-20 mt-2 w-80 rounded border border-border bg-surface p-2 shadow-lg">
            <div className="flex items-center justify-between px-1 py-1">
              <span className="font-display text-lg italic">星象紀事</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="px-2 py-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-1 flex max-h-96 flex-col gap-2 overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="bell-almanac-note">
                    <span className="bell-almanac-badge">{w.worldName}</span>
                    {w.pendingNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="block text-sm hover:underline">
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="block text-sm hover:underline">
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="block text-sm hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"bell-almanac-note" + (n.isRead ? " opacity-60" : "")}>
                      {n.worldName && <span className="bell-almanac-badge">{n.worldName}</span>}
                      <div className="text-sm">{text}</div>
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}

          {/* ---------- 報紙手帳:號外快訊 ---------- */}
          {theme === "gazette" && (
          <div className="bell-variant bell-gazette absolute right-0 z-20 mt-2 w-80 border border-border bg-surface p-3 shadow-lg">
            <div className="flex items-center justify-between border-b-2 border-border pb-2">
              <span className="font-display text-lg font-bold tracking-wide">號外快訊</span>
              {unreadCount > 0 && (
                <form action={markAllNotificationsRead}>
                  <button type="submit" className="text-xs underline">
                    全部標記已讀
                  </button>
                </form>
              )}
            </div>
            {feedbackLink}
            {isEmpty ? (
              <p className="px-2 py-4 text-center text-sm text-muted-foreground">目前沒有通知。</p>
            ) : (
              <div className="mt-1 flex max-h-96 flex-col overflow-y-auto">
                {reviewSummaries.map((w) => (
                  <div key={w.worldSlug} className="bell-gazette-entry">
                    <span className="bell-gazette-kicker">{w.worldName}</span>
                    {w.pendingNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="mt-0.5 block text-sm hover:underline">
                        {w.pendingNodesCount} 個條目待審核
                      </Link>
                    )}
                    {w.stubNodesCount > 0 && (
                      <Link href={`/dashboard/worlds/${w.worldSlug}/reviews`} onClick={close} className="mt-0.5 block text-sm hover:underline">
                        {w.stubNodesCount} 個條目待補完
                      </Link>
                    )}
                    {w.openReportsCount > 0 && (
                      <Link
                        href={`/dashboard/worlds/${w.worldSlug}/reports`}
                        onClick={close}
                        className="mt-0.5 block text-sm hover:underline"
                      >
                        {w.openReportsCount} 個檢舉未結案
                      </Link>
                    )}
                  </div>
                ))}
                {notifications.map((n) => {
                  const { text, href } = describe(n);
                  const inner = (
                    <div className={"bell-gazette-entry" + (n.isRead ? " opacity-60" : "")}>
                      <span className="bell-gazette-kicker">{n.worldName ?? "動態"}</span>
                      <div className="mt-0.5 text-sm">{text}</div>
                    </div>
                  );
                  return href ? (
                    <Link key={n.id} href={href} onClick={() => onNotifClick(n)}>
                      {inner}
                    </Link>
                  ) : (
                    <div key={n.id} role="button" tabIndex={0} onClick={() => onNotifClick(n)}>
                      {inner}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}
        </>
      )}
    </div>
  );
}
