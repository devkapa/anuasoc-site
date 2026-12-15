# anuasoc.com

The ANU Actuarial Society website: a static [Astro](https://astro.build) site hosted free on Cloudflare Pages, edited through [Sveltia CMS](https://sveltiacms.app) at **https://www.anuasoc.com/admin**.

All content lives in plain files in this repo, so there is no database and nothing to pay for:

| What | Where | Edited in the CMS as |
|---|---|---|
| Events (upcoming and past) | `src/content/events/*.md` | **Events** |
| Home, About, Sponsors, Publications, Resources text | `src/data/*.json` | **Pages** |
| Committee (current + past years) | `src/data/committee.json` | **Pages → Committee** |
| Menu, sign-up link, emails, socials | `src/data/settings.json` | **Pages → Site settings** |
| Images | `public/images/…` | uploaded from any image field |

Events move from "Upcoming" to "Past events" on their own once their end time passes.

---

## For committee members: editing the site

1. Make a free GitHub account if you don't have one, and send your username to the Secretary.
2. Accept the invite email from GitHub.
3. Go to **https://www.anuasoc.com/admin** → **Sign In with GitHub**.
4. Edit, then **Save**. The live site updates about a minute later.

To add an event: **Events → New Event**. Give it a title, start/end (Canberra time), location, a poster image and the description (you can paste your Instagram caption). Add the Rubric ticket link if there is one: a "Get tickets" button shows while the event is upcoming.

At handover each year: **Pages → Committee** → move the outgoing committee into **Past committees** (newest first), then replace **Current committee** and change **Committee year**.

---

## One-time setup (Secretary / whoever owns the accounts)

Use society-owned logins (e.g. asoc@anu.edu.au) for every account below, with at least two committee admins each.

### 1. GitHub
1. Create a GitHub **organisation** (e.g. `anu-asoc`) and a repo in it called `anuasoc-site`.
2. Push this folder:
   ```sh
   git init && git add -A && git commit -m "ASOC website (Astro + Sveltia CMS)"
   git branch -M main
   git remote add origin https://github.com/<org>/anuasoc-site.git
   git push -u origin main
   ```
3. Add each editor under **Repo → Settings → Collaborators** with **Write** access.

### 2. Cloudflare Pages
1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
2. Framework preset **Astro**; build command `npm run build`; output directory `dist`.
3. After the first deploy, **Custom domains** → add `www.anuasoc.com` and `anuasoc.com`. First delete any old Squarespace `A`/`CNAME` records in DNS.
4. **Rules → Redirect Rules** → template "Redirect from root to WWW", so `anuasoc.com` goes to `www.anuasoc.com`.

### 3. The "Sign In with GitHub" button (one small Cloudflare Worker, free)
1. Deploy https://github.com/sveltia/sveltia-cms-auth to Cloudflare Workers (its README has a one-click button). Note the worker URL, e.g. `https://sveltia-cms-auth.<you>.workers.dev`.
2. GitHub org → **Settings → Developer settings → OAuth Apps → New**. Homepage `https://www.anuasoc.com`, callback `<worker URL>/callback`. Copy the client ID and generate a secret.
3. In the worker's **Settings → Variables**, add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (encrypted), and `ALLOWED_DOMAINS` = `www.anuasoc.com`.
4. In `public/admin/config.yml`, set `backend.repo` to `<org>/anuasoc-site` and `backend.base_url` to the worker URL. Commit and push.

---

## Instagram → Events (automatic)

`workers/instagram-sync/` is a Cloudflare Worker that runs every 6 hours, reads @anuasoc's new posts and adds the events to the site. There's nothing to do day to day:

- **Posts tagged `#asocevent` always become events.** Everything else is classified for free by Cloudflare Workers AI, so sponsor posts, job ads, membership drives and reels are left out.
- The date, time, venue and title come from the caption, the photo comes from the post, and the caption becomes the description. Events publish straight away.
- **Several posts about one event** (countdowns, reminders) are merged: one event per date. **Recap posts** add their photos to that event's gallery.
- **Did something go wrong?** Fix or delete the event at /admin. The Worker never re-imports a post it has already handled.
- **Posts with no clear date** are skipped and listed under `needsReview` at `https://asoc-instagram-sync.<account>.workers.dev/status?key=<RUN_KEY>`. Add those by hand, or re-post with the date in the caption.
- **To import older posts**, open `/run?key=<RUN_KEY>&since=2025-01-01`. Each run handles up to 30 posts, so open it again until nothing is `deferred`.

**Setup** (once):
1. In a Meta developer app with the **Instagram** product (API setup with Instagram business login), add @anuasoc and **Generate token**. The token is refreshed automatically after that.
2. Cloudflare → Storage & Databases → KV → create `asoc-instagram-sync`. Put its ID and the website repo into `workers/instagram-sync/wrangler.toml`.
3. Cloudflare → Workers & Pages → Create → **Import a repository** → this repo, root directory `workers/instagram-sync`.
4. In the Worker's Settings → Variables and Secrets, add the secrets `IG_TOKEN`, `GITHUB_TOKEN` (fine-grained, this repo only, Contents: read and write) and `RUN_KEY`.

## For developers

```sh
npm install
npm run dev        # http://localhost:4321  (CMS at /admin → "Work with Local Repository")
npm run build      # outputs dist/
```

- Old Squarespace URLs are redirected in `public/_redirects`. The 2024 event URLs (`/events/asoc-marathon` etc.) still work unchanged.
- The contact form opens the visitor's email app (`mailto:`). To receive submissions directly instead, add a Pages Function plus an email service.
- Fonts (Playfair Display, Lato) are self-hosted under the SIL Open Font License.
- `public/admin/cms/` is copied from `node_modules/@sveltia/cms` on every build, so `npm update @sveltia/cms` updates the editor.
