/** The settings panel on the right: what the selected block, section, page or event can change. */
import { ArrowDown, ArrowUp, Bookmark, ChevronDown, ChevronRight, Copy, Eye, EyeOff, LoaderCircle, Play, Plus, Smartphone, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FONTS, type SiteProps } from "../site/chrome";
import { imgSrc } from "../site/chrome";
import type { Block, Design, EventDoc, PageDoc, Section } from "../site/model";
import { useEd } from "./ctx";
import type { Version } from "./github";
import { findBlock, updateBlock, updateSection } from "./ops";
import { RichText } from "./richtext";

export type Uploader = (file: File) => Promise<string>;

/* ---------------- Small controls ---------------- */

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
	return (
		<label className="ed-f">
			<span>{label}</span>
			{children}
			{hint && <div className="ed-hint">{hint}</div>}
		</label>
	);
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, ReactNode][]; onChange: (v: T) => void }) {
	return (
		<div className="ed-seg" role="radiogroup">
			{options.map(([v, label]) => (
				<button key={String(v)} type="button" role="radio" aria-checked={v === value} className={v === value ? "on" : undefined} onClick={() => onChange(v)}>
					{label}
				</button>
			))}
		</div>
	);
}

export function Text({ value, onChange, placeholder, area }: { value: string; onChange: (v: string) => void; placeholder?: string; area?: boolean }) {
	return area ? (
		<textarea value={value} placeholder={placeholder} onChange={(e) => onChange(e.currentTarget.value)} />
	) : (
		<input value={value} placeholder={placeholder} onChange={(e) => onChange(e.currentTarget.value)} />
	);
}

export function ImagePick({ value, onChange, upload, empty = "Click or drop an image" }: { value: string; onChange: (v: string) => void; upload: Uploader; empty?: string }) {
	const input = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const [over, setOver] = useState(false);
	const [error, setError] = useState("");
	const [lib, setLib] = useState(false);
	const pick = async (file?: File | null) => {
		if (!file) return;
		setBusy(true);
		setError("");
		try {
			onChange(await upload(file));
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	};
	return (
		<div className="ed-img-field">
			<button
				type="button"
				className={`ed-img-drop${over ? " over" : ""}`}
				onClick={() => input.current?.click()}
				onDragOver={(e) => {
					e.preventDefault();
					setOver(true);
				}}
				onDragLeave={() => setOver(false)}
				onDrop={(e) => {
					e.preventDefault();
					setOver(false);
					pick(e.dataTransfer.files?.[0]);
				}}
			>
				{value ? <img src={imgSrc(value)} alt="" /> : <span className="empty">{empty}</span>}
				<span className="cta">{busy ? "Uploading…" : value ? "Replace" : "Choose image"}</span>
			</button>
			<div style={{ display: "flex", gap: 14 }}>
				<button type="button" className="ed-linkbtn blue" onClick={() => setLib(true)}>
					Choose from library
				</button>
				{value && (
					<button type="button" className="ed-linkbtn" onClick={() => onChange("")}>
						Remove image
					</button>
				)}
			</div>
			{lib && <Library onPick={(v) => { onChange(v); setLib(false); }} onClose={() => setLib(false)} />}
			<input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget.files?.[0])} />
			{error && <div className="ed-err">{error}</div>}
		</div>
	);
}

/** Every image already on the site, to reuse without uploading again. */
function Library({ onPick, onClose }: { onPick: (v: string) => void; onClose: () => void }) {
	const { images } = useEd();
	const [list, setList] = useState<string[] | null>(null);
	const [q, setQ] = useState("");
	useEffect(() => {
		images().then(setList).catch(() => setList([]));
	}, []);
	return createPortal(
		<div className="ed-modal-bg ed-ui" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
			<div className="ed-pop ed-lib">
				<div className="ed-modal-h">
					<strong>Image library</strong>
					<input className="ed-input" placeholder="Search by file name" value={q} onChange={(e) => setQ(e.currentTarget.value)} style={{ maxWidth: 240, marginLeft: "auto" }} />
					<button type="button" className="ed-x" onClick={onClose} aria-label="Close">
						<X size={18} />
					</button>
				</div>
				{!list ? (
					<div style={{ padding: 40, textAlign: "center" }}>
						<LoaderCircle className="ed-spin" />
					</div>
				) : (
					<div className="ed-lib-grid">
						{list
							.filter((p) => p.toLowerCase().includes(q.toLowerCase()))
							.map((p) => (
								<button key={p} type="button" title={p.split("/").pop()} onClick={() => onPick(p)}>
									<img src={imgSrc(p)} alt="" loading="lazy" />
								</button>
							))}
					</div>
				)}
			</div>
		</div>,
		document.body,
	);
}

/** A link box that suggests the site's own pages and events. */
export function LinkInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
	const { links } = useEd();
	const id = useRef("ed-links-" + Math.random().toString(36).slice(2, 8)).current;
	return (
		<>
			<input list={id} value={value} placeholder={placeholder ?? "Pick a page, or paste a web address"} onChange={(e) => onChange(e.currentTarget.value)} />
			<datalist id={id}>
				{links.map((l) => (
					<option key={l.url} value={l.url}>
						{l.label}
					</option>
				))}
			</datalist>
		</>
	);
}

const SWATCHES: [string, string][] = [
	["", "None"],
	["#ffffff", "White"],
	["#0f2037", "Navy"],
	["#1d3557", "Blue"],
	["#d9e3dd", "Sage"],
	["#dbdee1", "Grey"],
	["#f6c453", "Gold"],
	["rgba(255, 255, 255, 0.1)", "Glass"],
	["rgba(15, 32, 55, 0.6)", "Shade"],
];
export function ColorPick({ value, onChange, none = "None" }: { value: string; onChange: (v: string) => void; none?: string }) {
	return (
		<div className="ed-colorrow">
			{SWATCHES.map(([c, name]) => (
				<button key={name} type="button" title={c ? name : none} className={`ed-color${c ? "" : " none"}${(value || "") === c ? " on" : ""}`} style={c ? { background: c } : undefined} onClick={() => onChange(c)} />
			))}
			<label className="ed-color custom" title="Any colour">
				<input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#3b6fd8"} onChange={(e) => onChange(e.currentTarget.value)} />
			</label>
		</div>
	);
}

function Num({ value, onChange, min = 0, max = 200, step = 1, unit }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; unit?: string }) {
	return (
		<div className="ed-num">
			<input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.currentTarget.value))} />
			<span>
				{value}
				{unit}
			</span>
		</div>
	);
}

/** Focal point: which part of a photo stays in view when it's cropped. */
function Focus({ value, onChange, src }: { value?: string; onChange: (v: string) => void; src?: string }) {
	const [x, y] = (value ?? "50% 50%").split(" ").map((v) => parseFloat(v));
	const ref = useRef<HTMLDivElement>(null);
	const set = (e: React.PointerEvent) => {
		const r = ref.current!.getBoundingClientRect();
		const nx = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 100);
		const ny = Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * 100);
		onChange(`${nx}% ${ny}%`);
	};
	return (
		<div
			ref={ref}
			className="ed-focus"
			onPointerDown={(e) => {
				(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
				set(e);
			}}
			onPointerMove={(e) => e.buttons && set(e)}
		>
			{src && <img src={imgSrc(src)} alt="" draggable={false} />}
			<span style={{ left: `${x}%`, top: `${y}%` }} />
		</div>
	);
}

/** Plays a block's entrance animation once on the editing canvas. */
export function replayAnim(bid: string) {
	setTimeout(() => {
		const el = document.querySelector<HTMLIFrameElement>(".ed-frame iframe, iframe")?.contentDocument?.querySelector<HTMLElement>(`[data-bid="${bid}"]`);
		if (!el || !el.classList.contains("anim")) return;
		el.classList.add("ed-replay");
		void el.offsetWidth;
		requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("ed-replay")));
	}, 60);
}

const SIZED = new Set(["text", "quote", "button", "accordion", "cards"]);
const ALIGNED = new Set(["text", "quote", "button"]);

/** Settings every block has: background, corners, spacing, animation, pinning, visibility. */
function CommonDesign({ b, set }: { b: Block; set: (patch: Partial<Block>) => void }) {
	const d: Design = b.design ?? {};
	const setD = (patch: Partial<Design>) => set({ design: { ...d, ...patch } } as any);
	const [open, setOpen] = useState(false);
	const { device } = useEd();
	const [phoneOpen, setPhoneOpen] = useState(device === "phone");
	useEffect(() => setPhoneOpen(device === "phone"), [device]);
	const mt = b.mt ?? {};
	const setMt = (patch: Partial<NonNullable<Block["mt"]>>) => {
		const next = { ...mt, ...patch };
		if (!next.scale || next.scale === 1) delete next.scale;
		if (!next.align) delete next.align;
		set({ mt: Object.keys(next).length ? next : undefined } as any);
	};
	return (
		<>
			<div className="ed-sep" />
			<button type="button" className="ed-group-h" onClick={() => setOpen(!open)}>
				{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />} Design: background, corners, animation
			</button>
			{open && (
				<>
					<div className="ed-f">
						<span>Background</span>
						<ColorPick value={d.bg ?? ""} onChange={(bg) => setD({ bg })} />
					</div>
					<Field label="Rounded corners">
						<Num value={d.radius ?? 0} onChange={(radius) => setD({ radius })} max={60} unit="px" />
					</Field>
					<Field label="Padding inside">
						<Num value={d.pad ?? 0} onChange={(pad) => setD({ pad })} max={80} unit="px" />
					</Field>
					<div className="ed-f">
						<span>Border</span>
						<ColorPick value={d.border ?? ""} onChange={(border) => setD({ border })} />
					</div>
					<Field label="Shadow">
						<Seg value={d.shadow ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => setD({ shadow: v === "yes" })} />
					</Field>
					<Field label="Opacity">
						<Num value={Math.round((d.opacity ?? 1) * 100)} onChange={(v) => setD({ opacity: v / 100 })} min={10} max={100} step={5} unit="%" />
					</Field>
					<Field label="Animation when it scrolls into view">
						<Seg
							value={b.anim ?? ""}
							options={[["", "None"], ["fade", "Fade"], ["up", "Rise"], ["left", "From left"], ["right", "From right"], ["zoom", "Zoom"]]}
							onChange={(anim) => {
								set({ anim: (anim || undefined) as any });
								if (anim) replayAnim(b.id);
							}}
						/>
						{b.anim && (
							<button type="button" className="ed-linkbtn blue" onClick={() => replayAnim(b.id)}>
								<Play size={13} /> Play it again
							</button>
						)}
					</Field>
					<Field label="Pin (stays in view while the section scrolls)">
						<Seg value={b.pin ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => set({ pin: v === "yes" })} />
					</Field>
				</>
			)}
			<Field label="Show on">
				<Seg value={b.hide ?? ""} options={[["", "Everywhere"], ["phone", "Desktop only"], ["desktop", "Phones only"]]} onChange={(v) => set({ hide: (v || undefined) as any })} />
			</Field>
			{(SIZED.has(b.type) || ALIGNED.has(b.type)) && (
				<>
					<button type="button" className="ed-group-h" onClick={() => setPhoneOpen(!phoneOpen)}>
						{phoneOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />} <Smartphone size={14} /> On phones
					</button>
					{phoneOpen && (
						<>
							{SIZED.has(b.type) && (
								<Field label="Text size on phones">
									<Num value={Math.round((mt.scale ?? 1) * 100)} onChange={(v) => setMt({ scale: v / 100 })} min={40} max={160} step={5} unit="%" />
								</Field>
							)}
							{ALIGNED.has(b.type) && (
								<Field label="Alignment on phones">
									<Seg value={mt.align ?? ""} options={[["", "Same as desktop"], ["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChange={(v) => setMt({ align: (v || undefined) as any })} />
								</Field>
							)}
							{device !== "phone" && <p className="ed-hint">Switch to phone view (top bar) to see these.</p>}
						</>
					)}
				</>
			)}
		</>
	);
}

/** Section settings that only apply on phones. */
function PhoneSection({ s, set }: { s: Section; set: (patch: Partial<Section>) => void }) {
	const { device } = useEd();
	const [open, setOpen] = useState(device === "phone");
	useEffect(() => setOpen(device === "phone"), [device]);
	const mb = s.mb ?? {};
	const setMb = (patch: Partial<NonNullable<Section["mb"]>>) => {
		const next: Record<string, unknown> = { ...mb, ...patch };
		for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === "" || next[k] === false || (k === "size" && next[k] === 100)) delete next[k];
		set({ mb: Object.keys(next).length ? (next as Section["mb"]) : undefined });
	};
	const picture = s.bg.startsWith("photo") ? s.image : s.bg === "shapes" ? "/images/site/hero-shapes.png" : s.bg === "pattern" ? "/images/site/intro-background.png" : "";
	return (
		<>
			<div className="ed-sep" />
			<button type="button" className="ed-group-h" onClick={() => setOpen(!open)}>
				{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />} <Smartphone size={14} /> On phones
			</button>
			{open && (
				<>
					{picture && (
						<>
							<Field label="Background picture on phones">
								<Seg value={mb.hide ? "hide" : "show"} options={[["show", "Show"], ["hide", "Hide it"]]} onChange={(v) => setMb({ hide: v === "hide" })} />
							</Field>
							{!mb.hide && (
								<>
									<Field label="Focal point on phones: click the part to keep in view">
										<Focus value={mb.pos} src={picture} onChange={(pos) => setMb({ pos })} />
									</Field>
									<Field label="Zoom on phones">
										<Num value={mb.size ?? 100} onChange={(size) => setMb({ size })} min={100} max={400} step={10} unit="%" />
									</Field>
									{(mb.pos || mb.size) && (
										<button type="button" className="ed-linkbtn blue" onClick={() => setMb({ pos: undefined, size: undefined })}>
											Reset picture on phones
										</button>
									)}
								</>
							)}
						</>
					)}
					<Field label="Space above on phones">
						<Seg value={mb.padTop ?? ""} options={[["", "Auto"], ["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]]} onChange={(v) => setMb({ padTop: (v || undefined) as any })} />
					</Field>
					<Field label="Space below on phones">
						<Seg value={mb.padBottom ?? ""} options={[["", "Auto"], ["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]]} onChange={(v) => setMb({ padBottom: (v || undefined) as any })} />
					</Field>
					<p className="ed-hint">{s.mobile ? "This section has its own phone layout: drag blocks in phone view to arrange it." : "To move or resize blocks just for phones, switch to phone view and choose Customise phone layout."}</p>
				</>
			)}
		</>
	);
}

/** An editable list (committee members, cards, expandable items). */
function ListEditor<T>({ items, onChange, title, make, render, addLabel }: { items: T[]; onChange: (v: T[]) => void; title: (t: T, i: number) => string; make: () => T; render: (t: T, set: (patch: Partial<T>) => void) => ReactNode; addLabel: string }) {
	const [open, setOpen] = useState<number | null>(null);
	const set = (i: number, patch: Partial<T>) => onChange(items.map((t, j) => (j === i ? { ...t, ...patch } : t)));
	const move = (i: number, d: -1 | 1) => {
		const j = i + d;
		if (j < 0 || j >= items.length) return;
		const next = [...items];
		[next[i], next[j]] = [next[j], next[i]];
		onChange(next);
		setOpen(open === i ? j : open);
	};
	return (
		<div className="ed-list">
			{items.map((t, i) => (
				<div className="ed-item" key={i}>
					<div className="ed-item-h" onClick={() => setOpen(open === i ? null : i)}>
						{open === i ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
						<span>{title(t, i) || "Untitled"}</span>
						<button type="button" className="ed-mini" title="Move up" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }}>
							<ArrowUp size={14} />
						</button>
						<button type="button" className="ed-mini" title="Move down" disabled={i === items.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }}>
							<ArrowDown size={14} />
						</button>
						<button
							type="button"
							className="ed-mini"
							title="Remove"
							onClick={(e) => {
								e.stopPropagation();
								onChange(items.filter((_, j) => j !== i));
								setOpen(null);
							}}
						>
							<Trash2 size={14} />
						</button>
					</div>
					{open === i && <div className="ed-item-b">{render(t, (p) => set(i, p))}</div>}
				</div>
			))}
			<button
				type="button"
				className="ed-btn quiet small"
				onClick={() => {
					onChange([...items, make()]);
					setOpen(items.length);
				}}
			>
				<Plus size={14} /> {addLabel}
			</button>
		</div>
	);
}

/* ---------------- Panels ---------------- */

export function PanelShell({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
	return (
		<aside className="ed-panel ed-ui">
			<div className="ed-panel-h">
				{title}
				<button className="ed-x" onClick={onClose} title="Close">
					<X size={18} />
				</button>
			</div>
			<div className="ed-panel-b">{children}</div>
		</aside>
	);
}

const BACKGROUNDS: [Section["bg"], string, string][] = [
	["navy", "Navy", "#0f2037"],
	["navy2", "Blue", "#1d3557"],
	["sage", "Sage", "#d9e3dd"],
	["light", "White", "#ffffff"],
	["mist", "Grey", "#dbdee1"],
	["shapes", "Shapes", "url('/images/site/hero-shapes.png') #dbdee1"],
	["pattern", "Pattern", "url('/images/site/intro-background.png') #1d3557"],
	["photo", "Photo", "url('/images/site/page-header-crowd.jpg')"],
	["photo-fixed", "Still photo", "url('/images/site/page-header-crowd.jpg')"],
];

const BLOCK_NAMES: Record<string, string> = { text: "Text", image: "Image", button: "Button", accordion: "Expandable list", committee: "Committee", cards: "Link cards", events: "Events list", form: "Contact form", video: "Video", gallery: "Gallery", line: "Line", quote: "Quote", social: "Social icons", map: "Map", embed: "Embed", shape: "Shape" };
const blockSummary = (b: Block) => {
	const t = b.type === "text" ? b.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : b.type === "button" ? b.label : b.type === "image" ? b.alt || b.src.split("/").pop() : b.type === "quote" ? b.text : "";
	return t ? `${BLOCK_NAMES[b.type]}: ${t}` : BLOCK_NAMES[b.type];
};

export function SectionPanel({ s, change, upload, select, selected, onSave, saved, onRemoveSaved }: { s: Section; change: (fn: (d: PageDoc) => PageDoc) => void; upload: Uploader; select: (bid: string) => void; selected: string[]; onSave: (name: string) => void; saved: string[]; onRemoveSaved: (name: string) => void }) {
	const set = (patch: Partial<Section>) => change((d) => updateSection(d, s.id, patch));
	const photo = s.bg.startsWith("photo");
	return (
		<>
			<div className="ed-f">
				<span>Background</span>
				<div className="ed-swatches" style={{ marginBottom: 14 }}>
					{BACKGROUNDS.map(([v, name, bg]) => (
						<button
							key={v}
							type="button"
							title={name}
							className={`ed-swatch${s.bg === v ? " on" : ""}`}
							style={{ background: bg, backgroundSize: "cover" }}
							onClick={() => set({ bg: v, image: v.startsWith("photo") ? s.image || "/images/site/page-header-crowd.jpg" : s.image })}
						>
							<span>{name}</span>
						</button>
					))}
				</div>
			</div>
			{photo && (
				<>
					<Field label="Background photo">
						<ImagePick value={s.image} onChange={(image) => set({ image })} upload={upload} />
					</Field>
					<Field label="Darken the photo">
						<Seg value={s.overlay} options={[["none", "No"], ["light", "A little"], ["strong", "A lot"]]} onChange={(overlay) => set({ overlay })} />
					</Field>
				</>
			)}
			<Field label="Height">
				<Seg value={s.height} options={[["auto", "Fit content"], ["short", "Banner"], ["tall", "Full screen"]]} onChange={(height) => set({ height })} />
			</Field>
			<Field label="Space above">
				<Seg value={s.padTop} options={[["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]]} onChange={(padTop) => set({ padTop })} />
			</Field>
			<Field label="Space below">
				<Seg value={s.padBottom} options={[["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]]} onChange={(padBottom) => set({ padBottom })} />
			</Field>
			<Field label="Content width">
				<Seg value={s.width ?? "normal"} options={[["normal", "Normal"], ["full", "Full width (edge to edge)"]]} onChange={(width) => set({ width })} />
			</Field>
			<Field label="Bottom edge">
				<Seg value={s.divider ?? "none"} options={[["none", "Straight"], ["slant", "Slant"], ["curve", "Curve"], ["wave", "Wave"]]} onChange={(divider) => set({ divider })} />
			</Field>
			{photo && s.image && (
				<Field label="Focal point of the photo">
					<Focus value={s.bgPos} src={s.image} onChange={(bgPos) => set({ bgPos })} />
				</Field>
			)}
			<PhoneSection s={s} set={set} />
			<div className="ed-sep" />
			<div className="ed-f">
				<span>Layers (top is in front)</span>
				<div className="ed-layers">
					{[...s.blocks]
						.sort((a, b) => (b.z ?? 1) - (a.z ?? 1))
						.map((b) => (
							<div key={b.id} className={`ed-layer${selected.includes(b.id) ? " on" : ""}`}>
								<button type="button" className="ed-layer-name" onClick={() => select(b.id)}>
									{blockSummary(b)}
								</button>
								<button
									type="button"
									className="ed-mini"
									title={b.hide ? "Shown on some screens only — click to show everywhere" : "Shown everywhere"}
									onClick={() => change((d) => updateBlock(d, b.id, { hide: b.hide ? undefined : "desktop" } as any))}
								>
									{b.hide ? <EyeOff size={14} /> : <Eye size={14} />}
								</button>
							</div>
						))}
					{!s.blocks.length && <span className="ed-hint">No blocks yet.</span>}
				</div>
			</div>
			<div className="ed-sep" />
			<div className="ed-f">
				<span>Reuse this section on other pages</span>
				<button
					type="button"
					className="ed-btn quiet small"
					onClick={() => {
						const name = prompt("Name this saved section:", "My section");
						if (name?.trim()) onSave(name.trim());
					}}
				>
					<Bookmark size={14} /> Save to my sections
				</button>
				{saved.length > 0 && (
					<div className="ed-layers">
						{saved.map((n) => (
							<div key={n} className="ed-layer">
								<span className="ed-layer-name">{n}</span>
								<button type="button" className="ed-mini" title="Remove from saved sections" onClick={() => confirm(`Remove “${n}” from saved sections?`) && onRemoveSaved(n)}>
									<Trash2 size={14} />
								</button>
							</div>
						))}
					</div>
				)}
			</div>
		</>
	);
}

export function BlockPanel(props: { doc: PageDoc; bid: string; change: (fn: (d: PageDoc) => PageDoc) => void; upload: Uploader }) {
	const found = findBlock(props.doc, props.bid);
	if (!found) return <p className="ed-hint">This block was removed.</p>;
	const set = (patch: Partial<Block>) => props.change((d) => updateBlock(d, props.bid, patch));
	return (
		<>
			<BlockFields {...props} />
			<CommonDesign b={found.b} set={set} />
		</>
	);
}

function BlockFields({ doc, bid, change, upload }: { doc: PageDoc; bid: string; change: (fn: (d: PageDoc) => PageDoc) => void; upload: Uploader }) {
	const found = findBlock(doc, bid);
	if (!found) return null;
	const b = found.b;
	const set = (patch: Partial<Block>) => change((d) => updateBlock(d, bid, patch));
	switch (b.type) {
		case "text":
			return (
				<>
					<p className="ed-hint">Double-click the text on the page to type. Select words to change their size, colour and style.</p>
					<Field label="Position text in its box">
						<Seg value={b.valign ?? "top"} options={[["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]]} onChange={(valign) => set({ valign } as any)} />
					</Field>
				</>
			);
		case "image":
			return (
				<>
					<Field label="Image">
						<ImagePick value={b.src} onChange={(src) => set({ src } as any)} upload={upload} />
					</Field>
					<Field label="Fill the box">
						<Seg value={b.fit} options={[["cover", "Fill (crop)"], ["contain", "Fit (whole image)"]]} onChange={(fit) => set({ fit } as any)} />
					</Field>
					<Field label="Shape">
						<Seg value={b.shape} options={[["plain", "Square"], ["rounded", "Rounded"], ["slant", "Slanted"], ["circle", "Circle"]]} onChange={(shape) => set({ shape } as any)} />
					</Field>
					<Field label="White background (for logos)">
						<Seg value={b.frame ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => set({ frame: v === "yes" } as any)} />
					</Field>
					{b.src && b.fit === "cover" && (
						<Field label="Focal point: click the part of the photo to keep in view">
							<Focus value={b.focus} src={b.src} onChange={(focus) => set({ focus } as any)} />
						</Field>
					)}
					<div className="ed-f">
						<span>Colour overlay</span>
						<ColorPick value={b.overlay?.color ?? ""} none="No overlay" onChange={(color) => set({ overlay: color ? { color, opacity: b.overlay?.opacity ?? 0.4 } : undefined } as any)} />
						{b.overlay?.color && <Num value={Math.round((b.overlay.opacity ?? 0.4) * 100)} onChange={(v) => set({ overlay: { ...b.overlay!, opacity: v / 100 } } as any)} min={5} max={95} step={5} unit="%" />}
					</div>
					<Field label="Caption (optional)">
						<Text value={b.caption ?? ""} onChange={(caption) => set({ caption } as any)} />
					</Field>
					<Field label="Link when clicked" hint="Optional.">
						<LinkInput value={b.link} onChange={(link) => set({ link } as any)} />
					</Field>
					{b.link && (
						<Field label="Open the link in">
							<Seg value={b.newTab ? "new" : "same"} options={[["same", "This tab"], ["new", "A new tab"]]} onChange={(v) => set({ newTab: v === "new" } as any)} />
						</Field>
					)}
					<Field label="Description for screen readers">
						<Text value={b.alt} onChange={(alt) => set({ alt } as any)} placeholder="e.g. Members at the careers night" />
					</Field>
				</>
			);
		case "button":
			return (
				<>
					<Field label="Label">
						<Text value={b.label} onChange={(label) => set({ label } as any)} />
					</Field>
					<Field label="Link" hint="Pick a page, paste a web address, or mailto:someone@example.com">
						<LinkInput value={b.url} onChange={(url) => set({ url } as any)} />
					</Field>
					<Field label="Open the link in">
						<Seg value={b.newTab ? "new" : "same"} options={[["same", "This tab"], ["new", "A new tab"]]} onChange={(v) => set({ newTab: v === "new" } as any)} />
					</Field>
					<div className="ed-f">
						<span>Style</span>
						<div className="ed-btnstyles">
							{(
								[
									["pill", "White", { background: "#fff", color: "#0f2037", borderRadius: 99 }],
									["pill-navy", "Navy, round", { background: "#0f2037", color: "#fff", borderRadius: 99, boxShadow: "0 0 0 1px rgba(255,255,255,.35)" }],
									["navy", "Navy, square", { background: "#0f2037", color: "#fff", borderRadius: 0, boxShadow: "0 0 0 1px rgba(255,255,255,.35)" }],
									["outline", "Outline", { background: "transparent", color: "#fff", borderRadius: 99, boxShadow: "inset 0 0 0 1px #fff" }],
								] as const
							).map(([v, name, st]) => (
								<button key={v} type="button" className={b.style === v ? "on" : undefined} onClick={() => set({ style: v } as any)}>
									<span style={{ ...st, display: "inline-block", padding: "7px 16px", fontFamily: "Georgia, serif", fontSize: 13 }}>Button</span>
									<small>{name}</small>
								</button>
							))}
						</div>
					</div>
					<Field label="Position in its box">
						<Seg value={b.align} options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChange={(align) => set({ align } as any)} />
					</Field>
				</>
			);
		case "accordion":
			return (
				<>
					<ListEditor
						items={b.items}
						onChange={(items) => set({ items } as any)}
						title={(t) => t.title}
						make={() => ({ title: "New item", html: "<p></p>", open: false })}
						addLabel="Add item"
						render={(t, s) => (
							<>
								<Field label="Title">
									<Text value={t.title} onChange={(title) => s({ title })} />
								</Field>
								<div className="ed-f">
									<span>Content</span>
									<div className="ed-panel-rich">
										<RichText html={t.html} autofocus={false} toolbar="below" onChange={(html) => s({ html })} />
									</div>
								</div>
								<Field label="Open when the page loads">
									<Seg value={t.open ? "yes" : "no"} options={[["no", "No"], ["yes", "Yes"]]} onChange={(v) => s({ open: v === "yes" })} />
								</Field>
							</>
						)}
					/>
					<Field label="Content columns">
						<Seg value={b.columns} options={[[1, "One"], [2, "Two"]]} onChange={(columns) => set({ columns } as any)} />
					</Field>
				</>
			);
		case "committee":
			return (
				<ListEditor
					items={b.members}
					onChange={(members) => set({ members } as any)}
					title={(m) => (m.role ? `${m.name} · ${m.role}` : m.name)}
					make={() => ({ name: "Name", role: "Role", photo: "", linkedin: "" })}
					addLabel="Add member"
					render={(m, s) => (
						<>
							<Field label="Photo">
								<ImagePick value={m.photo} onChange={(photo) => s({ photo })} upload={upload} />
							</Field>
							<Field label="Name">
								<Text value={m.name} onChange={(name) => s({ name })} />
							</Field>
							<Field label="Role">
								<Text value={m.role} onChange={(role) => s({ role })} />
							</Field>
							<Field label="LinkedIn link (optional)">
								<Text value={m.linkedin} onChange={(linkedin) => s({ linkedin })} placeholder="https://www.linkedin.com/in/…" />
							</Field>
						</>
					)}
				/>
			);
		case "cards":
			return (
				<ListEditor
					items={b.items}
					onChange={(items) => set({ items } as any)}
					title={(c) => c.title}
					make={() => ({ title: "New card", text: "", url: "", image: "" })}
					addLabel="Add card"
					render={(c, s) => (
						<>
							<Field label="Title">
								<Text value={c.title} onChange={(title) => s({ title })} />
							</Field>
							<Field label="Description">
								<Text area value={c.text} onChange={(text) => s({ text })} />
							</Field>
							<Field label="Link">
								<Text value={c.url} onChange={(url) => s({ url })} placeholder="https://…" />
							</Field>
							<Field label="Cover image (optional)">
								<ImagePick value={c.image} onChange={(image) => s({ image })} upload={upload} />
							</Field>
						</>
					)}
				/>
			);
		case "events":
			return (
				<>
					<p className="ed-hint">Events appear here automatically. Add or edit events from the page menu at the top left.</p>
					<Field label="Show">
						<Seg value={b.show ?? "all"} options={[["all", "All events (upcoming and past)"], ["next", "Just the next few"]]} onChange={(show) => set({ show } as any)} />
					</Field>
					{b.show === "next" && (
						<Field label="How many">
							<Num value={b.limit ?? 3} onChange={(limit) => set({ limit } as any)} min={1} max={9} />
						</Field>
					)}
					<Field label="Upcoming heading">
						<Text value={b.upcomingTitle} onChange={(upcomingTitle) => set({ upcomingTitle } as any)} />
					</Field>
					<div className="ed-f">
						<span>Shown when nothing is upcoming</span>
						<div className="ed-panel-rich">
							<RichText html={b.emptyHtml} autofocus={false} toolbar="below" onChange={(emptyHtml) => set({ emptyHtml } as any)} />
						</div>
					</div>
					<Field label={b.show === "next" ? "Heading for recent events (shown when nothing is upcoming)" : "Past heading"}>
						<Text value={b.pastTitle} onChange={(pastTitle) => set({ pastTitle } as any)} />
					</Field>
					{b.show !== "next" && (
						<Field label="Past intro">
							<Text value={b.pastIntro} onChange={(pastIntro) => set({ pastIntro } as any)} />
						</Field>
					)}
				</>
			);
		case "video":
			return (
				<>
					<Field label="YouTube or Vimeo link">
						<Text value={b.url} onChange={(url) => set({ url } as any)} placeholder="https://www.youtube.com/watch?v=…" />
					</Field>
					<Field label="Title (for screen readers)">
						<Text value={b.title} onChange={(title) => set({ title } as any)} />
					</Field>
				</>
			);
		case "gallery":
			return (
				<>
					<Field label="Layout">
						<Seg value={b.layout} options={[["grid", "Grid"], ["slideshow", "Slideshow"]]} onChange={(layout) => set({ layout } as any)} />
					</Field>
					{b.layout === "grid" && (
						<>
							<Field label="Columns">
								<Num value={b.columns} onChange={(columns) => set({ columns } as any)} min={1} max={6} />
							</Field>
							<Field label="Gap">
								<Num value={b.gap} onChange={(gap) => set({ gap } as any)} max={40} unit="px" />
							</Field>
						</>
					)}
					<div className="ed-f">
						<span>Photos</span>
						<ListEditor
							items={b.images}
							onChange={(images) => set({ images } as any)}
							title={(im, i) => im.alt || `Photo ${i + 1}`}
							make={() => ({ src: "", alt: "" })}
							addLabel="Add photo"
							render={(im, s2) => (
								<>
									<ImagePick value={im.src} onChange={(src) => s2({ src })} upload={upload} />
									<Field label="Description">
										<Text value={im.alt} onChange={(alt) => s2({ alt })} />
									</Field>
								</>
							)}
						/>
					</div>
				</>
			);
		case "line":
			return (
				<>
					<Field label="Direction">
						<Seg value={b.direction} options={[["horizontal", "Across"], ["vertical", "Down"]]} onChange={(direction) => set({ direction } as any)} />
					</Field>
					<Field label="Thickness">
						<Num value={b.thickness} onChange={(thickness) => set({ thickness } as any)} min={1} max={12} unit="px" />
					</Field>
					<Field label="Style">
						<Seg value={b.style} options={[["solid", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"]]} onChange={(style) => set({ style } as any)} />
					</Field>
					<div className="ed-f">
						<span>Colour</span>
						<ColorPick value={b.color} none="Same as text" onChange={(color) => set({ color } as any)} />
					</div>
				</>
			);
		case "quote":
			return (
				<>
					<Field label="Quote">
						<Text area value={b.text} onChange={(text) => set({ text } as any)} />
					</Field>
					<Field label="Who said it">
						<Text value={b.cite} onChange={(cite) => set({ cite } as any)} />
					</Field>
					<Field label="Alignment">
						<Seg value={b.align} options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChange={(align) => set({ align } as any)} />
					</Field>
				</>
			);
		case "social":
			return (
				<>
					<p className="ed-hint">Shows the social links and email from Site settings.</p>
					<Field label="Icon size">
						<Num value={b.size} onChange={(size) => set({ size } as any)} min={14} max={64} unit="px" />
					</Field>
					<Field label="Alignment">
						<Seg value={b.align} options={[["left", "Left"], ["center", "Centre"], ["right", "Right"]]} onChange={(align) => set({ align } as any)} />
					</Field>
					<div className="ed-f">
						<span>Colour</span>
						<ColorPick value={b.color} none="Same as text" onChange={(color) => set({ color } as any)} />
					</div>
				</>
			);
		case "map":
			return (
				<>
					<Field label="Address or place">
						<Text value={b.address} onChange={(address) => set({ address } as any)} />
					</Field>
					<Field label="Zoom">
						<Num value={b.zoom} onChange={(zoom) => set({ zoom } as any)} min={3} max={20} />
					</Field>
				</>
			);
		case "embed":
			return (
				<Field label="Embed code" hint="Paste the code a service gives you to embed something (a form, a calendar, a playlist…).">
					<Text area value={b.html} onChange={(html) => set({ html } as any)} placeholder="<iframe …></iframe>" />
				</Field>
			);
		case "shape":
			return (
				<>
					<Field label="Shape">
						<Seg value={b.shape} options={[["rect", "Rectangle"], ["pill", "Pill"], ["circle", "Circle"]]} onChange={(shape) => set({ shape } as any)} />
					</Field>
					<div className="ed-f">
						<span>Colour</span>
						<ColorPick value={b.color} none="Sage" onChange={(color) => set({ color } as any)} />
					</div>
				</>
			);
		case "form":
			return (
				<Field label="Send messages to" hint="Leave blank to use the general email from Site settings.">
					<Text value={b.email} onChange={(email) => set({ email } as any)} placeholder="asoc@anu.edu.au" />
				</Field>
			);
	}
}

export function PagePanel({ doc, change, slug, setSlug, canRename, onDuplicate }: { doc: PageDoc; change: (fn: (d: PageDoc) => PageDoc) => void; slug: string; setSlug: (v: string) => void; canRename: boolean; onDuplicate: () => void }) {
	const { upload } = useEd();
	return (
		<>
			<Field label="Browser tab title">
				<Text value={doc.title} onChange={(title) => change((d) => ({ ...d, title }))} />
			</Field>
			<Field label="Description for Google and link previews">
				<Text area value={doc.description} onChange={(description) => change((d) => ({ ...d, description }))} />
			</Field>
			{canRename && (
				<Field label="Page address" hint={`anuasoc.com/${slug.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}. Changes when you publish; the menu link updates too.`}>
					<Text value={slug} onChange={setSlug} />
				</Field>
			)}
			<Field label="Image shown when the page is shared">
				<ImagePick value={doc.image ?? ""} onChange={(image) => change((d) => ({ ...d, image }))} upload={upload} />
			</Field>
			<Field label="Show in Google search">
				<Seg value={doc.noindex ? "no" : "yes"} options={[["yes", "Yes"], ["no", "No, hide it"]]} onChange={(v) => change((d) => ({ ...d, noindex: v === "no" }))} />
			</Field>
			<div className="ed-sep" />
			<button type="button" className="ed-btn quiet small" onClick={onDuplicate}>
				<Copy size={14} /> Duplicate this page
			</button>
		</>
	);
}

export function HistoryPanel({ load, onPreview }: { load: () => Promise<Version[]>; onPreview: (v: Version) => void }) {
	const [list, setList] = useState<Version[] | null>(null);
	const [error, setError] = useState("");
	useEffect(() => {
		load().then(setList).catch((e) => setError(e instanceof Error ? e.message : String(e)));
	}, []);
	if (error) return <p className="ed-err">{error}</p>;
	if (!list)
		return (
			<div style={{ padding: 30, textAlign: "center" }}>
				<LoaderCircle className="ed-spin" />
			</div>
		);
	return (
		<>
			<p className="ed-hint">Every published version of this page. Open one to see it; publish to put it back on the site.</p>
			<div className="ed-layers">
				{list.map((v, i) => (
					<div key={v.sha} className="ed-version">
						<div>
							<strong>{new Date(v.date).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</strong>
							{i === 0 && <span className="ed-sw-tag" style={{ marginLeft: 6 }}>Live</span>}
							<div className="ed-hint">{v.message.replace(/\s*\(by [^)]+\)/, "")}</div>
							<div className="ed-hint">{(v.message.match(/\(by ([^)]+)\)/) ?? [])[1] ?? v.author}</div>
						</div>
						{i > 0 && (
							<button type="button" className="ed-btn quiet small" onClick={() => onPreview(v)}>
								Open
							</button>
						)}
					</div>
				))}
			</div>
		</>
	);
}

const dtInput = (value: string, onChange: (v: string) => void) => <input type="datetime-local" value={value ?? ""} onChange={(e) => onChange(e.currentTarget.value)} />;

export function EventPanel({ doc, change, upload }: { doc: EventDoc; change: (fn: (d: EventDoc) => EventDoc) => void; upload: Uploader }) {
	const d = doc.details;
	const set = (patch: Partial<EventDoc["details"]>) => change((x) => ({ ...x, details: { ...x.details, ...patch } }));
	return (
		<>
			<Field label="Event name">
				<Text value={d.title} onChange={(title) => set({ title })} />
			</Field>
			<Field label="Starts (Canberra time)">{dtInput(d.start, (start) => set({ start }))}</Field>
			<Field label="Ends">{dtInput(d.end, (end) => set({ end }))}</Field>
			<Field label="Location">
				<Text value={d.location} onChange={(location) => set({ location })} placeholder="e.g. Marie Reay Superfloor" />
			</Field>
			<Field label="Poster">
				<ImagePick value={d.image} onChange={(image) => set({ image })} upload={upload} />
			</Field>
			<Field label="Tickets or sign-up link" hint="Shows a “Get tickets” button until the event ends.">
				<Text value={d.ticketUrl} onChange={(ticketUrl) => set({ ticketUrl })} placeholder="https://campus.hellorubric.com/…" />
			</Field>
			<Field label="Instagram post (optional)">
				<Text value={d.instagramUrl} onChange={(instagramUrl) => set({ instagramUrl })} placeholder="https://www.instagram.com/p/…" />
			</Field>
			<div className="ed-f">
				<span>Photo gallery</span>
				<ListEditor
					items={d.gallery ?? []}
					onChange={(gallery) => set({ gallery })}
					title={(_g, i) => `Photo ${i + 1}`}
					make={() => ({ image: "" })}
					addLabel="Add photo"
					render={(g, s) => <ImagePick value={g.image} onChange={(image) => s({ image })} upload={upload} />}
				/>
			</div>
			<Field label="Show on the website">
				<Seg value={d.draft === "yes" ? "no" : "yes"} options={[["yes", "Shown"], ["no", "Hidden"]]} onChange={(v) => set({ draft: v === "yes" ? "no" : "yes" })} />
			</Field>
		</>
	);
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
	return (
		<section id={id} className="ed-group">
			<h3 className="ed-group-title">{title}</h3>
			{children}
		</section>
	);
}

const NavList = ({ items, onChange, addLabel }: { items: { label: string; href: string }[]; onChange: (v: { label: string; href: string }[]) => void; addLabel: string }) => (
	<ListEditor
		items={items}
		onChange={onChange}
		title={(n) => n.label || "Link"}
		make={() => ({ label: "New link", href: "/" })}
		addLabel={addLabel}
		render={(n, s) => (
			<>
				<Field label="Label">
					<Text value={n.label} onChange={(label) => s({ label })} />
				</Field>
				<Field label="Link">
					<LinkInput value={n.href} onChange={(href) => s({ href })} />
				</Field>
			</>
		)}
	/>
);

export function SitePanel({ site, change }: { site: SiteProps; change: (fn: (s: { site: SiteProps }) => { site: SiteProps }) => void }) {
	const set = (patch: Partial<SiteProps>) => change((d) => ({ site: { ...d.site, ...patch } }));
	const { upload } = useEd();
	const h = site.header ?? {};
	const f = site.footer ?? {};
	const setH = (patch: Partial<NonNullable<SiteProps["header"]>>) => set({ header: { ...h, ...patch } });
	const setF = (patch: Partial<NonNullable<SiteProps["footer"]>>) => set({ footer: { ...f, ...patch } });
	// Arriving from an "Edit header" / "Edit footer" button: jump to that part.
	useEffect(() => {
		let part: string | null = null;
		try {
			part = sessionStorage.getItem("asoc-site-focus");
			sessionStorage.removeItem("asoc-site-focus");
		} catch {}
		if (part) setTimeout(() => document.getElementById(`ed-site-${part}`)?.scrollIntoView({ block: "start" }), 50);
	}, []);
	return (
		<>
			<nav className="ed-jump">
				{[
					["header", "Header"],
					["footer", "Footer"],
					["announce", "Announcement"],
					["look", "Colours & fonts"],
					["details", "Details"],
				].map(([id, label]) => (
					<button key={id} type="button" onClick={() => document.getElementById(`ed-site-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
						{label}
					</button>
				))}
			</nav>

			<Group id="ed-site-header" title="Header">
				<Field label="Logo">
					<ImagePick value={h.logo ?? ""} onChange={(logo) => setH({ logo: logo || undefined })} upload={upload} />
					{!h.logo && <p className="ed-hint">Using the standard white ASOC logo.</p>}
				</Field>
				<Field label="Logo size">
					<Num value={h.logoHeight ?? 46} onChange={(logoHeight) => setH({ logoHeight })} min={24} max={90} unit="px" />
				</Field>
				<div className="ed-f">
					<span>Menu links</span>
					<NavList items={site.nav} onChange={(nav) => set({ nav })} addLabel="Add menu link" />
				</div>
				<Field label="Menu position">
					<Seg value={h.navAlign ?? "right"} options={[["right", "Logo left, menu right"], ["center", "Centred"]]} onChange={(v) => setH({ navAlign: v === "center" ? "center" : undefined })} />
				</Field>
				<Field label="Sign-up button">
					<Seg value={h.button === false ? "off" : "on"} options={[["on", "Show"], ["off", "Hide"]]} onChange={(v) => setH({ button: v === "off" ? false : undefined })} />
				</Field>
				{h.button !== false && (
					<>
						<Field label="Button text">
							<Text value={site.membershipLabel} onChange={(membershipLabel) => set({ membershipLabel })} />
						</Field>
						<Field label="Button link">
							<LinkInput value={site.membershipUrl} onChange={(membershipUrl) => set({ membershipUrl })} />
						</Field>
					</>
				)}
				<div className="ed-f">
					<span>Background</span>
					<ColorPick value={h.bg ?? ""} none="Default (see-through navy)" onChange={(bg) => setH({ bg: bg || undefined })} />
				</div>
				<div className="ed-f">
					<span>Menu text colour</span>
					<ColorPick value={h.text ?? ""} none="Default (white)" onChange={(text) => setH({ text: text || undefined })} />
				</div>
				<Field label="When scrolling">
					<Seg value={h.sticky === false ? "off" : "on"} options={[["on", "Stays at the top"], ["off", "Scrolls away"]]} onChange={(v) => setH({ sticky: v === "off" ? false : undefined })} />
				</Field>
			</Group>

			<Group id="ed-site-footer" title="Footer">
				<Field label="Logo and name">
					<Seg
						value={f.showLogo === false && f.showName === false ? "none" : f.showLogo === false ? "name" : f.showName === false ? "logo" : "both"}
						options={[["both", "Both"], ["logo", "Logo"], ["name", "Name"], ["none", "Neither"]]}
						onChange={(v) => setF({ showLogo: v === "both" || v === "logo" ? undefined : false, showName: v === "both" || v === "name" ? undefined : false })}
					/>
				</Field>
				{f.showLogo !== false && (
					<Field label="Footer logo">
						<ImagePick value={f.logo ?? ""} onChange={(logo) => setF({ logo: logo || undefined })} upload={upload} />
						{!f.logo && <p className="ed-hint">Using the standard white ASOC logo.</p>}
					</Field>
				)}
				<div className="ed-f">
					<span>Background</span>
					<ColorPick value={f.bg ?? ""} none="Default (navy)" onChange={(bg) => setF({ bg: bg || undefined })} />
				</div>
				<Field label="Social links">
					<Seg value={f.showSocials === false ? "off" : "on"} options={[["on", "Show"], ["off", "Hide"]]} onChange={(v) => setF({ showSocials: v === "off" ? false : undefined })} />
				</Field>
				{f.showSocials !== false && (
					<div className="ed-f">
						<ListEditor
							items={site.socials}
							onChange={(socials) => set({ socials })}
							title={(n) => n.name || "Link"}
							make={() => ({ name: "", url: "" })}
							addLabel="Add social link"
							render={(n, s) => (
								<>
									<Field label="Name">
										<Text value={n.name} onChange={(name) => s({ name })} />
									</Field>
									<Field label="Link">
										<Text value={n.url} onChange={(url) => s({ url })} />
									</Field>
								</>
							)}
						/>
					</div>
				)}
				<Field label="Email address in the footer">
					<Seg value={f.showEmail === false ? "off" : "on"} options={[["on", "Show"], ["off", "Hide"]]} onChange={(v) => setF({ showEmail: v === "off" ? false : undefined })} />
				</Field>
				<div className="ed-f">
					<span>Extra footer links</span>
					<NavList items={f.links ?? []} onChange={(links) => setF({ links })} addLabel="Add footer link" />
				</div>
				<Field label="Bottom line (after © year and name)">
					<Text value={f.note ?? "Student-run at the Australian National University."} onChange={(note) => setF({ note })} />
				</Field>
				<p className="ed-hint">The Privacy and Committee login links always stay in the footer.</p>
			</Group>

			<Group id="ed-site-announce" title="Announcement bar">
				<Seg value={site.announcement?.on ? "on" : "off"} options={[["off", "Off"], ["on", "On"]]} onChange={(v) => set({ announcement: { text: "", url: "", ...site.announcement, on: v === "on" } })} />
				{site.announcement?.on && (
					<>
						<Field label="Text">
							<Text value={site.announcement.text} onChange={(text) => set({ announcement: { ...site.announcement!, text } })} placeholder="e.g. Tickets for the Annual Ball are on sale" />
						</Field>
						<Field label="Link (optional)">
							<LinkInput value={site.announcement.url} onChange={(url) => set({ announcement: { ...site.announcement!, url } })} />
						</Field>
					</>
				)}
			</Group>

			<Group id="ed-site-look" title="Colours & fonts">
				<div className="ed-palette">
					{(
						[
							["navy", "Main (navy)", "#0f2037"],
							["navy2", "Second (blue)", "#1d3557"],
							["sage", "Sage", "#d9e3dd"],
							["mist", "Grey", "#dbdee1"],
							["accent", "Accent (announcement)", "#f6c453"],
						] as const
					).map(([k, name, def]) => (
						<label key={k} className="ed-palette-row">
							<input type="color" value={site.palette?.[k] || def} onChange={(e) => set({ palette: { ...site.palette, [k]: e.currentTarget.value } })} />
							<span>{name}</span>
							{site.palette?.[k] && (
								<button type="button" className="ed-linkbtn blue" onClick={() => set({ palette: { ...site.palette, [k]: "" } })}>
									Reset
								</button>
							)}
						</label>
					))}
				</div>
				<Field label="Heading font">
					<select className="ed-input" value={site.fonts?.heading ?? "Playfair Display"} onChange={(e) => set({ fonts: { ...site.fonts, heading: e.currentTarget.value } })}>
						{Object.keys(FONTS).map((x) => (
							<option key={x} value={x}>
								{x}
							</option>
						))}
					</select>
				</Field>
				<Field label="Body font">
					<select className="ed-input" value={site.fonts?.body ?? "Lato"} onChange={(e) => set({ fonts: { ...site.fonts, body: e.currentTarget.value } })}>
						{Object.keys(FONTS).map((x) => (
							<option key={x} value={x}>
								{x}
							</option>
						))}
					</select>
				</Field>
			</Group>

			<Group id="ed-site-details" title="Society details">
				<Field label="Society name">
					<Text value={site.siteName} onChange={(siteName) => set({ siteName })} />
				</Field>
				<Field label="Tagline (used by Google)">
					<Text value={site.tagline} onChange={(tagline) => set({ tagline })} />
				</Field>
				<Field label="General email">
					<Text value={site.generalEmail} onChange={(generalEmail) => set({ generalEmail })} />
				</Field>
				<Field label="Sponsorship email">
					<Text value={site.sponsorshipEmail} onChange={(sponsorshipEmail) => set({ sponsorshipEmail })} />
				</Field>
				<Field label="Address">
					<Text area value={site.location} onChange={(location) => set({ location })} />
				</Field>
			</Group>
		</>
	);
}
