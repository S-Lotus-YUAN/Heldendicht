import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import { requireUser } from "@/lib/dal";
import {
  formatBytes,
  summarizeExport,
  type ExportPreview,
  type NodeGroup,
} from "@/lib/export/preview";
import type { ExportMode } from "@/lib/export/policy";
import { ExportQueryError, loadExportIndex } from "@/lib/export/query";
import { createClient } from "@/lib/supabase/server";
import { ExportDownload } from "./ExportDownload";

export const metadata: Metadata = { title: "匯出世界觀" };

/** 每一組最多列出的標題數,條目很多的世界觀才不會把頁面撐得很大。 */
const MAX_TITLES = 200;

export default async function WorldExportPage({
  params,
  searchParams,
}: PageProps<"/dashboard/worlds/[slug]/export">) {
  const { slug } = await params;
  const mode: ExportMode = (await searchParams).mode === "mine" ? "mine" : "world";
  const user = await requireUser();
  const supabase = await createClient();

  const { data: world } = await supabase
    .from("worlds")
    .select("id, slug, name, is_solo")
    .eq("slug", slug)
    .maybeSingle();
  if (!world) notFound();

  let result: Awaited<ReturnType<typeof loadExportIndex>> = null;
  let failed = false;
  try {
    result = await loadExportIndex(supabase, world, user.id, mode);
  } catch (error) {
    if (!(error instanceof ExportQueryError)) throw error;
    console.error(error);
    failed = true;
  }

  return (
    <div className="max-w-2xl">
      <Link
        href={`/dashboard/worlds/${world.slug}`}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← 返回世界觀
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">匯出世界觀</h1>
      {failed ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          讀取資料時出錯,為了避免顯示不完整的結果,這次沒有列出內容。請重新整理再試一次。
        </p>
      ) : result ? (
        <Preview
          key={mode}
          mode={mode}
          preview={summarizeExport(result.index, result.ctx)}
          worldName={world.name}
          worldSlug={world.slug}
          nodeBase={`/dashboard/worlds/${world.slug}/nodes`}
        />
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">只有這個世界觀的成員可以匯出。</p>
      )}
    </div>
  );
}

const MODES: { mode: ExportMode; label: string }[] = [
  { mode: "world", label: "整個世界觀" },
  { mode: "mine", label: "只有我的創作" },
];

function Preview({
  mode,
  preview,
  worldName,
  worldSlug,
  nodeBase,
}: {
  mode: ExportMode;
  preview: ExportPreview;
  worldName: string;
  worldSlug: string;
  nodeBase: string;
}) {
  const { sections, attachments, relationships, chapters, submissions, supplements } = preview;
  const isMine = mode === "mine";
  const rows: { label: string; included: number; excluded: number; note?: string }[] = [
    { label: "條目", included: preview.includedCount, excluded: preview.excludedCount },
    { label: "補充區塊", ...sections, included: sections.included + supplements.sections },
    {
      label: "附件",
      ...attachments,
      included: attachments.included + supplements.attachments,
      note: attachments.bytes > 0 ? formatBytes(attachments.bytes) : undefined,
    },
    { label: "關係線", ...relationships },
    { label: "時間軸章節", ...chapters },
    { label: "副本投稿", ...submissions },
  ];

  return (
    <>
      <nav aria-label="匯出範圍" className="mt-4 flex flex-wrap gap-2">
        {MODES.map((option) => (
          <Link
            key={option.mode}
            href={`/dashboard/worlds/${worldSlug}/export${option.mode === "mine" ? "?mode=mine" : ""}`}
            aria-current={option.mode === mode ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-lg border px-4 py-2 text-sm transition ${
              option.mode === mode
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface hover:bg-muted"
            }`}
          >
            {option.label}
          </Link>
        ))}
      </nav>
      <p className="mt-4 text-sm text-muted-foreground">
        {isMine
          ? `這裡列出你在「${worldName}」寫的內容,包含待審、已駁回的條目和投稿草稿。寫在別人條目上的區塊和附件也會收,但不會收那個條目本身。`
          : `這裡列出你匯出「${worldName}」時會帶走的內容。`}
      </p>

      <ExportDownload
        worldSlug={worldSlug}
        total={preview.includedCount}
        attachmentBytes={attachments.bytes}
        mode={mode}
      />

      <table className="mt-6 w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-2 font-medium">內容</th>
            <th scope="col" className="py-2 text-right font-medium">會收錄</th>
            {!isMine && <th scope="col" className="py-2 text-right font-medium">不收錄</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border">
              <th scope="row" className="py-2 text-left font-normal">{row.label}</th>
              <td className="py-2 text-right">
                {row.included}
                {row.note && <span className="ml-1 text-muted-foreground">({row.note})</span>}
              </td>
              {!isMine && (
                <td className="py-2 text-right text-muted-foreground">{row.excluded}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        {isMine
          ? "別人加在你條目上的區塊和附件不會收。你條目的頭貼、立繪這類圖片會一併收錄。"
          : "只計算你看得到的內容。世界觀設定、規則、分類、地圖、公告和活動,以及頭貼、立繪這類圖片也會一併收錄。"}
      </p>

      <NodeGroups title="會收錄的條目" groups={preview.included} nodeBase={nodeBase} />
      <NodeGroups title="不收錄的條目" groups={preview.excluded} nodeBase={nodeBase} />
    </>
  );
}

function NodeGroups({
  title,
  groups,
  nodeBase,
}: {
  title: string;
  groups: NodeGroup[];
  nodeBase: string;
}) {
  if (groups.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 flex flex-col gap-2">
        {groups.map((group) => (
          <CollapsibleSection key={group.label} title={group.label} count={group.nodes.length}>
            <ul className="flex flex-col gap-1 text-sm">
              {group.nodes.slice(0, MAX_TITLES).map((node) => (
                <li key={node.id}>
                  <Link href={`${nodeBase}/${node.slug}`} prefetch={false} className="hover:underline">
                    {node.title}
                  </Link>
                </li>
              ))}
            </ul>
            {group.nodes.length > MAX_TITLES && (
              <p className="mt-2 text-xs text-muted-foreground">
                還有 {group.nodes.length - MAX_TITLES} 個沒有列出。
              </p>
            )}
          </CollapsibleSection>
        ))}
      </div>
    </section>
  );
}
