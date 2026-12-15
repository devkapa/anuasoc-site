import {
	Calendar,
	Check,
	ChevronDown,
	CircleAlert,
	ExternalLink,
	FileCog,
	FileText,
	LoaderCircle,
	LogOut,
	Monitor,
	MoreHorizontal,
	Plus,
	Redo2,
	Search,
	Settings,
	Smartphone,
	Trash2,
	Undo2,
	X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { EventSummary, Metadata, SiteProps } from "../site/chrome";
import { endKey, fmtDate, nowKey } from "../site/dates";
import { findBlock } from "./ops";
import type { EventDoc, PageDoc, Section } from "../site/model";
import { EventCanvas, Frame, PageCanvas, SiteCanvas, type CanvasApi, type Panel, type Sel } from "./canvas";
import { commit, currentSha, loadAll, whoAmI, type Change, type Doc } from "./github";
import { prepareImage } from "./images";
import { BlockPanel, EventPanel, PagePanel, PanelShell, SectionPanel, SitePanel } from "./panel";
import "./editor.css";

declare global {
	interface Window {
		__asocUploads?: Record<string, string>;
	}
}

/* ---------------- Documents ---------------- */

type Kind = "page" | "event" | "site";
type Docs = { pages: Doc[]; events: Doc[]; site: Doc };
type Open = { kind: Kind; path: string; sha: string | null; doc: any; isNew: boolean };

const parse = (d: Doc) => JSON.parse(d.text);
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
const titleOf = (kind: Kind, doc: any, path = "") => {
	if (kind === "site") return "Site settings";
	const t = kind === "event" ? doc?.details?.title : doc?.title;
	if (t) return String(t);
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
const stringify = (doc: unknown) => JSON.stringify(doc, null, 2) + "\n";

/** Images uploaded in this session, published together with the page that uses them. */
const pending = new Map<string, Change>();
async function upload(file: File): Promise<string> {
	const img = await prepareImage(file);
	const name = `${slugify(file.name.replace(/\.[^.]+$/, "")) || "image"}-${Math.random().toString(36).slice(2, 7)}.${img.ext}`;
	const publicPath = `/images/uploads/${new Date().getFullYear()}/${name}`;
	pending.set(publicPath, { path: `public${publicPath}`, base64: img.base64 });
	(window.__asocUploads ??= {})[publicPath] = img.previewUrl;
	return publicPath;
}

/* ---------------- App ---------------- */

export default function App({ branch }: { branch: string }) {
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
		reload()
			.then((d) => {
				const hash = decodeURIComponent(location.hash.match(/^#doc=(.+)$/)?.[1] ?? "");
				const page = new URLSearchParams(location.search).get("page");
				const want = hash || (page ? pathForUrl(page) : "content/pages/home.json");
				const all = [d.site, ...d.pages, ...d.events];
				const doc = all.find((x) => x.path === want) ?? all.find((x) => x.path === "content/pages/home.json") ?? d.pages[0];
				setOpen({ kind: kindOf(doc.path), path: doc.path, sha: doc.sha, doc: parse(doc), isNew: false });
			})
			.catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, [reload]);

	useEffect(() => {
		if (open) history.replaceState(null, "", `/admin#doc=${encodeURIComponent(open.path)}`);
	}, [open?.path]);

	if (error)
		return (
			<div className="ed-splash">
				<img src="/images/site/logo-white.png" alt="" />
				<p>Couldn’t load the website.</p>
				<p className="ed-dim">{error}</p>
				<button className="ed-btn light" onClick={() => location.reload()}>
					Try again
				</button>
			</div>
		);
	if (!docs || !open)
		return (
			<div className="ed-splash">
				<img src="/images/site/logo-white.png" alt="" />
				<LoaderCircle className="ed-spin" size={22} />
			</div>
		);
	return <Editor key={open.path} open={open} docs={docs} branch={branch} user={user} onOpen={setOpen} reload={reload} />;
}

/* ---------------- Editor ---------------- */

type Status = { tone: "busy" | "ok" | "error"; text: ReactNode } | null;

function Editor({ open, docs, branch, user, onOpen, reload }: { open: Open; docs: Docs; branch: string; user: string; onOpen: (o: Open) => void; reload: () => Promise<Docs> }) {
	const [doc, setDoc] = useState<any>(open.doc);
	const docRef = useRef(doc);
	const [past, setPast] = useState<any[]>([]);
	const [future, setFuture] = useState<any[]>([]);
	const [saved, setSaved] = useState(open.isNew ? "" : stringify(open.doc));
	const dirty = stringify(doc) !== saved;
	const [sel, setSel] = useState<Sel>(null);
	const [editing, setEditing] = useState<string | null>(null);
	const [panel, setPanel] = useState<Panel>(open.kind === "event" ? { kind: "event" } : open.kind === "site" ? { kind: "site" } : null);
	const [device, setDevice] = useState<"desktop" | "phone">("desktop");
	const [status, setStatus] = useState<Status>(null);
	const [publishing, setPublishing] = useState(false);
	const frameDoc = useRef<Document | null>(null);
	const picker = useRef<HTMLInputElement>(null);
	const onPicked = useRef<((p: string) => void) | null>(null);

	/* history */
	// docRef is updated straight away (not on the next render), so a fast drag that ends
	// before React re-renders is still recorded as an undo step.
	const live = useCallback((fn: (d: any) => any) => {
		const next = fn(docRef.current);
		docRef.current = next;
		setDoc(next);
	}, []);
	const change = useCallback((fn: (d: any) => any) => {
		const before = docRef.current;
		const after = fn(before);
		if (after === before) return;
		docRef.current = after;
		setPast((p) => [...p.slice(-80), before]);
		setFuture([]);
		setDoc(after);
	}, []);
	const begin = useCallback(() => {
		const before = docRef.current;
		return () => {
			if (stringify(docRef.current) === stringify(before)) return;
			setPast((p) => [...p.slice(-80), before]);
			setFuture([]);
		};
	}, []);
	const undo = useCallback(() => {
		setEditing(null);
		setPast((p) => {
			if (!p.length) return p;
			const prev = p[p.length - 1];
			const cur = docRef.current;
			setFuture((f) => [cur, ...f]);
			docRef.current = prev;
			setDoc(prev);
			return p.slice(0, -1);
		});
	}, []);
	const redo = useCallback(() => {
		setEditing(null);
		setFuture((f) => {
			if (!f.length) return f;
			const next = f[0];
			const cur = docRef.current;
			setPast((p) => [...p, cur]);
			docRef.current = next;
			setDoc(next);
			return f.slice(1);
		});
	}, []);

	/* site + events metadata for the preview */
	const site: SiteProps = open.kind === "site" ? doc.site : parse(docs.site).site;
	const events: EventSummary[] = useMemo(
		() =>
			docs.events
				.map((d) => ({ id: idOf(d.path), x: parse(d).details }))
				.filter(({ x }) => x && x.draft !== "yes" && x.start)
				.map(({ id, x }) => ({ id, title: x.title, start: x.start, end: x.end || undefined, image: x.image || undefined })),
		[docs],
	);
	const meta: Metadata = useMemo(() => ({ site, events, path: urlFor(open.kind, open.path), editing: true }), [site, events, open.kind, open.path]);

	const pickImage = useCallback((cb: (p: string) => void) => {
		onPicked.current = cb;
		picker.current?.click();
	}, []);

	const api: CanvasApi = {
		device,
		sel,
		setSel: (s) => {
			setSel(s);
			if (s?.bid && panel?.kind === "block" && panel.bid !== s.bid) setPanel({ kind: "block", bid: s.bid });
			if (s && !s.bid && panel?.kind === "section" && panel.sid !== s.sid) setPanel({ kind: "section", sid: s.sid });
		},
		editing,
		setEditing,
		live,
		change,
		begin,
		openPanel: setPanel,
		pickImage,
	};

	/* keyboard */
	useEffect(() => {
		const docs = [document, frameDoc.current].filter(Boolean) as Document[];
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement;
			const typing = t.closest?.("input, textarea, [contenteditable=true]");
			const mod = e.metaKey || e.ctrlKey;
			if (mod && e.key.toLowerCase() === "z" && !typing) {
				e.preventDefault();
				e.shiftKey ? redo() : undo();
				return;
			}
			if (mod && e.key.toLowerCase() === "s") {
				e.preventDefault();
				if (dirty && !publishing) publish();
				return;
			}
			if (typing) {
				if (e.key === "Escape") {
					setEditing(null);
					(t as HTMLElement).blur?.();
				}
				return;
			}
			if (e.key === "Escape") {
				setSel(null);
				setPanel((p) => (p?.kind === "block" || p?.kind === "section" ? null : p));
			}
			if (open.kind !== "page" || !sel?.bid) return;
			const bid = sel.bid;
			if (e.key === "Delete" || e.key === "Backspace") {
				e.preventDefault();
				change((d: PageDoc) => ({ ...d, sections: d.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== bid) })) }));
				setSel(null);
			}
			const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
			if (arrows[e.key] && device === "desktop") {
				e.preventDefault();
				const [dx, dy] = arrows[e.key];
				change((d: PageDoc) => {
					const f = findBlock(d, bid);
					if (!f) return d;
					const x = Math.max(0, Math.min(24 - f.b.w, f.b.x + dx));
					const y = Math.max(0, f.b.y + dy);
					return { ...d, sections: d.sections.map((s) => (s.id === f.s.id ? { ...s, blocks: s.blocks.map((b) => (b.id === bid ? { ...b, x, y } : b)) } : s)) };
				});
			}
		};
		docs.forEach((d) => d.addEventListener("keydown", onKey));
		return () => docs.forEach((d) => d.removeEventListener("keydown", onKey));
	});

	useEffect(() => {
		const warn = (e: BeforeUnloadEvent) => {
			if (dirty) e.preventDefault();
		};
		addEventListener("beforeunload", warn);
		return () => removeEventListener("beforeunload", warn);
	}, [dirty]);

	useEffect(() => {
		if (status?.tone !== "ok") return;
		const t = setTimeout(() => setStatus(null), 4000);
		return () => clearTimeout(t);
	}, [status]);

	const switchTo = (o: Open) => {
		if (dirty && !confirm("You have unpublished changes on this page. Leave without publishing?")) return;
		onOpen(o);
	};

	async function publish() {
		setEditing(null);
		await new Promise((r) => setTimeout(r, 0));
		const d = docRef.current;
		if (open.kind === "event") {
			const x = d.details;
			if (!String(x.title ?? "").trim()) return setStatus({ tone: "error", text: "Give the event a name first." });
			if (!x.start) return setStatus({ tone: "error", text: "Set when the event starts." });
			if (x.end && x.end < x.start) return setStatus({ tone: "error", text: "The event ends before it starts." });
		}
		setPublishing(true);
		setStatus({ tone: "busy", text: "Publishing…" });
		try {
			const now = await currentSha(branch, open.path);
			if (now && open.sha && now !== open.sha && !confirm("Someone else published this page since you opened it. Replace their version with yours?")) {
				setStatus(null);
				return;
			}
			const text = stringify(d);
			const uploads = [...pending.entries()].filter(([pub]) => text.includes(pub));
			const label = titleOf(open.kind, d, open.path);
			await commit(branch, `${open.isNew ? "Add" : "Update"} ${open.kind === "site" ? "site settings" : `“${label}”`}${user ? ` (by ${user})` : ""}`, [
				{ path: open.path, text },
				...uploads.map(([, c]) => c),
			]);
			uploads.forEach(([pub]) => pending.delete(pub));
			setSaved(text);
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
		const label = titleOf(open.kind, docRef.current, open.path);
		if (!confirm(`Delete the ${what} “${label}” from the website?`)) return;
		setStatus({ tone: "busy", text: "Deleting…" });
		try {
			if (!open.isNew) await commit(branch, `Delete ${what} “${label}”${user ? ` (by ${user})` : ""}`, [{ path: open.path, delete: true }]);
			const d = await reload();
			const home = d.pages.find((p) => p.path === "content/pages/home.json") ?? d.pages[0];
			setSaved(stringify(docRef.current));
			onOpen({ kind: "page", path: home.path, sha: home.sha, doc: parse(home), isNew: false });
		} catch (e) {
			setStatus({ tone: "error", text: e instanceof Error ? e.message : String(e) });
		}
	}

	/* panel */
	let panelEl: ReactNode = null;
	if (panel) {
		const close = () => setPanel(open.kind === "event" ? null : null);
		if (panel.kind === "block" && open.kind === "page") {
			const f = findBlock(doc, panel.bid);
			const names: Record<string, string> = { text: "Text", image: "Image", button: "Button", accordion: "Expandable list", committee: "Committee", cards: "Link cards", events: "Events list", form: "Contact form" };
			panelEl = f ? (
				<PanelShell title={names[f.b.type]} onClose={close}>
					<BlockPanel doc={doc} bid={panel.bid} change={change} upload={upload} />
				</PanelShell>
			) : null;
		} else if (panel.kind === "section" && open.kind === "page") {
			const s = (doc as PageDoc).sections.find((x: Section) => x.id === panel.sid);
			panelEl = s ? (
				<PanelShell title="Section" onClose={close}>
					<SectionPanel s={s} change={change} upload={upload} />
				</PanelShell>
			) : null;
		} else if (panel.kind === "page" && open.kind === "page") {
			panelEl = (
				<PanelShell title="Page settings" onClose={close}>
					<PagePanel doc={doc} change={change} />
				</PanelShell>
			);
		} else if (panel.kind === "event" && open.kind === "event") {
			panelEl = (
				<PanelShell title="Event details" onClose={close}>
					<EventPanel doc={doc} change={change} upload={upload} />
				</PanelShell>
			);
		} else if (panel.kind === "site" && open.kind === "site") {
			panelEl = (
				<PanelShell title="Site settings" onClose={close}>
					<SitePanel site={doc.site} change={change} />
				</PanelShell>
			);
		}
	}

	const canDelete = open.kind === "event" || (open.kind === "page" && !PROTECTED.has(idOf(open.path)));

	return (
		<div className="ed ed-ui">
			<header className="ed-bar">
				<a className="ed-brand" href="/" title="View the website">
					<img src="/images/site/logo-white.png" alt="ASOC" />
				</a>
				<Switcher open={open} docs={docs} switchTo={switchTo} />
				{branch !== "main" && <span className="ed-tag">Test copy</span>}
				<span className="ed-grow" />
				{open.kind === "page" && (
					<div className="ed-seg-dark" role="radiogroup" aria-label="Preview size">
						<button className={`ed-icon${device === "desktop" ? " on" : ""}`} title="Desktop" onClick={() => setDevice("desktop")}>
							<Monitor size={17} />
						</button>
						<button className={`ed-icon${device === "phone" ? " on" : ""}`} title="Phone" onClick={() => { setDevice("phone"); setEditing(null); }}>
							<Smartphone size={17} />
						</button>
					</div>
				)}
				<button className="ed-icon" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}>
					<Undo2 size={18} />
				</button>
				<button className="ed-icon" title="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}>
					<Redo2 size={18} />
				</button>
				{open.kind === "page" && (
					<button className={`ed-icon${panel?.kind === "page" ? " on" : ""}`} title="Page settings" onClick={() => setPanel(panel?.kind === "page" ? null : { kind: "page" })}>
						<FileCog size={18} />
					</button>
				)}
				{open.kind === "event" && (
					<button className={`ed-textbtn`} onClick={() => setPanel(panel?.kind === "event" ? null : { kind: "event" })}>
						<Calendar size={16} /> Event details
					</button>
				)}
				{!open.isNew && (
					<a className="ed-icon" title="Open the live page" href={urlFor(open.kind, open.path)} target="_blank" rel="noopener">
						<ExternalLink size={18} />
					</a>
				)}
				<More canDelete={canDelete} kind={open.kind} onDelete={remove} />
				<button className={`ed-publish${dirty ? " dirty" : ""}`} disabled={publishing || !dirty} onClick={publish}>
					{publishing ? <LoaderCircle className="ed-spin" size={16} /> : dirty ? <span className="ed-dot" /> : <Check size={16} />}
					{publishing ? "Publishing" : dirty ? "Publish" : "Published"}
				</button>
			</header>
			<div className="ed-main">
				<div className={`ed-stage${device === "phone" ? " phone" : ""}`}>
					<Frame onDoc={(d) => (frameDoc.current = d)}>
						{open.kind === "page" ? <PageCanvas doc={doc} meta={meta} api={api} /> : open.kind === "event" ? <EventCanvas doc={doc as EventDoc} meta={meta} api={api} /> : <SiteCanvas meta={meta} />}
					</Frame>
				</div>
				{panelEl}
			</div>
			<input
				ref={picker}
				type="file"
				accept="image/*"
				hidden
				onChange={async (e) => {
					const f = e.currentTarget.files?.[0];
					e.currentTarget.value = "";
					if (!f || !onPicked.current) return;
					setStatus({ tone: "busy", text: "Adding image…" });
					try {
						onPicked.current(await upload(f));
						setStatus(null);
					} catch (err) {
						setStatus({ tone: "error", text: err instanceof Error ? err.message : String(err) });
					}
				}}
			/>
			{status && (
				<div className={`ed-toast ${status.tone}`} role="status">
					{status.tone === "busy" ? <LoaderCircle className="ed-spin" size={18} /> : status.tone === "ok" ? <Check size={18} /> : <CircleAlert size={18} />}
					<span>{status.text}</span>
					{status.tone !== "busy" && (
						<button aria-label="Dismiss" onClick={() => setStatus(null)}>
							<X size={16} />
						</button>
					)}
				</div>
			)}
		</div>
	);
}

/* ---------------- Header pieces ---------------- */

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
		<div ref={panel} className={`ed-pop ed-ui ${className}`} style={{ position: "fixed", ...pos }}>
			{children}
		</div>,
		document.body,
	);
}

function More({ canDelete, kind, onDelete }: { canDelete: boolean; kind: Kind; onDelete: () => void }) {
	const [show, setShow] = useState(false);
	const btn = useRef<HTMLButtonElement>(null);
	const close = useCallback(() => setShow(false), []);
	return (
		<>
			<button ref={btn} className="ed-icon" title="More" onClick={() => setShow((s) => !s)}>
				<MoreHorizontal size={18} />
			</button>
			{show && (
				<Popover anchor={btn} align="right" className="ed-menu" onClose={close}>
					{canDelete && (
						<button
							className="ed-menu-item danger"
							onClick={() => {
								setShow(false);
								onDelete();
							}}
						>
							<Trash2 size={16} /> Delete this {kind === "event" ? "event" : "page"}
						</button>
					)}
					<a className="ed-menu-item" href="/cdn-cgi/access/logout">
						<LogOut size={16} /> Sign out
					</a>
				</Popover>
			)}
		</>
	);
}

function Switcher({ open, docs, switchTo }: { open: Open; docs: Docs; switchTo: (o: Open) => void }) {
	const [show, setShow] = useState(false);
	const [q, setQ] = useState("");
	const [creating, setCreating] = useState<"page" | "event" | null>(null);
	const btn = useRef<HTMLButtonElement>(null);
	const close = useCallback(() => setShow(false), []);
	const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
	const go = (d: Doc) => {
		setShow(false);
		setQ("");
		switchTo({ kind: kindOf(d.path), path: d.path, sha: d.sha, doc: parse(d), isNew: false });
	};
	const pages = docs.pages
		.map((d) => ({ d, t: titleOf("page", parse(d), d.path) }))
		.sort((a, b) => (idOf(a.d.path) === "home" ? -1 : idOf(b.d.path) === "home" ? 1 : a.t.localeCompare(b.t)))
		.filter((x) => match(x.t));
	const now = nowKey();
	const events = docs.events
		.map((d) => ({ d, p: parse(d).details ?? {} }))
		.sort((a, b) => String(b.p.start).localeCompare(String(a.p.start)))
		.filter((x) => match(String(x.p.title ?? "")));
	const upcoming = events.filter((e) => !e.p.start || endKey(e.p.start, e.p.end) >= now).reverse();
	const past = events.filter((e) => e.p.start && endKey(e.p.start, e.p.end) < now);
	const Icon = open.kind === "event" ? Calendar : open.kind === "site" ? Settings : FileText;
	const row = (d: Doc, icon: ReactNode, title: string, sub?: string, tag?: string) => (
		<button key={d.path} className={`ed-sw-row${d.path === open.path ? " on" : ""}`} onClick={() => go(d)}>
			{icon}
			<span className="ed-sw-t">{title}</span>
			{tag && <span className="ed-sw-tag">{tag}</span>}
			{sub && <span className="ed-sw-sub">{sub}</span>}
		</button>
	);
	return (
		<>
			<button ref={btn} className="ed-sw-btn" onClick={() => setShow((s) => !s)}>
				<Icon size={16} />
				<span>{titleOf(open.kind, open.doc, open.path)}</span>
				<ChevronDown size={16} />
			</button>
			{show && (
				<Popover anchor={btn} className="ed-sw" onClose={close}>
					<label className="ed-sw-search">
						<Search size={16} />
						<input autoFocus placeholder="Find a page or event" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
					</label>
					<div className="ed-sw-list">
						<div className="ed-sw-h">Pages</div>
						{pages.map(({ d, t }) => row(d, <FileText size={16} />, t, urlFor("page", d.path)))}
						<div className="ed-sw-h">Events</div>
						{upcoming.map(({ d, p }) => row(d, <Calendar size={16} />, p.title || idOf(d.path), p.start ? fmtDate(p.start) : "", p.draft === "yes" ? "Hidden" : "Upcoming"))}
						{past.map(({ d, p }) => row(d, <Calendar size={16} />, p.title || idOf(d.path), fmtDate(p.start), p.draft === "yes" ? "Hidden" : undefined))}
						{match("site settings menu footer") && (
							<>
								<div className="ed-sw-h">Whole site</div>
								{row(docs.site, <Settings size={16} />, "Site settings", "Menu, sign-up link, footer")}
							</>
						)}
					</div>
					<div className="ed-sw-foot">
						<button className="ed-btn" onClick={() => { setShow(false); setCreating("event"); }}>
							<Plus size={16} /> New event
						</button>
						<button className="ed-btn quiet" onClick={() => { setShow(false); setCreating("page"); }}>
							<Plus size={16} /> New page
						</button>
					</div>
				</Popover>
			)}
			{creating && createPortal(<NewDialog kind={creating} docs={docs} switchTo={switchTo} onClose={() => setCreating(null)} />, document.body)}
		</>
	);
}

function NewDialog({ kind, docs, switchTo, onClose }: { kind: "page" | "event"; docs: Docs; switchTo: (o: Open) => void; onClose: () => void }) {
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
			const doc: EventDoc = { details: { title, start: date, end, location: "", image: "", ticketUrl: "", instagramUrl: "", gallery: [], draft: "no" }, body: "" };
			switchTo({ kind: "event", path: `content/events/${id}.json`, sha: null, isNew: true, doc });
		} else {
			const id = slugify(title);
			if (!id || RESERVED.has(id)) return setError("That name is taken. Try another.");
			if (docs.pages.some((p) => idOf(p.path) === id)) return setError("A page with that name already exists.");
			const uidS = () => Math.random().toString(36).slice(2, 9);
			const doc: PageDoc = {
				title,
				description: "",
				sections: [
					{
						id: "s" + uidS(),
						bg: "photo",
						image: "/images/site/page-header-crowd.jpg",
						overlay: "light",
						height: "short",
						padTop: "small",
						padBottom: "small",
						blocks: [{ id: "b" + uidS(), type: "text", x: 4, y: 0, w: 16, h: 5, html: `<h1 style="text-align: center">${title.replace(/</g, "&lt;")}.</h1>` }],
					},
					{
						id: "s" + uidS(),
						bg: "navy",
						image: "",
						overlay: "light",
						height: "auto",
						padTop: "normal",
						padBottom: "normal",
						blocks: [{ id: "b" + uidS(), type: "text", x: 0, y: 0, w: 16, h: 4, html: "<p>Start writing here.</p>" }],
					},
				],
			};
			switchTo({ kind: "page", path: `content/pages/${id}.json`, sha: null, isNew: true, doc });
		}
		onClose();
	}
	return (
		<div className="ed-modal-bg ed-ui" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
			<form className="ed-modal ed-pop" onSubmit={create}>
				<div className="ed-modal-h">
					{kind === "event" ? <Calendar size={18} /> : <FileText size={18} />}
					<strong>{kind === "event" ? "New event" : "New page"}</strong>
					<button type="button" className="ed-x" onClick={onClose} aria-label="Close">
						<X size={18} />
					</button>
				</div>
				<label className="ed-f">
					<span>Name</span>
					<input autoFocus value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder={kind === "event" ? "Industry Night" : "Careers"} />
				</label>
				{kind === "event" ? (
					<label className="ed-f">
						<span>Starts</span>
						<input type="datetime-local" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
					</label>
				) : (
					<span className="ed-hint">anuasoc.com/{slugify(name) || "…"}</span>
				)}
				{error && <span className="ed-err">{error}</span>}
				<button className="ed-btn" type="submit">
					Create
				</button>
			</form>
		</div>
	);
}
