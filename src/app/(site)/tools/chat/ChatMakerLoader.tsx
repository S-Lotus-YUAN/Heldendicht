"use client";

import dynamic from "next/dynamic";

// 初始內容來自 localStorage、畫面靠 canvas,伺服器端沒有東西可以先畫。
export const ChatMakerLoader = dynamic(() => import("./ChatMaker").then((m) => m.ChatMaker), {
  ssr: false,
  loading: () => <p className="mt-8 text-sm text-muted-foreground">載入中…</p>,
});
