import { visibilityLabel, type ContentVisibility } from "@/lib/contentVisibility";

/** 新增表單用的可見範圍欄位;建立後的調整走 VisibilityControl。 */
export function VisibilitySelect({
  options,
  isSolo,
}: {
  options: ContentVisibility[];
  isSolo: boolean;
}) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      可見範圍
      <select
        name="visibility"
        defaultValue={options[0]}
        className="rounded-lg border border-border bg-surface px-3 py-1.5"
      >
        {options.map((v) => (
          <option key={v} value={v}>
            {visibilityLabel(v, isSolo)}
          </option>
        ))}
      </select>
    </label>
  );
}
