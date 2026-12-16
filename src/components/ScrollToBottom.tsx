"use client";

import { useEffect, useRef } from "react";

/**
 * 掛載時把自己捲到可視範圍——放在訊息串最後一則的後面,讓使用者一進
 * 對話串就看到最新訊息,而不是捲在最上面的第一則。傳 key 讓訊息數量變
 * 動時(傳了新訊息、切換對話對象)強制重新掛載,再捲一次。
 */
export function ScrollToBottom() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.scrollIntoView({ block: "end" });
  }, []);

  return <div ref={ref} />;
}
