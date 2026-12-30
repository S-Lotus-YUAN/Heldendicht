import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { unwrapRelation } from "@/lib/unwrapRelation";
import { ChatMakerLoader } from "./ChatMakerLoader";

const DESCRIPTION = "替角色寫一段訊息往來,做成聊天畫面的圖片下載。不用登入也能用。";

export const metadata: Metadata = {
  title: "角色對話畫面",
  description: DESCRIPTION,
  openGraph: {
    title: "角色對話畫面",
    description: DESCRIPTION,
    images: ["/og-default.png"],
  },
};

export default async function ChatToolPage() {
  const user = await getCurrentUser();
  let worlds: { id: string; name: string }[] | null = null;
  if (user) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("world_memberships")
      .select("worlds(id, name)")
      .eq("user_id", user.id)
      .eq("status", "active");
    worlds = (data ?? []).map((m) => unwrapRelation(m.worlds)).filter((w) => w != null);
  }

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      <p className="text-sm text-muted-foreground">
        <Link href="/tools" className="underline underline-offset-2 hover:text-foreground">
          小工具
        </Link>
      </p>
      <h1 className="mt-1 text-2xl font-semibold">角色對話畫面</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        替角色寫一段訊息往來,做成聊天畫面的圖片。內容只存在你的瀏覽器,不會上傳。
      </p>
      <ChatMakerLoader worlds={worlds} />
    </main>
  );
}
