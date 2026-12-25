import { visibilityLabel } from "../contentVisibility.ts";
import { NODE_STATUS_LABEL, NODE_TYPE_LABEL } from "../nodeTypeLabels.ts";
import { USAGE_PERMISSION_LABEL } from "../nodeUsage.ts";
import { toTaipeiDatetimeLocalValue } from "../taipeiTime.ts";
import { formatWorldDate, formatWorldDateRange } from "../worldDate.ts";
import type { StoryChapterSubmissionStatus } from "../supabase/database.types.ts";
import type {
  Author,
  ExportedAttachment,
  ExportedChapter,
  ExportedNode,
  ExportedSubmission,
  ExportedSupplement,
  WorldPart,
} from "./data.ts";
import { fileKey, type ExportFile, type FileRef } from "./fileRef.ts";
import { createPathAllocator, relativePath, safeName } from "./filename.ts";

/** 以後要做匯入時,靠這個認得檔案格式。結構不相容時才加號碼。 */
export const EXPORT_FORMAT = "heldendicht-export/1";

export type ArchiveInput = {
  world: WorldPart;
  nodes: ExportedNode[];
  chapters: ExportedChapter[];
  exportedAt: Date;
  /** 只匯出自己的創作時才有,整包匯出沒有這兩項。 */
  own?: { supplements: ExportedSupplement[]; submissions: ExportedSubmission[] };
};

/** 要放進 zip 的檔案。 */
export type PlannedFile = FileRef & { path: string };
/** ok 是 false 代表抓不到,zip 裡沒有這個檔案。 */
export type DownloadedFile = PlannedFile & { ok: boolean };

export type ArchiveFile = { path: string; content: string };

const IMAGE_PLACEHOLDER = "（圖片未收錄）";

const SUBMISSION_STATUS_LABEL: Record<StoryChapterSubmissionStatus, string> = {
  draft: "草稿",
  pending: "審核中",
  approved: "已核准",
  rejected: "已退回",
};

const taipei = (iso: string) => toTaipeiDatetimeLocalValue(iso).replace("T", " ");
const taipeiDate = (iso: string) => taipei(iso).slice(0, 10);
const authorName = (author: Author) => author?.name ?? "未知玩家";
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
/** 標題放進 Markdown 的標題列或清單時不能換行。 */
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const escapeLabel = (text: string) => oneLine(text).replace(/([\\[\]])/g, "\\$1");
const joinBlocks = (blocks: (string | null | undefined | false)[]) =>
  `${blocks.filter(Boolean).join("\n\n")}\n`;

/**
 * 分批讀取的途中,內容可能被改成未開放或刪除,所以打包前以實際拿到的條目為準
 * 再清一次:沒收錄的條目,id 不能留在任何參照裡。
 */
export function removeDanglingReferences(input: ArchiveInput): ArchiveInput {
  const ids = new Set(input.nodes.map((n) => n.id));
  const ifIncluded = (id: string | null) => (id !== null && ids.has(id) ? id : null);
  return {
    ...input,
    world: {
      ...input.world,
      relationships: input.world.relationships.filter(
        (r) => ids.has(r.node_a_id) && ids.has(r.node_b_id),
      ),
    },
    nodes: input.nodes.map((n) => ({ ...n, links: n.links.filter((l) => ids.has(l.target_id)) })),
    chapters: input.chapters
      .filter((c) => c.scope === "official" || ifIncluded(c.character_id) !== null)
      .map((c) => ({
        ...c,
        steps: c.steps.map((s) => ({
          ...s,
          node_id: ifIncluded(s.node_id),
          pov_character_id: ifIncluded(s.pov_character_id),
        })),
        participants: c.participants.filter((id) => ids.has(id)),
        submissions: c.submissions
          .filter((s) =>
            s.kind === "group"
              ? c.participants.every((id) => ids.has(id))
              : s.is_own || ifIncluded(s.character_id) !== null,
          )
          .map((s) => ({ ...s, character_id: ifIncluded(s.character_id) })),
      })),
    own: input.own && {
      ...input.own,
      submissions: input.own.submissions.map((s) => ({
        ...s,
        character_id: ifIncluded(s.character_id),
      })),
    },
  };
}

/** 檔名是使用者取的,副檔名一律換成檔案真正的格式。 */
const fileBaseName = (name: string) => safeName(name.replace(/\.[^.]*$/, ""), "檔案");

/** 決定每個圖片和附件在 zip 裡的位置。 */
export function planFiles({ world: part, nodes, own }: ArchiveInput): PlannedFile[] {
  const allocate = createPathAllocator();
  const planned: PlannedFile[] = [];
  const add = (folder: string, name: string, file: ExportFile | null) => {
    if (!file) return;
    const path = allocate(`附件/${folder}`, name, `.${file.ext}`);
    planned.push({ kind: file.kind, id: file.id, path });
  };

  add("世界觀", "橫幅", part.world.banner);
  add("世界觀", "圖示", part.world.icon);
  for (const layer of part.map_layers) add("地圖", safeName(layer.name), layer.image);
  for (const a of part.announcements) {
    const folder = `公告/${taipeiDate(a.created_at)}-${safeName(a.title)}`;
    for (const image of a.images) add(folder, fileBaseName(image.name ?? ""), image);
  }
  for (const n of nodes) {
    const folder = safeName(n.slug);
    add(folder, "代表圖", n.image);
    add(folder, "頭貼", n.avatar);
    add(folder, "立繪", n.illustration);
    for (const t of n.timeline) add(folder, `時間軸-${safeName(t.label)}`, t.image);
    for (const a of n.attachments) add(folder, fileBaseName(a.name ?? ""), a);
  }
  for (const s of own?.supplements ?? []) {
    const folder = `其他條目的補充/${safeName(s.node_title)}`;
    for (const a of s.attachments) add(folder, fileBaseName(a.name ?? ""), a);
  }
  return planned;
}

/** downloads 是 null 代表使用者選擇只要文字。 */
export function buildArchive(
  raw: ArchiveInput,
  downloads: DownloadedFile[] | null = null,
): ArchiveFile[] {
  const input = removeDanglingReferences(raw);
  const { world: part, exportedAt, own } = input;
  const { world } = part;
  const allocate = createPathAllocator();
  // 固定的檔名先占位,使用者取的標題才不會蓋掉它們。
  const readmePath = allocate("", "README", ".md");
  const manifestPath = allocate("", "manifest", ".json");
  const worldPath = allocate("", "世界觀", ".md");

  const categoryName = new Map(part.categories.map((c) => [c.id, c.name]));
  const folderOf = (n: ExportedNode) =>
    safeName(
      (n.category_id && categoryName.get(n.category_id)) || NODE_TYPE_LABEL[n.node_type] || "其他",
    );
  const nodes = [...input.nodes].sort((a, b) =>
    a.title.localeCompare(b.title, "zh-Hant", { numeric: true }),
  );
  const pathOf = new Map(
    nodes.map((n) => [
      n.id,
      allocate(`條目/${folderOf(n)}`, `${safeName(n.title)}-${safeName(n.slug.slice(-6))}`, ".md"),
    ]),
  );
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const linkTo = (from: string, id: string, text?: string) => {
    const path = pathOf.get(id);
    const label = escapeLabel(text ?? nodeById.get(id)?.title ?? "");
    // 檔名已經去掉 < 和 >,用尖括號包起來就不必處理空白和括號。
    return path ? `[${label}](<${relativePath(from, path)}>)` : label;
  };

  const filePath = new Map(
    (downloads ?? []).filter((f) => f.ok).map((f) => [fileKey(f), f.path]),
  );
  /** 檔案在 zip 裡的位置,沒有收進來就是 null。 */
  const pathOfFile = (file: ExportFile | null) =>
    (file && filePath.get(fileKey(file))) ?? null;
  const fileLink = (from: string, file: ExportFile | null, label: string) => {
    const path = pathOfFile(file);
    return path && `[${escapeLabel(label)}](<${relativePath(from, path)}>)`;
  };
  const imageLink = (from: string, file: ExportFile | null, label: string) => {
    const link = fileLink(from, file, label);
    return link && `!${link}`;
  };

  /** [[名稱]] 有收錄就變成連結,沒有就只留文字;{{image:id}} 只認這一篇自己的圖片。 */
  const convert = (
    text: string,
    from: string,
    links: Map<string, string>,
    images: (ExportFile & { is_spoiler?: boolean })[] = [],
  ) =>
    text.replace(
      /\[\[([^[\]]+)\]\]|\{\{image:([0-9a-fA-F-]+)\}\}/g,
      (_match, name: string | undefined, imageId: string | undefined) => {
        if (name === undefined) {
          const image = images.find((i) => i.id === imageId) ?? null;
          const label = image?.name ?? "圖片";
          // 防雷圖片只給連結,不直接顯示出來。
          return (
            (image?.is_spoiler
              ? fileLink(from, image, `防雷圖片：${label}`)
              : imageLink(from, image, label)) ?? IMAGE_PLACEHOLDER
          );
        }
        const target = links.get(name.trim());
        return target ? linkTo(from, target, name.trim()) : name.trim();
      },
    );
  const noLinks = new Map<string, string>();

  const usageLabel = (n: ExportedNode) =>
    n.is_official && !world.is_solo ? "官方設定" : USAGE_PERMISSION_LABEL[n.usage_permission];

  const fieldLabel = new Map(
    [...part.category_fields, ...part.character_fields].map((f) => [f.id, f]),
  );
  const relationshipsOf = new Map<string, string[]>();
  const addRelationship = (id: string, line: string) =>
    relationshipsOf.set(id, [...(relationshipsOf.get(id) ?? []), line]);
  for (const r of part.relationships) {
    const describe = (label: string | null) => (label ? `${oneLine(label)}：` : "");
    const note = r.description ? `（${oneLine(r.description)}）` : "";
    const a = pathOf.get(r.node_a_id)!;
    const b = pathOf.get(r.node_b_id)!;
    addRelationship(r.node_a_id, `- ${describe(r.label)}${linkTo(a, r.node_b_id)}${note}`);
    // 單向的關係在另一端標明方向,才不會讀反。
    addRelationship(
      r.node_b_id,
      r.label_reverse || r.direction === "bi"
        ? `- ${describe(r.label_reverse ?? r.label)}${linkTo(b, r.node_a_id)}${note}`
        : `- 來自 ${linkTo(b, r.node_a_id)}${r.label ? `：${oneLine(r.label)}` : ""}${note}`,
    );
  }

  /** 附件清單。作者和條目(或補充)的作者不同時才寫。 */
  const attachmentList = (from: string, attachments: ExportedAttachment[], author: Author) => {
    const lines = attachments.flatMap((a) => {
      const link = fileLink(from, a, a.name ?? "檔案");
      if (!link) return [];
      const notes = [
        a.visibility !== "public" && visibilityLabel(a.visibility, world.is_solo),
        a.is_spoiler && "防雷",
        !isSameAuthor(a.author, author) && `作者：${authorName(a.author)}`,
      ].filter(Boolean);
      return `- ${link}${notes.length > 0 ? `（${notes.join("・")}）` : ""}`;
    });
    return lines.length > 0 && `## 附件\n\n${lines.join("\n")}`;
  };

  const files: ArchiveFile[] = [];

  for (const n of nodes) {
    const path = pathOf.get(n.id)!;
    const links = new Map(n.links.map((l) => [l.text, l.target_id]));
    const images = n.attachments.filter((a) => a.is_image);
    const text = (value: string) => convert(value, path, links, images);
    const meta = {
      標題: n.title,
      類型: NODE_TYPE_LABEL[n.node_type] ?? n.node_type,
      ...(n.character_type && { 角色類型: n.character_type.toUpperCase() }),
      ...(n.category_id &&
        categoryName.has(n.category_id) && { 分類: categoryName.get(n.category_id) }),
      作者: authorName(n.author),
      授權: usageLabel(n),
      可見範圍: visibilityLabel(n.visibility, world.is_solo),
      審核狀態: NODE_STATUS_LABEL[n.status] ?? n.status,
      更新時間: taipei(n.updated_at),
    };
    const fields = n.fields
      .flatMap((f) => {
        const definition = fieldLabel.get(f.field_id);
        return definition ? [{ ...definition, value: f.value }] : [];
      })
      .sort((a, b) => a.order_index - b.order_index);

    files.push({
      path,
      content: joinBlocks([
        // JSON 字串也是合法的 YAML 字串,標題裡有冒號或引號都不會壞掉。
        ["---", ...Object.entries(meta).map(([k, v]) => `${k}: ${JSON.stringify(v)}`), "---"].join(
          "\n",
        ),
        `# ${oneLine(n.title)}`,
        imageLink(path, n.image, "代表圖"),
        imageLink(path, n.avatar, "頭貼"),
        imageLink(path, n.illustration, "立繪"),
        text(n.content).trim(),
        fields.length > 0 && "## 欄位",
        ...fields.map((f) => `**${oneLine(f.label)}：** ${text(f.value).trim()}`),
        ...n.sections.flatMap((s) => [
          `## ${oneLine(s.title) || "未命名區塊"}`,
          partNote([
            s.visibility !== "public" && visibilityLabel(s.visibility, world.is_solo),
            s.is_spoiler && "防雷",
            !isSameAuthor(s.author, n.author) && `作者：${authorName(s.author)}`,
          ]),
          text(s.content).trim(),
        ]),
        n.timeline.length > 0 && "## 個人時間軸",
        ...n.timeline.flatMap((t) => [
          `### ${[
            t.world_year !== null &&
              formatWorldDate(t.world_year, t.world_year_month, t.world_year_day),
            oneLine(t.label),
          ]
            .filter(Boolean)
            .join("　")}`,
          partNote([t.is_spoiler && "防雷"]),
          text(t.description).trim(),
          text(t.content).trim(),
          imageLink(path, t.image, t.label),
        ]),
        attachmentList(path, n.attachments, n.author),
        relationshipsOf.has(n.id) && `## 關係\n\n${relationshipsOf.get(n.id)!.join("\n")}`,
      ]),
    });
  }

  const chapters = [...input.chapters].sort(
    (a, b) =>
      Number(a.scope === "character") - Number(b.scope === "character") ||
      (a.year_start ?? Infinity) - (b.year_start ?? Infinity) ||
      a.order_index - b.order_index,
  );
  const width = Math.max(2, String(chapters.length).length);
  chapters.forEach((c, i) => {
    const number = String(i + 1).padStart(width, "0");
    const path = allocate("時間軸", `${number}-${safeName(c.title)}`, ".md");
    const range = formatWorldDateRange(
      c.year_start,
      c.year_start_month,
      c.year_start_day,
      c.year_end,
      c.year_end_month,
      c.year_end_day,
    );
    const text = (value: string | null) => convert(value ?? "", path, noLinks).trim();
    files.push({
      path,
      content: joinBlocks([
        `# ${oneLine(c.title)}`,
        range && `**時間：** ${range}`,
        c.character_id && `**角色：** ${linkTo(path, c.character_id)}`,
        c.participants.length > 0 &&
          `**參與角色：** ${c.participants.map((id) => linkTo(path, id)).join("、")}`,
        text(c.description),
        ...c.steps.flatMap((s) => [
          partNote([
            s.node_id && `條目：${linkTo(path, s.node_id)}`,
            s.pov_character_id && `視角：${linkTo(path, s.pov_character_id)}`,
          ]),
          text(s.text),
        ]),
        ...c.submissions.flatMap((s) => [
          s.kind === "group"
            ? "## 共同投稿"
            : `## 投稿：${s.character_id ? linkTo(path, s.character_id) : "我的角色（角色未收錄）"}`,
          partNote([`作者：${authorName(s.author)}`]),
          text(s.content),
        ]),
      ]),
    });
  });

  for (const a of part.announcements) {
    const path = allocate("公告", `${taipeiDate(a.created_at)}-${safeName(a.title)}`, ".md");
    files.push({
      path,
      content: joinBlocks([
        `# ${oneLine(a.title)}`,
        partNote([`作者：${authorName(a.author)}`, taipei(a.created_at)]),
        convert(a.content, path, noLinks, a.images).trim(),
      ]),
    });
  }

  for (const s of own?.supplements ?? []) {
    const path = allocate("其他條目的補充", safeName(s.node_title), ".md");
    files.push({
      path,
      content: joinBlocks([
        `# ${oneLine(s.node_title)}`,
        "> 這個條目是別人寫的，這裡只有你加上的內容。",
        ...s.sections.flatMap((section) => [
          `## ${oneLine(section.title) || "未命名區塊"}`,
          partNote([
            section.visibility !== "public" && visibilityLabel(section.visibility, world.is_solo),
            section.is_spoiler && "防雷",
          ]),
          convert(
            section.content,
            path,
            noLinks,
            s.attachments.filter((a) => a.is_image),
          ).trim(),
        ]),
        attachmentList(path, s.attachments, s.attachments[0]?.author ?? null),
      ]),
    });
  }

  for (const s of own?.submissions ?? []) {
    const path = allocate("副本投稿", safeName(s.chapter_title), ".md");
    files.push({
      path,
      content: joinBlocks([
        `# ${oneLine(s.chapter_title)}`,
        partNote([
          SUBMISSION_STATUS_LABEL[s.status] ?? s.status,
          s.kind === "group" && "共同投稿",
          s.character_id && `角色：${linkTo(path, s.character_id)}`,
          taipei(s.updated_at),
        ]),
        convert(s.content, path, noLinks).trim(),
      ]),
    });
  }

  const plain = (value: string | null) => convert(value ?? "", worldPath, noLinks).trim();
  // 世界觀的介紹和規則不是匯出者寫的,只匯出自己的創作時不收。
  if (!own) files.push({
    path: worldPath,
    content: joinBlocks([
      `# ${oneLine(world.name)}`,
      imageLink(worldPath, world.banner, "橫幅"),
      imageLink(worldPath, world.icon, "圖示"),
      plain(world.tagline),
      `**主辦：** ${authorName(world.owner)}`,
      plain(world.description),
      part.rules.length > 0 && "## 規則",
      ...part.rules.flatMap((r) => [`### ${oneLine(r.label)}`, plain(r.content)]),
      part.categories.length > 0 && "## 分類",
      part.categories
        .map((c) => `- ${oneLine(c.name)}${c.description ? `：${oneLine(c.description)}` : ""}`)
        .join("\n"),
      part.map_layers.length > 0 &&
        `## 地圖圖層\n\n${part.map_layers.map((l) => `- ${fileLink(worldPath, l.image, l.name) ?? oneLine(l.name)}`).join("\n")}`,
      part.events.length > 0 && "## 活動",
      ...part.events.flatMap((e) => [
        `### ${oneLine(e.title)}`,
        `報名時間：${taipei(e.signup_opens_at)} 到 ${taipei(e.signup_closes_at)}，名額 ${e.quota}`,
        plain(e.description),
      ]),
    ]),
  });

  const attachmentJson = (a: ExportedAttachment) => ({
    name: a.name,
    is_image: a.is_image,
    is_spoiler: a.is_spoiler,
    visibility: a.visibility,
    author: a.author,
    size: a.size,
    file: pathOfFile(a),
  });
  const definitions = {
    categories: part.categories,
    category_fields: part.category_fields,
    character_fields: part.character_fields,
  };
  const data: [string, unknown][] = [
    [
      "world",
      own
        ? { world: { slug: world.slug, name: world.name }, ...definitions }
        : {
            world: { ...world, banner: pathOfFile(world.banner), icon: pathOfFile(world.icon) },
            rules: part.rules,
            ...definitions,
            section_templates: part.section_templates,
          },
    ],
    ["nodes", nodes.map((n) => ({
        ...n,
        map: undefined,
        file: pathOf.get(n.id),
        image: pathOfFile(n.image),
        avatar: pathOfFile(n.avatar),
        illustration: pathOfFile(n.illustration),
        timeline: n.timeline.map((t) => ({ ...t, image: pathOfFile(t.image) })),
        attachments: n.attachments.map(attachmentJson),
      })),
    ],
    ["relationships", part.relationships],
    ["story", chapters],
    [
      "map",
      {
        layers: part.map_layers.map((l) => ({ ...l, image: pathOfFile(l.image) })),
        markers: nodes.flatMap((n) => (n.map ? [{ node_id: n.id, ...n.map }] : [])),
      },
    ],
    ...(own
      ? ([
          [
            "supplements",
            own.supplements.map((s) => ({ ...s, attachments: s.attachments.map(attachmentJson) })),
          ],
          ["submissions", own.submissions],
        ] satisfies [string, unknown][])
      : ([
          [
            "announcements",
            part.announcements.map((a) => ({
              ...a,
              images: a.images.map((i) => ({ name: i.name, file: pathOfFile(i) })),
            })),
          ],
          ["events", part.events],
        ] satisfies [string, unknown][])),
  ];
  for (const [name, value] of data) files.push({ path: `data/${name}.json`, content: json(value) });

  const counts = {
    nodes: nodes.length,
    relationships: part.relationships.length,
    chapters: chapters.length,
    ...(own
      ? { supplements: own.supplements.length, submissions: own.submissions.length }
      : { announcements: part.announcements.length, events: part.events.length }),
  };
  const downloaded = (downloads ?? []).filter((f) => f.ok).map((f) => f.path);
  const missing = (downloads ?? []).filter((f) => !f.ok).map((f) => f.path);
  const exportedIso = exportedAt.toISOString();

  return [
    {
      path: readmePath,
      content: joinBlocks([
        `# ${oneLine(world.name)}（${own ? "我的創作" : "匯出"}）`,
        `匯出時間：${taipei(exportedIso)}（台灣時間）`,
        [
          `- 條目：${counts.nodes}`,
          `- 關係線：${counts.relationships}`,
          `- 時間軸章節：${counts.chapters}`,
          ...(own
            ? [
                `- 寫在別人條目上的補充：${own.supplements.length}`,
                `- 副本投稿：${own.submissions.length}`,
              ]
            : [`- 公告：${part.announcements.length}`, `- 活動：${part.events.length}`]),
          downloads && `- 圖片和附件：${downloaded.length}`,
        ]
          .filter(Boolean)
          .join("\n"),
        !downloads && "這次只匯出文字，不含圖片和附件。",
        missing.length > 0 && "## 沒有抓到的檔案",
        missing.length > 0 &&
          `下面的檔案下載失敗，這個 zip 裡沒有。可以再匯出一次。\n\n${missing.map((p) => `- ${p}`).join("\n")}`,
        "## 怎麼看",
        `- ${own ? "`條目`、`其他條目的補充`、`時間軸`、`副本投稿`" : "`世界觀.md`、`條目`、`時間軸`、`公告`"} 是給人看的 Markdown。\n- \`data\` 是給程式讀的 JSON，內容相同。`,
        own &&
          "這裡只有你自己寫的內容，待審、已駁回和草稿也都收了，並標明狀態。別人加在你條目上的區塊和附件、還有你現在看不到的條目上的補充，都沒有收。",
        part.excluded.length > 0 && "## 沒有收錄的條目",
        part.excluded.length > 0 &&
          part.excluded.map((e) => `- ${e.label}：${e.count}`).join("\n"),
        "## 授權",
        own
          ? "這些內容的著作權屬於你。關係線的說明可能是別人寫的。"
          : "每個條目的著作權仍屬於各自的作者，檔案開頭寫了作者和授權。匯出之後，作者可能會收回授權，使用前請再確認。",
        !own && "標示「限主辦」、「限指定玩家」或「防雷」的內容，轉給別人之前請先拿掉。",
      ]),
    },
    {
      path: manifestPath,
      content: json({
        format: EXPORT_FORMAT,
        mode: own ? "mine" : "world",
        exported_at: exportedIso,
        world: { slug: world.slug, name: world.name },
        counts,
        attachments_included: downloads !== null,
        files: [...files.map((f) => f.path), ...downloaded],
        missing_files: missing,
      }),
    },
    ...files,
  ];
}

const isSameAuthor = (a: Author, b: Author) => a?.username === b?.username && a?.name === b?.name;

function partNote(notes: (string | false | null)[]): string | null {
  const shown = notes.filter(Boolean);
  return shown.length > 0 ? `> ${shown.join("・")}` : null;
}

/** 世界觀名稱-20261224.zip,日期是台灣時間。 */
export function archiveName(worldName: string, exportedAt: Date, isOwn = false): string {
  return `${safeName(worldName, "世界觀")}${isOwn ? "-我的創作" : ""}-${taipeiDate(exportedAt.toISOString()).replaceAll("-", "")}.zip`;
}
