"use client";

import { OrderedContentEditor, type OrderedContentItem } from "@/components/OrderedContentEditor";
import type { MarkdownImageUploadResult } from "@/components/MarkdownToolbar";
import {
  createFeatureCardImageUploadTicket,
  createSiteFeatureCard,
  deleteSiteFeatureCard,
  moveSiteFeatureCard,
  updateSiteFeatureCard,
} from "@/lib/actions/siteFeatureCards";
import { uploadToSignedTicket } from "@/lib/clientUpload";
import { downscaleImageIfNeeded } from "@/lib/imageResize";
import { getProfileMediaPublicUrl, PROFILE_MEDIA_BUCKET } from "@/lib/profileMedia";

async function uploadImage(original: File): Promise<MarkdownImageUploadResult> {
  const file = await downscaleImageIfNeeded(original);
  const ticket = await createFeatureCardImageUploadTicket(file.type, file.size);
  if ("error" in ticket) return ticket;
  const { error } = await uploadToSignedTicket(PROFILE_MEDIA_BUCKET, ticket, file);
  if (error) return { error };
  const alt = original.name.replace(/\.[^.]+$/, "").replace(/[[\]]/g, "");
  return { token: `![${alt}](${getProfileMediaPublicUrl(ticket.path)})` };
}

/** 首頁「推薦與分享」卡片:每張都是一篇可以放圖的短文章。 */
export function FeatureCardsEditor({ items }: { items: OrderedContentItem[] }) {
  return (
    <OrderedContentEditor
      items={items}
      createAction={createSiteFeatureCard}
      updateAction={updateSiteFeatureCard}
      onDelete={deleteSiteFeatureCard}
      onMove={moveSiteFeatureCard}
      newLabel="新增卡片"
      newLabelPlaceholder="例如「這個梗你聽過嗎」"
      emptyText="還沒有設定任何推薦/分享卡片,首頁不會顯示這個區塊。"
      noun="卡片"
      contentPlaceholder="內文。可以分段、加小標題,用上面的按鈕在段落之間插入圖片"
      contentRows={10}
      itemHrefBase="/posts"
      allowImageUrl
      onUploadImage={uploadImage}
    />
  );
}
