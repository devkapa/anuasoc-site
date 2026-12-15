import { Puck, useGetPuck, type Data } from "@puckeditor/core";
import "@puckeditor/core/no-external.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import siteCss from "../../styles/global.css?url";
import { configFor, type Kind } from "../configs";
import { endKey, fmtDate, nowKey } from "../dates";
import { setUploader } from "../fields";
import type { EventSummary, Metadata, SiteProps } from "../shared";
import { commit, currentSha, loadAll, whoAmI, type Change, type Doc } from "./github";
import { prepareImage } from "./images";
import "./admin.css";

type Loaded = { pages: Doc[]; events: Doc[]; site: Doc };
type Open = { kind: Kind; path: string; sha: string | null; data: Data; isNew: boolean };

const parse = (d: Doc) => JSON.parse(d.text) as Data;
const idOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");
const urlFor = (kind: Kind, path: string) => (kind === "site" ? "/" : kind === "event" ? `/events/${idOf(path)}` : idOf(path) === "home" ? "/" : `/${idOf(path)}`);
const labelFor = (kind: Kind, data: Data, path = "") => {
	if (kind === "site") return "Site settings";
	const title = String((data.root as any)?.props?.title || "").replace(/_/g, "");
	if (title) return title;
	const id = idOf(path);
	return id === "home" ? "Home page" : id ? id[0].toUpperCase() + id.slice(1).replace(/-/g, " ") : "Untitled";
};
const slugify = (s: string) =>
	s
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
		.slice(0, 60);
const RESERVED = new Set(["admin", "events", "home", "api", "sitemap", "404", "images", "fonts", "privacy-policy"]);
const stringify = (data: Data) => JSON.stringify({ root: data.root, content: data.content ?? [], zones: data.zones ?? {} }, null, 2) + "\n";

/** Images uploaded in this session, waiting to be published with the page that uses them. */
const pending = new Map<string, Change>();

export default function Admin({ branch }: { branch: string }) {
	const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; docs: Loaded }>({ status: "loading" });
	const [user, setUser] = useState("");
	const [open, setOpen] = useState<Open | null>(null);

	const reload = useCallback(async () => {
		try {
			const r = await loadAll(branch);
			if (!r.site) throw new Error("Couldn't find content/site.json");
			setState({ status: "ready", docs: { pages: r.pages, events: r.events, site: r.site } });
			return { pages: r.pages, events: r.events, site: r.site };
		} catch (e) {
			setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
			return null;
		}
	}, [branch]);

	useEffect(() => {
		reload();
		whoAmI().then(setUser);
		setUploader(async (file) => {
			const img = await prepareImage(file);
			const year = new Date().getFullYear();
			const name = `${slugify(file.name.replace(/\.[^.]+$/, "")) || "image"}-${Math.random().toString(36).slice(2, 7)}.${img.ext}`;
			const publicPath = `/images/uploads/${year}/${name}`;
			pending.set(publicPath, { path: `public${publicPath}`, base64: img.base64 });
			(window.__asocUploads ??= {})[publicPath] = img.previewUrl;
			return publicPath;
		});
	}, [reload]);

	// Keep the open document in the address bar so a reload returns to it.
	const restored = useRef(false);
	useEffect(() => {
		if (state.status !== "ready" || restored.current) return;
		restored.current = true;
		const m = location.hash.match(/^#edit=(.+)$/);
		if (!m) return;
		const path = decodeURIComponent(m[1]);
		const d = state.docs;
		const doc = path === d.site.path ? d.site : [...d.pages, ...d.events].find((x) => x.path === path);
		if (doc) setOpen({ kind: kindOf(path), path, sha: doc.sha, data: parse(doc), isNew: false });
	}, [state, open]);

	useEffect(() => {
		history.replaceState(null, "", open ? `#edit=${encodeURIComponent(open.path)}` : location.pathname);
	}, [open]);

	if (state.status === "loading") return <Splash>Loading the website…</Splash>;
	if (state.status === "error")
		return (
			<Splash>
				<p>Couldn’t load the website content.</p>
				<p className="adm-muted">{state.message}</p>
				<button className="adm-btn" onClick={() => location.reload()}>
					Try again
				</button>
			</Splash>
		);

	const docs = state.docs;
	const site = parse(docs.site).root.props as unknown as SiteProps;
	const summaries: EventSummary[] = docs.events
		.map((d) => ({ id: idOf(d.path), p: (parse(d).root as any).props }))
		.filter(({ p }) => p.draft !== "yes" && p.start)
		.map(({ id, p }) => ({ id, title: p.title, start: p.start, end: p.end || undefined, image: p.image || undefined }));

	if (open)
		return (
			<Editor
				key={open.path}
				open={open}
				branch={branch}
				user={user}
				meta={{ site, events: summaries, path: urlFor(open.kind, open.path), editing: true }}
				onClose={() => setOpen(null)}
				onPublished={async (sha, data) => {
					const fresh = await reload();
					setOpen((o) => (o ? { ...o, sha: sha ?? o.sha, data, isNew: false } : o));
					return !!fresh;
				}}
			/>
		);

	return <Home docs={docs} branch={branch} user={user} onOpen={setOpen} onReload={reload} />;
}

const kindOf = (path: string): Kind => (path.endsWith("site.json") ? "site" : path.includes("/events/") ? "event" : "page");

function Splash({ children }: { children: ReactNode }) {
	return (
		<div className="adm-splash">
			<img src="/images/site/logo-white.png" alt="" width={56} height={56} />
			<div>{children}</div>
		</div>
	);
}

/* ---------------- Document list ---------------- */

function Home({
	docs,
	branch,
	user,
	onOpen,
	onReload,
}: {
	docs: Loaded;
	branch: string;
	user: string;
	onOpen: (o: Open) => void;
	onReload: () => Promise<unknown>;
}) {
	const [busy, setBusy] = useState("");
	const [form, setForm] = useState<"event" | "page" | null>(null);
	const [name, setName] = useState("");
	const [date, setDate] = useState("");
	const [error, setError] = useState("");

	const pages = docs.pages
		.map((d) => ({ d, data: parse(d) }))
		.sort((a, b) => (idOf(a.d.path) === "home" ? -1 : idOf(b.d.path) === "home" ? 1 : idOf(a.d.path).localeCompare(idOf(b.d.path))));
	const now = nowKey();
	const events = docs.events
		.map((d) => ({ d, data: parse(d), p: (parse(d).root as any).props }))
		.sort((a, b) => String(b.p.start).localeCompare(String(a.p.start)));
	const upcoming = events.filter((e) => !e.p.start || endKey(e.p.start, e.p.end) >= now).reverse();
	const past = events.filter((e) => e.p.start && endKey(e.p.start, e.p.end) < now);

	const edit = (kind: Kind, d: Doc) => onOpen({ kind, path: d.path, sha: d.sha, data: parse(d), isNew: false });

	function create() {
		setError("");
		const title = name.trim();
		if (!title) return setError("Give it a name first.");
		if (form === "event") {
			if (!date) return setError("Pick the date and start time.");
			const base = `${date.slice(0, 4)}-${slugify(title)}`;
			let id = base;
			for (let i = 2; docs.events.some((e) => idOf(e.path) === id); i++) id = `${base}-${i}`;
			const end = date.slice(0, 11) + String(Math.min(23, Number(date.slice(11, 13)) + 2)).padStart(2, "0") + date.slice(13, 16);
			onOpen({
				kind: "event",
				path: `content/events/${id}.json`,
				sha: null,
				isNew: true,
				data: {
					root: { props: { title, start: date, end, location: "", image: "", ticketUrl: "", instagramUrl: "", gallery: [], draft: "no" } },
					content: [{ type: "Text", props: { id: "Text-1", body: "<p>Describe the event here.</p>" } }],
				} as Data,
			});
		} else {
			const id = slugify(title);
			if (!id || RESERVED.has(id)) return setError("Choose a different name: that address is reserved.");
			if (docs.pages.some((p) => idOf(p.path) === id)) return setError("A page with that address already exists.");
			onOpen({
				kind: "page",
				path: `content/pages/${id}.json`,
				sha: null,
				isNew: true,
				data: {
					root: { props: { title, description: "" } },
					content: [{ type: "PageHero", props: { id: "PageHero-1", title: `${title}.`, subtitle: "", image: "/images/site/page-header-crowd.jpg" } }],
				} as Data,
			});
		}
	}

	async function remove(kind: Kind, d: Doc, label: string) {
		const what = kind === "event" ? "event" : "page";
		const extra = kind === "page" ? " If it's in the menu, remove it there too (Site settings)." : "";
		if (!confirm(`Delete the ${what} “${label}” from the website? You can't undo this here.${extra}`)) return;
		setBusy(d.path);
		try {
			await commit(branch, `Delete ${what} “${label}”${user ? ` (by ${user})` : ""}`, [{ path: d.path, delete: true }]);
			await onReload();
		} catch (e) {
			alert(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy("");
		}
	}

	const row = (kind: Kind, d: Doc, title: string, sub: ReactNode, badge?: ReactNode, canDelete = true) => (
		<li key={d.path} className="adm-row">
			<button className="adm-row-main" onClick={() => edit(kind, d)}>
				<span className="adm-row-title">
					{title} {badge}
				</span>
				<span className="adm-row-sub">{sub}</span>
			</button>
			<a className="adm-link" href={urlFor(kind, d.path)} target="_blank" rel="noopener">
				View
			</a>
			{canDelete && (
				<button className="adm-link adm-danger" disabled={busy === d.path} onClick={() => remove(kind, d, title)}>
					{busy === d.path ? "Deleting…" : "Delete"}
				</button>
			)}
		</li>
	);

	const eventRow = (e: (typeof events)[number]) =>
		row(
			"event",
			e.d,
			e.p.title || idOf(e.d.path),
			e.p.start ? fmtDate(e.p.start) : "No date yet",
			e.p.draft === "yes" ? <span className="adm-badge">Hidden</span> : undefined,
		);

	return (
		<div className="adm">
			<header className="adm-top">
				<img src="/images/site/logo-white.png" alt="" width={36} height={36} />
				<h1>Edit the ASOC website</h1>
				<span className="adm-spacer" />
				{user && <span className="adm-user">{user}</span>}
				<a className="adm-link adm-light" href="/">
					View site
				</a>
				<a className="adm-link adm-light" href="/cdn-cgi/access/logout">
					Sign out
				</a>
			</header>

			<main className="adm-main">
				{branch !== "main" && (
					<p className="adm-note">
						Test copy: changes here go to the <strong>{branch}</strong> version of the site, not anuasoc.com.
					</p>
				)}
				<p className="adm-muted">
					Click anything to open it in the editor. You’ll see the real page: click text to change it, drag sections to move them, and press <strong>Publish</strong> when
					you’re done. The live site updates about a minute later.
				</p>

				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Events</h2>
						<button
							className="adm-btn"
							onClick={() => {
								setForm(form === "event" ? null : "event");
								setName("");
								setError("");
							}}
						>
							+ New event
						</button>
					</div>
					{form === "event" && (
						<div className="adm-form">
							<label>
								Event name
								<input value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="e.g. Industry Night" autoFocus />
							</label>
							<label>
								Starts (Canberra time)
								<input type="datetime-local" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
							</label>
							<button className="adm-btn" onClick={create}>
								Create and edit
							</button>
							{error && <p className="adm-error">{error}</p>}
						</div>
					)}
					<h3>Upcoming</h3>
					{upcoming.length ? <ul className="adm-list">{upcoming.map(eventRow)}</ul> : <p className="adm-muted">No upcoming events yet.</p>}
					<details>
						<summary>Past events ({past.length})</summary>
						<ul className="adm-list">{past.map(eventRow)}</ul>
					</details>
				</section>

				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Pages</h2>
						<button
							className="adm-btn adm-btn-quiet"
							onClick={() => {
								setForm(form === "page" ? null : "page");
								setName("");
								setError("");
							}}
						>
							+ New page
						</button>
					</div>
					{form === "page" && (
						<div className="adm-form">
							<label>
								Page name
								<input value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="e.g. Careers" autoFocus />
							</label>
							<span className="adm-muted">Address: /{slugify(name) || "…"}</span>
							<button className="adm-btn" onClick={create}>
								Create and edit
							</button>
							{error && <p className="adm-error">{error}</p>}
						</div>
					)}
					<ul className="adm-list">
						{pages.map(({ d, data }) =>
							row("page", d, labelFor("page", data, d.path), urlFor("page", d.path), undefined, !["home", "events", "privacy"].includes(idOf(d.path))),
						)}
					</ul>
				</section>

				<section className="adm-card">
					<div className="adm-card-head">
						<h2>Site settings</h2>
					</div>
					<ul className="adm-list">{row("site", docs.site, "Menu, sign-up link, emails and footer", "Shared by every page", undefined, false)}</ul>
				</section>
			</main>
		</div>
	);
}

/* ---------------- Editor ---------------- */

function Editor({
	open,
	branch,
	user,
	meta,
	onClose,
	onPublished,
}: {
	open: Open;
	branch: string;
	user: string;
	meta: Metadata;
	onClose: () => void;
	onPublished: (sha: string | null, data: Data) => Promise<boolean>;
}) {
	const config = configFor(open.kind);
	const saved = useRef(stringify(open.data));
	const [dirty, setDirty] = useState(open.isNew);
	const [status, setStatus] = useState<{ tone: "info" | "ok" | "error"; text: ReactNode } | null>(
		open.isNew ? { tone: "info", text: "This is new and not on the website yet. Press Publish when it’s ready." } : null,
	);
	const [publishing, setPublishing] = useState(false);
	const [liveMeta, setLiveMeta] = useState(meta);

	useEffect(() => {
		const warn = (e: BeforeUnloadEvent) => {
			if (dirty) e.preventDefault();
		};
		addEventListener("beforeunload", warn);
		return () => removeEventListener("beforeunload", warn);
	}, [dirty]);

	const close = () => {
		if (dirty && !confirm("You have changes that aren’t published. Leave without publishing?")) return;
		onClose();
	};

	async function publish(data: Data) {
		const props = (data.root as any)?.props ?? {};
		if (open.kind === "event") {
			if (!String(props.title ?? "").trim()) return setStatus({ tone: "error", text: "Give the event a name (Event details, on the right)." });
			if (!props.start) return setStatus({ tone: "error", text: "Set when the event starts (Event details, on the right)." });
			if (props.end && props.end < props.start) return setStatus({ tone: "error", text: "The event ends before it starts." });
		}
		setPublishing(true);
		setStatus({ tone: "info", text: "Publishing…" });
		try {
			const now = await currentSha(branch, open.path);
			if (now && now !== open.sha) {
				const ok = confirm("Someone else published changes to this since you opened it. Publish yours anyway? (Their changes to this page will be replaced.)");
				if (!ok) {
					setStatus({ tone: "error", text: "Not published. Go back to the list and reopen it to see their changes." });
					return;
				}
			}
			const text = stringify(data);
			const uploads = [...pending.entries()].filter(([pub]) => text.includes(pub)).map(([, c]) => c);
			const label = labelFor(open.kind, data, open.path);
			const verb = open.isNew ? "Add" : "Update";
			const sha = await commit(branch, `${verb} ${open.kind === "site" ? "site settings" : `“${label}”`}${user ? ` (by ${user})` : ""}`, [
				{ path: open.path, text },
				...uploads,
			]);
			for (const [pub, c] of [...pending.entries()]) if (uploads.includes(c)) pending.delete(pub);
			saved.current = text;
			setDirty(false);
			await onPublished(await currentSha(branch, open.path).catch(() => null), data);
			void sha;
			setStatus({
				tone: "ok",
				text: (
					<>
						Published. The website updates in about a minute.{" "}
						<a href={urlFor(open.kind, open.path)} target="_blank" rel="noopener">
							View page
						</a>
					</>
				),
			});
		} catch (e) {
			setStatus({ tone: "error", text: `Couldn’t publish: ${e instanceof Error ? e.message : String(e)}` });
		} finally {
			setPublishing(false);
		}
	}

	const overrides = useMemo(
		() => ({
			headerActions: () => <HeaderActions onClose={close} onPublish={publish} publishing={publishing} dirty={dirty} viewUrl={open.isNew ? null : urlFor(open.kind, open.path)} />,
			iframe: SiteFrame,
		}),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[publishing, dirty, open.path],
	);

	return (
		<div className="adm-editor">
			{status && (
				<div className={`adm-status adm-status-${status.tone}`} role="status">
					<span>{status.text}</span>
					<button aria-label="Dismiss" onClick={() => setStatus(null)}>
						×
					</button>
				</div>
			)}
			<Puck
				config={config as any}
				data={open.data}
				metadata={liveMeta}
				headerTitle={labelFor(open.kind, open.data, open.path)}
				headerPath={open.kind === "site" ? undefined : urlFor(open.kind, open.path)}
				iframe={{ enabled: true, waitForStyles: true }}
				ui={open.kind === "site" ? { leftSideBarVisible: false } : undefined}
				overrides={overrides as any}
				onChange={(data) => {
					const changed = stringify(data) !== saved.current;
					if (changed !== dirty) setDirty(changed);
					if (open.kind === "site") setLiveMeta((m) => ({ ...m, site: (data.root as any).props }));
				}}
			/>
		</div>
	);
}

/** Gives the preview the website's own stylesheet and stops links navigating away. */
function SiteFrame({ children, document }: { children: ReactNode; document?: Document }) {
	useEffect(() => {
		if (!document) return;
		if (!document.getElementById("asoc-site-css")) {
			const link = document.createElement("link");
			link.id = "asoc-site-css";
			link.rel = "stylesheet";
			link.href = siteCss;
			document.head.appendChild(link);
		}
		const stop = (e: MouseEvent) => {
			if ((e.target as Element)?.closest?.("a")) e.preventDefault();
		};
		document.addEventListener("click", stop, true);
		return () => document.removeEventListener("click", stop, true);
	}, [document]);
	return <>{children}</>;
}

function HeaderActions({
	onClose,
	onPublish,
	publishing,
	dirty,
	viewUrl,
}: {
	onClose: () => void;
	onPublish: (d: Data) => void;
	publishing: boolean;
	dirty: boolean;
	viewUrl: string | null;
}) {
	const getPuck = useGetPuck();
	return (
		<div className="adm-actions">
			<button className="adm-btn adm-btn-quiet" onClick={onClose}>
				← All pages
			</button>
			{viewUrl && (
				<a className="adm-btn adm-btn-quiet" href={viewUrl} target="_blank" rel="noopener">
					View live
				</a>
			)}
			<button className="adm-btn" disabled={publishing} onClick={() => onPublish(getPuck().appState.data)}>
				{publishing ? "Publishing…" : dirty ? "Publish" : "Published ✓"}
			</button>
		</div>
	);
}
