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
import { ExportQueryError, loadExportIndex } from "@/lib/export/query";
import { createClient } from "@/lib/supabase/server";
import { ExportDownload } from "./ExportDownload";

export const metadata: Metadata = { title: "匯出世界觀" };

/** 每一組最多列出的標題數,條目很多的世界觀才不會把頁面撐得很大。 */
const MAX_TITLES = 200;

export default async function WorldExportPage({
  params,
}: PageProps<"/dashboard/worlds/[slug]/export">) {
  const { slug } = await params;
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
    result = await loadExportIndex(supabase, world, user.id);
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

function Preview({
  preview,
  worldName,
  worldSlug,
  nodeBase,
}: {
  preview: ExportPreview;
  worldName: string;
  worldSlug: string;
  nodeBase: string;
}) {
  const { sections, attachments, relationships, chapters, submissions } = preview;
  const rows: { label: string; included: number; excluded: number; note?: string }[] = [
    { label: "條目", included: preview.includedCount, excluded: preview.excludedCount },
    { label: "補充區塊", ...sections },
    {
      label: "附件",
      ...attachments,
      note: attachments.included > 0 ? formatBytes(attachments.bytes) : undefined,
    },
    { label: "關係線", ...relationships },
    { label: "時間軸章節", ...chapters },
    { label: "副本投稿", ...submissions },
  ];

  return (
    <>
      <p className="mt-2 text-sm text-muted-foreground">
        這裡列出你匯出「{worldName}」時會帶走的內容。
      </p>

      <ExportDownload
        worldSlug={worldSlug}
        total={preview.includedCount}
        attachmentBytes={attachments.bytes}
      />

      <table className="mt-6 w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-2 font-medium">內容</th>
            <th scope="col" className="py-2 text-right font-medium">會收錄</th>
            <th scope="col" className="py-2 text-right font-medium">不收錄</th>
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
              <td className="py-2 text-right text-muted-foreground">{row.excluded}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        只計算你看得到的內容。世界觀設定、規則、分類、地圖、公告和活動,以及頭貼、立繪這類圖片也會一併收錄。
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
