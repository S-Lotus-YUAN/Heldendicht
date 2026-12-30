"use client";

/** 選一張圖的按鈕;整個 label 可以點,也可以用鍵盤聚焦。 */
export function ImageInput({
  label,
  className,
  children,
  onPick,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
  onPick: (file: File) => void;
}) {
  return (
    <label
      title={label}
      className={`relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${className ?? ""}`}
    >
      {children}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        aria-label={label}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // 清掉才能連續選同一個檔案。
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </label>
  );
}
