import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser, getCurrentProfile } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getProfileMediaPublicUrl } from "@/lib/profileMedia";
import { MESSAGE_PAGE_SIZE } from "@/lib/messageAttachments";
import { resolveMessagesForDisplay } from "@/lib/actions/messages";
import { Avatar } from "@/components/Avatar";
import { MessageThread } from "./MessageThread";
import { MarkThreadReadOnMount } from "./MarkThreadReadOnMount";
import { filterUuid } from "@/lib/postgrestFilter";

export async function generateMetadata({
  params,
}: PageProps<"/dashboard/messages/[userId]">): Promise<Metadata> {
  const { userId } = await params;
  const supabase = await createClient();
  const { data: counterpart } = await supabase
    .from("profiles")
    .select("display_name, username")
    .eq("id", userId)
    .maybeSingle();
  if (!counterpart) return {};
  const name = counterpart.display_name || counterpart.username || "使用者";
  return { title: `${name} ｜ 訊息` };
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
      .select("id, username, display_name, avatar_path")
      .eq("id", userId)
      .maybeSingle(),
    getCurrentProfile(),
  ]);

  if (!counterpart) notFound();

  const counterpartAvatarUrl = getProfileMediaPublicUrl(counterpart.avatar_path);
  const myAvatarUrl = getProfileMediaPublicUrl(myProfile?.avatar_path ?? null);

  // 只先撈最近 MESSAGE_PAGE_SIZE 則,避免對話一長每次進來都要整串載入;
  // 多撈一則(+1)用來判斷是否還有更早的訊息,不用另外下一次 count 查詢。
  const { data: messages } = await supabase
    .from("direct_messages")
    .select(
      "id, sender_id, content, created_at, direct_message_attachments(id, storage_path, file_name, content_type, file_size, kind)",
    )
    .or(
      `and(sender_id.eq.${filterUuid(user.id)},recipient_id.eq.${filterUuid(counterpart.id)}),and(sender_id.eq.${filterUuid(counterpart.id)},recipient_id.eq.${filterUuid(user.id)})`,
    )
    .order("created_at", { ascending: false })
    .limit(MESSAGE_PAGE_SIZE + 1);

  const allRows = messages ?? [];
  const hasMoreInitially = allRows.length > MESSAGE_PAGE_SIZE;
  const firstPage = allRows.slice(0, MESSAGE_PAGE_SIZE).reverse();

  const label = counterpart.display_name || counterpart.username || "未知使用者";

  const initialMessages = await resolveMessagesForDisplay(firstPage, user.id);

  return (
    <div className="flex h-full flex-col rounded-lg border border-border bg-surface">
      <MarkThreadReadOnMount counterpartId={counterpart.id} />
      <div className="flex shrink-0 items-center gap-2 border-b border-border p-4">
        <Link
          href="/dashboard/messages"
          aria-label="返回對話列表"
          className="mr-1 text-muted-foreground hover:text-foreground md:hidden"
        >
          ←
        </Link>
        <Avatar url={counterpartAvatarUrl} />
        <h1 className="text-lg font-semibold">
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
        hasMoreInitially={hasMoreInitially}
        recipientId={counterpart.id}
        myAvatarUrl={myAvatarUrl}
        counterpartAvatarUrl={counterpartAvatarUrl}
      />
    </div>
  );
}
