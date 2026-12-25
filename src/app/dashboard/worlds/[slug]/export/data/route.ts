import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/dal";
import {
  loadChapterPage,
  loadNodePage,
  loadSubmissionPage,
  loadSupplementPage,
  loadWorldPart,
} from "@/lib/export/data";
import { FILES_PER_REQUEST, parseFileKey } from "@/lib/export/fileRef";
import { resolveExportFiles } from "@/lib/export/files";
import { ExportQueryError } from "@/lib/export/query";
import { createSignedUrlMap } from "@/lib/storageSigning";
import { createClient } from "@/lib/supabase/server";

const SIGNED_URL_SECONDS = 600;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * 匯出用的分頁資料。瀏覽器照 next 一頁一頁讀,再自己打包。
 * part=files 則是把 file 參數列出的檔案換成短效期網址。
 * 全部用登入者自己的 client 讀,每一頁都重查成員身分和授權。
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/dashboard/worlds/[slug]/export/data">,
) {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

  const { slug } = await params;
  const user = await requireUser();
  const part = request.nextUrl.searchParams.get("part");
  const mode = request.nextUrl.searchParams.get("mode") ?? "world";
  const after = request.nextUrl.searchParams.get("after");
  if (after !== null && !UUID.test(after)) return reply({ error: "參數錯誤" }, 400);

  if (mode !== "world" && mode !== "mine") return reply({ error: "參數錯誤" }, 400);

  const supabase = await createClient();
  const { data: world, error } = await supabase
    .from("worlds")
    .select("id, is_solo")
    .eq("slug", slug)
    .maybeSingle();
  if (error) return reply({ error: "讀取失敗" }, 500);
  if (!world) return reply({ error: "找不到這個世界觀" }, 404);

  try {
    if (part === "files") {
      const refs = request.nextUrl.searchParams.getAll("file").map(parseFileKey);
      const valid = refs.filter((ref) => ref !== null);
      if (valid.length !== refs.length || refs.length > FILES_PER_REQUEST) {
        return reply({ error: "參數錯誤" }, 400);
      }
      const files = await resolveExportFiles(supabase, world, user.id, valid, mode);
      if (files === null) return reply({ error: "只有成員可以匯出" }, 403);
      const urls: Record<string, string> = {};
      await Promise.all(
        [...new Set(files.map((f) => f.bucket))].map(async (bucket) => {
          const inBucket = files.filter((f) => f.bucket === bucket);
          const signed = await createSignedUrlMap(
            bucket,
            inBucket.map((f) => f.path),
            SIGNED_URL_SECONDS,
          );
          for (const f of inBucket) {
            const url = signed.get(f.path);
            if (url) urls[f.key] = url;
          }
        }),
      );
      return reply({ urls });
    }

    let result: object | null | undefined;
    if (part === "world") result = await loadWorldPart(supabase, world, user.id, mode);
    else if (part === "nodes") result = await loadNodePage(supabase, world, user.id, after, mode);
    else if (part === "chapters") {
      result = await loadChapterPage(supabase, world, user.id, after, mode);
    } else if (part === "supplements" && mode === "mine") {
      result = await loadSupplementPage(supabase, world, user.id, after);
    } else if (part === "submissions" && mode === "mine") {
      result = await loadSubmissionPage(supabase, world, user.id, after);
    }
    if (result === undefined) return reply({ error: "參數錯誤" }, 400);
    if (result === null) return reply({ error: "只有成員可以匯出" }, 403);
    return reply(result);
  } catch (cause) {
    if (!(cause instanceof ExportQueryError)) throw cause;
    console.error(cause);
    return reply({ error: "讀取失敗" }, 500);
  }
}
