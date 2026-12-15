# anuasoc.com

The ANU Actuarial Society website. A static [Astro](https://astro.build) site on Cloudflare Pages (free), with a drag-and-drop visual editor built on [Puck](https://puckeditor.com) (MIT) at **https://www.anuasoc.com/admin**.

There is no database and nothing to pay for. Every page is a JSON file in this repo, and the editor saves by committing to it:

| What | Where |
|---|---|
| Pages (home, about, sponsors, …) | `content/pages/<address>.json` (`home.json` is the front page) |
| Events | `content/events/<id>.json` → `/events/<id>` |
| Menu, sign-up link, emails, footer links | `content/site.json` |
| Uploaded images | `public/images/uploads/<year>/` |

Events move from "Upcoming" to "Past events" on their own once their end time passes.

## For committee members

1. On any page of anuasoc.com, click **Committee login** at the bottom and sign in with your society Google account (or an emailed code). That page opens in the editor.
2. Click text to type over it (Enter for a new paragraph, Shift+Enter for a line break; select text for bold, italic and links). Drag any heading, paragraph, button, image or whole section to move it. Drag new ones in from the left. Click anything to see its options on the right; the image icon above a selected image replaces it.
3. Press **Publish**. The live site updates about a minute later.

Switch pages, find events and create new ones from the page menu at the top left.

At handover each year: on **About**, edit or drag the committee member cards, and add the outgoing committee as a new expandable item under Past committees.

Who can sign in is set in Cloudflare Zero Trust → Access → Applications → *ASOC Website Editor* → policy *ASOC committee*.

## How it fits together

- **Pages are sections containing elements.** A Section block (background, columns, spacing) holds Heading, Text, Button, Image, Space and Expandable item blocks, plus society blocks (committee grid, link cards, events list, contact form). All are in `src/puck/blocks.tsx`.
- **Visitors** get plain static HTML. `src/puck/PageRender.tsx` renders each JSON document at build time with those same blocks; no JavaScript is sent apart from the menu button and the events-date check.
- **The editor** (`src/pages/admin/index.astro` → `src/puck/admin/Admin.tsx`) shows the same blocks live inside Puck, so what you edit is what goes live. Block and field definitions are in `src/puck/configs.tsx`.
- **Sign-in** is Cloudflare Access on `www.anuasoc.com/admin` (Google or emailed code, allowed emails only).
- **Saving** goes through `functions/admin/api/[[path]].js`, a Pages Function that checks the Access sign-in and forwards to GitHub with a repo-only token (Pages secret `CMS_GITHUB_TOKEN`). Committee members never need a GitHub account. Each Publish is one commit, tagged with the editor's email.
- On a branch preview, the editor saves to that branch (`CF_PAGES_BRANCH`), never to `main`.

## Instagram → Events (automatic)

`workers/instagram-sync/` is a Cloudflare Worker that runs every 6 hours, reads @anuasoc's new posts and adds the events to the site (as the same JSON the editor saves):

- **Posts tagged `#asocevent` always become events.** Everything else is classified for free by Cloudflare Workers AI, so sponsor posts, job ads, membership drives and reels are left out.
- The date, time, venue and title come from the caption, the photo comes from the post, and the caption becomes the description. Events publish straight away.
- **Several posts about one event** (countdowns, reminders) are merged: one event per date. **Recap posts** add their photos to that event's gallery.
- **Something wrong?** Fix or delete the event at /admin. The Worker never re-imports a post it has already handled.
- **Posts with no clear date** are skipped and listed under `needsReview` at `https://asoc-instagram-sync.<account>.workers.dev/status?key=<RUN_KEY>`.
- **To import older posts**, open `/run?key=<RUN_KEY>&since=2025-01-01` until nothing is `deferred`.

Setup: a Meta developer app with the Instagram product (business login) gives `IG_TOKEN`; the Worker also needs `GITHUB_TOKEN` (fine-grained, this repo only, Contents read/write) and `RUN_KEY` as secrets, and the KV namespace in `wrangler.toml`.

## For developers

```sh
npm install
npm run dev     # http://localhost:4321 (the /admin editor needs the Pages Function and Access, so test it on a branch preview)
npm run build   # outputs dist/
```

- Old Squarespace URLs are redirected in `public/_redirects`.
- The contact form opens the visitor's email app (`mailto:`).
- Fonts (Playfair Display, Lato) are self-hosted under the SIL Open Font License.
