# anuasoc.com

The ANU Actuarial Society website. A static [Astro](https://astro.build) site on Cloudflare Pages (free), with a Squarespace-style visual editor at **https://www.anuasoc.com/admin**: drag blocks anywhere on a grid, resize them, and style selected text.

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
2. **Move things:** click a block (text, image, button…) and drag it anywhere, even into another section. Drag the small squares on its edges to resize it. It snaps to the grid.
3. **Type:** double-click text. Select words to change their size (− / + or type a number), colour, font, bold/italic, links and alignment. Enter starts a new paragraph, Shift+Enter a new line.
4. **Images:** double-click an image, or use “Replace image” above it.
5. **Add things:** hover a section for **Add block** (top left), section settings (top right: background, height, spacing, move, duplicate, delete) and **Add section** (bottom).
6. Press **Publish**. The live site updates about a minute later. Undo/redo and Ctrl+Z work throughout.

Switch pages, find events and create new ones from the page menu at the top left. The phone icon switches to the phone layout: blocks stack top to bottom unless you choose "Customise phone layout" for a section, and the "On phones" settings change text size, alignment, backgrounds and spacing on phones only.

Who can sign in is set in Cloudflare Zero Trust → Access → Applications → *ASOC Website Editor* → policy *ASOC committee*.

## How it fits together

- **Pages** (`content/pages/*.json`) are lists of sections; each section is a 24-column grid and each block stores its own grid position (x, y, width, height), like Squarespace's Fluid Engine. Rows are at least 16px and grow to fit their content, so text that wraps pushes things below it down. Phones stack blocks in reading order. See `src/site/model.ts`.
- **Events** (`content/events/*.json`) hold their details and description; `content/site.json` holds the menu, sign-up link, emails and footer links.
- **Visitors** get static HTML rendered at build time by `src/site/render.tsx`. Only the menu button, the events-date check and the contact form use JavaScript.
- **The editor** (`src/editor/`) renders the same components inside a frame and adds dragging and resizing (`canvas.tsx`), text editing with [Tiptap](https://tiptap.dev) (`richtext.tsx`) and settings panels (`panel.tsx`).
- **Sign-in** is Cloudflare Access on `www.anuasoc.com/admin` (Google or emailed code, allowed emails only).
- **Saving** goes through `functions/admin/api/[[path]].js`, a Pages Function that checks the Access sign-in and forwards to GitHub with a repo-only token (Pages secret `CMS_GITHUB_TOKEN`). Committee members never need a GitHub account. Each Publish is one commit, tagged with the editor's email.
- On a branch preview, the editor saves to that branch (`CF_PAGES_BRANCH`), never to `main`.

## Instagram → Events (automatic)

`workers/instagram-sync/` is a Cloudflare Worker that runs every hour, reads @anuasoc's new posts and adds the events to the site (as the same JSON the editor saves):

- **Posts tagged `#asocevent` always become events.** Everything else is classified for free by Cloudflare Workers AI, so sponsor posts, job ads, membership drives and reels are left out.
- The date, time, venue and title come from the caption, the photo comes from the post, and the caption becomes the description. Events publish straight away.
- **Several posts about one event** (countdowns, reminders) are merged: one event per date. **Recap posts** add their photos to that event's gallery.
- **Something wrong?** Fix or delete the event at /admin. The Worker never re-imports a post it has already handled.
- **Posts with no clear date** are skipped and listed under `needsReview` at `https://asoc-instagram-sync.<account>.workers.dev/status?key=<RUN_KEY>`.
- **To import older posts**, open `/run?key=<RUN_KEY>&since=2024-01-01` until nothing is `deferred`.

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
