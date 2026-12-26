import Link from "next/link";

export type ProfileName = {
  display_name: string | null;
  username: string | null;
};

/**
 * 使用者名稱,有公開個人頁面就連過去。username 是選填的網址代號,沒設定
 * 的人沒有 /u/[username] 可以連,只顯示純文字。
 */
export function ProfileNameLink({ profile }: { profile: ProfileName | null | undefined }) {
  const label = profile?.display_name || profile?.username || "未知";
  if (!profile?.username) return <>{label}</>;
  return (
    <Link href={`/u/${profile.username}`} className="underline hover:no-underline">
      {label}
    </Link>
  );
}
