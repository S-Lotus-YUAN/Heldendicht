/** 瀏覽器一次最多要幾個檔案的網址。 */
export const FILES_PER_REQUEST = 20;

const FILE_KINDS = [
  "world_banner",
  "world_icon",
  "map_layer",
  "node_image",
  "node_avatar",
  "node_illustration",
  "timeline_image",
  "node_attachment",
  "announcement_image",
] as const;
export type ExportFileKind = (typeof FILE_KINDS)[number];

/** 瀏覽器只送種類和資料列 id,不送也拿不到檔案路徑。 */
export type FileRef = { kind: ExportFileKind; id: string };

export type ExportFile = FileRef & {
  /** 上傳時的檔名;頭貼、立繪這類圖片沒有檔名。 */
  name: string | null;
  ext: string;
  size: number | null;
};

export const fileKey = (ref: FileRef) => `${ref.kind}:${ref.id}`;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function parseFileKey(key: string): FileRef | null {
  const [kind, id, ...rest] = key.split(":");
  const known = FILE_KINDS.find((k) => k === kind);
  return known && rest.length === 0 && UUID.test(id) ? { kind: known, id } : null;
}

/** 給瀏覽器的檔案資訊。副檔名取自我們自己產生的路徑,不信任使用者取的檔名。 */
export function describeFile(
  ref: FileRef,
  path: string | null,
  name: string | null = null,
  size: number | null = null,
): ExportFile | null {
  if (!path) return null;
  return { ...ref, name, ext: /\.([a-z0-9]{1,10})$/.exec(path)?.[1] ?? "bin", size };
}
