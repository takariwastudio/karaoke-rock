import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/security/user";
import { rateLimit } from "@/lib/security/rate-limit";
import type { YouTubeKaraokeVideo } from "@/lib/types";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const CACHE_MAX_ENTRIES = 300;

const cache = new Map<
  string,
  { videos: YouTubeKaraokeVideo[]; expires: number }
>();

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "del",
  "las",
  "los",
  "una",
  "uno",
  "unos",
  "unas",
  "con",
  "por",
  "para",
  "que",
  "como",
]);

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2019`´]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanTrackName(name: string): string {
  return name
    .replace(
      /\s*[\(\[][^)\]]*(remaster|live|en vivo|version|versión|edit|feat|ft\.|with |deluxe|mono|stereo|bonus|acoustic|acustico|acústico|unplugged|mtv|from )[^)\]]*[\)\]]/gi,
      "",
    )
    .replace(
      /\s*-\s*(.*?(remaster|live|en vivo|version|versión|radio edit|single|mix|deluxe|mono|stereo|acoustic|acustico|acústico|unplugged|mtv).*)$/i,
      "",
    )
    .trim();
}

function sanitizeDisplay(s: string, max = 200): string {
  return s
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

function parseDurationSec(str: string): number | null {
  if (!str) return null;
  const parts = str.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function getSigTokens(text: string): string[] {
  const raw = norm(text).split(" ").filter(Boolean);
  let sig = raw.filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  if (sig.length === 0) sig = raw.filter((w) => w.length >= 2);
  if (sig.length === 0) sig = raw;
  return sig;
}

function scoreKaraoke(
  video: { title: string; channel: string; duration: string },
  songName: string,
  artist: string,
): number {
  const cleanSong = cleanTrackName(songName) || songName;
  const primaryArtist = artist.split(",")[0]?.trim() ?? artist;
  const titleNorm = norm(video.title);
  const chanNorm = norm(video.channel);
  const combined = `${titleNorm} ${chanNorm}`;
  const titleWords = new Set(titleNorm.split(" ").filter(Boolean));
  const combinedWords = new Set(combined.split(" ").filter(Boolean));

  // Excluir transmisiones en vivo, Shorts (<45s) y compilaciones largas (>15m)
  const sec = parseDurationSec(video.duration);
  if (!sec || sec < 45 || sec > 900) return -1;

  // Debe indicar claramente que es karaoke (o pista/instrumental con letra)
  const hasKaraokeWord = /(karaok|karafun|sing\s*along|sing\s*king)/.test(
    combined,
  );
  const hasLyricInstrumental =
    /(pista|instrumental|sin\s*voz|backing\s*track)/.test(combined) &&
    /(letra|lyrics)/.test(combined);
  if (!hasKaraokeWord && !hasLyricInstrumental) return -1;

  // Descartar pistas de práctica de instrumentos o reacciones si el título no es de karaoke
  if (
    !/karaok/.test(titleNorm) &&
    /(drumless|guitar backing|bass backing|piano tutorial|how to play|reaction|reaccion)/.test(
      titleNorm,
    )
  ) {
    return -1;
  }

  // Verificar que el título del video corresponda a la canción buscada
  const songTokens = getSigTokens(cleanSong);
  if (songTokens.length === 0) return -1;
  const matchedSong = songTokens.filter((t) => titleWords.has(t)).length;
  const requiredSong =
    songTokens.length <= 2
      ? songTokens.length
      : Math.ceil(songTokens.length * 0.6);
  if (matchedSong < requiredSong) return -1;

  // Si el nombre de la canción es de 1 sola palabra (ej. "Azul", "Creep"),
  // exigir coincidencia de artista para no mezclar temas homónimos
  const artistTokens = getSigTokens(primaryArtist);
  const matchedArtist = artistTokens.filter((t) => combinedWords.has(t)).length;
  if (songTokens.length === 1 && artistTokens.length > 0 && matchedArtist === 0)
    return -1;

  let score = 0;
  if (/karaok/.test(titleNorm)) score += 10;
  if (matchedSong === songTokens.length) score += 8;
  if (matchedArtist > 0) score += 6 + matchedArtist * 2;
  return score;
}

function extractVideoRenderers(
  obj: unknown,
  out: any[] = [],
  depth = 0,
): any[] {
  if (!obj || typeof obj !== "object" || depth > 25) return out;
  const record = obj as Record<string, unknown>;
  if (record.videoRenderer && typeof record.videoRenderer === "object") {
    out.push(record.videoRenderer);
    return out;
  }
  for (const val of Object.values(record)) {
    if (Array.isArray(val)) {
      for (const item of val) extractVideoRenderers(item, out, depth + 1);
    } else if (val && typeof val === "object") {
      extractVideoRenderers(val, out, depth + 1);
    }
  }
  return out;
}

function setCached(key: string, videos: YouTubeKaraokeVideo[]) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { videos, expires: Date.now() + CACHE_TTL_MS });
}

// Solo usuarios logueados: busca versiones Karaoke reales en YouTube para una canción de Spotify
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const limited = rateLimit(req, "youtube-karaoke", 40, 60_000, auth.user.id);
  if (limited) return limited;

  const song = req.nextUrl.searchParams.get("song")?.trim().slice(0, 120) ?? "";
  const artist =
    req.nextUrl.searchParams.get("artist")?.trim().slice(0, 120) ?? "";

  if (song.length < 1 || artist.length < 1) {
    return NextResponse.json({ videos: [] });
  }

  const cleanSong = cleanTrackName(song) || song;
  const primaryArtist = artist.split(",")[0]?.trim() || artist;
  const cacheKey = `${norm(cleanSong)}|${norm(primaryArtist)}`;

  const hit = cache.get(cacheKey);
  if (hit && Date.now() < hit.expires) {
    return NextResponse.json({ videos: hit.videos });
  }

  const query = `${cleanSong} ${primaryArtist} karaoke`;

  try {
    const res = await fetch(
      "https://www.youtube.com/youtubei/v1/search?prettyPrint=false",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept-Language": "es-419,es;q=0.9,en;q=0.8",
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB",
              clientVersion: "2.20241120.01.00",
              hl: "es",
              gl: "VE",
            },
          },
          query,
        }),
        signal: AbortSignal.timeout(7000),
      },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: "youtube_unavailable" },
        { status: 502 },
      );
    }

    const data = await res.json();
    const renderers = extractVideoRenderers(data);
    const seen = new Set<string>();
    const scored: { video: YouTubeKaraokeVideo; score: number; idx: number }[] =
      [];

    renderers.forEach((v, idx) => {
      const id = typeof v.videoId === "string" ? v.videoId : "";
      if (!VIDEO_ID_RE.test(id) || seen.has(id)) return;

      const rawTitle =
        v.title?.runs?.map((r: any) => r?.text ?? "").join("") ||
        v.title?.simpleText ||
        "";
      const rawChannel =
        v.ownerText?.runs?.[0]?.text ||
        v.longBylineText?.runs?.[0]?.text ||
        "";
      const duration =
        typeof v.lengthText?.simpleText === "string"
          ? v.lengthText.simpleText.trim()
          : "";

      const title = sanitizeDisplay(rawTitle, 200);
      const channel = sanitizeDisplay(rawChannel, 120);
      if (!title || !duration) return;

      const score = scoreKaraoke({ title, channel, duration }, song, artist);
      if (score < 0) return;

      seen.add(id);
      scored.push({
        video: {
          id,
          title,
          channel: channel || "YouTube",
          duration,
          thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        },
        score,
        idx,
      });
    });

    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
    const videos = scored.slice(0, 6).map((s) => s.video);

    setCached(cacheKey, videos);
    return NextResponse.json({ videos });
  } catch {
    return NextResponse.json(
      { error: "youtube_unavailable" },
      { status: 502 },
    );
  }
}
