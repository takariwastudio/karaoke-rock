-- Versión de Karaoke en YouTube elegida al pedir canción (flujo híbrido Spotify + YouTube)
-- Ejecutar en Supabase → SQL Editor (es idempotente).

alter table public.song_queue
  add column if not exists youtube_video_id text,
  add column if not exists youtube_title text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'song_queue_youtube_video_id_valid'
  ) then
    alter table public.song_queue
      add constraint song_queue_youtube_video_id_valid
      check (
        youtube_video_id is null
        or youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'
      ) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'song_queue_youtube_title_len'
  ) then
    alter table public.song_queue
      add constraint song_queue_youtube_title_len
      check (
        youtube_title is null
        or char_length(youtube_title) <= 200
      ) not valid;
  end if;
end $$;
