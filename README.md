# anuasoc.com

The website of the ANU Actuarial Society (ASOC), with a visual editor that lets the committee change it without touching code.

**Live:** https://www.anuasoc.com · **Editor:** https://www.anuasoc.com/admin (committee only)

I built this when I became ASOC Secretary in 2026, to move the society off Squarespace. It does what the society used Squarespace for, costs nothing to run, and keeps everything in this repo.

## What it does

**For visitors:** a fast static site with pages, an events list that sorts itself into upcoming and past, event pages with photo galleries, sponsor and committee pages, and a contact form.

**For the committee:** a drag-and-drop editor modelled on Squarespace's Fluid Engine.

- **Layout:** blocks sit on a 24-column grid. Drag them anywhere (even into another section), resize them from any edge, multi-select with Shift-click or by drawing a box, then align, duplicate or copy and paste them across pages.
- **Text:** formatting applies to the selected words, not the whole box. Size, colour, highlight, fonts, letter spacing, capitals, links (with a page picker), lists and spacing are all available.
- **Blocks:** text, image, button, gallery, video, quote, line, shape, social icons, map, embed, expandable list, committee grid, link cards, events list and contact form. Every block has design options (background, corners, border, shadow, opacity), entrance animations, pinning and show-on-phone/desktop.
- **Phones:** blocks stack automatically, or a section can get its own phone layout. Text size, alignment, background crop and spacing can differ on phones.
- **Site:** header and footer settings, menu, colours, fonts and an announcement bar. Pages can be renamed, duplicated or hidden from Google. Sections can be saved and reused, and images reused from a library.
- **Safety:** undo/redo, autosaved drafts, preview mode, and version history with restore. Every Publish is one Git commit tagged with who made it.
- **Sign-in:** Google or an emailed code, limited to the committee's society accounts. Nobody needs a GitHub account.

**Automatically:** new Instagram posts about ASOC events become events on the site within 15 minutes (see below).

## How it works

```
Visitors ──▶ Cloudflare Pages (static HTML from Astro)
Committee ─▶ /admin ─▶ Cloudflare Access (Google / email code)
                   └─▶ Pages Function ─▶ GitHub API ─▶ commit to main ─▶ Pages rebuilds (~1 min)
Instagram ─▶ Worker (every 15 min) ─▶ Workers AI sorts posts ─▶ commits new events
```

- **Content is JSON in Git.** There's no database. `content/pages/*.json` holds the pages (sections → blocks with grid positions), `content/events/*.json` the events, `content/site.json` the menu, header, footer, colours and contact details, and `content/library.json` the saved sections. Images go in `public/images/`.
- **One renderer for both.** `src/site/render.tsx` renders pages to static HTML at build time. The editor (`src/editor/`) renders the same components inside an iframe and layers dragging (`canvas.tsx`), Tiptap text editing (`richtext.tsx`) and settings panels (`panel.tsx`) on top. What the committee sees is what gets published.
- **Saving.** `functions/admin/api/[[path]].js` checks the Cloudflare Access sign-in (JWT) and forwards a small allow-list of GitHub API calls using a repo-only token. A publish is a single commit made through the Git data API (blobs → tree → commit → ref), with a conflict check.
- **Phones.** Text sizes are stored as numbers and scale down with `clamp()`. Sections without their own phone layout stack blocks in reading order (`mobileOrder` in `src/site/model.ts`).

## Instagram → events

`workers/instagram-sync/` is a Cloudflare Worker that runs every 15 minutes:

1. It reads @anuasoc's posts through the Graph API, using a Meta Business Suite system-user token that never expires.
2. Posts tagged `#asocevent` are always events. Everything else is classified by Workers AI (free tier) as event, sponsor opportunity, admin or other, and gets a title, date, time and venue pulled from the caption.
3. New events are committed as `content/events/<id>.json` with the post's image. Several posts about the same date merge into one event, and recap posts add their photos to the event's gallery.
4. Each post is handled once. Posts with no clear date show up under `needsReview` at `/status?key=<RUN_KEY>`, and `/run?key=<RUN_KEY>&since=YYYY-MM-DD` re-reads older posts.

## Where things are configured

| What | Where |
|---|---|
| Hosting, build, `CMS_GITHUB_TOKEN` secret | Cloudflare → Workers & Pages → `anuasoc` (builds from `main`) |
| Who can sign in to the editor | Cloudflare Zero Trust → Access → Applications → *ASOC Website Editor* → policy *ASOC committee* |
| Google sign-in client | Google Cloud console → APIs & Services → Credentials (redirect URI is the Zero Trust team domain's `/cdn-cgi/access/callback`) |
| Team domain and Access AUD used by the editor | `lib/access-config.js` |
| Instagram sync code, schedule, settings | `workers/instagram-sync/` (deploys from `main` via Workers Builds) |
| Instagram sync secrets: `IG_TOKEN`, `GITHUB_TOKEN`, `RUN_KEY` | Cloudflare → Workers & Pages → `asoc-instagram-sync` → Settings |
| Instagram token | Meta Business Suite (ASOC portfolio) → System users → *website-bot* → Generate token (app *ASOC Website Sync*; `instagram_basic`, `pages_read_engagement`, `pages_show_list`) |
| GitHub tokens | GitHub → Settings → Fine-grained tokens: *ASOC website editor (Cloudflare Pages)* and *asoc-instagram-sync* (this repo only, Contents read/write) |
| Domain and DNS | Cloudflare → anuasoc.com |
| Old Squarespace addresses | `public/_redirects` |

## Common jobs

- **Add or remove an editor:** change the email list in the *ASOC committee* Access policy.
- **Replace the Instagram token:** generate a new one for *website-bot*, then replace the `IG_TOKEN` secret. The Worker picks it up on its next run.
- **Something looks wrong after an edit:** in the editor, open the clock icon (version history) and restore an earlier version, or revert the commit.

## Running it locally

```sh
npm install
npm run dev     # http://localhost:4321
npm run build   # static site in dist/
```

The editor at `/admin` needs the Pages Function, its GitHub secret and an Access sign-in, so it only works on www.anuasoc.com. It saves to whichever branch the deployment was built from (`CF_PAGES_BRANCH`).

Fonts are self-hosted under the SIL Open Font License (`public/fonts/`).

## Licence

© 2026 Dev Kapadia. The code is not open source. ASOC has a perpetual licence to use and modify it for its own website, and the society's content remains ASOC's. See [LICENSE](LICENSE).
