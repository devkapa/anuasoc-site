/**
 * GitHub proxy for the website editor at /admin.
 *
 * Committee members never touch GitHub: /admin is protected by Cloudflare Access
 * (Google / email-code sign-in), and this function forwards the editor's GitHub API
 * calls using one repo-scoped token stored as the Pages secret CMS_GITHUB_TOKEN.
 *
 *   /admin/api/v3/<path>  →  https://api.github.com/<path>
 *   /admin/api/graphql    →  https://api.github.com/graphql
 *
 * Every request must carry a valid Cloudflare Access token for this application,
 * checked against Access's public keys, so the proxy can't be used from outside.
 * Settings: ACCESS_TEAM_DOMAINS and ACCESS_AUD in lib/access-config.js (not secret).
 */
import { ACCESS_TEAM_DOMAINS, ACCESS_AUD, REPO } from '../../../lib/access-config.js';

export async function onRequest({ request, params, env }) {
  const who = await verifyAccess(request);
  if (!who) return new Response('Please sign in at /admin', { status: 401 });
  if (!env.CMS_GITHUB_TOKEN) return new Response('CMS_GITHUB_TOKEN is not set on the Pages project', { status: 500 });

  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  let target;
  if (parts[0] === 'graphql') target = 'https://api.github.com/graphql';
  else if (parts[0] === 'v3') target = 'https://api.github.com/' + parts.slice(1).join('/');
  else return new Response('Not found', { status: 404 });
  const url = new URL(request.url);
  target += url.search;

  // Only the website repo, the signed-in "user", and GraphQL (the token itself is limited to the repo).
  const p = new URL(target).pathname;
  const allowed = p === '/graphql' || p === '/user' || p === '/rate_limit' || p.startsWith(`/repos/${REPO}/`) || p === `/repos/${REPO}`;
  if (!allowed) return new Response('Forbidden', { status: 403 });

  const headers = new Headers();
  for (const h of ['accept', 'content-type', 'if-none-match', 'x-github-api-version']) {
    const v = request.headers.get(h);
    if (v) headers.set(h, v);
  }
  headers.set('authorization', `Bearer ${env.CMS_GITHUB_TOKEN}`);
  headers.set('user-agent', 'asoc-website-editor');

  const init = { method: request.method, headers };
  if (!['GET', 'HEAD'].includes(request.method)) init.body = await request.arrayBuffer();
  const res = await fetch(target, init);

  // Show the editor who is signed in (their Access email) instead of the token's GitHub account,
  // so the "{{author-login}}" in commit messages records the committee member.
  if (p === '/user' && res.ok) {
    const u = await res.json();
    const name = who.email.split('@')[0];
    return Response.json({ ...u, login: who.email, name, email: who.email }, { headers: { 'cache-control': 'no-store' } });
  }
  const out = new Response(res.body, res);
  out.headers.delete('set-cookie');
  return out;
}

/* ---------- Cloudflare Access JWT verification (RS256 via WebCrypto) ---------- */
const certsCache = new Map(); // issuer → { at, keys }

async function verifyAccess(request) {
  const token = request.headers.get('cf-access-jwt-assertion') || cookie(request, 'CF_Authorization');
  if (!token) return null;
  const [h, p, s] = token.split('.');
  if (!s) return null;
  const header = JSON.parse(b64urlText(h));
  const payload = JSON.parse(b64urlText(p));
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(ACCESS_AUD)) return null;
  const issuers = ACCESS_TEAM_DOMAINS.map((d) => `https://${d}`);
  if (!issuers.includes(payload.iss)) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  let certs = certsCache.get(payload.iss);
  if (!certs || Date.now() - certs.at > 3600e3) {
    // A sign-in from before a team rename can't be checked any more: treat it as signed out.
    const r = await fetch(`${payload.iss}/cdn-cgi/access/certs`).catch(() => null);
    const keys = r && r.ok ? ((await r.json().catch(() => ({}))).keys || []) : [];
    if (!keys.length) return null;
    certs = { at: Date.now(), keys };
    certsCache.set(payload.iss, certs);
  }
  const jwk = certs.keys.find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(s), new TextEncoder().encode(`${h}.${p}`));
  return ok && payload.email ? { email: payload.email } : null;
}
function cookie(req, name) {
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
const b64urlText = (s) => new TextDecoder().decode(b64urlBytes(s));
