/** 不能放在行首的標點:寧可讓它稍微超出右邊,也不要單獨掉到下一行。 */
const NO_LINE_START = /^[,.!?;:)\]}%\uff0c\u3002\uff01\uff1f\uff1b\uff1a\u3001\u2026\u2014\uff09\u300d\u300f\u3011\u300b\u3009\u201d\u2019\u30fc\uff5e~]/;
/** 不能放在行尾的標點:連同後面的字一起換行。 */
const NO_LINE_END = /[([{\uff08\u300c\u300e\u3010\u300a\u3008\u201c\u2018]$/;

type Segmenter = { segment(input: string): Iterable<{ segment: string }> };

function graphemes(text: string): string[] {
  const Ctor = (Intl as unknown as { Segmenter?: new (l: string, o: object) => Segmenter }).Segmenter;
  if (!Ctor) return Array.from(text);
  return Array.from(new Ctor("zh-Hant", { granularity: "grapheme" }).segment(text), (s) => s.segment);
}

/** 英數字連在一起當一個單位,中文與其他字元各自一個單位。 */
function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let word = "";
  for (const g of graphemes(line)) {
    if (/^[A-Za-z0-9\u00c0-\u024f'’_@#/&=+.:?%-]+$/.test(g)) {
      word += g;
      continue;
    }
    if (word) tokens.push(word);
    word = "";
    tokens.push(g);
  }
  if (word) tokens.push(word);
  return tokens;
}

/**
 * canvas 沒有自動換行,這裡自己排。measure 由呼叫端提供(實際用
 * ctx.measureText),所以排版規則可以不靠瀏覽器測試。
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    const queue = tokenize(paragraph);
    for (let i = 0; i < queue.length; i++) {
      const token = queue[i];
      if (measure(line + token) <= maxWidth) {
        line += token;
        continue;
      }
      if (line && NO_LINE_START.test(token) && !NO_LINE_START.test(line.slice(-1))) {
        line += token;
        continue;
      }
      if (!line) {
        // 一個單位就比整行寬(很長的網址或英文):逐字切開。
        const chars = graphemes(token);
        if (chars.length > 1) queue.splice(i, 1, ...chars);
        else line = token;
        if (chars.length > 1) i--;
        continue;
      }
      let carry = "";
      while (line.length > 1 && NO_LINE_END.test(line)) {
        carry = line.slice(-1) + carry;
        line = line.slice(0, -1);
      }
      lines.push(line.trimEnd());
      line = carry;
      if (token !== " ") i--;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
