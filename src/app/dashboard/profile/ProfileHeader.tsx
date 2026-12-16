import Link from "next/link";
import { ProfileTabs } from "@/components/ProfileTabs";

export function ProfileHeader({ username }: { username: string | null }) {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">個人頁面</h1>
        {username ? (
          <Link href={`/u/${username}`} className="text-sm underline">
            查看公開頁面 →
          </Link>
        ) : (
          <span className="text-sm text-muted-foreground">
            設定網址代號後才會有公開頁面
          </span>
        )}
      </div>
      <div className="mt-4">
        <ProfileTabs />
      </div>
    </>
  );
}
