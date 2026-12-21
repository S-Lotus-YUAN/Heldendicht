import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { resolveReport } from "@/lib/actions/reports";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { REPORT_REASON_CATEGORY_LABEL, REPORT_STATUS_LABEL as STATUS_LABEL } from "@/lib/reportLabels";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/worlds/[slug]/reports">): Promise<Metadata> {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: world } = await supabase
    .from("worlds")
    .select("name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) return {};
  return { title: `${world.name} ｜ 檢舉列表` };
}

type ReporterProfile = { display_name: string | null; username: string | null };

const STATUS_FILTERS = ["open", "resolved", "dismissed", "all"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

export default async function WorldReportsPage({
  params,
  searchParams,
}: PageProps<"/dashboard/worlds/[slug]/reports">) {
  const { slug } = await params;
  const sp = await searchParams;
  const statusFilter: StatusFilter =
    typeof sp.status === "string" && STATUS_FILTERS.includes(sp.status as StatusFilter)
      ? (sp.status as StatusFilter)
      : "open";
  await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  const [{ data: isStaff }, { data: isSiteAdmin }] = await Promise.all([
    supabase.rpc("is_world_staff", { p_world_id: world.id }),
    supabase.rpc("is_site_admin"),
  ]);

  if (!isStaff) {
    return (
      <div>
        <Link
          href={`/dashboard/worlds/${world.slug}`}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← 返回世界觀
        </Link>
        <p className="mt-4 text-sm text-muted-foreground">
          只有這個世界觀的主辦/編輯者能查看檢舉列表。
        </p>
      </div>
    );
  }

  // reports.target_id 是多型欄位(可能指向 nodes 或 relationships),沒有真正的外鍵。
  // 先撈檢舉本身(數量遠小於整個世界觀的條目數,避免 nodes 超過 PostgREST 1,000 列上限
  // 或 target_id in (...) 撐爆網址),再只拿檢舉指到的 target_id 反查這個世界觀底下的條目/關係線。
  let reportsQuery = supabase
    .from("reports")
    .select(
      "id, target_type, target_id, reason, reason_category, status, is_anonymous, created_at, reporter:profiles!reports_reporter_id_fkey(display_name, username)",
    )
    .order("created_at", { ascending: false });
  if (statusFilter !== "all") {
    reportsQuery = reportsQuery.eq("status", statusFilter);
  }
  const { data: candidateReports } = await reportsQuery;

  const reportedNodeIds = [
    ...new Set(
      (candidateReports ?? [])
        .filter((r) => r.target_type === "node")
        .map((r) => r.target_id),
    ),
  ];
  const reportedRelIds = [
    ...new Set(
      (candidateReports ?? [])
        .filter((r) => r.target_type === "relationship")
        .map((r) => r.target_id),
    ),
  ];

  const chunk = (ids: string[]) => {
    const out: string[][] = [];
    for (let i = 0; i < ids.length; i += 200) out.push(ids.slice(i, i + 200));
    return out;
  };

  const [nodeChunks, relChunks] = await Promise.all([
    Promise.all(
      chunk(reportedNodeIds).map((ids) =>
        supabase.from("nodes").select("id, title, slug").eq("world_id", world.id).in("id", ids),
      ),
    ),
    Promise.all(
      chunk(reportedRelIds).map((ids) =>
        supabase
          .from("relationships")
          .select(
            "id, node_a:nodes!relationships_node_a_id_fkey(title), node_b:nodes!relationships_node_b_id_fkey(title)",
          )
          .eq("world_id", world.id)
          .in("id", ids),
      ),
    ),
  ]);

  const nodeMap = new Map(
    nodeChunks.flatMap((c) => c.data ?? []).map((n) => [n.id, n]),
  );
  const relMap = new Map(
    relChunks.flatMap((c) => c.data ?? []).map((r) => {
      const a = unwrapRelation(r.node_a);
      const b = unwrapRelation(r.node_b);
      return [r.id, `${a?.title ?? "?"} ↔ ${b?.title ?? "?"}`] as const;
    }),
  );

  const reports = (candidateReports ?? []).filter((r) =>
    r.target_type === "node" ? nodeMap.has(r.target_id) : relMap.has(r.target_id),
  );

  return (
    <div>
      <Link
        href={`/dashboard/worlds/${world.slug}`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← 返回世界觀
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">檢舉列表</h1>

      <div className="mt-4 flex flex-wrap gap-2">
        {(["open", "resolved", "dismissed", "all"] as const).map((status) => (
          <Link
            key={status}
            href={status === "open" ? `/dashboard/worlds/${world.slug}/reports` : `/dashboard/worlds/${world.slug}/reports?status=${status}`}
            className={
              "rounded-full px-3 py-1 text-xs " +
              (statusFilter === status
                ? "bg-primary text-primary-foreground"
                : "bg-badge-neutral-bg text-badge-neutral-fg hover:opacity-80")
            }
          >
            {status === "all" ? "全部" : STATUS_LABEL[status]}
          </Link>
        ))}
      </div>

      <ul className="mt-6 flex flex-col gap-3">
        {reports.map((report) => {
          const reporter = (
            unwrapRelation(report.reporter)
          ) as ReporterProfile | null;
          const targetLabel =
            report.target_type === "node"
              ? (nodeMap.get(report.target_id)?.title ?? "(條目已刪除)")
              : (relMap.get(report.target_id) ?? "(關係線已刪除)");
          const targetHref =
            report.target_type === "node"
              ? nodeMap.get(report.target_id)
                ? `/dashboard/worlds/${world.slug}/nodes/${nodeMap.get(report.target_id)!.slug}`
                : null
              : relMap.get(report.target_id)
                ? `/dashboard/worlds/${world.slug}/relationships/${report.target_id}`
                : null;

          return (
            <li
              key={report.id}
              className="rounded-lg border border-border bg-surface p-4"
            >
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xs text-muted-foreground">
                  {report.target_type === "node" ? "條目" : "關係線"}
                </span>
                {targetHref ? (
                  <Link href={targetHref} className="font-medium hover:underline">
                    {targetLabel}
                  </Link>
                ) : (
                  <span className="font-medium text-muted-foreground">{targetLabel}</span>
                )}
                <span
                  className={
                    report.status === "open"
                      ? "rounded-full bg-badge-pending-bg px-2 py-0.5 text-xs text-badge-pending-fg"
                      : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg"
                  }
                >
                  {STATUS_LABEL[report.status]}
                </span>
                <span className="rounded-full bg-badge-info-bg px-2 py-0.5 text-xs text-badge-info-fg">
                  {REPORT_REASON_CATEGORY_LABEL[report.reason_category]}
                </span>
              </div>

              <p className="mt-2 whitespace-pre-wrap text-sm">{report.reason}</p>

              <p className="mt-2 text-xs text-muted-foreground">
                {/* 檢舉人勾選對主辦/編輯匿名時,這裡(世界觀自己的檢舉列表)不顯示真實身分;
                    站務(site_admin)一律看得到,即使是在這個頁面。 */}
                {report.is_anonymous && !isSiteAdmin
                  ? "匿名"
                  : reporter?.display_name || reporter?.username || "匿名"}{" "}
                於 {new Date(report.created_at).toLocaleString("zh-TW")} 檢舉
                {report.is_anonymous && isSiteAdmin && (
                  <span className="ml-1 text-badge-pending-fg">(對主辦匿名,僅站務看得到)</span>
                )}
              </p>

              {report.status === "open" && (
                <div className="mt-3 flex gap-2">
                  <form
                    action={resolveReport.bind(null, report.id, `/dashboard/worlds/${world.slug}/reports`, "resolved")}
                  >
                    <button className="rounded-lg bg-success min-h-11 px-3 py-1.5 sm:min-h-0 text-sm text-success-foreground transition hover:bg-success-hover">
                      標記已處理
                    </button>
                  </form>
                  <form
                    action={resolveReport.bind(null, report.id, `/dashboard/worlds/${world.slug}/reports`, "dismissed")}
                  >
                    <button className="rounded-lg border border-border bg-surface min-h-11 px-3 py-1.5 sm:min-h-0 text-sm">
                      駁回(不處理)
                    </button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
        {reports.length === 0 && (
          <li className="text-sm text-muted-foreground">
            {statusFilter === "all" ? "目前沒有任何檢舉。" : `目前沒有${STATUS_LABEL[statusFilter]}的檢舉。`}
          </li>
        )}
      </ul>
    </div>
  );
}
