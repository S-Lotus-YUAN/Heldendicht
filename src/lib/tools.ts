/** 小工具總覽頁(/tools)的清單。新增一個工具就在這裡加一筆。 */
export type SiteTool = { href: string; title: string; description: string };

export const SITE_TOOLS: SiteTool[] = [
  {
    href: "/tools/chat",
    title: "角色對話畫面",
    description: "替角色寫一段訊息往來,做成聊天畫面的圖片下載。",
  },
  {
    href: "/tools/family-tree",
    title: "家族樹產生器",
    description: "從世界觀的角色關係線排出家族樹,也可以自己加人物,下載成圖片。",
  },
];
