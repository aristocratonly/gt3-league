-- 0022: ссылка на трансляцию этапа (YouTube или Twitch)
alter table public.events add column if not exists stream_url text;
notify pgrst, 'reload schema';
