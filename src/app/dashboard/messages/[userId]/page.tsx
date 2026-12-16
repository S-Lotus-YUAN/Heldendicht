import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, getCurrentProfile } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { getMessageAttachmentSignedUrl } from "@/lib/messageAttachments";
import { Avatar } from "@/components/Avatar";
import { MessageThread } from "./MessageThread";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/messages/[userId]">): Promise<Metadata> {
  const { userId } = await params;
  const supabase = await createClient();
  const { data: counterpart } = await supabase
    .from("profiles")
    .select("display_name, username, email")
    .eq("id", userId)
    .maybeSingle();
  if (!counterpart) return {};
  const name = counterpart.display_name || counterpart.username || counterpart.email || "使用者";
  return { title: `${name} ｜ 私訊` };
}

export default async function MessageThreadPage({
  params,
}: PageProps<"/dashboard/messages/[userId]">) {
  const { userId } = await params;
  const user = await requireUser();
  const supabase = await createClient();

  const [{ data: counterpart }, myProfile] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, username, display_name, email, avatar_path")
      .eq("id", userId)
      .maybeSingle(),
    getCurrentProfile(),
  ]);

  if (!counterpart) notFound();

  const counterpartAvatarUrl = getProfileMediaPublicUrl(counterpart.avatar_path);
  const myAvatarUrl = getProfileMediaPublicUrl(myProfile?.avatar_path ?? null);

  // 進到對話串就把對方傳給我、還沒讀的訊息標記已讀。
  await supabase
    .from("direct_messages")
    .update({ read_at: new Date().toISOString() })
    .eq("sender_id", counterpart.id)
    .eq("recipient_id", user.id)
    .is("read_at", null);

  const { data: messages } = await supabase
    .from("direct_messages")
    .select(
      "id, sender_id, content, created_at, direct_message_attachments(id, storage_path, file_name, content_type, file_size, kind)",
    )
    .or(
      `and(sender_id.eq.${user.id},recipient_id.eq.${counterpart.id}),and(sender_id.eq.${counterpart.id},recipient_id.eq.${user.id})`,
    )
    .order("created_at", { ascending: true });

  const messagesWithAttachmentUrls = await Promise.all(
    (messages ?? []).map(async (m) => ({
      ...m,
      attachments: await Promise.all(
        m.direct_message_attachments.map(async (a) => ({
          ...a,
          url: await getMessageAttachmentSignedUrl(
            a.storage_path,
            a.kind === "file" ? a.file_name : undefined,
          ),
        })),
      ),
    })),
  );

  const label =
    counterpart.display_name || counterpart.username || counterpart.email || "未知使用者";

  const initialMessages = messagesWithAttachmentUrls.map((m) => ({
    id: m.id,
    isMine: m.sender_id === user.id,
    content: m.content,
    displayTime: new Date(m.created_at).toLocaleString("zh-TW"),
    attachments: m.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      fileName: a.file_name,
      url: a.url,
      fileSize: a.file_size,
    })),
  }));

  return (
    <div>
      <Link href="/dashboard/messages" className="text-sm text-muted-foreground hover:underline">
        ← 私訊
      </Link>
      <div className="mt-2 flex items-center gap-2">
        <Avatar url={counterpartAvatarUrl} />
        <h1 className="text-2xl font-semibold">
          {counterpart.username ? (
            <Link href={`/u/${counterpart.username}`} className="hover:underline">
              {label}
            </Link>
          ) : (
            label
          )}
        </h1>
      </div>

      <MessageThread
        initialMessages={initialMessages}
        recipientId={counterpart.id}
        myAvatarUrl={myAvatarUrl}
        counterpartAvatarUrl={counterpartAvatarUrl}
      />
    </div>
  );
}
