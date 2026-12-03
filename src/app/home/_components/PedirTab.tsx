"use client";
import { useState, useRef, useEffect } from "react";
import {
  Mic,
  Clock,
  Search,
  X,
  ChevronRight,
  ExternalLink,
  AlertTriangle,
  Check,
  Loader2,
} from "lucide-react";
import clsx from "clsx";
import Image from "next/image";
import type {
  SongQueue,
  SpotifyTrack,
  YouTubeKaraokeVideo,
} from "@/lib/types";

interface PedirTabProps {
  userId: string;
  eventId: string | null;
  cooldownRem: number;
  onSuccess: () => void;
  waitingEntries: SongQueue[];
}

export function PedirTab({
  eventId,
  cooldownRem,
  onSuccess,
  waitingEntries,
}: PedirTabProps) {
  const [changingId, setChangingId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SpotifyTrack[]>([]);
  const [selected, setSelected] = useState<SpotifyTrack | null>(null);
  const [karaokeVideos, setKaraokeVideos] = useState<YouTubeKaraokeVideo[]>([]);
  const [selectedKaraoke, setSelectedKaraoke] =
    useState<YouTubeKaraokeVideo | null>(null);
  const [karaokeLoading, setKaraokeLoading] = useState(false);
  const [karaokeUnavailable, setKaraokeUnavailable] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<{
    songName: string;
    youtubeVideoId: string | null;
    wasChanging: boolean;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const debounce = useRef<NodeJS.Timeout>();
  const ytAbort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const waitingEntry = waitingEntries.find((e) => e.id === changingId) ?? null;
  const isChanging = !!waitingEntry;

  useEffect(() => {
    return () => {
      clearTimeout(debounce.current);
      ytAbort.current?.abort();
    };
  }, []);

  const clearKaraokeState = () => {
    ytAbort.current?.abort();
    ytAbort.current = null;
    setKaraokeVideos([]);
    setSelectedKaraoke(null);
    setKaraokeLoading(false);
    setKaraokeUnavailable(false);
  };

  const clearSelection = (focusInput = false) => {
    setQuery("");
    setSelected(null);
    setResults([]);
    setError("");
    clearKaraokeState();
    if (focusInput) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const reset = () => {
    clearSelection(false);
    setChangingId(null);
  };

  const search = (q: string) => {
    setQuery(q);
    setSelected(null);
    setError("");
    clearKaraokeState();
    clearTimeout(debounce.current);
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    debounce.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/spotify/search?q=${encodeURIComponent(q)}`,
        );
        const data = await res.json();
        setResults(data.tracks ?? []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 350);
  };

  const fetchKaraokeVersions = async (track: SpotifyTrack) => {
    ytAbort.current?.abort();
    const controller = new AbortController();
    ytAbort.current = controller;

    setKaraokeVideos([]);
    setSelectedKaraoke(null);
    setKaraokeUnavailable(false);
    setKaraokeLoading(true);

    try {
      const res = await fetch(
        `/api/youtube/karaoke?song=${encodeURIComponent(track.name)}&artist=${encodeURIComponent(track.artist)}`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (!res.ok) {
        setKaraokeUnavailable(true);
        setKaraokeLoading(false);
        return;
      }
      const data = await res.json();
      if (controller.signal.aborted) return;
      const videos: YouTubeKaraokeVideo[] = Array.isArray(data.videos)
        ? data.videos
        : [];
      setKaraokeVideos(videos);
      setSelectedKaraoke(videos[0] ?? null);
      setKaraokeLoading(false);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setKaraokeUnavailable(true);
      setKaraokeLoading(false);
    }
  };

  const pick = (track: SpotifyTrack) => {
    setSelected(track);
    setQuery(`${track.name} — ${track.artist}`);
    setResults([]);
    setError("");
    fetchKaraokeVersions(track);
  };

  const submit = async () => {
    if (!selected) {
      setError("Elige una canción");
      return;
    }
    if (!selectedKaraoke && !karaokeUnavailable) {
      setError("Esta canción no tiene versión Karaoke disponible. Elige otra.");
      return;
    }
    setSubmitting(true);
    setError("");

    const payload = {
      artist: selected.artist,
      song_name: selected.name,
      spotify_track_id: selected.id,
      album_art: selected.albumArt,
      youtube_video_id: selectedKaraoke?.id ?? null,
      youtube_title: selectedKaraoke?.title ?? null,
    };

    if (isChanging && waitingEntry) {
      const res = await fetch(`/api/songs/${waitingEntry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setSubmitting(false);
      if (!res.ok) {
        setError(data.message ?? data.error);
        return;
      }
      setSubmitted({
        songName: selected.name,
        youtubeVideoId: selectedKaraoke?.id ?? null,
        wasChanging: true,
      });
    } else {
      if (!eventId) {
        setSubmitting(false);
        setError("No hay evento activo");
        return;
      }
      if (cooldownRem > 0) {
        setSubmitting(false);
        setError(`Espera ${cooldownRem} min más`);
        return;
      }
      const res = await fetch("/api/songs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setSubmitting(false);
      if (!res.ok) {
        setError(data.message ?? data.error);
        return;
      }
      setSubmitted({
        songName: selected.name,
        youtubeVideoId: selectedKaraoke?.id ?? null,
        wasChanging: false,
      });
    }
  };

  if (submitted)
    return (
      <div className="p-6 flex flex-col items-center text-center gap-4 pt-10 animate-slide-up">
        <div className="w-20 h-20 rounded-full bg-r-green/10 border border-r-green/30 flex items-center justify-center">
          <Mic size={36} className="text-r-green" />
        </div>
        <h2 className="font-display text-4xl tracking-wide">
          {submitted.wasChanging
            ? "¡Canción actualizada!"
            : "¡Estás en la lista!"}
        </h2>
        <div className="card w-full space-y-2">
          <p className="text-r-text text-sm font-medium">{submitted.songName}</p>
          {submitted.youtubeVideoId && (
            <a
              href={`https://www.youtube.com/watch?v=${submitted.youtubeVideoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-r-amber hover:underline"
            >
              Practicar letra en YouTube <ExternalLink size={12} />
            </a>
          )}
        </div>
        <button
          className="btn-ghost"
          onClick={() => {
            setSubmitted(null);
            reset();
          }}
        >
          {submitted.wasChanging ? "Volver" : "Pedir otra"}
        </button>
        <button
          className="btn-ghost flex items-center gap-2"
          onClick={onSuccess}
        >
          Ver la cola <ChevronRight size={14} />
        </button>
      </div>
    );

  const noKaraokeFound =
    !!selected &&
    !karaokeLoading &&
    !karaokeUnavailable &&
    karaokeVideos.length === 0;

  const canSubmit =
    !!selected &&
    !karaokeLoading &&
    (!!selectedKaraoke || karaokeUnavailable) &&
    (isChanging || cooldownRem <= 0) &&
    !submitting;

  return (
    <div className="p-4 space-y-4">
      {waitingEntries.length > 0 && !isChanging && (
        <div className="card border-r-amber/30 bg-r-amber/5">
          <p className="text-xs text-r-amber font-semibold mb-2">
            {waitingEntries.length > 1
              ? "Tus canciones en la lista"
              : "Tu canción en la lista"}
          </p>
          <div className="space-y-3">
            {waitingEntries.map((entry) => (
              <div key={entry.id} className="flex items-center gap-3">
                {entry.album_art && (
                  <Image
                    src={entry.album_art}
                    alt=""
                    width={40}
                    height={40}
                    className="rounded object-cover shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {entry.song_name}
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs text-r-muted truncate">
                      {entry.artist}
                    </p>
                    {entry.youtube_video_id && (
                      <a
                        href={`https://www.youtube.com/watch?v=${entry.youtube_video_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-r-amber hover:underline shrink-0"
                      >
                        Ver letra <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => {
                    reset();
                    setChangingId(entry.id);
                  }}
                  className="shrink-0 text-xs px-3 py-1.5 rounded-lg border border-r-amber/30 text-r-amber hover:bg-r-amber/10 transition-colors"
                >
                  Cambiar
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl tracking-wide">
            {isChanging ? "CAMBIAR CANCIÓN" : "¡QUIERO CANTAR!"}
          </h2>
          {isChanging && (
            <button
              onClick={reset}
              className="text-r-muted hover:text-r-text transition-colors"
            >
              <X size={16} />
            </button>
          )}
        </div>
        {!isChanging && cooldownRem > 0 && (
          <div className="flex items-center gap-2 bg-r-amber/10 border border-r-amber/20 rounded-lg px-3 py-2 text-sm text-r-amber mb-4">
            <Clock size={14} />
            <span>Cooldown activo — {cooldownRem} min restantes</span>
          </div>
        )}
        <div className="relative">
          <label className="label">1. Buscar canción</label>
          <div className="relative">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-r-muted"
            />
            <input
              ref={inputRef}
              type="text"
              className="input pl-8 pr-8"
              placeholder="Artista o canción..."
              value={query}
              onChange={(e) => search(e.target.value)}
              disabled={!isChanging && cooldownRem > 0}
            />
            {query && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-r-muted hover:text-r-text"
                onClick={() => clearSelection(true)}
              >
                <X size={14} />
              </button>
            )}
          </div>
          {searching && (
            <p className="text-xs text-r-muted mt-2">Buscando canciones...</p>
          )}
          {results.length > 0 && !selected && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-r-surf2 border border-r-border rounded-xl overflow-hidden shadow-xl z-20 max-h-72 overflow-y-auto animate-fade-in">
              {results.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => pick(track)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-r-border transition-colors text-left border-b border-r-border last:border-0"
                >
                  {track.albumArt && (
                    <Image
                      src={track.albumArt}
                      alt={track.album}
                      width={36}
                      height={36}
                      className="rounded object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{track.name}</p>
                    <p className="text-xs text-r-muted truncate">
                      {track.artist} · {track.album}
                    </p>
                  </div>
                  <ChevronRight
                    size={12}
                    className="text-r-muted shrink-0 ml-auto"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {selected && (
          <div className="mt-4 space-y-3 animate-fade-in">
            <div className="bg-r-surf2 border border-r-border rounded-lg px-3 py-2.5 flex items-center gap-3">
              {selected.albumArt && (
                <Image
                  src={selected.albumArt}
                  alt={selected.album}
                  width={40}
                  height={40}
                  className="rounded object-cover shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{selected.name}</p>
                <p className="text-xs text-r-muted truncate">
                  {selected.artist}
                </p>
              </div>
              <button
                type="button"
                onClick={() => clearSelection(true)}
                className="text-xs text-r-muted hover:text-r-text px-2 py-1 rounded border border-r-border shrink-0"
              >
                Otra
              </button>
            </div>

            {/* Paso 2: Verificación y elección de versión Karaoke en YouTube */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="label mb-0">
                  2. Versión Karaoke en YouTube
                </label>
                {karaokeVideos.length > 0 && (
                  <span className="text-[11px] text-r-muted">
                    Elige tu pista
                  </span>
                )}
              </div>

              {karaokeLoading && (
                <div className="flex items-center gap-2.5 bg-r-surf2/70 border border-r-border rounded-xl px-3.5 py-4 text-xs text-r-muted">
                  <Loader2 size={15} className="animate-spin text-r-red shrink-0" />
                  <span>Buscando pistas de karaoke en YouTube...</span>
                </div>
              )}

              {noKaraokeFound && (
                <div className="bg-r-amber/10 border border-r-amber/30 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      size={16}
                      className="text-r-amber shrink-0 mt-0.5"
                    />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-r-amber">
                        No encontramos versión Karaoke en YouTube
                      </p>
                      <p className="text-xs text-r-muted leading-relaxed">
                        Esta canción no tiene pista de karaoke con letra
                        disponible, así que habría que cambiarla al subir. Elige
                        otra canción para asegurar tu turno.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => clearSelection(true)}
                    className="w-full text-xs font-semibold py-2 rounded-lg bg-r-amber/15 border border-r-amber/30 text-r-amber hover:bg-r-amber/25 transition-colors"
                  >
                    Buscar otra canción
                  </button>
                </div>
              )}

              {karaokeUnavailable && !karaokeLoading && (
                <p className="text-xs text-r-muted bg-r-surf2 border border-r-border rounded-lg px-3 py-2">
                  No pudimos consultar YouTube en este momento, pero puedes
                  enviar tu canción igualmente.
                </p>
              )}

              {!karaokeLoading && karaokeVideos.length > 0 && (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {karaokeVideos.map((video) => {
                    const active = selectedKaraoke?.id === video.id;
                    return (
                      <div
                        key={video.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedKaraoke(video)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedKaraoke(video);
                          }
                        }}
                        className={clsx(
                          "w-full flex items-center gap-2.5 p-2 rounded-xl border transition-colors cursor-pointer text-left",
                          active
                            ? "bg-r-red/10 border-r-red/50"
                            : "bg-r-surf2/60 border-r-border hover:border-r-muted/50",
                        )}
                      >
                        <div className="relative shrink-0 w-16 h-10 rounded overflow-hidden bg-black">
                          <Image
                            src={video.thumbnail}
                            alt=""
                            width={64}
                            height={40}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0.5 right-0.5 bg-black/80 text-[9px] text-white px-1 rounded leading-tight font-mono">
                            {video.duration}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium leading-snug line-clamp-2">
                            {video.title}
                          </p>
                          <p className="text-[11px] text-r-muted truncate mt-0.5">
                            {video.channel}
                          </p>
                        </div>
                        <a
                          href={`https://www.youtube.com/watch?v=${video.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Escuchar pista en YouTube"
                          className="p-1.5 rounded-lg text-r-muted hover:text-r-text hover:bg-r-border/60 transition-colors shrink-0"
                        >
                          <ExternalLink size={13} />
                        </a>
                        <div
                          className={clsx(
                            "w-5 h-5 rounded-full flex items-center justify-center shrink-0 border",
                            active
                              ? "bg-r-red border-r-red text-white"
                              : "border-r-border text-transparent",
                          )}
                        >
                          <Check size={11} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {error && <p className="text-r-red text-xs mt-2">{error}</p>}
        <button
          className="btn-primary mt-4"
          onClick={submit}
          disabled={!canSubmit}
        >
          {submitting
            ? "ENVIANDO..."
            : karaokeLoading
              ? "VERIFICANDO KARAOKE..."
              : isChanging
                ? "CONFIRMAR CAMBIO"
                : "AGREGAR A LA LISTA"}
        </button>
      </div>
    </div>
  );
}
