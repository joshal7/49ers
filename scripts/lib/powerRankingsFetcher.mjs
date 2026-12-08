/**
 * Thin Node pipeline re-export wrapper around `src/engine/powerRankingsLiveFetcher.js`.
 * Keeps a single canonical implementation shared by `scripts/fetch-live-data.mjs`,
 * `scripts/refresh-all-nfl-teams.mjs`, `worker/nfl-teams-worker.js`, and the client PWA.
 */
export {
  getTeamUpstreamCodes,
  parseInpredictableHtml,
  parseNfeloHtml,
  parseRbsdmRatingsJson,
  parseCbsSportsHtml,
  parseEspnFpiJson,
  parseEspnPanelArticle,
  fetchLeaguePowerRankingsPayloads,
  fetchLivePowerRankings
} from '../../src/engine/powerRankingsLiveFetcher.js';
