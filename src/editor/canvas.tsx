/**
 * The page preview you edit. It is the real page (same components as the live site)
 * rendered inside a frame, with Squarespace-style handling on top:
 *  - click a block to select it, drag it anywhere on the section grid (or into another section)
 *  - drag the handles on its edges and corners to resize it; it snaps to the grid
 *  - double-click text (or click selected text) to type, with a toolbar for the selected words
 */
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDown, ArrowUp, AtSign, Bookmark, BringToFront, CalendarDays, Code, Copy, Image as ImageIcon, Images, ImageUp, LayoutGrid, ListCollapse, Mail, MapPin, Minus, MousePointerClick, Pencil, Plus, Quote, RotateCcw, SendToBack, Settings2, SlidersHorizontal, Smartphone, Square, Trash2, Type, Users, Video } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Chrome, type Metadata } from "../site/chrome";
import { COLS, MCOLS, ROW, contentRows, mobileRows, rowsOf, type Block, type BlockType, type EventDoc, type PageDoc, type Section } from "../site/model";
import { EventBody, SectionView, cx } from "../site/render";
import { RichText } from "./richtext";
import { SECTION_TEMPLATES, addBlock, alignBlocks, customisePhone, deleteBlock, deleteBlocks, deleteSection, duplicateBlock, duplicateSection, findBlock, insertSection, moveSection, pasteBlocks, placeBlock, posOf, resetPhone, restack, shiftBlocks, updateBlock, withPos, type Align } from "./ops";
import siteCss from "../styles/global.css?url";
import edCss from "./editor.css?url";

export type Sel = { sid: string; bid?: string; more?: string[] } | null;
export type Panel = { kind: "block"; bid: string } | { kind: "section"; sid: string } | { kind: "page" } | { kind: "event" } | { kind: "site" } | { kind: "history" } | null;

export type CanvasApi = {
	doc: any;
	/** Opens Site settings at the header or footer options. */
	editSite?: (part: "header" | "footer") => void;
	/** Show the grid lines all the time (G key). */
	grid: boolean;
	device: "desktop" | "phone";
	sel: Sel;
	setSel: (s: Sel) => void;
	editing: string | null;
	setEditing: (bid: string | null) => void;
	/** Change the document without an undo step (used while dragging/typing). */
	live: (fn: (d: any) => any) => void;
	/** Change the document as one undo step. */
	change: (fn: (d: any) => any) => void;
	/** Remember the document before a gesture; finish() records it as one undo step. */
	begin: () => () => void;
	openPanel: (p: Panel) => void;
	pickImage: (onPicked: (path: string) => void) => void;
};

/* ---------------- Frame ---------------- */

export function Frame({ children, onDoc }: { children: ReactNode; onDoc?: (d: Document | null) => void }) {
	const ref = useRef<HTMLIFrameElement>(null);
	const [mount, setMount] = useState<HTMLElement | null>(null);
	useEffect(() => {
		const doc = ref.current?.contentDocument;
		if (!doc) return;
		doc.open();
		doc.write(
			`<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${siteCss}"><link rel="stylesheet" href="${edCss}"></head><body class="ed-canvas"><div id="ed-root"></div></body></html>`,
		);
		doc.close();
		// Links and buttons in the preview are for editing, not following.
		doc.addEventListener(
			"click",
			(e) => {
				if ((e.target as Element)?.closest?.("a[href], button[type=submit]") && !(e.target as Element).closest(".ed-ui")) e.preventDefault();
			},
			true,
		);
		doc.addEventListener("submit", (e) => e.preventDefault(), true);
		setMount(doc.getElementById("ed-root"));
		onDoc?.(doc);
		return () => onDoc?.(null);
	}, []);
	return (
		<>
			<iframe ref={ref} className="ed-frame" title="Page preview" />
			{mount && createPortal(children, mount)}
		</>
	);
}

/* ---------------- Grid geometry ---------------- */

type Metrics = { rect: DOMRect; xs: number[]; ends: number[]; ys: number[]; colW: number };

function measure(g: HTMLElement): Metrics {
	const cs = g.ownerDocument.defaultView!.getComputedStyle(g);
	const cols = cs.gridTemplateColumns.split(" ").map(parseFloat);
	const gap = parseFloat(cs.columnGap) || 0;
	const rows = cs.gridTemplateRows.split(" ").map(parseFloat);
	const xs: number[] = [];
	const ends: number[] = [];
	let x = 0;
	for (const c of cols) {
		xs.push(x);
		ends.push(x + c);
		x += c + gap;
	}
	const ys = [0];
	for (const r of rows) ys.push(ys[ys.length - 1] + r);
	return { rect: g.getBoundingClientRect(), xs, ends, ys, colW: cols[0] };
}
const nearest = (arr: number[], v: number) => {
	let best = 0;
	for (let i = 1; i < arr.length; i++) if (Math.abs(arr[i] - v) < Math.abs(arr[best] - v)) best = i;
	return best;
};
/** Row line nearest to a y offset; past the last row, rows continue at the minimum height. */
function rowLine(m: Metrics, py: number) {
	const last = m.ys[m.ys.length - 1];
	if (py > last) return m.ys.length - 1 + Math.round((py - last) / ROW);
	return nearest(m.ys, py);
}
const rowTop = (m: Metrics, i: number) => (i < m.ys.length ? m.ys[i] : m.ys[m.ys.length - 1] + (i - m.ys.length + 1) * ROW);

/* ---------------- Page canvas ---------------- */

const BLOCK_TYPES: { type: BlockType; label: string; icon: ReactNode }[] = [
	{ type: "text", label: "Text", icon: <Type size={16} /> },
	{ type: "image", label: "Image", icon: <ImageIcon size={16} /> },
	{ type: "button", label: "Button", icon: <MousePointerClick size={16} /> },
	{ type: "gallery", label: "Gallery", icon: <Images size={16} /> },
	{ type: "video", label: "Video", icon: <Video size={16} /> },
	{ type: "quote", label: "Quote", icon: <Quote size={16} /> },
	{ type: "line", label: "Line", icon: <Minus size={16} /> },
	{ type: "shape", label: "Shape", icon: <Square size={16} /> },
	{ type: "social", label: "Social icons", icon: <AtSign size={16} /> },
	{ type: "map", label: "Map", icon: <MapPin size={16} /> },
	{ type: "accordion", label: "Expandable list", icon: <ListCollapse size={16} /> },
	{ type: "committee", label: "Committee", icon: <Users size={16} /> },
	{ type: "cards", label: "Link cards", icon: <LayoutGrid size={16} /> },
	{ type: "events", label: "Events list", icon: <CalendarDays size={16} /> },
	{ type: "form", label: "Contact form", icon: <Mail size={16} /> },
	{ type: "embed", label: "Embed code", icon: <Code size={16} /> },
];

const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
type Handle = (typeof HANDLES)[number];

/** The grid row at the top of what you can currently see of a section (where new blocks should appear). */
export function viewRow(doc: Document | null, sid: string): number {
	const grid = doc?.querySelector<HTMLElement>(`section[data-sid="${sid}"] .g`);
	if (!grid) return 0;
	const top = Math.max(0, -grid.getBoundingClientRect().top + 90);
	return top > 0 ? rowLine(measure(grid), top) : 0;
}

export const selectedIds = (sel: Sel) => (sel?.bid ? [sel.bid, ...(sel.more ?? [])] : []);

export function PageCanvas({ doc, meta, api, saved }: { doc: PageDoc; meta: Metadata; api: CanvasApi; saved: { name: string; section: Section }[] }) {
	const grids = useRef(new Map<string, HTMLDivElement>());
	const docRef = useRef(doc);
	docRef.current = doc;
	const [hover, setHover] = useState<string | null>(null);
	const [drag, setDrag] = useState<{ sid: string; colW: number } | null>(null);
	const [menu, setMenu] = useState<{ kind: "block" | "section"; sid: string } | null>(null);
	const [box, setBox] = useState<{ sid: string; x: number; y: number; w: number; h: number } | null>(null);
	const clickAt = useRef<{ x: number; y: number } | null>(null);
	const phone = api.device === "phone";
	const ids = selectedIds(api.sel);

	const pinRows = (sid: string) =>
		api.live((d) => ({ ...d, sections: d.sections.map((z: Section) => (z.id === sid ? (phone ? { ...z, mrows: mobileRows(z) } : { ...z, rows: rowsOf(z) }) : z)) }));

	function startDrag(e: React.PointerEvent, s: Section, b: Block, handle?: Handle) {
		if (e.button !== 0 || api.editing === b.id) return;
		e.stopPropagation();
		// Shift-click adds or removes a block from the selection.
		if (e.shiftKey && !handle) {
			e.preventDefault();
			const set = new Set(api.sel?.sid === s.id ? ids : []);
			if (set.has(b.id)) set.delete(b.id);
			else set.add(b.id);
			const arr = [...set];
			api.setSel(arr.length ? { sid: s.id, bid: arr[0], more: arr.slice(1) } : { sid: s.id });
			api.setEditing(null);
			return;
		}
		const group = !handle && api.sel?.sid === s.id && ids.length > 1 && ids.includes(b.id) ? ids : null;
		const wasSelected = api.sel?.bid === b.id && ids.length === 1;
		if (!group) api.setSel({ sid: s.id, bid: b.id });
		api.setEditing(null);
		setMenu(null);
		if (phone && !s.mobile) return; // phones stack automatically until the section gets its own phone layout
		e.preventDefault();
		const cols = phone ? MCOLS : COLS;
		const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView!;
		const grid = grids.current.get(s.id)!;
		const m0 = measure(grid);
		const p0 = posOf(b, phone);
		const start = { x: e.clientX, y: e.clientY };
		const rect = { left: m0.xs[p0.x], top: rowTop(m0, p0.y), right: m0.ends[p0.x + p0.w - 1], bottom: rowTop(m0, p0.y + p0.h) };
		const startPos = new Map(s.blocks.map((o) => [o.id, posOf(o, phone)]));
		let moved = false;
		let finish: (() => void) | null = null;
		let cur = { sid: s.id, ...p0 };
		const pinned = new Set<string>();
		const pin = (sid: string) => {
			if (pinned.has(sid)) return;
			pinned.add(sid);
			pinRows(sid);
		};

		const onMove = (ev: PointerEvent) => {
			const dx = ev.clientX - start.x;
			const dy = ev.clientY - start.y;
			if (!moved && Math.hypot(dx, dy) < 4) return;
			if (!moved) {
				moved = true;
				finish = api.begin();
				pin(s.id); // like Squarespace, a section keeps its height while you rearrange it
			}
			if (handle) {
				const m = measure(grid);
				let { x, y, w, h } = p0;
				if (handle.includes("e")) w = Math.max(1, nearest(m.ends, rect.right + dx) + 1 - x);
				if (handle.includes("w")) {
					const nx = Math.min(p0.x + p0.w - 1, nearest(m.xs, rect.left + dx));
					w = p0.x + p0.w - nx;
					x = nx;
				}
				if (handle.includes("s")) h = Math.max(1, rowLine(m, rect.bottom + dy) - y);
				if (handle.includes("n")) {
					const ny = Math.max(0, Math.min(p0.y + p0.h - 1, rowLine(m, rect.top + dy)));
					h = p0.y + p0.h - ny;
					y = ny;
				}
				w = Math.min(w, cols - x);
				if (x !== cur.x || y !== cur.y || w !== cur.w || h !== cur.h) {
					cur = { ...cur, x, y, w, h };
					api.live((d) => ({ ...d, sections: d.sections.map((z: Section) => (z.id === s.id ? { ...z, blocks: z.blocks.map((o) => (o.id === b.id ? withPos(o, { x, y, w, h }, phone) : o)) } : z)) }));
				}
				setDrag({ sid: s.id, colW: m.colW });
				return;
			}
			if (group || phone) {
				// Several blocks, or the phone layout: move within this section.
				const m = measure(grid);
				const nx = nearest(m.xs, rect.left + dx);
				const ny = rowLine(m, rect.top + dy);
				const moveIds = group ?? [b.id];
				const ddx = nx - p0.x;
				const ddy = ny - p0.y;
				if (ddx !== cur.x - p0.x || ddy !== cur.y - p0.y) {
					cur = { ...cur, x: nx, y: ny };
					api.live((d) => shiftBlocks(d, s.id, moveIds, ddx, ddy, phone, startPos));
				}
				setDrag({ sid: s.id, colW: m.colW });
				return;
			}
			// One block on desktop: follow the pointer into whichever section it's over.
			const over = (win.document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>("section[data-sid]");
			const sid = over?.dataset.sid && grids.current.has(over.dataset.sid) ? over.dataset.sid : cur.sid;
			const m = measure(grids.current.get(sid)!);
			const left = m0.rect.left + rect.left + dx - m.rect.left;
			const top = m0.rect.top + rect.top + dy - m.rect.top;
			const x = Math.max(0, Math.min(COLS - b.w, nearest(m.xs, left)));
			pin(sid);
			const target = docRef.current.sections.find((z) => z.id === sid);
			const others = target?.blocks.filter((o) => o.id !== b.id) ?? [];
			// A block can sit a little below the others; drag further and it moves into the next section.
			const floor = Math.max((target?.rows ?? 0) - b.h, others.length ? Math.max(...others.map((o) => o.y + o.h)) : 0) + 6;
			const y = Math.max(0, Math.min(floor, rowLine(m, top)));
			if (sid !== cur.sid || x !== cur.x || y !== cur.y) {
				cur = { ...cur, sid, x, y };
				api.live((d) => placeBlock(d, b.id, sid, x, y));
				api.setSel({ sid, bid: b.id });
			}
			setDrag({ sid, colW: m.colW });
		};
		const onUp = () => {
			win.removeEventListener("pointermove", onMove);
			win.removeEventListener("pointerup", onUp);
			setDrag(null);
			if (moved) finish?.();
			else if (group) api.setSel({ sid: s.id, bid: b.id });
			else if (wasSelected && b.type === "text" && !handle) {
				clickAt.current = start;
				api.setEditing(b.id);
			}
		};
		win.addEventListener("pointermove", onMove);
		win.addEventListener("pointerup", onUp);
	}

	/** Drag on an empty part of a section to draw a box and select the blocks it touches. */
	function startBox(e: React.PointerEvent, s: Section) {
		if (e.button !== 0) return;
		const sec = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`section[data-sid="${s.id}"]`);
		if (!sec) return;
		const win = sec.ownerDocument.defaultView!;
		const r0 = sec.getBoundingClientRect();
		const start = { x: e.clientX, y: e.clientY };
		let moved = false;
		const move = (ev: PointerEvent) => {
			if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
			moved = true;
			const x1 = Math.min(start.x, ev.clientX);
			const y1 = Math.min(start.y, ev.clientY);
			setBox({ sid: s.id, x: x1 - r0.left, y: y1 - r0.top, w: Math.abs(ev.clientX - start.x), h: Math.abs(ev.clientY - start.y) });
		};
		const up = (ev: PointerEvent) => {
			win.removeEventListener("pointermove", move);
			win.removeEventListener("pointerup", up);
			setBox(null);
			if (!moved) {
				api.setSel({ sid: s.id });
				api.setEditing(null);
				setMenu(null);
				return;
			}
			const L = Math.min(start.x, ev.clientX);
			const R = Math.max(start.x, ev.clientX);
			const T = Math.min(start.y, ev.clientY);
			const B = Math.max(start.y, ev.clientY);
			const hit = [...sec.querySelectorAll<HTMLElement>("[data-bid]")]
				.filter((el) => {
					const r = el.getBoundingClientRect();
					return r.right > L && r.left < R && r.bottom > T && r.top < B && r.width > 0;
				})
				.map((el) => el.dataset.bid!);
			api.setEditing(null);
			api.setSel(hit.length ? { sid: s.id, bid: hit[0], more: hit.slice(1) } : { sid: s.id });
		};
		win.addEventListener("pointermove", move);
		win.addEventListener("pointerup", up);
	}

	function primary(b: Block) {
		if (b.type === "text") api.setEditing(b.id);
		else if (b.type === "button") {
			api.setEditing(b.id);
			api.openPanel({ kind: "block", bid: b.id });
		} else if (b.type === "image") api.pickImage((src) => api.change((d) => updateBlock(d, b.id, { src } as any)));
		else api.openPanel({ kind: "block", bid: b.id });
	}

	function sectionHeight(e: React.PointerEvent, s: Section) {
		e.stopPropagation();
		e.preventDefault();
		const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView!;
		const startY = e.clientY;
		const startRows = phone ? mobileRows(s) : rowsOf(s);
		const min = Math.max(1, phone ? Math.max(0, ...s.blocks.map((b) => (b.m ? b.m.y + b.m.h : 0))) : contentRows(s));
		const finish = api.begin();
		const move = (ev: PointerEvent) => {
			const rows = Math.max(min, startRows + Math.round((ev.clientY - startY) / ROW));
			api.live((d) => ({ ...d, sections: d.sections.map((z: Section) => (z.id === s.id ? (phone ? { ...z, mrows: rows } : { ...z, rows }) : z)) }));
		};
		const up = () => {
			win.removeEventListener("pointermove", move);
			win.removeEventListener("pointerup", up);
			finish();
		};
		win.addEventListener("pointermove", move);
		win.addEventListener("pointerup", up);
	}

	function phoneLayout(s: Section) {
		const grid = grids.current.get(s.id);
		const heights = new Map<string, number>();
		grid?.querySelectorAll<HTMLElement>("[data-bid]").forEach((el) => heights.set(el.dataset.bid!, Math.ceil(el.getBoundingClientRect().height / ROW)));
		api.change((d) => customisePhone(d, s.id, heights));
	}

	const wrap = (s: Section) => (b: Block, p: { className: string; style: CSSProperties; children: ReactNode }) => {
		const selected = api.sel?.sid === s.id && ids.includes(b.id);
		const isPrimary = api.sel?.bid === b.id;
		const editing = api.editing === b.id;
		const movable = !phone || !!s.mobile;
		const nearTop = posOf(b, phone).y < 4 && doc.sections[0]?.id === s.id;
		return (
			<div
				key={b.id}
				data-bid={b.id}
				className={cx(p.className, selected && "ed-sel", editing && "ed-editing", drag && selected && "ed-dragging", b.hide && "ed-hidden-" + b.hide)}
				style={p.style}
				onPointerDown={(e) => startDrag(e, s, b)}
				onDoubleClick={(e) => {
					e.preventDefault();
					if (b.type === "text" && !editing) {
						clickAt.current = { x: e.clientX, y: e.clientY };
						api.setEditing(b.id);
					} else if (!editing) primary(b);
				}}
			>
				{editing && b.type === "button" ? (
					<ButtonEditing b={b} api={api} />
				) : editing && b.type === "text" ? (
					<TextEditing b={b} api={api} clickAt={clickAt} place={nearTop ? "below" : "above"} />
				) : (
					p.children
				)}
				{selected && !editing && (
					<>
						{movable && ids.length === 1 && HANDLES.map((h) => <span key={h} className={`ed-h ${h}`} onPointerDown={(e) => startDrag(e, s, b, h)} />)}
						{!drag && isPrimary && (ids.length > 1 ? <GroupBar sid={s.id} ids={ids} api={api} below={nearTop} /> : <BlockBar b={b} api={api} below={nearTop} onPrimary={() => primary(b)} />)}
					</>
				)}
			</div>
		);
	};

	const insertSaved = (after: string, sec: Section) => {
		const copy: Section = { ...JSON.parse(JSON.stringify(sec)), id: "s" + Math.random().toString(36).slice(2, 9) };
		copy.blocks = copy.blocks.map((b) => ({ ...b, id: "b" + Math.random().toString(36).slice(2, 9) }));
		api.change((d) => insertSection(d, after, copy));
		api.setSel({ sid: copy.id });
	};

	return (
		<div
			onPointerDown={(e) => {
				if ((e.target as HTMLElement).closest(".sec, .ed-ui")) return;
				api.setSel(null);
				api.setEditing(null);
				setMenu(null);
			}}
		>
			<Chrome meta={meta} edit={api.editSite}>
				{doc.sections.map((s, i) => {
					const showTools = hover === s.id || api.sel?.sid === s.id || menu?.sid === s.id;
					return (
						<div key={s.id} style={{ display: "contents" }}>
							<SectionShell
								s={s}
								sel={api.sel?.sid === s.id && !api.sel?.bid}
								hover={hover === s.id}
								onHover={(on) => setHover((h) => (on ? s.id : h === s.id ? null : h))}
								onDown={(e) => startBox(e, s)}
							>
								<SectionView
									s={s}
									meta={meta}
									wrap={wrap(s)}
									gridRef={(el) => {
										if (el) {
											grids.current.set(s.id, el);
											el.classList.toggle("ed-show-grid", drag?.sid === s.id || api.grid);
											el.style.setProperty("--colw", `${drag?.colW ?? measure(el).colW}px`);
										} else grids.current.delete(s.id);
									}}
								>
									{box?.sid === s.id && <div className="ed-box" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
									{showTools && (
										<>
											<div className="ed-sec-overlay">
												<div className="ed-sec-sticky">
													{!phone ? (
														<div className="ed-sec-add ed-ui" onPointerDown={(e) => e.stopPropagation()}>
															<button className="ed-pill" onClick={() => setMenu(menu?.kind === "block" && menu.sid === s.id ? null : { kind: "block", sid: s.id })}>
																<Plus size={15} /> Add block
															</button>
															{menu?.kind === "block" && menu.sid === s.id && (
																<div className="ed-addmenu two">
																	{BLOCK_TYPES.map((t) => (
																		<button
																			key={t.type}
																			className="ed-menu-item"
																			onClick={() => {
																				setMenu(null);
																				let id = "";
																				const near = viewRow(grids.current.get(s.id)?.ownerDocument ?? null, s.id);
																				api.change((d) => {
																					const r = addBlock(d, s.id, t.type, near);
																					id = r.id;
																					return r.doc;
																				});
																				setTimeout(() => {
																					api.setSel({ sid: s.id, bid: id });
																					if (t.type === "text") api.setEditing(id);
																					else if (t.type === "image") api.pickImage((src) => api.change((d) => updateBlock(d, id, { src } as any)));
																					else if (t.type !== "button" && t.type !== "line" && t.type !== "shape") api.openPanel({ kind: "block", bid: id });
																					grids.current.get(s.id)?.querySelector(`[data-bid="${id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
																				}, 30);
																			}}
																		>
																			{t.icon} {t.label}
																		</button>
																	))}
																</div>
															)}
														</div>
													) : (
														<div className="ed-sec-add ed-ui" onPointerDown={(e) => e.stopPropagation()}>
															{s.mobile ? (
																<button className="ed-pill quiet" title="Go back to stacking blocks automatically on phones" onClick={() => api.change((d) => resetPhone(d, s.id))}>
																	<RotateCcw size={15} /> Reset phone layout
																</button>
															) : (
																<button className="ed-pill" title="Arrange this section's blocks yourself on phones" onClick={() => phoneLayout(s)}>
																	<Smartphone size={15} /> Customise phone layout
																</button>
															)}
														</div>
													)}
													<div className="ed-sec-tools ed-ui" onPointerDown={(e) => e.stopPropagation()}>
														<div className="ed-tb">
															<button title="Section settings: background, height, spacing, layers" onClick={() => { api.setSel({ sid: s.id }); api.openPanel({ kind: "section", sid: s.id }); }}>
																<SlidersHorizontal size={16} /> Section
															</button>
															{!phone && (
																<>
																	<span className="sep" />
																	<button title="Move section up" disabled={i === 0} onClick={() => api.change((d) => moveSection(d, s.id, -1))}>
																		<ArrowUp size={16} />
																	</button>
																	<button title="Move section down" disabled={i === doc.sections.length - 1} onClick={() => api.change((d) => moveSection(d, s.id, 1))}>
																		<ArrowDown size={16} />
																	</button>
																	<button title="Duplicate section" onClick={() => api.change((d) => duplicateSection(d, s.id))}>
																		<Copy size={16} />
																	</button>
																	<button
																		title="Delete section"
																		onClick={() => {
																			if (confirm("Delete this whole section and everything in it?")) {
																				api.change((d) => deleteSection(d, s.id));
																				api.setSel(null);
																			}
																		}}
																	>
																		<Trash2 size={16} />
																	</button>
																</>
															)}
														</div>
													</div>
												</div>
											</div>
											{(!phone || s.mobile) && (
												<div className="ed-sec-resize ed-ui" title="Drag to make the section taller or shorter" onPointerDown={(e) => sectionHeight(e, s)}>
													<span />
												</div>
											)}
											{!phone && (
												<div className="ed-add-sec ed-ui" onPointerDown={(e) => e.stopPropagation()}>
													<button className="ed-pill" onClick={() => setMenu(menu?.kind === "section" && menu.sid === s.id ? null : { kind: "section", sid: s.id })}>
														<Plus size={15} /> Add section
													</button>
													{menu?.kind === "section" && menu.sid === s.id && (
														<div className="ed-addmenu center">
															{SECTION_TEMPLATES.map((t) => (
																<button
																	key={t.name}
																	className="ed-menu-item"
																	onClick={() => {
																		setMenu(null);
																		const ns = t.make();
																		api.change((d) => insertSection(d, s.id, ns));
																		api.setSel({ sid: ns.id });
																	}}
																>
																	<span>
																		{t.name}
																		<small>{t.hint}</small>
																	</span>
																</button>
															))}
															{saved.length > 0 && <div className="ed-menu-h">Saved sections</div>}
															{saved.map((t, n) => (
																<button key={n} className="ed-menu-item" onClick={() => { setMenu(null); insertSaved(s.id, t.section); }}>
																	<Bookmark size={15} /> {t.name}
																</button>
															))}
														</div>
													)}
												</div>
											)}
										</>
									)}
								</SectionView>
							</SectionShell>
						</div>
					);
				})}
				{doc.sections.length === 0 && (
					<section className="sec on-navy">
						<div className="wrap" style={{ textAlign: "center" }}>
							<button className="ed-pill ed-ui" onClick={() => api.change((d) => insertSection(d, null, SECTION_TEMPLATES[1].make()))}>
								<Plus size={15} /> Add a section
							</button>
						</div>
					</section>
				)}
			</Chrome>
		</div>
	);
}

/** Section hover state, and pointer-downs on its empty background (select it, or draw a selection box). */
function SectionShell({ s, sel, hover, onHover, onDown, children }: { s: Section; sel: boolean; hover: boolean; onHover: (on: boolean) => void; onDown: (e: React.PointerEvent) => void; children: ReactNode }) {
	const ref = useRef<HTMLDivElement>(null);
	const hoverCb = useRef(onHover);
	hoverCb.current = onHover;
	useEffect(() => {
		const sec = ref.current?.querySelector<HTMLElement>(`section[data-sid="${s.id}"]`);
		if (!sec) return;
		const on = () => hoverCb.current(true);
		const off = () => hoverCb.current(false);
		sec.addEventListener("pointerenter", on);
		sec.addEventListener("pointerleave", off);
		return () => {
			sec.removeEventListener("pointerenter", on);
			sec.removeEventListener("pointerleave", off);
		};
	}, [s.id]);
	useLayoutEffect(() => {
		const sec = ref.current?.querySelector<HTMLElement>(`section[data-sid="${s.id}"]`);
		sec?.classList.toggle("ed-sec-sel", sel);
		sec?.classList.toggle("ed-sec-hover", hover && !sel);
	});
	return (
		<div
			ref={ref}
			style={{ display: "contents" }}
			onPointerDown={(e) => {
				const t = e.target as HTMLElement;
				if (t.closest(".blk, .ed-ui")) return;
				onDown(e);
			}}
		>
			{children}
		</div>
	);
}

function GroupBar({ sid, ids, api, below }: { sid: string; ids: string[]; api: CanvasApi; below: boolean }) {
	const phone = api.device === "phone";
	const align = (how: Align) => api.change((d) => alignBlocks(d, sid, ids, how, phone));
	return (
		<div className={`ed-tb ed-ui ${below ? "below" : "above"}`} style={{ left: 0 }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
			<span className="ed-tb-btn" style={{ cursor: "default" }}>{ids.length} selected</span>
			<span className="sep" />
			<button title="Align left edges" onClick={() => align("left")}>
				<AlignStartVertical size={16} />
			</button>
			<button title="Centre horizontally" onClick={() => align("center")}>
				<AlignCenterVertical size={16} />
			</button>
			<button title="Align right edges" onClick={() => align("right")}>
				<AlignEndVertical size={16} />
			</button>
			<button title="Align top edges" onClick={() => align("top")}>
				<AlignStartHorizontal size={16} />
			</button>
			<button title="Centre vertically" onClick={() => align("middle")}>
				<AlignCenterHorizontal size={16} />
			</button>
			<button title="Align bottom edges" onClick={() => align("bottom")}>
				<AlignEndHorizontal size={16} />
			</button>
			<span className="sep" />
			<button
				title="Duplicate"
				onClick={() => {
					const blocks = docSection(api, sid)?.blocks.filter((b) => ids.includes(b.id)) ?? [];
					let newIds: string[] = [];
					api.change((d) => {
						const r = pasteBlocks(d, sid, blocks);
						newIds = r.ids;
						return r.doc;
					});
					setTimeout(() => api.setSel(newIds.length ? { sid, bid: newIds[0], more: newIds.slice(1) } : null), 0);
				}}
			>
				<Copy size={16} />
			</button>
			<button
				title="Delete"
				onClick={() => {
					api.change((d) => deleteBlocks(d, ids));
					api.setSel(null);
				}}
			>
				<Trash2 size={16} />
			</button>
		</div>
	);
}
const docSection = (api: CanvasApi, sid: string) => (api.doc as PageDoc | undefined)?.sections.find((s) => s.id === sid);

function BlockBar({ b, api, below, onPrimary }: { b: Block; api: CanvasApi; below: boolean; onPrimary: () => void }) {
	const label =
		b.type === "text" ? (
			<>
				<Pencil size={15} /> Edit text
			</>
		) : b.type === "image" ? (
			<>
				<ImageUp size={15} /> {b.src ? "Replace image" : "Add image"}
			</>
		) : (
			<>
				<Pencil size={15} /> Edit
			</>
		);
	return (
		<div className={`ed-tb ed-ui ${below ? "below" : "above"}`} style={{ left: 0 }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
			<button title={b.type === "text" ? "Edit text (or double-click)" : b.type === "image" ? "Choose a different image" : "Edit this block's content and design"} onClick={onPrimary}>
				{label}
			</button>
			{b.type !== "text" && b.type !== "button" ? null : (
				<button title="Settings: design, animation, show on phone/desktop" onClick={() => api.openPanel({ kind: "block", bid: b.id })}>
					<Settings2 size={16} />
				</button>
			)}
			{b.type === "image" && (
				<button title="Image settings" onClick={() => api.openPanel({ kind: "block", bid: b.id })}>
					<Settings2 size={16} />
				</button>
			)}
			<span className="sep" />
			<button title="Bring to front" onClick={() => api.change((d) => restack(d, b.id, "front"))}>
				<BringToFront size={16} />
			</button>
			<button title="Send to back" onClick={() => api.change((d) => restack(d, b.id, "back"))}>
				<SendToBack size={16} />
			</button>
			<button
				title="Duplicate"
				onClick={() => {
					let id = "";
					api.change((d) => {
						const r = duplicateBlock(d, b.id);
						id = r.id;
						return r.doc;
					});
					setTimeout(() => api.setSel(api.sel ? { sid: api.sel.sid, bid: id } : null), 0);
				}}
			>
				<Copy size={16} />
			</button>
			<button
				title="Delete"
				onClick={() => {
					api.change((d) => deleteBlock(d, b.id));
					api.setSel(null);
				}}
			>
				<Trash2 size={16} />
			</button>
		</div>
	);
}

function TextEditing({ b, api, clickAt, place }: { b: Block & { type: "text" }; api: CanvasApi; clickAt: React.MutableRefObject<{ x: number; y: number } | null>; place: "above" | "below" }) {
	// All typing in one editing session is one undo step.
	const finish = useRef<null | (() => void)>(null);
	useEffect(() => {
		finish.current = api.begin();
		return () => finish.current?.();
	}, []);
	return (
		<RichText
			html={b.html}
			toolbar={place}
			placeholder="Type here…"
			onChange={(html) => api.live((d) => updateBlock(d, b.id, { html } as any))}
			onReady={(editor) => {
				const at = clickAt.current;
				clickAt.current = null;
				if (!at) return;
				const pos = editor.view.posAtCoords({ left: at.x, top: at.y });
				if (pos) editor.commands.setTextSelection(pos.pos);
				editor.commands.focus();
			}}
		/>
	);
}

/** Type straight into a button's label; its link and style are in the panel. */
function ButtonEditing({ b, api }: { b: Block & { type: "button" }; api: CanvasApi }) {
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		el.textContent = b.label; // set once; React doesn't re-render it while typing (that moved the cursor)
		el.focus();
		const sel = el.ownerDocument.getSelection();
		const range = el.ownerDocument.createRange();
		range.selectNodeContents(el);
		sel?.removeAllRanges();
		sel?.addRange(range);
		const finish = api.begin();
		return () => finish();
	}, []);
	const cls = ({ pill: "btn btn-pill", "pill-navy": "btn btn-pill-dark btn-sans", navy: "btn btn-dark", outline: "btn btn-outline" } as Record<string, string>)[b.style];
	return (
		<div className="bt" style={{ textAlign: b.align }}>
			<span className={cls ?? "btn btn-pill"} style={{ cursor: "text" }}>
				<span
					ref={ref}
					contentEditable
					suppressContentEditableWarning
					style={{ outline: "none" }}
					onInput={(e) => {
						const label = (e.currentTarget.textContent ?? "").replace(/\s+/g, " ");
						api.live((d) => updateBlock(d, b.id, { label } as any));
					}}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							api.setEditing(null);
						}
					}}
				/>
			</span>
		</div>
	);
}

/* ---------------- Event canvas ---------------- */

export function EventCanvas({ doc, meta, api }: { doc: EventDoc; meta: Metadata; api: CanvasApi }) {
	const [focus, setFocus] = useState(false);
	const finish = useRef<null | (() => void)>(null);
	return (
		<Chrome meta={meta} edit={api.editSite}>
			<EventBody
				doc={doc}
				meta={meta}
				body={
					<div className={cx("ed-ev-body", focus && "focus")}>
						<RichText
							html={doc.body}
							autofocus={false}
							showToolbar={focus}
							toolbar="above"
							placeholder="Describe the event: what's on, who it's for, what to bring."
							onFocusChange={(f) => {
								if (f) {
									setFocus(true);
									finish.current = api.begin();
								}
							}}
							onChange={(body) => api.live((d: EventDoc) => ({ ...d, body }))}
						/>
					</div>
				}
			/>
			<FocusOut
				onOut={() => {
					if (!focus) return;
					setFocus(false);
					finish.current?.();
					finish.current = null;
				}}
			/>
		</Chrome>
	);
}

/** Ends event-body editing when the user clicks elsewhere in the page. */
function FocusOut({ onOut }: { onOut: () => void }) {
	const ref = useRef<HTMLSpanElement>(null);
	const cb = useRef(onOut);
	cb.current = onOut;
	useEffect(() => {
		const doc = ref.current?.ownerDocument;
		if (!doc) return;
		const h = (e: PointerEvent) => {
			if (!(e.target as HTMLElement).closest(".ed-ev-body")) cb.current();
		};
		doc.addEventListener("pointerdown", h);
		return () => doc.removeEventListener("pointerdown", h);
	}, []);
	return <span ref={ref} hidden />;
}

/* ---------------- Site settings canvas ---------------- */

export function SiteCanvas({ meta }: { meta: Metadata }) {
	return (
		<Chrome meta={meta} edit={(part) => document.getElementById(`ed-site-${part}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
			<section className="sec on-navy">
				<div className="wrap" style={{ textAlign: "center", maxWidth: 720 }}>
					<h2>Header, footer and site settings</h2>
					<p style={{ color: "var(--muted)" }}>The header above and the footer below update as you change them on the right.</p>
				</div>
			</section>
		</Chrome>
	);
}
