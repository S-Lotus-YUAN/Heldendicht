"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * 這一區頁面出錯時的備援畫面。沒有它的話,任何一個伺服器端查詢丟錯,
 * 使用者看到的就是整頁壞掉;有了它,頁首與外框保留,只替換內容區,
 * 並提供「重試」。注意這個 Next.js 版本的重試函式叫 retry,不是舊版的 reset。
 */
export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center"
    >
      <h1 className="font-display text-3xl font-bold tracking-tight">這個頁面暫時出了問題</h1>
      <p className="mt-4 max-w-md text-muted-foreground">
        可能是網路不穩或伺服器忙碌，你的資料沒有遺失。請重試一次，若一直發生再回報給站務。
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="min-h-11 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary-hover"
        >
          重試
        </button>
        <Link
          href="/dashboard"
          className="inline-flex min-h-11 items-center rounded-lg border border-border px-5 py-2.5 text-sm font-medium transition hover:bg-surface"
        >
          回後台首頁
        </Link>
      </div>
    </div>
  );
}
