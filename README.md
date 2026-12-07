# IMF — International Motorsport Federation

Сайт International Motorsport Federation (IMF) в Roblox: Next.js (статический экспорт → GitHub Pages) + Supabase.

## Настройка

1. **Supabase:** создать проект, выполнить `supabase/migrations/0001_init.sql` в SQL Editor.
2. **Roblox OAuth:** create.roblox.com → Credentials → OAuth 2.0 Apps → создать приложение.
   - Scopes: `openid`, `profile`
   - Redirect URL: `http://localhost:3000/auth/callback/` и адрес сайта на GitHub Pages `.../auth/callback/`
3. **Edge Function:**
   ```
   supabase functions deploy roblox-auth --no-verify-jwt
   supabase secrets set ROBLOX_CLIENT_ID=... ROBLOX_CLIENT_SECRET=... \
     ALLOWED_REDIRECTS=http://localhost:3000/auth/callback/,https://USER.github.io/REPO/auth/callback/ \
     ADMIN_ROBLOX_IDS=ВАШ_ROBLOX_ID
   ```
4. **Локально:** `cp .env.example .env.local`, заполнить, `npm run dev`.
5. **GitHub Pages:** Settings → Pages → Source: GitHub Actions. В Settings → Variables добавить переменные из `.env.example` (`NEXT_PUBLIC_BASE_PATH=/REPO`).
