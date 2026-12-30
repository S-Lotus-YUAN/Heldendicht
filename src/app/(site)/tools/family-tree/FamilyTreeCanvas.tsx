"use client";

import { useState, type RefObject } from "react";
import { CARD_HEIGHT, CARD_WIDTH, type TreeLayout } from "@/lib/familyTree/layout";
import type { WorldPerson } from "./FamilyTreeTool";

export const TITLE_HEIGHT = 56;

/** 下載圖片時讀不到網站自己的字型檔,畫面上也用系統字,兩邊才會一致。 */
const FONT =
  '"Noto Serif TC", "Songti TC", "PMingLiU", "Noto Serif CJK TC", "Source Han Serif TC", serif';
const ZOOMS = [0.35, 0.5, 0.75, 1, 1.25, 1.5];

/** 全形字算 1、其他算 0.55,約略估計寬度。 */
const charWidth = (char: string) => (/[⺀-鿿豈-﫿＀-￯぀-ヿ가-힯]/.test(char) ? 1 : 0.55);

/** 名字最多兩行,放不下就用…結尾;有空格的外文名字優先在空格換行。 */
function wrapName(name: string, perLine: number): string[] {
  const lines = [""];
  let width = 0;
  for (const char of name) {
    const w = charWidth(char);
    if (width + w > perLine) {
      if (lines.length === 2) {
        lines[1] = `${lines[1].slice(0, -1)}…`;
        return lines;
      }
      const space = char === " " ? -1 : lines[0].lastIndexOf(" ");
      const rest = space > 0 ? lines[0].slice(space + 1) : "";
      if (space > 0) lines[0] = lines[0].slice(0, space);
      lines.push(rest);
      width = [...rest].reduce((sum, c) => sum + charWidth(c), 0);
    }
    lines[lines.length - 1] += char;
    width += w;
  }
  return lines;
}

/** 手機上樹比畫面寬,一打開先看中間。 */
function centerScroll(el: HTMLDivElement | null) {
  if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
}

export function FamilyTreeCanvas({
  svgRef,
  layout,
  title,
  persons,
  selectedId,
  onSelect,
}: {
  svgRef: RefObject<SVGSVGElement | null>;
  layout: TreeLayout;
  title: string;
  persons: Map<string, { name: string; world: WorldPerson | null }>;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  /** null 代表自動縮到符合畫面寬度(但不會小到看不清楚)。 */
  const [zoom, setZoom] = useState<number | null>(null);
  const titleHeight = title ? TITLE_HEIGHT : 0;
  const width = layout.width;
  const height = layout.height + titleHeight;

  function step(direction: 1 | -1) {
    const current = zoom ?? (svgRef.current?.getBoundingClientRect().width ?? width) / width;
    const next =
      direction === 1
        ? ZOOMS.find((z) => z > current + 0.01)
        : ZOOMS.findLast((z) => z < current - 0.01);
    if (next) setZoom(next);
  }

  return (
    <div className="relative">
      <div className="absolute right-3 top-3 z-10 flex gap-1">
        <button
          type="button"
          onClick={() => step(1)}
          aria-label="放大"
          className="h-10 w-10 rounded-lg border border-border bg-surface text-sm shadow-sm hover:bg-muted sm:h-8 sm:w-8"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => step(-1)}
          aria-label="縮小"
          className="h-10 w-10 rounded-lg border border-border bg-surface text-sm shadow-sm hover:bg-muted sm:h-8 sm:w-8"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => setZoom(null)}
          className="h-10 rounded-lg border border-border bg-surface px-2 text-xs shadow-sm hover:bg-muted sm:h-8"
        >
          重置
        </button>
      </div>

      <div
        ref={centerScroll}
        className="max-h-[75vh] overflow-auto rounded-lg border border-border bg-background pt-14 sm:pt-12"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={title || "家族樹"}
          fontFamily={FONT}
          className="mx-auto block h-auto"
          style={
            zoom === null
              ? { width: "100%", minWidth: width * 0.6, maxWidth: width }
              : { width: width * zoom, maxWidth: "none" }
          }
        >
          <rect width={width} height={height} fill="var(--background)" />
          {title && (
            <text
              x={width / 2}
              y={TITLE_HEIGHT - 14}
              textAnchor="middle"
              fontSize={22}
              fontWeight={600}
              fill="var(--foreground)"
              // 標題比樹寬時壓縮字距,避免被切掉。
              textLength={
                [...title].reduce((sum, c) => sum + charWidth(c), 0) * 22 > width - 32
                  ? width - 32
                  : undefined
              }
              lengthAdjust="spacingAndGlyphs"
            >
              {title}
            </text>
          )}
          <g transform={`translate(0 ${titleHeight})`}>
            {layout.lines.map((line, i) => (
              <path
                key={i}
                d={line.d}
                fill="none"
                stroke="var(--muted-foreground)"
                strokeWidth={1.5}
                strokeDasharray={line.dashed ? "5 4" : undefined}
              />
            ))}
            {layout.cards.map(({ id, x, y }) => {
              const person = persons.get(id);
              if (!person) return null;
              const type = person.world?.characterType;
              const nameLines = wrapName(person.name, 7.4);
              const selected = id === selectedId;
              const middle = y + CARD_HEIGHT / 2 - (type ? 6 : 0);
              return (
                <g
                  key={id}
                  role="button"
                  tabIndex={0}
                  aria-label={person.name}
                  aria-pressed={selected}
                  className="group cursor-pointer outline-none"
                  onClick={() => onSelect(id)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onSelect(id);
                  }}
                >
                  <title>{person.name}</title>
                  <rect
                    x={x}
                    y={y}
                    width={CARD_WIDTH}
                    height={CARD_HEIGHT}
                    rx={6}
                    fill="var(--surface)"
                    data-selected={selected || undefined}
                    stroke={selected ? "var(--primary)" : "var(--border)"}
                    strokeWidth={selected ? 2.5 : 1.5}
                    className="group-focus-visible:stroke-primary group-focus-visible:stroke-[2.5]"
                  />
                  {nameLines.map((text, i) => (
                    <text
                      key={i}
                      x={x + CARD_WIDTH / 2}
                      y={middle + (i - (nameLines.length - 1) / 2) * 16 + 5}
                      textAnchor="middle"
                      fontSize={nameLines.length > 1 ? 13 : 15}
                      fill="var(--foreground)"
                    >
                      {text}
                    </text>
                  ))}
                  {type && (
                    <text
                      x={x + CARD_WIDTH / 2}
                      y={y + CARD_HEIGHT - 5}
                      textAnchor="middle"
                      fontSize={10}
                      fill="var(--muted-foreground)"
                    >
                      {type.toUpperCase()}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>
    </div>
  );
}
