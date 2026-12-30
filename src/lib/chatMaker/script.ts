import { MAX_NAME_LENGTH } from "./types.ts";

export type ScriptLine = { kind: "message"; name: string; text: string } | { kind: "note"; text: string };

const NOTE_NAMES = new Set(["旁白", "系統"]);
const LINE = /^([^:\uff1a]+)[:\uff1a]\s*(.*)$/;
const WRAPPED = /^(?:\((.+)\)|\uff08(.+)\uff09|【(.+)】)$/;

/** 冒號前面看起來像名字才算,擋掉「21:30 出發」「https://…」這類內容。 */
function splitSpeaker(line: string): { name: string; text: string } | null {
  const match = line.match(LINE);
  if (!match) return null;
  const name = match[1].trim();
  if (!name || name.length > MAX_NAME_LENGTH) return null;
  if (/\d$/.test(name) && /^\d/.test(match[2])) return null;
  if (match[2].startsWith("//")) return null;
  if (/[,!?;\uff0c。\uff01\uff1f、\uff1b…]/.test(name)) return null;
  return { name, text: match[2].trim() };
}

/**
 * 把貼上的台詞拆成一則一則訊息:
 * - 「名字:台詞」是一則訊息,半形全形冒號都可以
 * - 「旁白:…」或整行包在括號裡的是旁白
 * - 沒有名字的行接在上一則後面,當成同一則訊息換行
 */
export function parseScript(source: string): ScriptLine[] {
  const result: ScriptLine[] = [];
  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const wrapped = line.match(WRAPPED);
    if (wrapped) {
      result.push({ kind: "note", text: (wrapped[1] ?? wrapped[2] ?? wrapped[3]).trim() });
      continue;
    }
    const spoken = splitSpeaker(line);
    if (spoken && NOTE_NAMES.has(spoken.name)) {
      result.push({ kind: "note", text: spoken.text });
    } else if (spoken) {
      result.push({ kind: "message", ...spoken });
    } else {
      const last = result.at(-1);
      if (last?.kind === "message") last.text = last.text ? `${last.text}\n${line}` : line;
      else result.push({ kind: "note", text: line });
    }
  }
  return result.filter((l) => l.text !== "");
}
