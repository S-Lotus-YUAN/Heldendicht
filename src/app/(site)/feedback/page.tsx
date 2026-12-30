import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser, requireUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { FEEDBACK_CATEGORY_LABEL, FEEDBACK_STATUS_LABEL } from "@/lib/feedbackLabels";
import { formatTaipeiDateTime } from "@/lib/taipeiTime";
import { FeedbackForm } from "./FeedbackForm";

export const metadata: Metadata = { title: "意見反映" };

/**
 * 向站務反映意見。要登入才能送出:沒登入就能寫入的表單會變成垃圾訊息的
 * 入口,而且站務也沒辦法回覆。訪客仍然可以寄信。
 */
export default async function FeedbackPage() {
  const user = await getCurrentUser();

  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-12">
      <h1 className="font-display text-2xl font-semibold">意見反映</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        遇到系統錯誤、看到違規內容,或有想要的功能,都可以在這裡告訴站務。
      </p>
      {user ? <MemberFeedback /> : <GuestNotice />}
    </main>
  );
}

function GuestNotice() {
  return (
    <p className="mt-6 rounded-lg border border-border bg-surface p-4 text-sm">
      請先{" "}
      <Link href="/login?next=/feedback" className="underline underline-offset-2">
        登入
      </Link>{" "}
      再填寫。沒有帳號或無法登入時,請寄信到{" "}
      <a href="mailto:heldendicht.cit@gmail.com" className="underline underline-offset-2">
        heldendicht.cit@gmail.com
      </a>
      。
    </p>
  );
}

async function MemberFeedback() {
  const user = await requireUser();
  const supabase = await createClient();
  // 站務的 RLS 看得到全部,這裡只列自己送出的。
  const { data: items } = await supabase
    .from("site_feedback")
    .select("id, category, content, status, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  return (
    <>
      <p className="mt-1 text-sm text-muted-foreground">
        只有你和站務看得到。需要回覆時,站務會用站內訊息聯絡你。
      </p>
      <div className="mt-6">
        <FeedbackForm />
      </div>

      {items && items.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-lg font-semibold">我送出的意見</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-badge-info-bg px-2 py-0.5 text-badge-info-fg">
                    {FEEDBACK_CATEGORY_LABEL[item.category]}
                  </span>
                  <span
                    className={
                      item.status === "open"
                        ? "rounded-full bg-badge-pending-bg px-2 py-0.5 text-badge-pending-fg"
                        : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-badge-neutral-fg"
                    }
                  >
                    {FEEDBACK_STATUS_LABEL[item.status]}
                  </span>
                  <span className="text-muted-foreground">
                    {formatTaipeiDateTime(item.created_at)}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.content}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
