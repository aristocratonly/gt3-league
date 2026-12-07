// Supabase Edge Function: вход через Roblox OAuth 2.0 (PKCE).
// Клиент присылает { code, code_verifier, redirect_uri }.
// Функция меняет code на токен Roblox, берёт профиль, создаёт/обновляет
// пользователя Supabase и возвращает token_hash для supabase.auth.verifyOtp().
//
// Секреты (supabase secrets set ...):
//   ROBLOX_CLIENT_ID, ROBLOX_CLIENT_SECRET, ALLOWED_REDIRECTS (через запятую),
//   ADMIN_ROBLOX_IDS (через запятую: эти Roblox ID получают роль admin)
// SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY доступны автоматически.

import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const { code, code_verifier, redirect_uri } = await req.json();
    if (!code || !code_verifier || !redirect_uri) return json({ error: "bad_request" }, 400);

    const norm = (u: string) => u.trim().replace(/\/+$/, "");
    const allowed = [
      "http://localhost:3000/auth/callback",
      ...(Deno.env.get("ALLOWED_REDIRECTS") ?? "").split(/[,\s]+/),
    ].map(norm).filter(Boolean);
    if (!allowed.includes(norm(redirect_uri))) {
      return json({ error: "redirect_not_allowed", detail: redirect_uri }, 400);
    }

    // 1. code -> access_token
    const tokenRes = await fetch("https://apis.roblox.com/oauth/v1/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        code_verifier,
        redirect_uri,
        client_id: (Deno.env.get("ROBLOX_CLIENT_ID") ?? "").trim(),
        client_secret: (Deno.env.get("ROBLOX_CLIENT_SECRET") ?? "").trim(),
      }),
    });
    if (!tokenRes.ok) {
      const detail = await tokenRes.text();
      const cid = Deno.env.get("ROBLOX_CLIENT_ID") ?? "";
      const sec = Deno.env.get("ROBLOX_CLIENT_SECRET") ?? "";
      console.error("roblox_token_failed", tokenRes.status, detail,
        `client_id_len=${cid.length} client_id_trimmed_eq=${cid === cid.trim()} secret_len=${sec.length} secret_prefix_ok=${sec.trim().startsWith("RBX-")} secret_trimmed_eq=${sec === sec.trim()}`);
      return json({ error: "roblox_token_failed", detail }, 401);
    }
    const { access_token } = await tokenRes.json();

    // 2. Профиль Roblox
    const infoRes = await fetch("https://apis.roblox.com/oauth/v1/userinfo", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!infoRes.ok) {
      console.error("roblox_userinfo_failed", infoRes.status, await infoRes.text());
      return json({ error: "roblox_userinfo_failed" }, 401);
    }
    const info = await infoRes.json() as {
      sub: string; preferred_username?: string; nickname?: string; name?: string; picture?: string;
    };
    const robloxId = info.sub;
    const username = info.preferred_username ?? info.nickname ?? `roblox_${robloxId}`;

    // 3. Пользователь Supabase (служебный email, наружу не показывается)
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });
    const email = `roblox_${robloxId}@roblox.users.local`;

    const { data: existing } = await admin.from("profiles").select("id, is_banned").eq("roblox_id", robloxId).maybeSingle();
    if (existing?.is_banned) return json({ error: "banned" }, 403);

    let userId = existing?.id as string | undefined;
    if (!userId) {
      const { data: created, error } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { roblox_id: robloxId, username },
      });
      if (error && !String(error.message).includes("already")) throw error;
      userId = created?.user?.id;
      if (!userId) {
        // пользователь в auth есть, профиля нет — находим по email
        const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email });
        userId = link?.user?.id;
      }
    }

    const adminIds = (Deno.env.get("ADMIN_ROBLOX_IDS") ?? "").split(/[,\s]+/).filter(Boolean);
    const profile: Record<string, unknown> = {
      id: userId,
      roblox_id: Number(robloxId),
      username,
      avatar_url: info.picture ?? null,
    };
    if (!existing) profile.display_name = info.name ?? info.nickname ?? username;
    if (!existing) profile.roles = adminIds.includes(robloxId) ? ["admin", "driver"] : ["driver"];

    const { error: upErr } = await admin.from("profiles").upsert(profile, { onConflict: "id" });
    if (upErr) throw upErr;

    // 4. Одноразовый токен для входа на клиенте
    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkErr) throw linkErr;

    return json({ token_hash: link.properties.hashed_token });
  } catch (e) {
    console.error(e);
    // ошибки PostgREST — простые объекты: String(e) дал бы «[object Object]»
    const o = e as { message?: string; code?: string; details?: string; hint?: string };
    const detail = o?.message ? [o.code, o.message, o.details, o.hint].filter(Boolean).join(" | ") : String(e);
    return json({ error: "internal", detail }, 500);
  }
});
