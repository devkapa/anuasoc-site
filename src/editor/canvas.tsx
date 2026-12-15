/**
 * The page preview you edit. It is the real page (same components as the live site)
 * rendered inside a frame, with Squarespace-style handling on top:
 *  - click a block to select it, drag it anywhere on the section grid (or into another section)
 *  - drag the handles on its edges and corners to resize it; it snaps to the grid
 *  - double-click text (or click selected text) to type, with a toolbar for the selected words
 */
import { ArrowDown, ArrowUp, BringToFront, Copy, ImageUp, Pencil, Plus, SendToBack, Settings2, SlidersHorizontal, Trash2, Type, Image as ImageIcon, MousePointerClick, ListCollapse, Users, LayoutGrid, CalendarDays, Mail } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Chrome, type Metadata } from "../site/chrome";
import { COLS, ROW, contentRows, rowsOf, type Block, type BlockType, type EventDoc, type PageDoc, type Section } from "../site/model";
import { EventBody, SectionView, cx } from "../site/render";
import { RichText } from "./richtext";
import { SECTION_TEMPLATES, addBlock, deleteBlock, deleteSection, duplicateBlock, duplicateSection, findBlock, insertSection, moveSection, placeBlock, restack, updateBlock } from "./ops";
import siteCss from "../styles/global.css?url";
import edCss from "./editor.css?url";

export type Sel = { sid: string; bid?: string } | null;
export type Panel = { kind: "block"; bid: string } | { kind: "section"; sid: string } | { kind: "page" } | { kind: "event" } | { kind: "site" } | null;

export type CanvasApi = {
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
	{ type: "accordion", label: "Expandable list", icon: <ListCollapse size={16} /> },
	{ type: "committee", label: "Committee", icon: <Users size={16} /> },
	{ type: "cards", label: "Link cards", icon: <LayoutGrid size={16} /> },
	{ type: "events", label: "Events list", icon: <CalendarDays size={16} /> },
	{ type: "form", label: "Contact form", icon: <Mail size={16} /> },
];

const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
type Handle = (typeof HANDLES)[number];

export function PageCanvas({ doc, meta, api }: { doc: PageDoc; meta: Metadata; api: CanvasApi }) {
	const grids = useRef(new Map<string, HTMLDivElement>());
	const docRef = useRef(doc);
	docRef.current = doc;
	const [hover, setHover] = useState<string | null>(null);
	const [drag, setDrag] = useState<{ sid: string; colW: number } | null>(null);
	const [menu, setMenu] = useState<{ kind: "block" | "section"; sid: string } | null>(null);
	const clickAt = useRef<{ x: number; y: number } | null>(null);
	const phone = api.device === "phone";

	function startDrag(e: React.PointerEvent, s: Section, b: Block, handle?: Handle) {
		if (e.button !== 0 || api.editing === b.id) return;
		e.stopPropagation();
		const wasSelected = api.sel?.bid === b.id;
		api.setSel({ sid: s.id, bid: b.id });
		api.setEditing(null);
		setMenu(null);
		if (phone) return;
		e.preventDefault();
		const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView!;
		const grid = grids.current.get(s.id)!;
		const m0 = measure(grid);
		const start = { x: e.clientX, y: e.clientY };
		const box = { left: m0.xs[b.x], top: rowTop(m0, b.y), right: m0.ends[b.x + b.w - 1], bottom: rowTop(m0, b.y + b.h) };
		let moved = false;
		let finish: (() => void) | null = null;
		let cur = { sid: s.id, x: b.x, y: b.y, w: b.w, h: b.h };
		const pinned = new Set<string>();
		// Like Squarespace, a section keeps its height while you move things around inside it.
		const pin = (sid: string) => {
			if (pinned.has(sid)) return;
			pinned.add(sid);
			api.live((d) => ({ ...d, sections: d.sections.map((z: Section) => (z.id === sid ? { ...z, rows: rowsOf(z) } : z)) }));
		};

		const onMove = (ev: PointerEvent) => {
			const dx = ev.clientX - start.x;
			const dy = ev.clientY - start.y;
			if (!moved && Math.hypot(dx, dy) < 4) return;
			if (!moved) {
				moved = true;
				finish = api.begin();
				pin(s.id);
			}
			if (!handle) {
				// Moving: follow the pointer into whichever section it's over.
				const over = (win.document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>("section[data-sid]");
				const sid = over?.dataset.sid && grids.current.has(over.dataset.sid) ? over.dataset.sid : cur.sid;
				const m = measure(grids.current.get(sid)!);
				const left = m0.rect.left + box.left + dx - m.rect.left;
				const top = m0.rect.top + box.top + dy - m.rect.top;
				const x = Math.max(0, Math.min(COLS - b.w, nearest(m.xs, left)));
				// A block can sit a little below the others; drag further and it moves into the next section.
				pin(sid);
				const target = docRef.current.sections.find((z) => z.id === sid);
				const others = target?.blocks.filter((o) => o.id !== b.id) ?? [];
				const floor = Math.max((target?.rows ?? 0) - b.h, others.length ? Math.max(...others.map((o) => o.y + o.h)) : 0) + 6;
				const y = Math.max(0, Math.min(floor, rowLine(m, top)));
				if (sid !== cur.sid || x !== cur.x || y !== cur.y) {
					cur = { ...cur, sid, x, y };
					api.live((d) => placeBlock(d, b.id, sid, x, y));
					api.setSel({ sid, bid: b.id });
				}
				setDrag({ sid, colW: m.colW });
			} else {
				const m = measure(grid);
				let { x, y, w, h } = { x: b.x, y: b.y, w: b.w, h: b.h };
				if (handle.includes("e")) w = Math.max(1, nearest(m.ends, box.right + dx) + 1 - x);
				if (handle.includes("w")) {
					const nx = Math.min(b.x + b.w - 1, nearest(m.xs, box.left + dx));
					w = b.x + b.w - nx;
					x = nx;
				}
				if (handle.includes("s")) h = Math.max(1, rowLine(m, box.bottom + dy) - y);
				if (handle.includes("n")) {
					const ny = Math.max(0, Math.min(b.y + b.h - 1, rowLine(m, box.top + dy)));
					h = b.y + b.h - ny;
					y = ny;
				}
				w = Math.min(w, COLS - x);
				if (x !== cur.x || y !== cur.y || w !== cur.w || h !== cur.h) {
					cur = { ...cur, x, y, w, h };
					api.live((d) => updateBlock(d, b.id, { x, y, w, h }));
				}
				setDrag({ sid: s.id, colW: m.colW });
			}
		};
		const onUp = () => {
			win.removeEventListener("pointermove", onMove);
			win.removeEventListener("pointerup", onUp);
			setDrag(null);
			if (moved) finish?.();
			else if (wasSelected && b.type === "text" && !handle) {
				clickAt.current = start;
				api.setEditing(b.id);
			}
		};
		win.addEventListener("pointermove", onMove);
		win.addEventListener("pointerup", onUp);
	}

	function primary(b: Block) {
		if (b.type === "text") api.setEditing(b.id);
		else if (b.type === "button") {
			api.setEditing(b.id);
			api.openPanel({ kind: "block", bid: b.id });
		}
		else if (b.type === "image") api.pickImage((src) => api.change((d) => updateBlock(d, b.id, { src } as any)));
		else api.openPanel({ kind: "block", bid: b.id });
	}

	const wrap = (s: Section) => (b: Block, p: { className: string; style: CSSProperties; children: ReactNode }) => {
		const selected = api.sel?.bid === b.id;
		const editing = api.editing === b.id;
		return (
			<div
				key={b.id}
				data-bid={b.id}
				className={cx(p.className, selected && "ed-sel", editing && "ed-editing", drag && selected && "ed-dragging")}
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
					<TextEditing
						b={b}
						api={api}
						clickAt={clickAt}
						place={b.y < 4 && doc.sections[0]?.id === s.id ? "below" : "above"}
					/>
				) : (
					p.children
				)}
				{selected && !editing && !phone && (
					<>
						{HANDLES.map((h) => (
							<span key={h} className={`ed-h ${h}`} onPointerDown={(e) => startDrag(e, s, b, h)} />
						))}
						{!drag && <BlockBar b={b} api={api} below={b.y < 4 && doc.sections[0]?.id === s.id} onPrimary={() => primary(b)} />}
					</>
				)}
			</div>
		);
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
			<Chrome meta={meta}>
				{doc.sections.map((s, i) => {
					const showTools = !phone && (hover === s.id || api.sel?.sid === s.id || menu?.sid === s.id);
					return (
						<div key={s.id} style={{ display: "contents" }}>
							<SectionShell s={s} sel={api.sel?.sid === s.id && !api.sel?.bid} hover={hover === s.id} onHover={(on) => setHover((h) => (on ? s.id : h === s.id ? null : h))} onSelect={() => { api.setSel({ sid: s.id }); api.setEditing(null); setMenu(null); }}>
								<SectionView
									s={s}
									meta={meta}
									wrap={wrap(s)}
									
									gridRef={(el) => {
										if (el) {
											grids.current.set(s.id, el);
											el.classList.toggle("ed-show-grid", drag?.sid === s.id);
											if (drag?.sid === s.id) el.style.setProperty("--colw", `${drag.colW}px`);
										} else grids.current.delete(s.id);
									}}
								>
									{showTools && (
										<>
											<div className="ed-sec-overlay">
												<div className="ed-sec-sticky">
											<div className="ed-sec-add ed-ui" onPointerDown={(e) => e.stopPropagation()}>
												<button className="ed-pill" onClick={() => setMenu(menu?.kind === "block" && menu.sid === s.id ? null : { kind: "block", sid: s.id })}>
													<Plus size={15} /> Add block
												</button>
												{menu?.kind === "block" && menu.sid === s.id && (
													<div className="ed-addmenu">
														{BLOCK_TYPES.map((t) => (
															<button
																key={t.type}
																className="ed-menu-item"
																onClick={() => {
																	setMenu(null);
																	let id = "";
																	api.change((d) => {
																		const r = addBlock(d, s.id, t.type);
																		id = r.id;
																		return r.doc;
																	});
																	setTimeout(() => {
																		api.setSel({ sid: s.id, bid: id });
																		if (t.type === "text") api.setEditing(id);
																		else if (t.type === "image") api.pickImage((src) => api.change((d) => updateBlock(d, id, { src } as any)));
																		else if (t.type !== "button") api.openPanel({ kind: "block", bid: id });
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
											<div className="ed-sec-tools ed-ui" onPointerDown={(e) => e.stopPropagation()}>
												<div className="ed-tb">
													<button title="Section settings: background, height, spacing" onClick={() => { api.setSel({ sid: s.id }); api.openPanel({ kind: "section", sid: s.id }); }}>
														<SlidersHorizontal size={16} /> Section
													</button>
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
												</div>
											</div>
												</div>
											</div>
											<div
												className="ed-sec-resize ed-ui"
												title="Drag to make the section taller or shorter"
												onPointerDown={(e) => {
													e.stopPropagation();
													e.preventDefault();
													const win = (e.currentTarget as HTMLElement).ownerDocument.defaultView!;
													const startY = e.clientY;
													const startRows = rowsOf(s);
													const min = Math.max(1, contentRows(s));
													const finish = api.begin();
													const move = (ev: PointerEvent) => {
														const rows = Math.max(min, startRows + Math.round((ev.clientY - startY) / ROW));
														api.live((d) => ({ ...d, sections: d.sections.map((z: Section) => (z.id === s.id ? { ...z, rows } : z)) }));
													};
													const up = () => {
														win.removeEventListener("pointermove", move);
														win.removeEventListener("pointerup", up);
														finish();
													};
													win.addEventListener("pointermove", move);
													win.addEventListener("pointerup", up);
												}}
											>
												<span />
											</div>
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
													</div>
												)}
											</div>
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

/** Lets a click on a section's background select the section (for its settings). */
function SectionShell({ s, sel, hover, onHover, onSelect, children }: { s: Section; sel: boolean; hover: boolean; onHover: (on: boolean) => void; onSelect: () => void; children: ReactNode }) {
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
				onSelect();
			}}
		>
			{children}
		</div>
	);
}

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
			<button onClick={onPrimary}>{label}</button>
			{b.type !== "text" && b.type !== "button" ? null : (
				<button title="Settings" onClick={() => api.openPanel({ kind: "block", bid: b.id })}>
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
		<Chrome meta={meta}>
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
		<Chrome meta={meta}>
			<section className="sec on-navy">
				<div className="wrap" style={{ textAlign: "center", maxWidth: 720 }}>
					<h2>Site settings</h2>
					<p style={{ color: "var(--muted)" }}>The menu above and the footer below update as you change them on the right.</p>
				</div>
			</section>
		</Chrome>
	);
}
