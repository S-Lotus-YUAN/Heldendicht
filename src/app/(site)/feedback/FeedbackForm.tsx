"use client";

import { useActionState } from "react";
import { createFeedback, type FeedbackFormState } from "@/lib/actions/feedback";
import {
  FEEDBACK_CATEGORY_LABEL,
  FEEDBACK_CONTENT_MAX,
  FEEDBACK_PAGE_URL_MAX,
} from "@/lib/feedbackLabels";
import type { FeedbackCategory } from "@/lib/supabase/database.types";

type FormValues = { category: string; content: string; pageUrl: string };
type State = { result: FeedbackFormState; values: FormValues; attempt: number };

const EMPTY: FormValues = { category: "bug", content: "", pageUrl: "" };
const FIELD_CLASS = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-base sm:text-sm";

export function FeedbackForm() {
  const [state, formAction, pending] = useActionState(
    // React 送出後會清空表單,沒送成功時要把填過的內容放回去。
    async (prev: State, formData: FormData): Promise<State> => {
      const result = await createFeedback(prev.result, formData);
      const sent = result !== undefined && "success" in result;
      return {
        result,
        values: sent
          ? EMPTY
          : {
              category: String(formData.get("category") ?? "bug"),
              content: String(formData.get("content") ?? ""),
              pageUrl: String(formData.get("pageUrl") ?? ""),
            },
        attempt: prev.attempt + 1,
      };
    },
    { result: undefined, values: EMPTY, attempt: 0 },
  );
  const { result, values, attempt } = state;
  const fieldErrors = result && "fieldErrors" in result ? result.fieldErrors : {};

  return (
    <form action={formAction} key={attempt} className="flex flex-col gap-4">
      {result && "success" in result && (
        <p role="status" className="text-sm text-success">
          已送出,謝謝你的意見。
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="feedback-category" className="text-sm font-medium">
          類別
        </label>
        <select
          id="feedback-category"
          name="category"
          defaultValue={values.category}
          className={FIELD_CLASS}
        >
          {(Object.keys(FEEDBACK_CATEGORY_LABEL) as FeedbackCategory[]).map((key) => (
            <option key={key} value={key}>
              {FEEDBACK_CATEGORY_LABEL[key]}
            </option>
          ))}
        </select>
        {fieldErrors.category && <p className="text-sm text-danger">{fieldErrors.category[0]}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="feedback-content" className="text-sm font-medium">
          內容
        </label>
        <textarea
          id="feedback-content"
          name="content"
          rows={6}
          required
          maxLength={FEEDBACK_CONTENT_MAX}
          defaultValue={values.content}
          placeholder="發生了什麼事,或想要什麼功能?"
          className={FIELD_CLASS}
        />
        {fieldErrors.content && <p className="text-sm text-danger">{fieldErrors.content[0]}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="feedback-page" className="text-sm font-medium">
          相關頁面網址(可不填)
        </label>
        <input
          id="feedback-page"
          name="pageUrl"
          type="text"
          inputMode="url"
          autoComplete="off"
          maxLength={FEEDBACK_PAGE_URL_MAX}
          defaultValue={values.pageUrl}
          className={FIELD_CLASS}
        />
        {fieldErrors.pageUrl && <p className="text-sm text-danger">{fieldErrors.pageUrl[0]}</p>}
      </div>

      {result && "error" in result && (
        <p role="alert" className="text-sm text-danger">
          {result.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-fit rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground transition hover:bg-primary-hover disabled:opacity-50"
      >
        {pending ? "送出中…" : "送出"}
      </button>
    </form>
  );
}
