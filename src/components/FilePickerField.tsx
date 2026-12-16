"use client";

import { forwardRef, useEffect, useId, useRef, useState } from "react";

type FilePickerFieldProps = {
  name?: string;
  accept?: string;
  required?: boolean;
  multiple?: boolean;
  label?: string;
  className?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

/**
 * 原生 <input type="file"> 在手機瀏覽器上常常只剩純文字(「選擇檔案/
 * 未選擇任何檔案」),看不出是個按鈕。這裡把真正的 input 視覺隱藏,改用
 * 樣式跟站內按鈕一致的 <label> 來觸發同一個 input(label+for 原生就能
 * 開檔案選擇窗,不用另外寫 onClick),並自己追蹤選到的檔名顯示出來。
 * name/accept/required/multiple 照舊傳給底下的 input,表單送出(含
 * FormData 的 namedItem("file") 讀法)行為完全不變。監聽所在表單的
 * reset 事件,讓外部呼叫 formRef.current?.reset() 時這裡顯示的檔名也
 * 會跟著清掉,不會留著舊檔名。
 */
export const FilePickerField = forwardRef<HTMLInputElement, FilePickerFieldProps>(
  function FilePickerField(
    { name, accept, required, multiple, label = "選擇檔案", className, onChange },
    forwardedRef,
  ) {
    const id = useId();
    const localRef = useRef<HTMLInputElement>(null);
    const [fileNames, setFileNames] = useState<string | null>(null);

    useEffect(() => {
      const form = localRef.current?.form;
      if (!form) return;
      const handleReset = () => setFileNames(null);
      form.addEventListener("reset", handleReset);
      return () => form.removeEventListener("reset", handleReset);
    }, []);

    return (
      <span className={"inline-flex min-w-0 items-center gap-2 " + (className ?? "")}>
        <label
          htmlFor={id}
          className="shrink-0 cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-sm transition hover:bg-muted"
        >
          {label}
        </label>
        <input
          ref={(node) => {
            localRef.current = node;
            if (typeof forwardedRef === "function") forwardedRef(node);
            else if (forwardedRef) forwardedRef.current = node;
          }}
          id={id}
          type="file"
          name={name}
          accept={accept}
          required={required}
          multiple={multiple}
          className="sr-only"
          onChange={(e) => {
            const files = e.target.files;
            setFileNames(
              files && files.length > 0 ? Array.from(files).map((f) => f.name).join(", ") : null,
            );
            onChange?.(e);
          }}
        />
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          {fileNames ?? "未選擇任何檔案"}
        </span>
      </span>
    );
  },
);
