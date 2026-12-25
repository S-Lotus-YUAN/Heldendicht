import { diffArrays, diffLines } from "diff";

/** gap 是省略掉的、前後相同的長段落,text 固定是空字串。 */
export type DiffPart = { kind: "same" | "added" | "removed" | "gap"; text: string };

/** 內文沒有字數上限,差太多時不逐字比對,避免佔住伺服器。 */
const TIMEOUT_MS = 500;
/** 相同的字少於這個比例,就整段列成刪除與新增,不然會變成零碎的字。 */
const MIN_SHARED = 0.3;
const GAP_CONTEXT = 40;

const segmenter = new Intl.Segmenter("zh-TW", { granularity: "word" });
const words = (text: string) => [...segmenter.segment(text)].map((s) => s.segment);

/** 表單送出的換行是 \r\n,直接比對會變成每一行都不同。 */
const normalize = (text: string) => text.replace(/\r\n?/g, "\n");

function diffWithin(before: string, after: string): DiffPart[] {
  const whole: DiffPart[] = [
    { kind: "removed", text: before },
    { kind: "added", text: after },
  ];
  const changes = diffArrays(words(before), words(after), { timeout: TIMEOUT_MS });
  if (!changes) return whole;
  const parts = changes.map((c): DiffPart => ({
    kind: c.added ? "added" : c.removed ? "removed" : "same",
    text: c.value.join(""),
  }));
  const shared = parts.reduce((n, p) => n + (p.kind === "same" ? p.text.trim().length : 0), 0);
  return shared < Math.min(before.length, after.length) * MIN_SHARED ? whole : parts;
}

/** 相鄰、種類相同的片段接起來。 */
function merge(parts: DiffPart[]): DiffPart[] {
  const merged: DiffPart[] = [];
  for (const part of parts) {
    const last = merged.at(-1);
    if (last?.kind === part.kind) last.text += part.text;
    else if (part.text) merged.push({ ...part });
  }
  return merged;
}

function collapse(parts: DiffPart[]): DiffPart[] {
  return parts.flatMap((part, i) => {
    if (part.kind !== "same") return [part];
    const chars = [...part.text];
    const head = i === 0 ? 0 : GAP_CONTEXT;
    const tail = i === parts.length - 1 ? 0 : GAP_CONTEXT;
    // 只省下一點點就不值得省略。
    if (chars.length <= head + tail + GAP_CONTEXT) return [part];
    const pieces: DiffPart[] = [
      { kind: "same", text: chars.slice(0, head).join("") },
      { kind: "gap", text: "" },
      { kind: "same", text: chars.slice(chars.length - tail).join("") },
    ];
    return pieces.filter((p) => p.kind === "gap" || p.text);
  });
}

/** 比對兩段文字。沒有差別時回傳 null。先比對整行,再比對改過的行裡面的字詞。 */
export function diffText(before: string, after: string): DiffPart[] | null {
  const a = normalize(before);
  const b = normalize(after);
  if (a === b) return null;

  const lines = diffLines(a, b, { timeout: TIMEOUT_MS });
  if (!lines) return diffWithin(a, b);
  const parts: DiffPart[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const next = lines[i + 1];
    if (line.removed && next?.added) {
      parts.push(...diffWithin(line.value, next.value));
      i++;
    } else {
      parts.push({ kind: line.added ? "added" : line.removed ? "removed" : "same", text: line.value });
    }
  }
  return collapse(merge(parts));
}
