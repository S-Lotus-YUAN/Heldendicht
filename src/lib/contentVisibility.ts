/**
 * 條目、補充區塊、附件的可見範圍。真正的把關在資料庫的限制型 RLS policy
 * (nodes_visibility 等),看不到的內容根本不會回傳;這裡只有標籤跟選單。
 * 跟「防雷」不同:防雷是看得到但先遮住,可見範圍是完全看不到。
 *
 * 順序由寬到窄,跟資料庫 content_visibility enum 的順序一致。
 */
export const CONTENT_VISIBILITIES = ["public", "members", "selected", "staff"] as const;
export type ContentVisibility = (typeof CONTENT_VISIBILITIES)[number];

export type VisibilityTargetKind = "node" | "section" | "attachment";

export function visibilityLabel(visibility: ContentVisibility, isSolo: boolean): string {
  if (visibility === "public") return "公開";
  if (isSolo) return "只有我";
  return { members: "限成員", selected: "限指定玩家", staff: "限主辦" }[visibility];
}

/** 選單旁的一句話說明,把容易誤會的地方講清楚。 */
export function describeVisibility(
  visibility: ContentVisibility,
  kind: VisibilityTargetKind,
  isSolo: boolean,
): string {
  if (visibility === "public") {
    return kind === "node" ? "看得到這個世界觀的人都看得到。" : "看得到這個條目的人都看得到。";
  }
  if (isSolo) return "只有你自己看得到。";
  const author = kind === "node" ? "建立者" : "作者和條目建立者";
  switch (visibility) {
    case "members":
      return "只有這個世界觀的成員看得到。";
    case "selected":
      return `只有名單上的成員、${author}、主辦/編輯看得到。`;
    case "staff":
      return kind === "node"
        ? "只有建立者和主辦/編輯看得到。"
        : "只有作者和主辦/編輯看得到,條目建立者也看不到。";
  }
}

/**
 * 選單要列出哪些選項。作者可以任意調整;主辦/編輯對別人的內容只能收窄,
 * 而名單只有作者能加人,所以不列「限指定玩家」。其他人不能改,回傳空陣列。
 */
export function visibilityOptions({
  current,
  isAuthor,
  isStaff,
  isSolo,
}: {
  current: ContentVisibility;
  isAuthor: boolean;
  isStaff: boolean;
  isSolo: boolean;
}): ContentVisibility[] {
  if (isSolo && isAuthor) return current === "public" ? ["public", "staff"] : ["public", current];
  if (isAuthor) return [...CONTENT_VISIBILITIES];
  if (!isStaff) return [];
  const rank = CONTENT_VISIBILITIES.indexOf(current);
  const options = CONTENT_VISIBILITIES.filter(
    (v, i) => i === rank || (i > rank && v !== "selected"),
  );
  return options.length > 1 ? options : [];
}

export function parseVisibility(value: unknown): ContentVisibility {
  return CONTENT_VISIBILITIES.find((v) => v === value) ?? "public";
}
