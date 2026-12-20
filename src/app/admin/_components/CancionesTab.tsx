import { useMemo, useState } from "react";
import clsx from "clsx";
import {
  Music,
  Search,
  X,
  ChevronDown,
  ChevronUp,
  Mic,
  Users,
  Hash,
  ExternalLink,
} from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { Profile, SongQueue } from "@/lib/types";

interface CancionesTabProps {
  allQueue: SongQueue[];
  queue: SongQueue[];
  users: Profile[];
}

interface SongRequester {
  userId: string;
  name: string;
  avatarUrl: string | null;
  count: number;
  sangCount: number;
  lastRequestedAt: string;
}

interface SongHistoryDetail {
  id: string;
  userId: string;
  userName: string;
  avatarUrl: string | null;
  status: SongQueue["status"];
  requestedAt: string;
}

interface AggregatedSong {
  key: string;
  songName: string;
  artist: string;
  totalCount: number;
  sangCount: number;
  noshowCount: number;
  waitingCount: number;
  tonightCount: number;
  lastRequestedAt: string;
  requesters: SongRequester[];
  history: SongHistoryDetail[];
}

function normKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Prefiere la variante con mayúsculas/acentos mejor escrita cuando hay entradas manuales distintas
function pickBestLabel(current: string, candidate: string): string {
  const trimmed = candidate.trim();
  if (!current) return trimmed;
  const hasUpperOrAccent = (str: string) =>
    /[A-ZÁÉÍÓÚÑáéíóúñ]/.test(str) && str !== str.toUpperCase();
  if (!hasUpperOrAccent(current) && hasUpperOrAccent(trimmed)) return trimmed;
  return current;
}

export function CancionesTab({ allQueue, queue, users }: CancionesTabProps) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "tonight">("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const sourceQueue =
    scope === "tonight" ? queue : allQueue.length > 0 ? allQueue : queue;

  const aggregated = useMemo<AggregatedSong[]>(() => {
    const userMap = new Map<string, Profile>();
    for (const u of users) userMap.set(u.id, u);

    const tonightByKey = new Map<string, number>();
    for (const e of queue) {
      const k = `${normKey(e.song_name)}||${normKey(e.artist)}`;
      tonightByKey.set(k, (tonightByKey.get(k) ?? 0) + 1);
    }

    const groups = new Map<
      string,
      {
        key: string;
        songName: string;
        artist: string;
        totalCount: number;
        sangCount: number;
        noshowCount: number;
        waitingCount: number;
        lastRequestedAt: string;
        requestersMap: Map<string, SongRequester>;
        history: SongHistoryDetail[];
      }
    >();

    for (const entry of sourceQueue) {
      const k = `${normKey(entry.song_name)}||${normKey(entry.artist)}`;
      const prof = entry.profiles ?? userMap.get(entry.user_id);
      const userName = prof?.name?.trim() || "Usuario";
      const avatarUrl = prof?.avatar_url ?? null;

      let g = groups.get(k);
      if (!g) {
        g = {
          key: k,
          songName: entry.song_name.trim(),
          artist: entry.artist.trim(),
          totalCount: 0,
          sangCount: 0,
          noshowCount: 0,
          waitingCount: 0,
          lastRequestedAt: entry.requested_at,
          requestersMap: new Map(),
          history: [],
        };
        groups.set(k, g);
      } else {
        g.songName = pickBestLabel(g.songName, entry.song_name);
        g.artist = pickBestLabel(g.artist, entry.artist);
      }

      g.totalCount += 1;
      if (entry.status === "done") g.sangCount += 1;
      else if (entry.status === "noshow") g.noshowCount += 1;
      else if (entry.status === "waiting" || entry.status === "singing")
        g.waitingCount += 1;

      if (entry.requested_at > g.lastRequestedAt) {
        g.lastRequestedAt = entry.requested_at;
      }

      const prevReq = g.requestersMap.get(entry.user_id);
      if (prevReq) {
        prevReq.count += 1;
        if (entry.status === "done") prevReq.sangCount += 1;
        if (entry.requested_at > prevReq.lastRequestedAt) {
          prevReq.lastRequestedAt = entry.requested_at;
        }
      } else {
        g.requestersMap.set(entry.user_id, {
          userId: entry.user_id,
          name: userName,
          avatarUrl,
          count: 1,
          sangCount: entry.status === "done" ? 1 : 0,
          lastRequestedAt: entry.requested_at,
        });
      }

      g.history.push({
        id: entry.id,
        userId: entry.user_id,
        userName,
        avatarUrl,
        status: entry.status,
        requestedAt: entry.requested_at,
      });
    }

    const qNorm = normKey(search);

    return Array.from(groups.values())
      .map((g) => {
        const requesters = Array.from(g.requestersMap.values()).sort(
          (a, b) =>
            b.count - a.count ||
            a.name.localeCompare(b.name, "es", { sensitivity: "base" }),
        );
        const history = [...g.history].sort((a, b) =>
          b.requestedAt.localeCompare(a.requestedAt),
        );
        return {
          key: g.key,
          songName: g.songName,
          artist: g.artist,
          totalCount: g.totalCount,
          sangCount: g.sangCount,
          noshowCount: g.noshowCount,
          waitingCount: g.waitingCount,
          tonightCount: tonightByKey.get(g.key) ?? 0,
          lastRequestedAt: g.lastRequestedAt,
          requesters,
          history,
        };
      })
      .filter((item) => {
        if (!qNorm) return true;
        if (normKey(item.songName).includes(qNorm)) return true;
        if (normKey(item.artist).includes(qNorm)) return true;
        return item.requesters.some((r) => normKey(r.name).includes(qNorm));
      })
      .sort(
        (a, b) =>
          b.totalCount - a.totalCount ||
          a.songName.localeCompare(b.songName, "es", { sensitivity: "base" }),
      );
  }, [sourceQueue, queue, users, search]);

  const totalRequests = sourceQueue.length;
  const totalSung = sourceQueue.filter((e) => e.status === "done").length;

  const statusBadge = (status: SongQueue["status"]) => {
    switch (status) {
      case "done":
        return <span className="badge-done">Cantó</span>;
      case "singing":
        return <span className="badge-singing">Cantando</span>;
      case "waiting":
        return <span className="badge-waiting">En cola</span>;
      case "noshow":
        return <span className="badge-noshow">No-show</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Resumen, alcance y buscador */}
      <div className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-text font-medium">
              <Music size={12} className="text-r-red" />
              {aggregated.length}{" "}
              {aggregated.length === 1 ? "canción única" : "canciones únicas"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-muted">
              <Hash size={12} className="text-r-amber" />
              {totalRequests} {totalRequests === 1 ? "pedido" : "pedidos"}{" "}
              totales
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-muted">
              <Mic size={12} className="text-r-green" />
              {totalSung} {totalSung === 1 ? "cantada" : "cantadas"}
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-r-border bg-r-bg p-0.5 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setScope("all")}
              className={clsx(
                "px-3 py-1 rounded-md text-xs font-medium transition-colors",
                scope === "all"
                  ? "bg-r-red text-white"
                  : "text-r-muted hover:text-r-text",
              )}
            >
              Historial total
            </button>
            <button
              type="button"
              onClick={() => setScope("tonight")}
              className={clsx(
                "px-3 py-1 rounded-md text-xs font-medium transition-colors",
                scope === "tonight"
                  ? "bg-r-red text-white"
                  : "text-r-muted hover:text-r-text",
              )}
            >
              Esta noche ({queue.length})
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-r-muted"
          />
          <input
            type="text"
            className="input pl-8 pr-8"
            placeholder="Buscar por canción, artista o persona que la pidió..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-r-muted hover:text-r-text"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {aggregated.length === 0 ? (
        <div className="card2 text-center py-10 text-r-muted text-sm">
          {search
            ? `No se encontraron canciones para "${search}"`
            : "Aún no hay canciones registradas"}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="section-title mb-0">
              Registro histórico de canciones ({aggregated.length})
            </p>
            <span className="text-[11px] text-r-muted">
              Orden: más pedidas · A–Z
            </span>
          </div>

          <div className="space-y-2.5">
            {aggregated.map((song, idx) => {
              const isOpen = expandedKey === song.key;
              const rank = idx + 1;
              const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
                `${song.songName} ${song.artist} karaoke`,
              )}`;

              return (
                <div
                  key={song.key}
                  className="card p-0 overflow-hidden transition-colors hover:border-r-muted/40"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setExpandedKey(isOpen ? null : song.key)
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedKey(isOpen ? null : song.key);
                      }
                    }}
                    className="p-4 flex items-start sm:items-center gap-3.5 cursor-pointer"
                  >
                    {/* Posición */}
                    <span
                      className={clsx(
                        "font-display text-2xl w-7 text-center shrink-0 leading-none pt-0.5 sm:pt-0",
                        rank === 1
                          ? "text-r-amber"
                          : rank === 2
                            ? "text-[#c0c0c0]"
                            : rank === 3
                              ? "text-[#cd7f32]"
                              : "text-r-muted",
                      )}
                    >
                      {rank}
                    </span>

                    {/* Info canción + quiénes la pidieron */}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm sm:text-base font-semibold truncate">
                            {song.songName}
                          </p>
                          {scope === "all" && song.tonightCount > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-r-amber/15 text-r-amber border border-r-amber/25 font-medium">
                              Pedida hoy
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-r-muted flex-wrap mt-0.5">
                          <span className="font-medium text-r-text/80">
                            {song.artist}
                          </span>
                          <span>·</span>
                          <span>
                            {song.requesters.length}{" "}
                            {song.requesters.length === 1
                              ? "persona"
                              : "personas"}
                          </span>
                          {song.sangCount > 0 && (
                            <span className="text-r-green">
                              · {song.sangCount}{" "}
                              {song.sangCount === 1 ? "cantada" : "cantadas"}
                            </span>
                          )}
                          {song.noshowCount > 0 && (
                            <span className="text-r-red">
                              · {song.noshowCount} no-show
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Chips de quiénes la han pedido */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Users size={11} className="text-r-muted shrink-0 mr-0.5" />
                        {song.requesters.slice(0, 6).map((req) => (
                          <span
                            key={req.userId}
                            className="inline-flex items-center gap-1.5 bg-r-surf2 border border-r-border rounded-full pl-1 pr-2 py-0.5 text-[11px]"
                          >
                            <Avatar
                              name={req.name}
                              url={req.avatarUrl}
                              size={16}
                            />
                            <span className="truncate max-w-[120px]">
                              {req.name}
                            </span>
                            {req.count > 1 && (
                              <span className="text-[10px] font-semibold text-r-amber">
                                ×{req.count}
                              </span>
                            )}
                          </span>
                        ))}
                        {song.requesters.length > 6 && (
                          <span className="text-[11px] text-r-muted px-1.5">
                            +{song.requesters.length - 6} más
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Contador destacado + link YT + desplegar */}
                    <div className="flex items-center gap-3 shrink-0">
                      <a
                        href={ytUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Buscar karaoke en YouTube"
                        className="hidden sm:inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-r-border text-r-muted hover:border-r-amber/30 hover:text-r-amber transition-colors"
                      >
                        YT <ExternalLink size={10} />
                      </a>

                      <div className="text-right min-w-[44px]">
                        <p className="font-display text-3xl leading-none text-r-red">
                          {song.totalCount}
                        </p>
                        <p className="text-[9px] uppercase tracking-wider text-r-muted">
                          {song.totalCount === 1 ? "vez" : "veces"}
                        </p>
                      </div>

                      <span className="text-r-muted">
                        {isOpen ? (
                          <ChevronUp size={16} />
                        ) : (
                          <ChevronDown size={16} />
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Detalle cronológico al desplegar */}
                  {isOpen && (
                    <div className="border-t border-r-border bg-r-surf2/50 px-4 py-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] uppercase tracking-widest text-r-muted font-semibold">
                          Historial de pedidos ({song.history.length})
                        </p>
                        <a
                          href={ytUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="sm:hidden inline-flex items-center gap-1 text-[11px] text-r-amber"
                        >
                          Buscar en YouTube <ExternalLink size={10} />
                        </a>
                      </div>
                      <div className="divide-y divide-r-border/60">
                        {song.history.map((h) => (
                          <div
                            key={h.id}
                            className="py-2 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar
                                name={h.userName}
                                url={h.avatarUrl}
                                size={24}
                              />
                              <span className="text-xs font-medium truncate">
                                {h.userName}
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="text-[11px] text-r-muted">
                                {new Date(h.requestedAt).toLocaleDateString(
                                  "es-VE",
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  },
                                )}
                              </span>
                              {statusBadge(h.status)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
