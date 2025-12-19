import {
  buildCombinedProfile,
  detectUserProfile,
  type GameRecord,
  parseGameHistoryText,
  type UserProfile,
} from "./dataProcessing";
import { type LoadedGamePayload, type PlayerSourceSummary } from "./store";

export async function dataFetch(): Promise<LoadedGamePayload> {
  const e = (e: number) => new Promise((t) => setTimeout(t, e));
  const collector = [];
  let count = 0;
  while (true) {
    const route = `/profile/history?skip=${count}`;
    const result = await fetch(route, {
      credentials: "include",
    });

    if (!result.ok) {
      break;
    }

    const raw = await result.text();
    const content = JSON.parse(raw);
    if (!Array.isArray(content) || content.length === 0) {
      break;
    }

    collector.push(...content);
    count = count + content.length;
    await e(500);
  }

  const uploads: ParsedUpload[] = [];
  const text = JSON.stringify(collector);
  const parsedGames = parseGameHistoryText(text);
  uploads.push({
    fileName: "game_history.json",
    games: parsedGames,
    profile: detectUserProfile(parsedGames),
  });
  return combineUploads(uploads);
}

type ParsedUpload = {
  fileName: string;
  games: GameRecord[];
  profile: UserProfile | null;
};

function combineUploads(uploads: ParsedUpload[]): LoadedGamePayload {
  const games = mergeGamesWithoutDuplicates(uploads);
  const sources: PlayerSourceSummary[] = uploads.map((upload) => ({
    name: upload.profile?.username ?? null,
    fileName: upload.fileName,
    totalGames: upload.games.length,
  }));
  const aliasCandidates = sources
    .map((source) => source.name)
    .filter((name): name is string => !!name);
  const primaryUpload = uploads.reduce<ParsedUpload | null>((best, current) => {
    if (!best || current.games.length > best.games.length) return current;
    return best;
  }, null);
  const primaryName = primaryUpload?.profile?.username ?? aliasCandidates[0] ?? null;
  const aliasList = primaryName
    ? [primaryName, ...aliasCandidates.filter((name) => name !== primaryName)]
    : aliasCandidates;
  const profile =
    aliasList.length > 0
      ? buildCombinedProfile(games, Array.from(new Set(aliasList)), primaryName)
      : null;
  return { games, profile, sources };
}

function mergeGamesWithoutDuplicates(uploads: ParsedUpload[]): GameRecord[] {
  const deduped = new Map<string, GameRecord>();
  let fallback = 0;
  for (const upload of uploads) {
    for (const game of upload.games) {
      const key =
        game.gameId ??
        `${game.runner.username ?? "runner"}-${game.corp.username ?? "corp"}-${
          game.completedAt?.toISOString() ?? "unknown"
        }-${fallback++}`;
      if (deduped.has(key)) continue;
      deduped.set(key, game);
    }
  }
  return Array.from(deduped.values());
}
