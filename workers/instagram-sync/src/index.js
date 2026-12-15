/**
 * ASOC Instagram → website events sync (Cloudflare Worker, runs on a cron).
 *
 * Every few hours it reads @anuasoc's recent posts through the Instagram API,
 * decides which ones are ASOC events (the #asocevent hashtag always counts;
 * everything else is classified by Cloudflare Workers AI, which is free at this volume),
 * and commits an event (the same JSON the website editor saves) + photo to the website repo on GitHub.
 * Cloudflare Pages then rebuilds the site, so the event appears within a few minutes.
 *
 * - Several posts about the same event (countdowns, reminders) are merged: one event per date.
 * - Recap posts add their photos to the existing event's gallery.
 * - Events already on the site without a photo get one from the matching post.
 * - The Instagram token is refreshed automatically and kept in KV.
 *
 * Bindings (see wrangler.toml): AI, STATE (KV).
 * Secrets: IG_TOKEN (Meta Business Suite system-user token, or an older Instagram login token), GITHUB_TOKEN, RUN_KEY.
 */

const IG = 'https://graph.instagram.com';
const GH = 'https://api.github.com';
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

// Workers on the free plan may make 50 outbound requests (including Workers AI calls) per run. Count them, and leave
// remaining posts for the next run (every 15 minutes) before hitting the limit.
let requests = 0;
const BUDGET = 30; // a post can need up to ~15 requests (event file + up to 4 photos)
const sfetch = (...a) => {
  requests++;
  return fetch(...a);
};
const EVENTS_DIR = 'content/events';
const IMAGES_DIR = 'public/images/events';

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env).then((r) => console.log(JSON.stringify(r))));
  },
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!env.RUN_KEY || url.searchParams.get('key') !== env.RUN_KEY) return new Response('Not found', { status: 404 });
    if (url.pathname === '/run') {
      const since = url.searchParams.get('since') || undefined; // e.g. ?since=2025-01-01 to backfill
      const dry = url.searchParams.get('dry') === '1';
      return json(await run(env, { since, dry }));
    }
    if (url.pathname === '/status') return json(JSON.parse((await env.STATE.get('last_run')) || '{}'));
    if (url.pathname === '/forget') { // ?id=<instagram media id> to re-process one post
      await env.STATE.delete('done:' + url.searchParams.get('id'));
      return json({ ok: true });
    }
    return new Response('Not found', { status: 404 });
  },
};

async function run(env, opts = {}) {
  requests = 0;
  const started = new Date().toISOString();
  const log = { started, created: [], updated: [], skipped: 0, notEvents: [], needsReview: [], errors: [] };
  try {
    const token = await getToken(env);
    const lastTs = await env.STATE.get('last_ts');
    const since = opts.since || lastTs || env.BACKFILL_SINCE || '2025-01-01';
    const posts = await fetchPosts(env, token, since);
    log.fetched = posts.length;
    const index = await loadEventIndex(env);
    const maxAi = Number(env.MAX_AI_PER_RUN || 30);
    let aiCalls = 0;
    let newest = lastTs || '';

    // Oldest first, so countdown posts merge into the first announcement.
    for (const post of posts.sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
      const done = await env.STATE.get('done:' + post.id);
      if (done && done !== 'asoc_event') { log.skipped++; continue; } // 'asoc_event' = rejected as unsure earlier: look again
      if (requests > BUDGET) { log.deferred = (log.deferred || 0) + 1; continue; } // picked up next run
      const caption = post.caption || '';
      const tagged = new RegExp(`(^|\\s)${(env.EVENT_HASHTAG || '#asocevent').replace('#', '#')}\\b`, 'i').test(caption);
      if (!caption.trim() && !tagged) { await markDone(env, post, 'empty', opts); continue; }
      if (aiCalls >= maxAi) { log.deferred = (log.deferred || 0) + 1; continue; } // picked up next run
      aiCalls++;

      let info;
      try { info = await classify(env, post, tagged); }
      catch (e) { log.errors.push(`${post.permalink}: AI ${e.message}`); continue; }

      // An event with a date the model could read is kept unless the model is clearly unsure.
      const hasDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(info.start || '');
      const min = hasDate ? Math.min(0.3, Number(env.MIN_CONFIDENCE || 0.6)) : Number(env.MIN_CONFIDENCE || 0.6);
      const isEvent = tagged || (info.category === 'asoc_event' && info.confidence >= min);
      if (!isEvent) {
        log.notEvents.push(`${info.category} (${info.confidence.toFixed(2)}): ${post.permalink}`);
        await markDone(env, post, info.category === 'asoc_event' ? 'asoc_event_unsure' : info.category, opts);
        continue;
      }
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(info.start || '')) {
        log.needsReview.push(`no date found: ${post.permalink}`); await markDone(env, post, 'event-no-date', opts); continue;
      }

      try {
        const res = await upsertEvent(env, index, post, info, opts.dry);
        (res.action === 'created' ? log.created : log.updated).push(`${res.path} ← ${post.permalink}`);
        await markDone(env, post, 'event', opts);
      } catch (e) {
        log.errors.push(`${post.permalink}: ${e.message}`);
      }
      if (post.timestamp > newest) newest = post.timestamp;
    }
    // Re-scan a 3-day overlap next time in case of edits or late posts.
    if (!opts.dry && newest) await env.STATE.put('last_ts', new Date(Date.parse(newest) - 3 * 864e5).toISOString().slice(0, 10));
  } catch (e) {
    log.errors.push(e.message);
  }
  log.finished = new Date().toISOString();
  if (!opts.dry) await env.STATE.put('last_run', JSON.stringify(log));
  return log;
}

/* ---------------- Instagram ---------------- */

/*
 * Two kinds of token work:
 * - A Meta Business Suite system-user token (graph.facebook.com) that never expires. This is what @anuasoc uses.
 * - Instagram login (older apps): an Instagram user token for graph.instagram.com, refreshed weekly here.
 */
const FB = 'https://graph.facebook.com/v27.0';
const isInstagramToken = (t) => /^IG/.test(t);

async function getToken(env) {
  // A newly pasted secret wins over a refreshed copy kept from an older token.
  const secret = env.IG_TOKEN;
  if (secret && (await env.STATE.get('ig_token_source')) !== secret.slice(-12)) {
    await env.STATE.delete('ig_token');
    await env.STATE.delete('ig_token_refreshed');
    await env.STATE.put('ig_token_source', secret.slice(-12));
  }
  let token = (await env.STATE.get('ig_token')) || secret;
  if (!token) throw new Error('No Instagram token: set the IG_TOKEN secret.');
  if (!isInstagramToken(token)) return token;
  const refreshedAt = Number((await env.STATE.get('ig_token_refreshed')) || 0);
  if (Date.now() - refreshedAt > 7 * 864e5) {
    const r = await sfetch(`${IG}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    if (j.access_token) {
      token = j.access_token;
      await env.STATE.put('ig_token', token);
      await env.STATE.put('ig_token_refreshed', String(Date.now()));
    } else if (!refreshedAt) {
      // First run with a brand-new token can't be refreshed yet (must be 24h old): fine.
      await env.STATE.put('ig_token', token);
    }
  }
  return token;
}

async function mediaUrl(env, token, fields) {
  const q = `fields=${encodeURIComponent(fields)}&limit=50&access_token=${encodeURIComponent(token)}`;
  if (isInstagramToken(token)) return `${IG}/me/media?${q}`;
  // Meta Business Suite system-user token: read @anuasoc by its account ID (IG_USER_ID), or find it
  // through the Facebook Page it's linked to, or through a Unified-login grant.
  let id = env.IG_USER_ID;
  const tok = encodeURIComponent(token);
  if (!id) {
    const pages = await (await sfetch(`${FB}/me/accounts?fields=instagram_business_account&access_token=${tok}`)).json();
    id = pages.data?.find((p) => p.instagram_business_account)?.instagram_business_account.id;
  }
  if (!id) {
    const grants = await (await sfetch(`${FB}/me/assigned_instagram_accounts?access_token=${tok}`)).json();
    id = grants.data?.[0]?.id;
  }
  if (!id) throw new Error('Instagram: the token has no Instagram account. Generate it again with the ASOC Page assigned.');
  return `${FB}/${id}/media?${q}`;
}

async function fetchPosts(env, token, since) {
  const fields = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';
  let url = await mediaUrl(env, token, fields);
  const out = [];
  for (let page = 0; url && page < 20; page++) {
    const r = await sfetch(url);
    const j = await r.json();
    if (j.error) throw new Error(`Instagram: ${j.error.message}`);
    for (const m of j.data || []) {
      if (m.timestamp.slice(0, 10) < since) return out;
      out.push(m);
    }
    url = j.paging?.next;
  }
  return out;
}

function imagesOf(post) {
  const pick = (m) => (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url);
  if (post.media_type === 'CAROUSEL_ALBUM' && post.children?.data?.length) return post.children.data.map(pick).filter(Boolean);
  return [pick(post)].filter(Boolean);
}

/* ---------------- Classification (Workers AI) ---------------- */

async function classify(env, post, tagged) {
  const posted = canberra(post.timestamp);
  const schema = {
    type: 'object',
    properties: {
      category: { type: 'string', enum: ['asoc_event', 'sponsor_opportunity', 'membership_or_admin', 'other'] },
      kind: { type: 'string', enum: ['announcement', 'reminder', 'recap', 'none'] },
      confidence: { type: 'number' },
      title: { type: 'string' },
      start: { type: 'string' },
      end: { type: 'string' },
      location: { type: 'string' },
      ticketUrl: { type: 'string' },
    },
    required: ['category', 'kind', 'confidence', 'title', 'start', 'end', 'location', 'ticketUrl'],
  };
  const system = `You sort Instagram posts from the ANU Actuarial Society (ASOC), a university student society in Canberra, Australia.
Return JSON only.
category:
- "asoc_event": an event ASOC runs or co-hosts (socials, workshops, careers nights, trips, competitions, study sessions, AGMs, collaborations with sponsors or other societies held for students). Announcements, countdown reminders and recaps of such an event all count.
- "sponsor_opportunity": internships, graduate programs, scholarships, competitions or programs run by a company or third party, not hosted by ASOC.
- "membership_or_admin": membership sign-ups, committee applications, nominations, newsletters, guidebooks, general notices.
- "other": anything else (memes, reels about society life, thank-you posts with no specific event).
kind: announcement, reminder, recap (looking back on an event that already happened), or none.
confidence: 0 to 1.
For asoc_event, extract:
- title: a short event name in Title Case, without emojis (e.g. "Women Networking Night").
- start / end: local Canberra time as YYYY-MM-DDTHH:mm. The post was published ${posted} (Canberra time). Resolve relative dates like "this Friday" from that. For recaps, use the date the event happened. If only a date is known use T00:00. If no date can be worked out, use "".
- end: "" if unknown. location: venue as written, or "". ticketUrl: a sign-up or ticket link if the caption has one, else "".
For other categories set title, start, end, location, ticketUrl to "".`;
  const user = `${tagged ? '(The post is tagged #asocevent, so it IS an ASOC event.)\n' : ''}Caption:\n${(post.caption || '').slice(0, 3500)}`;
  requests++; // Workers AI calls count towards the request limit too
  const res = await env.AI.run(MODEL, {
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    response_format: { type: 'json_schema', json_schema: schema },
    max_tokens: 400,
    temperature: 0,
  });
  const raw = res.response ?? res;
  const info = typeof raw === 'string' ? JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) : raw;
  info.confidence = Number(info.confidence) || 0;
  return info;
}

/* ---------------- Website repo (GitHub) ---------------- */

async function gh(env, path, init = {}) {
  const r = await sfetch(`${GH}/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'asoc-instagram-sync',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (r.status === 404) return null;
  const j = await r.json();
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${j.message}`);
  return j;
}

/** date (YYYY-MM-DD) → { path, sha, text } for every event already in the repo. */
async function loadEventIndex(env) {
  const branch = env.GITHUB_BRANCH || 'main';
  const files = (await gh(env, `/contents/${EVENTS_DIR}?ref=${branch}`)) || [];
  const index = new Map();
  for (const f of files.filter((x) => x.name.endsWith('.json'))) {
    const cacheKey = `meta:${f.sha}`;
    let start = await env.STATE.get(cacheKey);
    if (!start) {
      const text = await (await sfetch(f.download_url)).text();
      try { start = String(JSON.parse(text).details.start || '').slice(0, 10) || 'none'; } catch { start = 'none'; }
      await env.STATE.put(cacheKey, start, { expirationTtl: 60 * 864e2 });
    }
    if (start !== 'none') index.set(start, { path: f.path, sha: f.sha });
  }
  return index;
}

/** An event up to three weeks away whose address shares a distinctive word with this title (a recap, or a multi-day trip). */
function nearbyEvent(index, date, title) {
  const STOP = new Set(['asoc', 'anu', 'the', 'and', 'with', 'trip', 'party', 'workshop', 'social', 'networking', 'night', 'event', 'events', 'session', 'evening', 'evenings', 'day', 'annual', '2024', '2025', '2026', '2027']);
  const words = (t) => new Set(String(t).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w)));
  const mine = words(title);
  const base = Date.parse(date);
  for (const [d, ev] of index) {
    // Recaps and reels often go up a week or two after the event: look up to three weeks back.
    if (Math.abs(Date.parse(d) - base) > 21 * 864e5) continue;
    const theirs = words(ev.path.split('/').pop().replace(/\.json$/, ''));
    if ([...mine].some((w) => theirs.has(w) || theirs.has(w.replace(/s$/, '')) || theirs.has(w + 's'))) return ev;
  }
  return null;
}

async function upsertEvent(env, index, post, info, dry) {
  const branch = env.GITHUB_BRANCH || 'main';
  const date = info.start.slice(0, 10);
  const imgs = imagesOf(post);
  const existing = index.get(date) || nearbyEvent(index, date, info.title);

  if (existing) {
    // Same date → same event. Add a poster if it has none; add recap photos to the gallery.
    const file = await gh(env, `/contents/${existing.path}?ref=${branch}`);
    const doc = JSON.parse(b64decode(file.content));
    const props = doc.details;
    const slug = existing.path.split('/').pop().replace(/\.json$/, '');
    const imgPath = props.image || '';
    // A poster is "missing" if none is set, or the file it points to isn't in the repo yet.
    const imageMissing = !imgPath || !(await gh(env, `/contents/public${imgPath}?ref=${branch}`));
    let changed = false;
    if (imageMissing && imgs[0]) {
      const p = await putImage(env, imgPath ? imgPath.split('/').pop() : `${slug}.jpg`, imgs[0], dry);
      if (!imgPath) { props.image = p; changed = true; }
    }
    if (info.kind === 'recap' && imgs.length) {
      const gallery = (props.gallery || []).filter((g) => g && g.image);
      for (let i = 0; i < Math.min(imgs.length, 4) && gallery.length < 8; i++) {
        gallery.push({ image: await putImage(env, `${slug}-recap-${post.id.slice(-6)}-${i + 1}.jpg`, imgs[i], dry) });
      }
      if (gallery.length !== (props.gallery || []).length) { props.gallery = gallery; changed = true; }
    }
    if (!props.instagramUrl) { props.instagramUrl = post.permalink; changed = true; }
    if (changed && !dry) {
      await gh(env, `/contents/${existing.path}`, { method: 'PUT', body: JSON.stringify({ message: `Instagram sync: update ${slug}`, content: b64encodeText(JSON.stringify(doc, null, 2) + '\n'), sha: file.sha, branch }) });
    }
    return { action: 'updated', path: existing.path };
  }

  info.title = String(info.title).replace(/\bAsoc\b/g, 'ASOC').replace(/\bAnu\b/g, 'ANU');
  const slug = `${date}-${slugify(info.title)}`.slice(0, 80);
  const image = imgs[0] ? await putImage(env, `${slug}.jpg`, imgs[0], dry) : '';
  const gallery = [];
  for (let i = 1; i < Math.min(imgs.length, 4); i++) gallery.push({ image: await putImage(env, `${slug}-${i + 1}.jpg`, imgs[i], dry) });
  // Same shape as an event made in the website editor (/admin).
  const doc = {
    details: {
      title: info.title,
      start: info.start,
      end: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(info.end || '') ? info.end : '',
      location: info.location || '',
      image,
      ticketUrl: info.ticketUrl || '',
      instagramUrl: post.permalink,
      gallery,
      draft: 'no',
      source: 'Instagram (auto-imported)',
    },
    body: captionHtml(post.caption || ''),
  };
  const path = `${EVENTS_DIR}/${slug}.json`;
  if (!dry) await gh(env, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `Instagram sync: add ${info.title}`, content: b64encodeText(JSON.stringify(doc, null, 2) + '\n'), branch }) });
  index.set(date, { path });
  return { action: 'created', path };
}

async function putImage(env, name, url, dry) {
  const path = `${IMAGES_DIR}/${name}`;
  if (dry) return `/images/events/${name}`;
  const branch = env.GITHUB_BRANCH || 'main';
  const existing = await gh(env, `/contents/${path}?ref=${branch}`);
  if (!existing) {
    const buf = await (await sfetch(url)).arrayBuffer();
    await gh(env, `/contents/${path}`, { method: 'PUT', body: JSON.stringify({ message: `Instagram sync: photo ${name} [skip ci]`, content: b64encodeBytes(new Uint8Array(buf)), branch }) });
  }
  return `/images/events/${name}`;
}

/* ---------------- helpers ---------------- */

async function markDone(env, post, what, opts) {
  if (!opts.dry) await env.STATE.put('done:' + post.id, what);
}
function cleanCaption(c) {
  return c
    .split('\n')
    .filter((l) => !/^\s*(#\w+\s*)+$/.test(l)) // hashtag-only lines
    .join('\n')
    .replace(/(^|\s)#asocevent\b/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
/** Instagram caption → paragraphs of HTML for the event's Text block. */
function captionHtml(c) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const link = (t) => t.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  return cleanCaption(c)
    .split(/\n\s*\n/)
    .map((para) => `<p>${link(esc(para.trim())).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}
function canberra(iso) {
  return new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function slugify(s) {
  return (s || 'event').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-') || 'event';
}
function b64encodeBytes(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const b64encodeText = (t) => b64encodeBytes(new TextEncoder().encode(t));
const b64decode = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
const json = (o) => new Response(JSON.stringify(o, null, 2), { headers: { 'Content-Type': 'application/json' } });
