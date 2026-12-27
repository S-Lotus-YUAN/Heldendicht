// 給 e2e 測試用的極簡假 Supabase(只回應導覽「建立世界觀」這段流程需要的
// 幾個 API),讓測試可以在沒有真實資料庫、沒有帳密的環境下跑完整趟導覽。
// 不是完整的 PostgREST 實作:沒特別處理的查詢一律回空陣列/null。
//
// 用法:node e2e/mock-supabase.mjs [port]  (預設 54399)
// 測試用的控制端點(不是 Supabase 的 API):
//   POST /__reset  清掉所有世界觀
//   POST /__seed   放進一個世界觀,body 是 { slug, name, mine, is_public, is_solo, updated_at }
// 環境變數 MOCK_CREATE_DELAY_MS="min,max" 可以讓建立世界觀的回應隨機延遲,
// 模擬正式站的網路時間差,找出時間點相關的競態問題。
import http from "node:http";
import crypto from "node:crypto";

export const MOCK_JWT_SECRET = "heldendicht-e2e-mock-secret";
export const MOCK_USER_ID = "00000000-0000-4000-8000-000000000001";
export const MOCK_OTHER_USER_ID = "00000000-0000-4000-8000-000000000002";
const NOW = new Date().toISOString();

const b64url = (buf) => Buffer.from(buf).toString("base64url");

export function makeAccessToken() {
  const header = { alg: "HS256", typ: "JWT" };
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24;
  const payload = {
    sub: MOCK_USER_ID,
    email: "e2e@example.com",
    role: "authenticated",
    aud: "authenticated",
    exp,
    iat: Math.floor(Date.now() / 1000),
    session_id: "e2e-session",
    app_metadata: {},
    user_metadata: {},
  };
  const body = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = crypto.createHmac("sha256", MOCK_JWT_SECRET).update(body).digest();
  return `${body}.${b64url(sig)}`;
}

export const mockUser = {
  id: MOCK_USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "e2e@example.com",
  app_metadata: {},
  user_metadata: {},
  created_at: NOW,
};

/** @supabase/ssr 存在 cookie 裡的 session 內容(base64url 編碼前)。 */
export function makeSessionCookieValue() {
  const session = {
    access_token: makeAccessToken(),
    refresh_token: "e2e-refresh",
    token_type: "bearer",
    expires_in: 60 * 60 * 24,
    expires_at: Math.floor(Date.now() / 1000) + 60 * 60 * 24,
    user: mockUser,
  };
  return `base64-${b64url(JSON.stringify(session))}`;
}

const profile = {
  id: MOCK_USER_ID,
  username: "e2e",
  display_name: "E2E 測試帳號",
  bio: null,
  avatar_path: null,
  banner_path: null,
  site_role: "user",
  featured_world_id: null,
  created_at: NOW,
  updated_at: NOW,
  is_suspended: false,
  suspended_at: null,
  suspended_by: null,
  suspended_reason: null,
  social_links: null,
};

export function startMockSupabase(port = 54399) {
  /** slug -> world row */
  const worlds = new Map();
  // MOCK_LATENCY_MS:每個 API 請求都多等這麼久,模擬正式站連到 Supabase 的延遲。
  const latency = Number(process.env.MOCK_LATENCY_MS ?? 0);
  const [minDelay, maxDelay] = (process.env.MOCK_CREATE_DELAY_MS ?? "0,0").split(",").map(Number);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname;
    const wantsObject = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    const headers = {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,HEAD,OPTIONS",
      "access-control-expose-headers": "content-range",
    };
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { ...headers, ...extra });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    let raw = "";
    for await (const chunk of req) raw += chunk;

    if (req.method === "OPTIONS") return send(204);
    if (latency > 0) await new Promise((r) => setTimeout(r, latency));

    if (path === "/__reset") {
      worlds.clear();
      return send(200, {});
    }
    if (path === "/__seed") {
      const { mine, ...input } = JSON.parse(raw || "{}");
      worlds.set(input.slug, {
        id: crypto.randomUUID(),
        is_public: true,
        is_solo: false,
        created_at: NOW,
        updated_at: NOW,
        ...input,
        owner_id: mine ? MOCK_USER_ID : MOCK_OTHER_USER_ID,
        profiles: mine
          ? { display_name: profile.display_name, username: profile.username }
          : { display_name: "別的創作者", username: "other" },
      });
      return send(200, {});
    }

    if (path === "/auth/v1/user") return send(200, mockUser);
    if (path.startsWith("/auth/v1/")) return send(200, {});

    if (path.startsWith("/rest/v1/rpc/")) {
      const fn = path.slice("/rest/v1/rpc/".length);
      if (fn === "is_world_staff" || fn === "is_world_admin") return send(200, true);
      if (fn === "is_site_admin") return send(200, false);
      return send(200, null);
    }

    if (path.startsWith("/rest/v1/")) {
      const table = path.slice("/rest/v1/".length);

      if (req.method === "HEAD") return send(200, undefined, { "content-range": "*/0" });

      if (table === "worlds" && req.method === "POST") {
        const input = JSON.parse(raw || "{}");
        const delay = minDelay + Math.random() * (maxDelay - minDelay);
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        if (worlds.has(input.slug)) {
          return send(409, { code: "23505", message: "duplicate key value violates unique constraint" });
        }
        const row = {
          id: crypto.randomUUID(),
          tagline: null,
          description: null,
          banner_path: null,
          icon_path: null,
          social_links: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...input,
          profiles: { display_name: profile.display_name, username: profile.username },
        };
        worlds.set(row.slug, row);
        return send(201, wantsObject ? { slug: row.slug } : [{ slug: row.slug }]);
      }

      let rows = [];
      if (table === "profiles") {
        rows =
          url.searchParams.get("username") === "eq.other"
            ? [{ ...profile, id: MOCK_OTHER_USER_ID, username: "other", display_name: "別的創作者" }]
            : [profile];
      }
      if (table === "worlds") {
        rows = [...worlds.values()];
        for (const column of ["slug", "owner_id", "is_public"]) {
          const [, op, value] = url.searchParams.get(column)?.match(/^(eq|neq)\.(.*)$/) ?? [];
          if (op) rows = rows.filter((w) => (String(w[column]) === value) === (op === "eq"));
        }
        if (url.searchParams.get("order")?.startsWith("updated_at.desc")) {
          rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
        }
        const limit = url.searchParams.get("limit");
        if (limit) rows = rows.slice(0, Number(limit));
      }
      if (table === "world_memberships") {
        rows = [...worlds.values()].filter((w) => w.owner_id === MOCK_USER_ID).map((w) => ({
          role: "admin",
          world_id: w.id,
          worlds: { id: w.id, slug: w.slug, name: w.name, owner_id: w.owner_id },
          world: { slug: w.slug, name: w.name },
        }));
      }

      if (wantsObject) {
        if (rows.length !== 1) {
          return send(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" });
        }
        return send(200, rows[0]);
      }
      return send(200, rows, { "content-range": `0-${Math.max(rows.length - 1, 0)}/${rows.length}` });
    }

    if (path.startsWith("/storage/v1/")) return send(200, []);

    send(404, { message: `mock-supabase: 未處理 ${req.method} ${path}` });
  });

  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 54399);
  await startMockSupabase(port);
  console.log(`mock-supabase listening on http://127.0.0.1:${port}`);
}
