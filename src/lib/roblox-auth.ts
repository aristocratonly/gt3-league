import { supabase } from "./supabase";

const AUTHORIZE_URL = "https://apis.roblox.com/oauth/v1/authorize";
const VERIFIER_KEY = "roblox_pkce_verifier";
const STATE_KEY = "roblox_oauth_state";

function base64url(bytes: ArrayBuffer | Uint8Array) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return btoa(String.fromCharCode(...arr)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(len = 48) {
  return base64url(crypto.getRandomValues(new Uint8Array(len)));
}

/** Перенаправляет на страницу входа Roblox. */
export async function startRobloxLogin() {
  const verifier = randomString();
  const state = randomString(16);
  const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: process.env.NEXT_PUBLIC_ROBLOX_CLIENT_ID ?? "",
    redirect_uri: process.env.NEXT_PUBLIC_ROBLOX_REDIRECT_URI ?? "",
    response_type: "code",
    scope: "openid profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  window.location.href = `${AUTHORIZE_URL}?${params}`;
}

const ERRORS: Record<string, string> = {
  banned: "Ваш аккаунт заблокирован в лиге.",
  state_mismatch: "Ошибка безопасности входа. Попробуйте ещё раз.",
  redirect_not_allowed: "Адрес возврата не разрешён в настройках сервера.",
};

/** Завершает вход на странице /auth/callback. */
export async function finishRobloxLogin(search: URLSearchParams) {
  const code = search.get("code");
  const state = search.get("state");
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  if (search.get("error")) throw new Error("Вход отменён.");
  if (!code || !verifier || state !== sessionStorage.getItem(STATE_KEY)) throw new Error(ERRORS.state_mismatch);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);

  const { data, error } = await supabase.functions.invoke(process.env.NEXT_PUBLIC_AUTH_FUNCTION || "roblox-auth", {
    body: { code, code_verifier: verifier, redirect_uri: process.env.NEXT_PUBLIC_ROBLOX_REDIRECT_URI },
  });
  if (error || !data?.token_hash) {
    let reason: string | undefined = data?.error;
    let detail: string | undefined = data?.detail;
    try {
      const body = await (error as { context?: Response })?.context?.json();
      reason = reason ?? body?.error; detail = detail ?? body?.detail;
    } catch {}
    if (!reason && error) detail = detail ?? (error as Error).message;
    console.error("roblox login failed", reason, detail);
    // код и пояснение сервера показываем, чтобы по скриншоту было видно причину
    const extra = [reason, detail].filter(Boolean).join(": ").slice(0, 300);
    throw new Error((reason && ERRORS[reason]) ?? `Не удалось войти через Roblox.${extra ? ` (${extra})` : ""}`);
  }

  const { error: otpErr } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" });
  if (otpErr) throw new Error("Не удалось создать сессию.");
}
