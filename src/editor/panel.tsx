/** The settings panel on the right: what the selected block, section, page or event can change. */
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { SiteProps } from "../site/chrome";
import { imgSrc } from "../site/chrome";
import type { Block, EventDoc, PageDoc, Section } from "../site/model";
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
			{value && (
				<button type="button" className="ed-linkbtn" onClick={() => onChange("")}>
					Remove image
				</button>
			)}
			<input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.currentTarget.files?.[0])} />
			{error && <div className="ed-err">{error}</div>}
		</div>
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

export function SectionPanel({ s, change, upload }: { s: Section; change: (fn: (d: PageDoc) => PageDoc) => void; upload: Uploader }) {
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
		</>
	);
}

export function BlockPanel({ doc, bid, change, upload }: { doc: PageDoc; bid: string; change: (fn: (d: PageDoc) => PageDoc) => void; upload: Uploader }) {
	const found = findBlock(doc, bid);
	if (!found) return <p className="ed-hint">This block was removed.</p>;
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
					<Field label="Link when clicked" hint="Optional. A page like /events, or a full web address.">
						<Text value={b.link} onChange={(link) => set({ link } as any)} placeholder="/events" />
					</Field>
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
					<Field label="Link" hint="A page like /events, a web address, or mailto:someone@example.com">
						<Text value={b.url} onChange={(url) => set({ url } as any)} />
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
					<Field label="Upcoming heading">
						<Text value={b.upcomingTitle} onChange={(upcomingTitle) => set({ upcomingTitle } as any)} />
					</Field>
					<div className="ed-f">
						<span>Shown when nothing is upcoming</span>
						<div className="ed-panel-rich">
							<RichText html={b.emptyHtml} autofocus={false} toolbar="below" onChange={(emptyHtml) => set({ emptyHtml } as any)} />
						</div>
					</div>
					<Field label="Past heading">
						<Text value={b.pastTitle} onChange={(pastTitle) => set({ pastTitle } as any)} />
					</Field>
					<Field label="Past intro">
						<Text value={b.pastIntro} onChange={(pastIntro) => set({ pastIntro } as any)} />
					</Field>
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

export function PagePanel({ doc, change }: { doc: PageDoc; change: (fn: (d: PageDoc) => PageDoc) => void }) {
	return (
		<>
			<Field label="Browser tab title">
				<Text value={doc.title} onChange={(title) => change((d) => ({ ...d, title }))} />
			</Field>
			<Field label="Description for Google and link previews">
				<Text area value={doc.description} onChange={(description) => change((d) => ({ ...d, description }))} />
			</Field>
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

export function SitePanel({ site, change }: { site: SiteProps; change: (fn: (s: { site: SiteProps }) => { site: SiteProps }) => void }) {
	const set = (patch: Partial<SiteProps>) => change((d) => ({ site: { ...d.site, ...patch } }));
	return (
		<>
			<Field label="Society name">
				<Text value={site.siteName} onChange={(siteName) => set({ siteName })} />
			</Field>
			<Field label="Tagline (used by Google)">
				<Text value={site.tagline} onChange={(tagline) => set({ tagline })} />
			</Field>
			<div className="ed-f">
				<span>Menu</span>
				<ListEditor
					items={site.nav}
					onChange={(nav) => set({ nav })}
					title={(n) => n.label}
					make={() => ({ label: "New link", href: "/" })}
					addLabel="Add menu link"
					render={(n, s) => (
						<>
							<Field label="Label">
								<Text value={n.label} onChange={(label) => s({ label })} />
							</Field>
							<Field label="Link">
								<Text value={n.href} onChange={(href) => s({ href })} placeholder="/about" />
							</Field>
						</>
					)}
				/>
			</div>
			<Field label="Sign-up button label">
				<Text value={site.membershipLabel} onChange={(membershipLabel) => set({ membershipLabel })} />
			</Field>
			<Field label="Sign-up button link">
				<Text value={site.membershipUrl} onChange={(membershipUrl) => set({ membershipUrl })} />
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
			<div className="ed-f">
				<span>Footer social links</span>
				<ListEditor
					items={site.socials}
					onChange={(socials) => set({ socials })}
					title={(n) => n.name}
					make={() => ({ name: "", url: "" })}
					addLabel="Add link"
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
		</>
	);
}
