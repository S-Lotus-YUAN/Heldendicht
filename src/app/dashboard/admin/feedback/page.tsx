import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { setFeedbackStatus } from "@/lib/actions/feedback";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { FEEDBACK_CATEGORY_LABEL, FEEDBACK_STATUS_LABEL } from "@/lib/feedbackLabels";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";

export const metadata: Metadata = { title: "意見反映" };

const STATUS_FILTERS = ["open", "resolved", "all"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const PAGE_SIZE = 50;

/** 使用者從 /feedback 送來的意見。讀寫都走站務自己的 RLS 身分。 */
export default async function AdminFeedbackPage({
  searchParams,
}: PageProps<"/dashboard/admin/feedback">) {
  const sp = await searchParams;
  const statusFilter: StatusFilter =
    STATUS_FILTERS.find((status) => status === sp.status) ?? "open";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const currentUser = await requireUser();
  const supabase = await createClient();

  const { data: isSiteAdmin } = await supabase.rpc("is_site_admin");
  if (!isSiteAdmin) {
    return (
      <div>
        <BackLink />
        <h1 className="mt-2 text-2xl font-semibold">意見反映</h1>
        <p className="mt-2 text-sm text-muted-foreground">只有站務管理員能使用這個功能。</p>
      </div>
    );
  }

  const offset = (page - 1) * PAGE_SIZE;
  // 多撈一則,用來判斷還有沒有下一頁。
  let query = supabase
    .from("site_feedback")
    .select(
      "id, user_id, category, content, page_url, status, resolved_at, created_at, sender:profiles!site_feedback_user_id_fkey(display_name, username), resolver:profiles!site_feedback_resolved_by_fkey(display_name, username)",
    )
    .order("created_at", { ascending: false })
    .range(offset, offset + PAGE_SIZE);
  if (statusFilter !== "all") query = query.eq("status", statusFilter);
  const { data, error } = await query;
  const items = (data ?? []).slice(0, PAGE_SIZE);
  const hasNext = (data ?? []).length > PAGE_SIZE;

  const hrefFor = (status: StatusFilter, p = 1) => {
    const params = new URLSearchParams();
    if (status !== "open") params.set("status", status);
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return `/dashboard/admin/feedback${qs ? `?${qs}` : ""}`;
  };

  return (
    <div>
      <BackLink />
      <h1 className="mt-2 text-2xl font-semibold">意見反映</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        使用者從頁尾「意見反映」送來的內容。要回覆時,用站內訊息聯絡對方。
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {STATUS_FILTERS.map((status) => (
          <Link
            key={status}
            href={hrefFor(status)}
            aria-current={statusFilter === status ? "page" : undefined}
            className={
              "rounded-full px-3 py-1 text-xs " +
              (statusFilter === status
                ? "bg-primary text-primary-foreground"
                : "bg-badge-neutral-bg text-badge-neutral-fg hover:opacity-80")
            }
          >
            {status === "all" ? "全部" : FEEDBACK_STATUS_LABEL[status]}
          </Link>
        ))}
      </div>

      {error && <p className="mt-6 text-sm text-danger">讀取失敗,請稍後再試。</p>}
      <ul className="mt-6 flex flex-col gap-3">
        {items.map((item) => {
          const sender = unwrapRelation(item.sender);
          const resolver = unwrapRelation(item.resolver);
          const nextStatus = item.status === "open" ? "resolved" : "open";
          return (
            <li key={item.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-badge-info-bg px-2 py-0.5 text-badge-info-fg">
                  {FEEDBACK_CATEGORY_LABEL[item.category]}
                </span>
                <span
                  className={
                    item.status === "open"
                      ? "rounded-full bg-badge-pending-bg px-2 py-0.5 text-badge-pending-fg"
                      : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-badge-neutral-fg"
                  }
                >
                  {FEEDBACK_STATUS_LABEL[item.status]}
                </span>
              </div>

              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.content}</p>
              {/* 使用者自己填的網址只顯示文字,不做成連結,避免站務誤點惡意網址。 */}
              {item.page_url && (
                <p className="mt-2 break-all text-xs text-muted-foreground">
                  相關頁面: {item.page_url}
                </p>
              )}

              <p className="mt-2 text-xs text-muted-foreground">
                {sender?.display_name || sender?.username || "未命名使用者"} 於{" "}
                {formatTaipeiDateTime(item.created_at)} 送出
                {item.resolved_at &&
                  `,${resolver?.display_name || resolver?.username || "站務"} 於 ${formatTaipeiDateTime(item.resolved_at)} 標記已處理`}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <form action={setFeedbackStatus.bind(null, item.id, nextStatus)}>
                  <button
                    className={
                      "min-h-11 rounded-lg px-3 py-1.5 text-sm transition sm:min-h-0 " +
                      (item.status === "open"
                        ? "bg-success text-success-foreground hover:bg-success-hover"
                        : "border border-border bg-surface hover:bg-muted")
                    }
                  >
                    {item.status === "open" ? "標記已處理" : "改回待處理"}
                  </button>
                </form>
                {item.user_id !== currentUser.id && (
                  <Link
                    href={`/dashboard/messages/${item.user_id}`}
                    className="flex min-h-11 items-center rounded-lg border border-border bg-surface px-3 py-1.5 text-sm transition hover:bg-muted sm:min-h-0"
                  >
                    用站內訊息回覆
                  </Link>
                )}
              </div>
            </li>
          );
        })}
        {!error && items.length === 0 && (
          <li className="text-sm text-muted-foreground">
            {statusFilter === "all"
              ? "目前沒有任何意見。"
              : `目前沒有${FEEDBACK_STATUS_LABEL[statusFilter]}的意見。`}
          </li>
        )}
      </ul>

      {(page > 1 || hasNext) && (
        <nav aria-label="分頁" className="mt-6 flex gap-4 text-sm">
          {page > 1 && (
            <Link href={hrefFor(statusFilter, page - 1)} className="underline">
              ← 較新
            </Link>
          )}
          {hasNext && (
            <Link href={hrefFor(statusFilter, page + 1)} className="underline">
              較舊 →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/dashboard/admin" className="text-sm text-muted-foreground hover:underline">
      ← 回站務首頁
    </Link>
  );
}
