/**
 * 審核端的對比要用哪兩個版本:
 * - 「前」:上次審核通過的樣子;從來沒審核過的,就是第一次送審之前的樣子。
 * - 「後」:送出審核的那一刻的樣子,不是現在的樣子,之後待審期間的修改不算進來。
 *
 * node_revisions 每筆存的是那次修改「之前」的標題和內文。所以某個時間點的內容,
 * 就是那個時間之後第一筆修改的舊內容;之後沒有修改,就是目前的內容。
 * 純函式,不碰資料庫,給 reviewChanges.ts 和測試用。
 */

export type Version = { title: string; content: string };
export type RevisionRow = { title: string; content: string; editor_id: string; created_at: string };

export type ReviewVersions = {
  /** 比對的「前」。null 代表第一次送審、之前沒有版本。 */
  baseline: Version | null;
  /** 比對的「後」:送審當下的內容。 */
  target: Version;
  /** 從「前」到「後」之間修改過的人。 */
  editorIds: string[];
};

const ms = (iso: string) => new Date(iso).getTime();

/** 某個時間點之後(含或不含)第一筆修改的舊內容;沒有就是目前的內容。 */
function versionAt(
  revisions: RevisionRow[],
  time: number,
  current: Version,
  inclusive: boolean,
): Version {
  const row = revisions.find((r) => (inclusive ? ms(r.created_at) >= time : ms(r.created_at) > time));
  return row ? { title: row.title, content: row.content } : current;
}

export function pickReviewVersions({
  current,
  reviewedAt,
  submittedAt,
  revisions,
}: {
  current: Version;
  reviewedAt: string | null;
  submittedAt: string | null;
  /** 依時間由舊到新排序,只需要 reviewedAt 或 submittedAt 之後的那些。 */
  revisions: RevisionRow[];
}): ReviewVersions {
  // 沒有送審時間(舊資料):後就是現在的內容,前照上次審核算。
  const submitted = submittedAt ? ms(submittedAt) : null;
  const target = submitted === null ? current : versionAt(revisions, submitted, current, false);

  let baseline: Version | null = null;
  let from: number | null = null;
  if (reviewedAt) {
    baseline = versionAt(revisions, ms(reviewedAt), current, false);
    from = ms(reviewedAt);
  } else if (submitted !== null) {
    // 第一次送審:送出那一刻之前的樣子,就是送審那筆修改的舊內容(佔位條目補完時就是空白)。
    // 送審時沒有修改(例如新增條目後直接送審),就沒有更早的版本可以比。
    const sent = revisions.find((r) => ms(r.created_at) === submitted);
    baseline = sent ? { title: sent.title, content: sent.content } : null;
    from = submitted;
  }

  const editorIds = new Set<string>();
  if (from !== null) {
    for (const r of revisions) {
      const t = ms(r.created_at);
      const afterFrom = reviewedAt ? t > from : t >= from;
      const beforeTarget = submitted === null || t <= submitted;
      if (afterFrom && beforeTarget) editorIds.add(r.editor_id);
    }
  }

  return { baseline, target, editorIds: [...editorIds] };
}
