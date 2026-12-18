import type { Metadata } from "next";
import { UserSearchBox } from "@/components/UserSearchBox";

export const metadata: Metadata = { title: "訊息" };

/**
 * 還沒選擇任何對話時,右側顯示的空狀態——對話清單本身在 layout.tsx
 * (左側側欄),不在這裡重複渲染。手機寬度下這頁會被 MessagesShell
 * 隱藏,直接看到的是側欄清單。
 */
export default function MessagesIndexPage() {
  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface p-4">
      <UserSearchBox />
      <div className="flex flex-1 items-center justify-center text-center">
        <p className="text-sm text-muted-foreground">
          從左側選一個對話開始,或在上面搜尋使用者傳新訊息。
        </p>
      </div>
    </div>
  );
}
