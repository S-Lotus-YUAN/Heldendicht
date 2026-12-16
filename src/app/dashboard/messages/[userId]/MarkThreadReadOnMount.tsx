"use client";

import { useEffect } from "react";
import { markThreadRead } from "@/lib/actions/messages";

/**
 * 掛載時(也就是真的進到這個對話串時)才透過 server action 標記已讀,
 * 不卡在頁面 render 的過程裡——見 markThreadRead 的說明。
 */
export function MarkThreadReadOnMount({ counterpartId }: { counterpartId: string }) {
  useEffect(() => {
    void markThreadRead(counterpartId);
  }, [counterpartId]);

  return null;
}
