import { ActionBar, createUsePuck, Puck, useGetPuck, type Data } from "@puckeditor/core";
import "@puckeditor/core/no-external.css";
import {
	Calendar,
	Check,
	ChevronDown,
	CircleAlert,
	ExternalLink,
	FileText,
	ImageUp,
	LoaderCircle,
	LogOut,
	MoreHorizontal,
	Plus,
	Redo2,
	Search,
	Settings,
	Trash2,
	Undo2,
	X,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import siteCss from "../../styles/global.css?url";
import { configFor, type Kind } from "../configs";
import { endKey, fmtDate, nowKey } from "../dates";
import { setUploader, uploadImage } from "../fields";
import type { EventSummary, Metadata, SiteProps } from "../shared";
import { commit, currentSha, loadAll, whoAmI, type Change, type Doc } from "./github";
import { prepareImage } from "./images";
import "./admin.css";

/* ---------------- Documents ---------------- */

type Docs = { pages: Doc[]; events: Doc[]; site: Doc };
type Open = { kind: Kind; path: string; sha: string | null; data: Data; isNew: boolean };

const parse = (d: Doc) => JSON.parse(d.text) as Data;
const idOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");
const kindOf = (path: string): Kind => (path.endsWith("site.json") ? "site" : path.includes("/events/") ? "event" : "page");
const urlFor = (kind: Kind, path: string) => (kind === "site" ? "/" : kind === "event" ? `/events/${idOf(path)}` : idOf(path) === "home" ? "/" : `/${idOf(path)}`);
const pathForUrl = (url: string) => {
	const u = url.replace(/\.html$/, "").replace(/\/$/, "") || "/";
	if (u === "/") return "content/pages/home.json";
	const ev = u.match(/^\/events\/([\w-]+)$/);
	if (ev) return `content/events/${ev[1]}.json`;
	return `content/pages/${u.slice(1)}.json`;
};
const titleOf = (kind: Kind, data: Data, path = "") => {
	if (kind === "site") return "Site settings";
	const t = String((data.root as any)?.props?.title || "").replace(/_/g, "");
	if (t) return t;
	const id = idOf(path);
	return id === "home" ? "Home" : id ? id[0].toUpperCase() + id.slice(1).replace(/-/g, " ") : "Untitled";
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
const RESERVED = new Set(["admin", "events", "home", "api", "sitemap", "404", "images", "fonts"]);
const PROTECTED = new Set(["home", "events", "privacy"]);
const stringify = (data: Data) => JSON.stringify({ root: data.root, content: data.content ?? [], zones: data.zones ?? {} }, null, 2) + "\n";

/** Images uploaded in this session, published together with the page that uses them. */
const pending = new Map<string, Change>();

/* ---------------- App ---------------- */

export default function Admin({ branch }: { branch: string }) {
	const [docs, setDocs] = useState<Docs | null>(null);
	const [error, setError] = useState("");
	const [user, setUser] = useState("");
	const [open, setOpen] = useState<Open | null>(null);

	const reload = useCallback(async () => {
		const r = await loadAll(branch);
		if (!r.site) throw new Error("Couldn't find content/site.json");
		const d = { pages: r.pages, events: r.events, site: r.site };
		setDocs(d);
		return d;
	}, [branch]);

	useEffect(() => {
		whoAmI().then(setUser);
		setUploader(async (file) => {
			const img = await prepareImage(file);
			const name = `${slugify(file.name.replace(/\.[^.]+$/, "")) || "image"}-${Math.random().toString(36).slice(2, 7)}.${img.ext}`;
			const publicPath = `/images/uploads/${new Date().getFullYear()}/${name}`;
			pending.set(publicPath, { path: `public${publicPath}`, base64: img.base64 });
			(window.__asocUploads ??= {})[publicPath] = img.previewUrl;
			return publicPath;
		});
		reload()
			.then((d) => {
				// Open what the address asks for: #doc=… after a reload, ?page=/about from the site's footer, else the home page.
				const hash = decodeURIComponent(location.hash.match(/^#doc=(.+)$/)?.[1] ?? "");
				const page = new URLSearchParams(location.search).get("page");
				const want = hash || (page ? pathForUrl(page) : "content/pages/home.json");
				const all = [d.site, ...d.pages, ...d.events];
				const doc = all.find((x) => x.path === want) ?? all.find((x) => x.path === "content/pages/home.json") ?? d.pages[0];
				setOpen({ kind: kindOf(doc.path), path: doc.path, sha: doc.sha, data: parse(doc), isNew: false });
			})
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [reload]);

	useEffect(() => {
		if (open) history.replaceState(null, "", `/admin#doc=${encodeURIComponent(open.path)}`);
	}, [open?.path]);

	if (error)
		return (
			<div className="adm-splash">
				<img src="/images/site/logo-white.png" alt="" className="adm-logo-lg" />
				<p>Couldn’t load the website.</p>
				<p className="adm-dim">{error}</p>
				<button className="adm-btn adm-btn-light" onClick={() => location.reload()}>
					Try again
				</button>
			</div>
		);
	if (!docs || !open)
		return (
			<div className="adm-splash">
				<img src="/images/site/logo-white.png" alt="" className="adm-logo-lg" />
				<LoaderCircle className="adm-spin" size={22} />
			</div>
		);

	return <Editor key={open.path} open={open} docs={docs} branch={branch} user={user} onOpen={setOpen} reload={reload} />;
}

/* ---------------- Editor ---------------- */

type Status = { tone: "busy" | "ok" | "error"; text: ReactNode } | null;

type Ctx = {
	open: Open;
	docs: Docs;
	branch: string;
	user: string;
	dirty: boolean;
	publishing: boolean;
	publish: () => void;
	switchTo: (o: Open) => void;
	remove: () => void;
};
const EditorCtx = createContext<Ctx>(null as any);
const usePuckSel = createUsePuck();

function Editor({ open, docs, branch, user, onOpen, reload }: { open: Open; docs: Docs; branch: string; user: string; onOpen: (o: Open) => void; reload: () => Promise<Docs> }) {
	const config = configFor(open.kind);
	const saved = useRef(open.isNew ? "" : stringify(open.data));
	const latest = useRef<Data>(open.data);
	const [dirty, setDirty] = useState(open.isNew);
	const [publishing, setPublishing] = useState(false);
	const [status, setStatus] = useState<Status>(null);
	const [siteLive, setSiteLive] = useState<SiteProps | null>(null);

	const savedSite = useMemo(() => parse(docs.site).root.props as unknown as SiteProps, [docs.site]);
	const site = siteLive ?? savedSite;
	const events: EventSummary[] = useMemo(
		() =>
			docs.events
				.map((d) => ({ id: idOf(d.path), p: (parse(d).root as any).props }))
				.filter(({ p }) => p.draft !== "yes" && p.start)
				.map(({ id, p }) => ({ id, title: p.title, start: p.start, end: p.end || undefined, image: p.image || undefined })),
		[docs],
	);
	// Puck re-renders every block when metadata changes identity, which drops the text cursor: keep it stable.
	const meta: Metadata = useMemo(() => ({ site, events, path: urlFor(open.kind, open.path), editing: true }), [site, events, open.kind, open.path]);

	useEffect(() => {
		if (status?.tone !== "ok") return;
		const t = setTimeout(() => setStatus(null), 4000);
		return () => clearTimeout(t);
	}, [status]);

	useEffect(() => {
		const warn = (e: BeforeUnloadEvent) => {
			if (dirty) e.preventDefault();
		};
		addEventListener("beforeunload", warn);
		return () => removeEventListener("beforeunload", warn);
	}, [dirty]);

	const switchTo = (o: Open) => {
		if (dirty && !confirm("You have unpublished changes on this page. Leave without publishing?")) return;
		onOpen(o);
	};

	async function publish() {
		const data = latest.current;
		const props = (data.root as any)?.props ?? {};
		if (open.kind === "event") {
			if (!String(props.title ?? "").trim()) return setStatus({ tone: "error", text: "Give the event a name first." });
			if (!props.start) return setStatus({ tone: "error", text: "Set when the event starts." });
			if (props.end && props.end < props.start) return setStatus({ tone: "error", text: "The event ends before it starts." });
		}
		setPublishing(true);
		setStatus({ tone: "busy", text: "Publishing…" });
		try {
			const now = await currentSha(branch, open.path);
			if (now && open.sha && now !== open.sha && !confirm("Someone else published this page since you opened it. Replace their version with yours?")) {
				setStatus(null);
				return;
			}
			const text = stringify(data);
			const uploads = [...pending.entries()].filter(([pub]) => text.includes(pub));
			const label = titleOf(open.kind, data, open.path);
			await commit(branch, `${open.isNew ? "Add" : "Update"} ${open.kind === "site" ? "site settings" : `“${label}”`}${user ? ` (by ${user})` : ""}`, [
				{ path: open.path, text },
				...uploads.map(([, c]) => c),
			]);
			uploads.forEach(([pub]) => pending.delete(pub));
			saved.current = text;
			setDirty(false);
			open.sha = await currentSha(branch, open.path).catch(() => null);
			open.isNew = false;
			reload().catch(() => {});
			setStatus({ tone: "ok", text: "Published. Live in about a minute." });
		} catch (e) {
			setStatus({ tone: "error", text: e instanceof Error ? e.message : String(e) });
		} finally {
			setPublishing(false);
		}
	}

	async function remove() {
		const what = open.kind === "event" ? "event" : "page";
		const label = titleOf(open.kind, latest.current, open.path);
		if (!confirm(`Delete the ${what} “${label}” from the website?`)) return;
		setStatus({ tone: "busy", text: "Deleting…" });
		try {
			if (!open.isNew) await commit(branch, `Delete ${what} “${label}”${user ? ` (by ${user})` : ""}`, [{ path: open.path, delete: true }]);
			const d = await reload();
			const home = d.pages.find((p) => p.path === "content/pages/home.json") ?? d.pages[0];
			setDirty(false);
			onOpen({ kind: "page", path: home.path, sha: home.sha, data: parse(home), isNew: false });
		} catch (e) {
			setStatus({ tone: "error", text: e instanceof Error ? e.message : String(e) });
		}
	}

	// Every prop given to <Puck> must keep its identity between renders, or Puck re-mounts the
	// page preview and the text cursor is lost mid-typing.
	const onChange = useCallback(
		(data: Data) => {
			latest.current = data;
			setDirty(stringify(data) !== saved.current);
			if (open.kind === "site") setSiteLive((data.root as any).props);
		},
		[open.kind],
	);

	const ctx: Ctx = { open, docs, branch, user, dirty, publishing, publish, switchTo, remove };

	return (
		<EditorCtx.Provider value={ctx}>
			<div className="adm-editor">
				<Puck
					config={config as any}
					data={open.data}
					metadata={meta}
					iframe={IFRAME}
					ui={open.kind === "site" ? NO_LEFT_PANEL : undefined}
					overrides={overrides as any}
					onChange={onChange}
				/>
				{status && (
					<div className={`adm-toast adm-toast-${status.tone}`} role="status">
						{status.tone === "busy" ? <LoaderCircle className="adm-spin" size={18} /> : status.tone === "ok" ? <Check size={18} /> : <CircleAlert size={18} />}
						<span>{status.text}</span>
						{status.tone !== "busy" && (
							<button aria-label="Dismiss" onClick={() => setStatus(null)}>
								<X size={16} />
							</button>
						)}
					</div>
				)}
			</div>
		</EditorCtx.Provider>
	);
}

/** A panel pinned under a button, rendered at the top level so the editor layout can't clip it. */
function Popover({ anchor, align = "left", onClose, className, children }: { anchor: RefObject<HTMLElement | null>; align?: "left" | "right"; onClose: () => void; className: string; children: ReactNode }) {
	const panel = useRef<HTMLDivElement>(null);
	const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
	useLayoutEffect(() => {
		const r = anchor.current?.getBoundingClientRect();
		if (r) setPos(align === "left" ? { top: r.bottom + 6, left: r.left } : { top: r.bottom + 6, right: window.innerWidth - r.right });
	}, [anchor, align]);
	useEffect(() => {
		const close = (e: MouseEvent) => {
			const t = e.target as Node;
			if (!panel.current?.contains(t) && !anchor.current?.contains(t)) onClose();
		};
		const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		document.addEventListener("mousedown", close);
		document.addEventListener("keydown", esc);
		return () => {
			document.removeEventListener("mousedown", close);
			document.removeEventListener("keydown", esc);
		};
	}, [anchor, onClose]);
	if (!pos) return null;
	return createPortal(
		<div ref={panel} className={className} style={{ position: "fixed", ...pos }}>
			{children}
		</div>,
		document.body,
	);
}

/* ---------------- Header ---------------- */

function Header() {
	const { open, branch, dirty, publishing, publish, remove } = useContext(EditorCtx);
	const hasPast = usePuckSel((s) => s.history.hasPast);
	const hasFuture = usePuckSel((s) => s.history.hasFuture);
	const back = usePuckSel((s) => s.history.back);
	const forward = usePuckSel((s) => s.history.forward);
	const [menu, setMenu] = useState(false);
	const moreBtn = useRef<HTMLButtonElement>(null);
	const canDelete = open.kind === "event" || (open.kind === "page" && !PROTECTED.has(idOf(open.path)));

	return (
		<header className="adm-bar">
			<a className="adm-brand" href="/" title="View the website">
				<img src="/images/site/logo-white.png" alt="ASOC" />
			</a>
			<Switcher />
			{branch !== "main" && <span className="adm-tag">Test copy</span>}
			<span className="adm-grow" />
			<div className="adm-icons">
				<button className="adm-icon" title="Undo" disabled={!hasPast} onClick={back}>
					<Undo2 size={18} />
				</button>
				<button className="adm-icon" title="Redo" disabled={!hasFuture} onClick={forward}>
					<Redo2 size={18} />
				</button>
				{!open.isNew && (
					<a className="adm-icon" title="Open the live page" href={urlFor(open.kind, open.path)} target="_blank" rel="noopener">
						<ExternalLink size={18} />
					</a>
				)}
				<div className="adm-menu-wrap">
					<button ref={moreBtn} className="adm-icon" title="More" onClick={() => setMenu((m) => !m)}>
						<MoreHorizontal size={18} />
					</button>
					{menu && (
						<Popover anchor={moreBtn} align="right" className="adm-menu" onClose={() => setMenu(false)}>
							{canDelete && (
								<button
									className="adm-menu-item danger"
									onClick={() => {
										setMenu(false);
										remove();
									}}
								>
									<Trash2 size={16} /> Delete this {open.kind === "event" ? "event" : "page"}
								</button>
							)}
							<a className="adm-menu-item" href="/cdn-cgi/access/logout">
								<LogOut size={16} /> Sign out
							</a>
						</Popover>
					)}
				</div>
			</div>
			<button className={`adm-publish${dirty ? " is-dirty" : ""}`} disabled={publishing || !dirty} onClick={publish}>
				{publishing ? <LoaderCircle className="adm-spin" size={16} /> : dirty ? <span className="adm-dot" /> : <Check size={16} />}
				{publishing ? "Publishing" : dirty ? "Publish" : "Published"}
			</button>
		</header>
	);
}

/* ---------------- Page switcher ---------------- */

function Switcher() {
	const { open, docs, switchTo } = useContext(EditorCtx);
	const [show, setShow] = useState(false);
	const [q, setQ] = useState("");
	const [creating, setCreating] = useState<"page" | "event" | null>(null);
	const btn = useRef<HTMLButtonElement>(null);
	const close = useCallback(() => setShow(false), []);

	const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
	const go = (d: Doc) => {
		setShow(false);
		setQ("");
		switchTo({ kind: kindOf(d.path), path: d.path, sha: d.sha, data: parse(d), isNew: false });
	};

	const pages = docs.pages
		.map((d) => ({ d, t: titleOf("page", parse(d), d.path) }))
		.sort((a, b) => (idOf(a.d.path) === "home" ? -1 : idOf(b.d.path) === "home" ? 1 : a.t.localeCompare(b.t)))
		.filter((x) => match(x.t));
	const now = nowKey();
	const events = docs.events
		.map((d) => ({ d, p: (parse(d).root as any).props }))
		.sort((a, b) => String(b.p.start).localeCompare(String(a.p.start)))
		.filter((x) => match(String(x.p.title ?? "")));
	const upcoming = events.filter((e) => !e.p.start || endKey(e.p.start, e.p.end) >= now).reverse();
	const past = events.filter((e) => e.p.start && endKey(e.p.start, e.p.end) < now);
	const current = titleOf(open.kind, open.data, open.path);
	const Icon = open.kind === "event" ? Calendar : open.kind === "site" ? Settings : FileText;

	const row = (d: Doc, icon: ReactNode, title: string, sub?: string, tag?: string) => (
		<button key={d.path} className={`adm-sw-row${d.path === open.path ? " on" : ""}`} onClick={() => go(d)}>
			{icon}
			<span className="adm-sw-t">{title}</span>
			{tag && <span className="adm-sw-tag">{tag}</span>}
			{sub && <span className="adm-sw-sub">{sub}</span>}
		</button>
	);

	return (
		<div className="adm-sw">
			<button ref={btn} className="adm-sw-btn" onClick={() => setShow((s) => !s)} aria-expanded={show}>
				<Icon size={16} />
				<span>{current}</span>
				<ChevronDown size={16} />
			</button>
			{show && (
				<Popover anchor={btn} className="adm-sw-panel" onClose={close}>
					<label className="adm-sw-search">
						<Search size={16} />
						<input autoFocus placeholder="Find a page or event" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
					</label>
					<div className="adm-sw-list">
						<div className="adm-sw-h">Pages</div>
						{pages.map(({ d, t }) => row(d, <FileText size={16} />, t, urlFor("page", d.path)))}
						<div className="adm-sw-h">Events</div>
						{upcoming.map(({ d, p }) => row(d, <Calendar size={16} />, p.title || idOf(d.path), p.start ? fmtDate(p.start) : "", p.draft === "yes" ? "Hidden" : "Upcoming"))}
						{past.map(({ d, p }) => row(d, <Calendar size={16} />, p.title || idOf(d.path), fmtDate(p.start), p.draft === "yes" ? "Hidden" : undefined))}
						{match("site settings menu footer") && (
							<>
								<div className="adm-sw-h">Whole site</div>
								{row(docs.site, <Settings size={16} />, "Site settings", "Menu, sign-up link, footer")}
							</>
						)}
					</div>
					<div className="adm-sw-foot">
						<button
							className="adm-btn"
							onClick={() => {
								setShow(false);
								setCreating("event");
							}}
						>
							<Plus size={16} /> New event
						</button>
						<button
							className="adm-btn adm-btn-quiet"
							onClick={() => {
								setShow(false);
								setCreating("page");
							}}
						>
							<Plus size={16} /> New page
						</button>
					</div>
				</Popover>
			)}
			{creating && createPortal(<NewDialog kind={creating} onClose={() => setCreating(null)} />, document.body)}
		</div>
	);
}

function NewDialog({ kind, onClose }: { kind: "page" | "event"; onClose: () => void }) {
	const { docs, switchTo } = useContext(EditorCtx);
	const [name, setName] = useState("");
	const [date, setDate] = useState("");
	const [error, setError] = useState("");

	function create(e: React.FormEvent) {
		e.preventDefault();
		const title = name.trim();
		if (!title) return setError("Give it a name.");
		if (kind === "event") {
			if (!date) return setError("Pick a date and start time.");
			const base = `${date.slice(0, 4)}-${slugify(title)}`;
			let id = base;
			for (let i = 2; docs.events.some((d) => idOf(d.path) === id); i++) id = `${base}-${i}`;
			const end = date.slice(0, 11) + String(Math.min(23, Number(date.slice(11, 13)) + 2)).padStart(2, "0") + date.slice(13, 16);
			switchTo({
				kind: "event",
				path: `content/events/${id}.json`,
				sha: null,
				isNew: true,
				data: {
					root: { props: { title, start: date, end, location: "", image: "", ticketUrl: "", instagramUrl: "", gallery: [], draft: "no" } },
					content: [{ type: "Text", props: { id: "Text-1", body: "<p>What's on, who it's for, and what to bring.</p>", size: "normal", align: "inherit", tone: "auto", width: "full" } }],
				} as Data,
			});
		} else {
			const id = slugify(title);
			if (!id || RESERVED.has(id)) return setError("That name is taken. Try another.");
			if (docs.pages.some((p) => idOf(p.path) === id)) return setError("A page with that name already exists.");
			const base = { overlay: "light", columns: "1", split: "equal", valign: "center", mobileOrder: "normal", width: "normal", col2: [], col3: [] };
			switchTo({
				kind: "page",
				path: `content/pages/${id}.json`,
				sha: null,
				isNew: true,
				data: {
					root: { props: { title, description: "" } },
					content: [
						{
							type: "Section",
							props: {
								...base,
								id: "Section-1",
								background: "photo",
								image: "/images/site/page-header-crowd.jpg",
								align: "center",
								spaceTop: "small",
								spaceBottom: "small",
								height: "short",
								col1: [{ type: "Heading", props: { id: "Heading-1", text: `<p>${title}.</p>`, size: "title", level: "h1", align: "inherit", tone: "auto" } }],
							},
						},
						{
							type: "Section",
							props: {
								...base,
								id: "Section-2",
								background: "navy",
								image: "",
								align: "left",
								spaceTop: "normal",
								spaceBottom: "normal",
								height: "auto",
								col1: [{ type: "Text", props: { id: "Text-1", body: "<p>Start writing here.</p>", size: "normal", align: "inherit", tone: "auto", width: "full" } }],
							},
						},
					],
				} as Data,
			});
		}
		onClose();
	}

	return (
		<div className="adm-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
			<form className="adm-modal" onSubmit={create}>
				<div className="adm-modal-h">
					{kind === "event" ? <Calendar size={18} /> : <FileText size={18} />}
					<strong>{kind === "event" ? "New event" : "New page"}</strong>
					<button type="button" className="adm-icon" onClick={onClose} aria-label="Close">
						<X size={18} />
					</button>
				</div>
				<label>
					Name
					<input autoFocus value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder={kind === "event" ? "Industry Night" : "Careers"} />
				</label>
				{kind === "event" ? (
					<label>
						Starts
						<input type="datetime-local" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
					</label>
				) : (
					<span className="adm-dim">anuasoc.com/{slugify(name) || "…"}</span>
				)}
				{error && <span className="adm-err">{error}</span>}
				<button className="adm-btn" type="submit">
					Create
				</button>
			</form>
		</div>
	);
}

/* ---------------- Canvas ---------------- */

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
			if ((e.target as Element)?.closest?.("a, button[type=submit]")) e.preventDefault();
		};
		document.addEventListener("click", stop, true);
		return () => document.removeEventListener("click", stop, true);
	}, [document]);
	return <>{children}</>;
}

/** Which prop holds an image the selected block can swap with one click. */
function imageKey(item: any): string | null {
	if (!item) return null;
	const p = item.props ?? {};
	if (String(item.type).startsWith("Section")) return String(p.background).startsWith("photo") ? "image" : null;
	if ("image" in p) return "image";
	if ("photo" in p) return "photo";
	return null;
}

function ReplaceImage({ item, propKey }: { item: any; propKey: string }) {
	const getPuck = useGetPuck();
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	async function pick(file?: File | null) {
		if (!file) return;
		setBusy(true);
		try {
			const path = await uploadImage(file);
			const { dispatch, getItemById, getSelectorForId } = getPuck();
			const current = getItemById(item.props.id);
			const sel = getSelectorForId(item.props.id);
			if (current && sel) dispatch({ type: "replace", destinationIndex: sel.index, destinationZone: sel.zone, data: { ...current, props: { ...current.props, [propKey]: path } } } as any);
		} catch (e) {
			alert(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	}
	return (
		<>
			<ActionBar.Action label={busy ? "Uploading…" : "Replace image"} onClick={() => input.current?.click()} disabled={busy}>
				{busy ? <LoaderCircle className="adm-spin" size={16} /> : <ImageUp size={16} />}
			</ActionBar.Action>
			<input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget.files?.[0])} />
		</>
	);
}

function BlockActions({ label, children, parentAction, dragHandle }: { label?: string; children: ReactNode; parentAction: ReactNode; dragHandle?: ReactNode }) {
	const selected = usePuckSel((s) => s.selectedItem);
	const key = imageKey(selected);
	return (
		<ActionBar>
			<ActionBar.Group>
				{parentAction}
				{label && <ActionBar.Label label={label} />}
			</ActionBar.Group>
			<ActionBar.Group>
				{key && selected && <ReplaceImage item={selected} propKey={key} />}
				{children}
			</ActionBar.Group>
			{dragHandle && <ActionBar.Group>{dragHandle}</ActionBar.Group>}
		</ActionBar>
	);
}

const IFRAME = { enabled: true, waitForStyles: true };
const NO_LEFT_PANEL = { leftSideBarVisible: false };

const overrides = {
	header: Header,
	iframe: SiteFrame,
	actionBar: BlockActions,
};
