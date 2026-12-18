import type { Metadata } from "next";
import { requireUser } from "@/lib/dal";
import { loadFollowingFeed } from "@/lib/actions/profilePosts";
import { FollowingFeedList } from "./FollowingFeedList";

export const metadata: Metadata = { title: "關注動態" };

/**
 * 自己 + 所有追蹤中的人的動態混在一起,照時間排序——跟某個人的「動態牆」
 * (/u/[username]/posts、dashboard 的「我的動態」)不一樣,這裡是跨多個
 * 作者的彙整清單,所以不能直接用 ProfilePostsList 內建的「同一個作者往前
 * 翻頁」游標查詢,翻頁邏輯另外在這個頁面自己處理。
 */
export default async function FollowingFeedPage() {
  const user = await requireUser();
  const { posts, hasMore, images } = await loadFollowingFeed();

  return (
    <div className="mx-auto w-full max-w-xl">
      <h1 className="text-2xl font-semibold">關注動態</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        你自己發布的,加上你追蹤的人發布的動態,照時間排序。
      </p>
      <div className="mt-6">
        <FollowingFeedList
          viewerId={user.id}
          initialPosts={posts}
          initialHasMore={hasMore}
          initialImages={images}
        />
      </div>
    </div>
  );
}
