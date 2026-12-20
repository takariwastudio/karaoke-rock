"use client";
import { useState, useRef } from "react";
import { Mic, Clock, Music, User, X, ChevronRight } from "lucide-react";
import Image from "next/image";
import type { SongQueue } from "@/lib/types";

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
  const [songName, setSongName] = useState("");
  const [artist, setArtist] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<{
    songName: string;
    artist: string;
    wasChanging: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const songInputRef = useRef<HTMLInputElement | null>(null);
  const artistInputRef = useRef<HTMLInputElement | null>(null);

  const waitingEntry = waitingEntries.find((e) => e.id === changingId) ?? null;
  const isChanging = !!waitingEntry;

  const reset = () => {
    setSongName("");
    setArtist("");
    setError("");
    setChangingId(null);
  };

  const startChanging = (entry: SongQueue) => {
    setChangingId(entry.id);
    setSongName(entry.song_name);
    setArtist(entry.artist);
    setError("");
    setTimeout(() => songInputRef.current?.focus(), 0);
  };

  const submit = async () => {
    const cleanSong = songName.trim();
    const cleanArtist = artist.trim();

    if (!cleanSong) {
      setError("Escribe el nombre de la canción");
      songInputRef.current?.focus();
      return;
    }
    if (!cleanArtist) {
      setError("Escribe el artista o banda");
      artistInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError("");

    const payload = {
      song_name: cleanSong,
      artist: cleanArtist,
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
        songName: cleanSong,
        artist: cleanArtist,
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
        songName: cleanSong,
        artist: cleanArtist,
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
        <div className="card w-full space-y-0.5">
          <p className="text-r-text text-sm font-medium">{submitted.songName}</p>
          <p className="text-r-muted text-xs">{submitted.artist}</p>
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

  const disabledForm = !isChanging && cooldownRem > 0;
  const canSubmit =
    songName.trim().length > 0 &&
    artist.trim().length > 0 &&
    !disabledForm &&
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
                  <p className="text-xs text-r-muted truncate">{entry.artist}</p>
                </div>
                <button
                  onClick={() => startChanging(entry)}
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

        {disabledForm && (
          <div className="flex items-center gap-2 bg-r-amber/10 border border-r-amber/20 rounded-lg px-3 py-2 text-sm text-r-amber mb-4">
            <Clock size={14} />
            <span>Cooldown activo — {cooldownRem} min restantes</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="label">Canción</label>
            <div className="relative">
              <Music
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-r-muted"
              />
              <input
                ref={songInputRef}
                type="text"
                maxLength={200}
                className="input pl-8 pr-8"
                placeholder="Ej: De Música Ligera"
                value={songName}
                onChange={(e) => {
                  setSongName(e.target.value);
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    artistInputRef.current?.focus();
                  }
                }}
                disabled={disabledForm}
              />
              {songName && (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-r-muted hover:text-r-text"
                  onClick={() => setSongName("")}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="label">Artista o banda</label>
            <div className="relative">
              <User
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-r-muted"
              />
              <input
                ref={artistInputRef}
                type="text"
                maxLength={200}
                className="input pl-8 pr-8"
                placeholder="Ej: Soda Stereo"
                value={artist}
                onChange={(e) => {
                  setArtist(e.target.value);
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canSubmit) {
                    e.preventDefault();
                    submit();
                  }
                }}
                disabled={disabledForm}
              />
              {artist && (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-r-muted hover:text-r-text"
                  onClick={() => setArtist("")}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>

        {error && <p className="text-r-red text-xs mt-2">{error}</p>}
        <button
          className="btn-primary mt-4"
          onClick={submit}
          disabled={!canSubmit}
        >
          {submitting
            ? "ENVIANDO..."
            : isChanging
              ? "CONFIRMAR CAMBIO"
              : "AGREGAR A LA LISTA"}
        </button>
      </div>
    </div>
  );
}
