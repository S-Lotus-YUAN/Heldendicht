import type { ReviewChanges } from "@/lib/reviewChanges";
import type { DiffPart } from "@/lib/textDiff";

function Diff({ parts }: { parts: DiffPart[] }) {
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((part, i) => {
        if (part.kind === "added") {
          return (
            <ins key={i} className="bg-badge-success-bg text-badge-success-fg">
              {part.text}
            </ins>
          );
        }
        if (part.kind === "removed") {
          return (
            <del key={i} className="bg-badge-danger-bg text-badge-danger-fg">
              {part.text}
            </del>
          );
        }
        if (part.kind === "gap") {
          return (
            <span key={i} className="my-1 block text-xs text-muted-foreground">
              ⋯ 中間沒有更動,省略 ⋯
            </span>
          );
        }
        return <span key={i}>{part.text}</span>;
      })}
    </p>
  );
}

/** 給審核的人看:送審的內容跟審核前的內容相比,少了什麼、多了什麼。 */
export function ReviewChangesView({ changes }: { changes: ReviewChanges }) {
  const { title, content, editors, basis, reviewedAt, submittedAt, noBaseline } = changes;
  const changed = title || content;
  const before =
    basis === "reviewed" ? `上次審核:${reviewedAt}` : "第一次送審,之前沒有審核過的版本";
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 text-sm">
      <h2 className="font-medium">送審的更動</h2>
      <p className="text-xs text-muted-foreground">
        {before}
        {submittedAt && ` ・ 送出審核:${submittedAt}`}
        {editors.length > 0 && ` ・ 修改的人:${editors.join("、")}`}
      </p>
      {noBaseline && <p>這是第一次送審,沒有更早的版本可以比對。</p>}
      {title && (
        <div>
          <h3 className="text-xs text-muted-foreground">標題</h3>
          <Diff parts={title} />
        </div>
      )}
      {content && (
        <div>
          <h3 className="text-xs text-muted-foreground">內文</h3>
          <Diff parts={content} />
        </div>
      )}
      {!noBaseline && !changed && <p>送審的內容跟之前相同。</p>}
      <p className="text-xs text-muted-foreground">
        {changed && "綠底是送審時新增的,紅底加刪除線是送審時刪掉的。待審期間的修改不列在這裡。"}
        分類、欄位、補充區塊、附件和圖片沒有留下舊版本,請直接看條目。
      </p>
    </section>
  );
}
