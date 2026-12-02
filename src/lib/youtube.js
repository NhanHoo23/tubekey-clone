// Wrapper YouTube Data API v3 — mọi request đi qua fetchYoutube để được xoay key.
import { fetchYoutube } from './sequentialKeys';
import { REGION_LANGUAGES } from './config';

const BASE = 'https://www.googleapis.com/youtube/v3';

async function json(res) {
  return res.json();
}

export async function searchVideos({
  q,
  regionCode,
  publishedAfter,
  order = 'relevance',
  maxResults = 50,
  keys,
  signal,
  onRequest,
  onAttempt
}) {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    maxResults: String(Math.min(50, Math.max(1, maxResults))),
    q
  });
  if (regionCode) params.set('regionCode', regionCode);
  const lang = REGION_LANGUAGES[regionCode];
  if (lang) params.set('relevanceLanguage', lang);
  if (publishedAfter) params.set('publishedAfter', publishedAfter);
  if (order) params.set('order', order);
  const res = await fetchYoutube(`${BASE}/search?${params}`, { signal }, keys, { onRequest, onAttempt });
  return json(res);
}

export async function searchChannels({ q, regionCode, maxResults = 50, keys, signal, onRequest, onAttempt }) {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'channel',
    maxResults: String(Math.min(50, Math.max(1, maxResults))),
    q
  });
  if (regionCode) params.set('regionCode', regionCode);
  const res = await fetchYoutube(`${BASE}/search?${params}`, { signal }, keys, { onRequest, onAttempt });
  return json(res);
}

export async function getChannels({ ids, keys, signal, onRequest, onAttempt }) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const params = new URLSearchParams({
      part: 'snippet,statistics,brandingSettings,contentDetails',
      id: chunk.join(',')
    });
    const res = await fetchYoutube(`${BASE}/channels?${params}`, { signal }, keys, { onRequest, onAttempt });
    const data = await json(res);
    if (data.items) out.push(...data.items);
  }
  return out;
}

export async function getVideos({ ids, keys, signal, onRequest, onAttempt }) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const params = new URLSearchParams({
      part: 'snippet,statistics,contentDetails',
      id: chunk.join(',')
    });
    const res = await fetchYoutube(`${BASE}/videos?${params}`, { signal }, keys, { onRequest, onAttempt });
    const data = await json(res);
    if (data.items) out.push(...data.items);
  }
  return out;
}

export async function getChannelUploads({ channelId, maxResults = 30, keys, signal, onRequest, onAttempt }) {
  const chParams = new URLSearchParams({ part: 'contentDetails', id: channelId });
  const chRes = await fetchYoutube(`${BASE}/channels?${chParams}`, { signal }, keys, { onRequest, onAttempt });
  const chData = await json(chRes);
  const uploadsPlaylist =
    chData.items && chData.items[0] && chData.items[0].contentDetails
      ? chData.items[0].contentDetails.relatedPlaylists.uploads
      : null;
  if (!uploadsPlaylist) return [];
  const out = [];
  for (let fetched = 0; fetched < maxResults; fetched += 50) {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails,status',
      playlistId: uploadsPlaylist,
      maxResults: String(Math.min(50, maxResults - fetched))
    });
    const res = await fetchYoutube(`${BASE}/playlistItems?${params}`, { signal }, keys, { onRequest, onAttempt });
    const data = await json(res);
    if (data.items) out.push(...data.items);
    if (!data.nextPageToken) break;
  }
  return out;
}

// Trích channel ID từ URL/ID người dùng dán vào.
export function parseChannelInput(input) {
  const text = String(input || '').trim();
  if (!text) return '';
  if (/^UC[\w-]{20,}$/.test(text)) return text;
  const m =
    text.match(/youtube\.com\/channel\/(UC[\w-]+)/) ||
    text.match(/youtube\.com\/(?:c|user)\/([^/?#]+)/) ||
    text.match(/youtube\.com\/@([^/?#]+)/);
  if (m) return m[1];
  return text;
}

// Trích video ID từ URL/ID.
export function parseVideoInput(input) {
  const text = String(input || '').trim();
  if (!text) return '';
  if (/^[\w-]{11}$/.test(text)) return text;
  const m = text.match(/[?&]v=([\w-]{11})/) || text.match(/youtu\.be\/([\w-]{11})/) || text.match(/shorts\/([\w-]{11})/);
  return m ? m[1] : '';
}

export function publishedAfterFor(option) {
  if (!option || option === 'any') return null;
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const map = { today: day, week: 7 * day, month: 30 * day, year: 365 * day };
  if (!map[option]) return null;
  return new Date(now - map[option]).toISOString();
}
