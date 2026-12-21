import {
  siBluesky,
  siDiscord,
  siFacebook,
  siGithub,
  siInstagram,
  siKofi,
  siPatreon,
  siPixiv,
  siPlurk,
  siThreads,
  siTumblr,
  siTwitch,
  siX,
  siYoutube,
  type SimpleIcon,
} from "simple-icons";
import type { SocialPlatformKey } from "@/lib/socialLinks";

/**
 * 內建社群平台的預設單色 logo(simple-icons,CC0 授權)。顏色跟著文字色走
 * (currentColor),深淺色主題都看得清楚;沒有對應 logo 的平台(個人網站、
 * 其他連結)用一般的連結符號代替。使用者上傳的圖示永遠優先,這個元件只是
 * 沒有上傳時的後備。
 */
const PLATFORM_ICONS: Partial<Record<SocialPlatformKey, SimpleIcon>> = {
  x: siX,
  instagram: siInstagram,
  threads: siThreads,
  facebook: siFacebook,
  plurk: siPlurk,
  bluesky: siBluesky,
  discord: siDiscord,
  youtube: siYoutube,
  twitch: siTwitch,
  pixiv: siPixiv,
  tumblr: siTumblr,
  patreon: siPatreon,
  kofi: siKofi,
  github: siGithub,
};

export function SocialPlatformIcon({
  platform,
  className = "h-4 w-4",
}: {
  platform: SocialPlatformKey;
  className?: string;
}) {
  const icon = PLATFORM_ICONS[platform];
  if (!icon) {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={className}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      role="img"
      aria-hidden="true"
      className={className}
      fill="currentColor"
    >
      <path d={icon.path} />
    </svg>
  );
}
