import { useMemo, useState } from "react";
import clsx from "clsx";
import { Ban, Search, X, Music, Mic, UserCheck, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import type { Profile, SongQueue } from "@/lib/types";

interface UsuariosTabProps {
  users: Profile[];
  queue: SongQueue[];
  allQueue?: SongQueue[];
  djAction: (action: string, extra?: object) => void;
}

interface UserRow {
  user: Profile;
  requested: number;
  sang: number;
  noshow: number;
  waitingOrSinging: number;
  tonightRequested: number;
}

function compareByRequestsThenAlpha(a: UserRow, b: UserRow): number {
  if (b.requested !== a.requested) return b.requested - a.requested;
  return a.user.name
    .trim()
    .localeCompare(b.user.name.trim(), "es", { sensitivity: "base" });
}

export function UsuariosTab({
  users,
  queue,
  allQueue,
  djAction,
}: UsuariosTabProps) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"all" | "tonight">("all");

  const sourceQueue =
    scope === "tonight" ? queue : allQueue && allQueue.length > 0 ? allQueue : queue;

  const rows = useMemo<UserRow[]>(() => {
    const statsByUser = new Map<
      string,
      { requested: number; sang: number; noshow: number; waitingOrSinging: number }
    >();
    for (const entry of sourceQueue) {
      const cur = statsByUser.get(entry.user_id) ?? {
        requested: 0,
        sang: 0,
        noshow: 0,
        waitingOrSinging: 0,
      };
      cur.requested += 1;
      if (entry.status === "done") cur.sang += 1;
      else if (entry.status === "noshow") cur.noshow += 1;
      else if (entry.status === "waiting" || entry.status === "singing")
        cur.waitingOrSinging += 1;
      statsByUser.set(entry.user_id, cur);
    }

    const tonightCountByUser = new Map<string, number>();
    for (const entry of queue) {
      tonightCountByUser.set(
        entry.user_id,
        (tonightCountByUser.get(entry.user_id) ?? 0) + 1,
      );
    }

    const q = search.trim().toLowerCase();

    return users
      .filter((u) => !q || u.name.toLowerCase().includes(q))
      .map((u) => {
        const st = statsByUser.get(u.id);
        return {
          user: u,
          requested: st?.requested ?? 0,
          sang: st?.sang ?? 0,
          noshow: st?.noshow ?? 0,
          waitingOrSinging: st?.waitingOrSinging ?? 0,
          tonightRequested: tonightCountByUser.get(u.id) ?? 0,
        };
      })
      .sort(compareByRequestsThenAlpha);
  }, [users, sourceQueue, queue, search]);

  const activeRows = rows.filter((r) => r.requested > 0);
  const inactiveRows = rows.filter((r) => r.requested === 0);
  const bannedCount = users.filter((u) => u.is_banned).length;

  const renderUserCard = (row: UserRow, rank?: number) => {
    const { user: u, requested, sang, noshow, waitingOrSinging, tonightRequested } =
      row;
    return (
      <div
        key={u.id}
        className={clsx(
          "card flex items-center gap-3 py-3 px-4 transition-colors",
          u.is_banned
            ? "opacity-60 border-r-red/30"
            : requested > 0
              ? "border-r-border hover:border-r-muted/40"
              : "bg-r-surf/60 border-r-border/70",
        )}
      >
        {rank !== undefined && (
          <span
            className={clsx(
              "font-display text-xl w-6 text-center shrink-0 leading-none",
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
        )}

        <Avatar name={u.name} url={u.avatar_url} size={38} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold truncate">{u.name}</p>
            {u.is_banned && <span className="badge-noshow">Baneado</span>}
            {scope === "all" && tonightRequested > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-r-amber/15 text-r-amber border border-r-amber/25 font-medium">
                {tonightRequested} hoy
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 mt-1 text-[11px] text-r-muted flex-wrap">
            <span
              className={clsx(
                "font-medium",
                requested > 0 ? "text-r-text" : "text-r-muted",
              )}
            >
              {requested} {requested === 1 ? "pedida" : "pedidas"}
            </span>
            {sang > 0 && <span className="text-r-green">· {sang} cantó</span>}
            {waitingOrSinging > 0 && (
              <span className="text-r-amber">
                · {waitingOrSinging} en cola
              </span>
            )}
            {noshow > 0 && (
              <span className="text-r-red">· {noshow} no-show</span>
            )}
          </div>
        </div>

        {requested > 0 && (
          <div className="hidden sm:flex flex-col items-end shrink-0 mr-1">
            <span className="font-display text-2xl leading-none text-r-red">
              {requested}
            </span>
            <span className="text-[9px] uppercase tracking-wider text-r-muted">
              {requested === 1 ? "pedida" : "pedidas"}
            </span>
          </div>
        )}

        <button
          onClick={() =>
            djAction(u.is_banned ? "unban" : "ban", { user_id: u.id })
          }
          className={clsx(
            "shrink-0 flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border transition-colors",
            u.is_banned
              ? "border-r-green/30 text-r-green hover:bg-r-green/10"
              : "border-r-border text-r-muted hover:border-r-red/40 hover:text-r-red",
          )}
        >
          <Ban size={12} /> {u.is_banned ? "Desbanear" : "Banear"}
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Barra superior: resumen, filtro y buscador */}
      <div className="card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-text font-medium">
              <Users size={12} className="text-r-amber" />
              {users.length} registrados
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-muted">
              <Mic size={12} className="text-r-green" />
              {activeRows.length} con pedidos
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs bg-r-surf2 border border-r-border rounded-lg px-2.5 py-1 text-r-muted">
              <UserCheck size={12} />
              {inactiveRows.length} sin pedir
            </span>
            {bannedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs bg-r-red/10 border border-r-red/25 rounded-lg px-2.5 py-1 text-r-red">
                <Ban size={12} />
                {bannedCount} {bannedCount === 1 ? "baneado" : "baneados"}
              </span>
            )}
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
            placeholder="Buscar usuario por nombre..."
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

      {rows.length === 0 ? (
        <div className="card2 text-center py-10 text-r-muted text-sm">
          No se encontraron usuarios con &ldquo;{search}&rdquo;
        </div>
      ) : (
        <>
          {/* Grupo 1: Personas que más han pedido (mayor a menor pedidas, luego A–Z) */}
          {activeRows.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="section-title mb-0 flex items-center gap-1.5">
                  <Music size={12} className="text-r-red" />
                  Más canciones pedidas ({activeRows.length})
                </p>
                <span className="text-[11px] text-r-muted">
                  Orden: más pedidas · A–Z
                </span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {activeRows.map((row, idx) => renderUserCard(row, idx + 1))}
              </div>
            </section>
          )}

          {/* Grupo 2: Registrados sin canciones pedidas (orden alfabético A–Z) */}
          {inactiveRows.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="section-title mb-0">
                  Sin canciones pedidas ({inactiveRows.length})
                </p>
                <span className="text-[11px] text-r-muted">Orden: A–Z</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {inactiveRows.map((row) => renderUserCard(row))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
