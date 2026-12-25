import { createClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/database.types.ts";

/** 只給測試用。 */
export type Row = Record<string, unknown>;

/** 假的 PostgREST:支援匯出用到的 eq、gt、in、order、limit。 */
export function fakeClient(tables: Record<string, Row[]>, failOn = "") {
  return createClient<Database>("http://localhost", "anon", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const table = url.pathname.split("/").pop() ?? "";
        if (table === failOn) return Response.json({ message: "timeout" }, { status: 500 });
        let rows = tables[table] ?? [];
        for (const [key, filter] of url.searchParams) {
          if (["select", "order", "limit", "or"].includes(key) || key.includes(".")) continue;
          const [, op, value] = /^(\w+)\.(.*)$/.exec(filter)!;
          const values = value.replace(/^\(|\)$/g, "").split(",");
          rows = rows.filter((r) =>
            op === "gt" ? String(r[key]) > value : r[key] === undefined || values.includes(String(r[key])),
          );
        }
        const key = url.searchParams.get("order")?.split(".")[0] ?? "id";
        rows = [...rows].sort((a, b) => (String(a[key]) < String(b[key]) ? -1 : 1));
        const single = new Headers(init?.headers).get("accept")?.includes("object");
        if (single) return Response.json(rows[0]);
        return Response.json(rows.slice(0, Number(url.searchParams.get("limit") ?? 1000)));
      },
    },
  });
}
