/**
 * The building blocks of every page.
 *
 * Sections are containers (background, columns, spacing). Everything inside them —
 * headings, text, buttons, images — is its own block, so editors can drag, reorder,
 * add and delete each element. The same render functions produce the live site
 * (as static HTML) and the editor preview, so what you edit is what goes live.
 */
import type { ComponentConfig, Fields, Slot } from "@puckeditor/core";
import { endKey, fmtDate, nowKey, yearOf } from "./dates";
import { imageField } from "./fields";
import { ext, html, imgSrc, initials, type EventSummary, type Metadata, type Txt } from "./shared";

type Puck = { metadata: Metadata; isEditing: boolean; dragRef: ((el: Element | null) => void) | null };
type P<T> = T & { id?: string; puck: Puck };
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");
const opt = <T extends string>(...pairs: [T, string][]) => pairs.map(([value, label]) => ({ value, label }));

/* ---------------- Shared field shapes ---------------- */

const alignField = {
	type: "radio" as const,
	label: "Alignment",
	options: opt(["inherit", "Auto"], ["left", "Left"], ["center", "Centre"], ["right", "Right"]),
};
const toneField = {
	type: "radio" as const,
	label: "Colour",
	options: opt(["auto", "Normal"], ["muted", "Softer"]),
};

/** Inline rich text: Enter = new paragraph, Shift+Enter = line break, toolbar for bold/italic/links. */
const richBody = (label: string) =>
	({
		type: "richtext" as const,
		label,
		contentEditable: true,
		options: { codeBlock: false, code: false, blockquote: false, horizontalRule: false, heading: { levels: [2, 3] } },
	}) as any;
const richLine = (label: string) =>
	({
		type: "richtext" as const,
		label,
		contentEditable: true,
		options: {
			heading: false,
			bulletList: false,
			orderedList: false,
			listItem: false,
			listKeymap: false,
			blockquote: false,
			codeBlock: false,
			code: false,
			horizontalRule: false,
			textAlign: false,
		},
	}) as any;

/** A heading's paragraphs become line breaks on the live site (a heading can't contain paragraphs). */
function headingHtml(v: string) {
	const parts = [...v.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
	return parts.length ? parts.join("<br>") : v;
}

/* ---------------- Elements ---------------- */

type HeadingProps = { text: Txt; level: "h1" | "h2" | "h3" | "p"; size: string; align: string; tone: string };
export const Heading: ComponentConfig<HeadingProps> = {
	label: "Heading",
	inline: true,
	fields: {
		text: richLine("Text"),
		size: {
			type: "select",
			label: "Size",
			options: opt(["display", "Huge (home banner)"], ["title", "Page title"], ["large", "Large"], ["medium", "Medium"], ["small", "Small"], ["eyebrow", "Small intro line"]),
		},
		level: { type: "select", label: "Heading level (for search engines)", options: opt(["h1", "Main page title (H1)"], ["h2", "Section heading (H2)"], ["h3", "Sub-heading (H3)"], ["p", "Not a heading"]) },
		align: alignField,
		tone: toneField,
	},
	defaultProps: { text: "<p>New heading.</p>", level: "h2", size: "large", align: "inherit", tone: "auto" },
	render: (props) => {
		const { text, level, size, align, tone, puck } = props as unknown as P<HeadingProps>;
		const Tag = level as any;
		const className = cx("el h", `h-${size}`, align !== "inherit" && `a-${align}`, tone === "muted" && "muted");
		if (typeof text === "string") return <Tag ref={puck.dragRef} className={className} dangerouslySetInnerHTML={{ __html: headingHtml(text) }} />;
		return (
			<Tag ref={puck.dragRef} className={className}>
				{text}
			</Tag>
		);
	},
};

type TextProps = { body: Txt; size: string; align: string; tone: string; width: string };
export const Text: ComponentConfig<TextProps> = {
	label: "Text",
	inline: true,
	fields: {
		body: richBody("Text"),
		size: { type: "select", label: "Size", options: opt(["normal", "Normal"], ["small", "Small"], ["lead", "Large, serif"]) },
		align: alignField,
		tone: toneField,
		width: { type: "radio", label: "Width", options: opt(["full", "Full"], ["medium", "Medium"], ["narrow", "Narrow"]) },
	},
	defaultProps: { body: "<p>Write something here.</p>", size: "normal", align: "inherit", tone: "auto", width: "full" },
	render: (props) => {
		const { body, size, align, tone, width, puck } = props as unknown as P<TextProps>;
		return <div ref={puck.dragRef} className={cx("el t", `t-${size}`, align !== "inherit" && `a-${align}`, tone === "muted" && "muted", width !== "full" && `w-${width}`)} {...html(body)} />;
	},
};

type ButtonProps = { label: Txt; url: string; style: string; align: string };
export const Button: ComponentConfig<ButtonProps> = {
	label: "Button",
	inline: true,
	fields: {
		label: { type: "text", label: "Label", contentEditable: true },
		url: { type: "text", label: "Link (e.g. /events or https://…)" },
		style: { type: "select", label: "Style", options: opt(["pill", "White, rounded"], ["pill-navy", "Navy, rounded"], ["navy", "Navy, square"], ["outline", "Outline"]) },
		align: alignField,
	},
	defaultProps: { label: "Learn More", url: "/", style: "pill", align: "inherit" },
	render: (props) => {
		const { label, url, style, align, puck } = props as unknown as P<ButtonProps>;
		const cls = ({ pill: "btn btn-pill", "pill-navy": "btn btn-pill-dark btn-sans", navy: "btn btn-dark", outline: "btn btn-outline" } as Record<string, string>)[style] ?? "btn btn-pill";
		return (
			<div ref={puck.dragRef} className={cx("el b", align !== "inherit" && `a-${align}`)}>
				<a className={cls} href={url || "#"} {...ext(url)}>
					{label}
				</a>
			</div>
		);
	},
};

type ImageProps = { image: string; alt: string; ratio: string; shape: string; size: string; frame: string; link: string; caption: string };
export const Image: ComponentConfig<ImageProps> = {
	label: "Image",
	inline: true,
	fields: {
		image: imageField("Image"),
		alt: { type: "text", label: "Describe the image (for screen readers)" },
		ratio: { type: "select", label: "Shape", options: opt(["original", "Original"], ["landscape", "Landscape"], ["wide", "Wide"], ["portrait", "Portrait"], ["square", "Square"]) },
		shape: { type: "select", label: "Style", options: opt(["plain", "Plain"], ["slant", "Slanted edges"], ["rounded", "Rounded corners"], ["circle", "Circle"]) },
		size: { type: "radio", label: "Size", options: opt(["full", "Full"], ["large", "Large"], ["medium", "Medium"], ["small", "Small"]) },
		frame: { type: "radio", label: "White frame (for logos)", options: opt(["no", "No"], ["yes", "Yes"]) },
		link: { type: "text", label: "Link when clicked (optional)" },
		caption: { type: "text", label: "Caption (optional)" },
	},
	defaultProps: { image: "", alt: "", ratio: "original", shape: "plain", size: "full", frame: "no", link: "", caption: "" },
	render: (props) => {
		const { image, alt, ratio, shape, size, frame, link, caption, puck } = props as unknown as P<ImageProps>;
		const img = image ? <img src={imgSrc(image)} alt={alt} loading="lazy" /> : <div className="i-empty">{puck.isEditing ? "No image yet" : ""}</div>;
		return (
			<figure ref={puck.dragRef as any} className={cx("el i", `r-${ratio}`, `s-${shape}`, `z-${size}`, frame === "yes" && "framed")}>
				{link ? (
					<a href={link} {...ext(link)}>
						{img}
					</a>
				) : (
					img
				)}
				{caption ? <figcaption>{caption}</figcaption> : null}
			</figure>
		);
	},
};

export const Spacer: ComponentConfig<{ size: string }> = {
	label: "Space",
	inline: true,
	fields: { size: { type: "radio", label: "Height", options: opt(["small", "Small"], ["medium", "Medium"], ["large", "Large"]) } },
	defaultProps: { size: "medium" },
	render: (props) => <div ref={(props as any).puck.dragRef} className={cx("el sp", `sp-${props.size}`)} aria-hidden="true" />,
};

type AccProps = { title: Txt; body: Txt; open: string; columns: string };
export const Accordion: ComponentConfig<AccProps> = {
	label: "Expandable item",
	inline: true,
	fields: {
		title: { type: "text", label: "Title", contentEditable: true },
		body: richBody("Content"),
		open: { type: "radio", label: "Open when the page loads", options: opt(["no", "No"], ["yes", "Yes"]) },
		columns: { type: "radio", label: "Content columns", options: opt(["1", "One"], ["2", "Two"]) },
	},
	defaultProps: { title: "New item", body: "<p>Details here.</p>", open: "no", columns: "1" },
	render: (props) => {
		const { title, body, open, columns, puck } = props as unknown as P<AccProps>;
		return (
			<details ref={puck.dragRef as any} className="el acc" open={puck.isEditing || open === "yes"}>
				<summary onClick={puck.isEditing ? (e) => e.preventDefault() : undefined}>{title}</summary>
				<div className={cx("acc-body", columns === "2" && "two")} {...html(body)} />
			</details>
		);
	},
};

/* ---------------- Society blocks ---------------- */

type MemberProps = { photo: string; name: Txt; role: Txt; linkedin: string };
export const Member: ComponentConfig<MemberProps> = {
	label: "Committee member",
	inline: true,
	fields: {
		photo: imageField("Photo"),
		name: { type: "text", label: "Name", contentEditable: true },
		role: { type: "text", label: "Role", contentEditable: true },
		linkedin: { type: "text", label: "LinkedIn link (optional)" },
	},
	defaultProps: { photo: "", name: "Name", role: "Role", linkedin: "" },
	render: (props) => {
		const { photo, name, role, linkedin, puck } = props as unknown as P<MemberProps>;
		return (
			<div ref={puck.dragRef} className="member">
				{photo ? (
					<img className="photo" src={imgSrc(photo)} alt={typeof name === "string" ? name : ""} loading="lazy" />
				) : (
					<div className="ph" aria-hidden="true">
						{initials(typeof name === "string" ? name : "")}
					</div>
				)}
				<h3>{name}</h3>
				<p className="role">{role}</p>
				{linkedin && (
					<a className="btn btn-pill-dark btn-sans" href={linkedin} target="_blank" rel="noopener">
						LinkedIn
					</a>
				)}
			</div>
		);
	},
};

export const CommitteeGrid: ComponentConfig<{ members: Slot }> = {
	label: "Committee grid",
	inline: true,
	fields: { members: { type: "slot", allow: ["Member"] } },
	defaultProps: { members: [{ type: "Member", props: { photo: "", name: "Name", role: "Role", linkedin: "" } }] as any },
	render: (props) => {
		const { members: Members, puck } = props as any;
		return (
			<div ref={puck.dragRef} className="el">
				<Members className="committee-grid" minEmptyHeight={120} />
			</div>
		);
	},
};

type CardProps = { title: Txt; text: Txt; url: string; image: string };
export const Card: ComponentConfig<CardProps> = {
	label: "Link card",
	inline: true,
	fields: {
		title: { type: "text", label: "Title", contentEditable: true },
		text: { type: "textarea", label: "Description", contentEditable: true },
		url: { type: "text", label: "Link" },
		image: imageField("Cover image (optional)"),
	},
	defaultProps: { title: "New card", text: "", url: "", image: "" },
	render: (props) => {
		const { title, text, url, image, puck } = props as unknown as P<CardProps>;
		return (
			<a ref={puck.dragRef as any} className="card" href={url || "#"} {...ext(url)}>
				{image && <img src={imgSrc(image)} alt="" loading="lazy" />}
				<h3>{title}</h3>
				{text ? <p>{text}</p> : null}
			</a>
		);
	},
};

export const CardGrid: ComponentConfig<{ cards: Slot }> = {
	label: "Card grid",
	inline: true,
	fields: { cards: { type: "slot", allow: ["Card"] } },
	defaultProps: { cards: [{ type: "Card", props: { title: "New card", text: "", url: "", image: "" } }] as any },
	render: (props) => {
		const { cards: Cards, puck } = props as any;
		return (
			<div ref={puck.dragRef} className="el">
				<Cards className="cards" minEmptyHeight={120} />
			</div>
		);
	},
};

function EventCard({ e }: { e: EventSummary }) {
	return (
		<a className="event-card" href={`/events/${e.id}`} data-end={endKey(e.start, e.end)}>
			{e.image ? (
				<img className="thumb" src={imgSrc(e.image)} alt="" loading="lazy" />
			) : (
				<div className="thumb ph">
					<img src="/images/site/logo-white.png" alt="" />
				</div>
			)}
			<div className="body">
				<div className="date">{fmtDate(e.start)}</div>
				<h3>{e.title}</h3>
			</div>
		</a>
	);
}

// Re-checks "upcoming" in the visitor's browser, so an event moves to Past even if nobody has published since it ended.
const recheck = `(function(){var now=new Date(Date.now()+10*3600e3).toISOString().slice(0,16);var up=document.getElementById('upcoming');if(!up)return;var moved=0;[].slice.call(up.querySelectorAll('.event-card')).forEach(function(c){if(c.dataset.end<now){c.remove();moved++;}});if(moved&&!up.children.length)document.getElementById('no-upcoming').hidden=false;})();`;

type EvProps = { upcomingTitle: Txt; emptyText: Txt; pastTitle: Txt; pastIntro: Txt };
export const EventsList: ComponentConfig<EvProps> = {
	label: "Events list",
	inline: true,
	fields: {
		upcomingTitle: { type: "text", label: "Upcoming heading", contentEditable: true },
		emptyText: richBody("Shown when nothing is upcoming"),
		pastTitle: { type: "text", label: "Past heading", contentEditable: true },
		pastIntro: { type: "text", label: "Past intro", contentEditable: true },
	},
	defaultProps: {
		upcomingTitle: "Upcoming events.",
		emptyText: "<p>Our next events will be announced here soon.</p>",
		pastTitle: "Past events.",
		pastIntro: "A record of what ASOC has run over the years.",
	},
	render: (props) => {
		const { upcomingTitle, emptyText, pastTitle, pastIntro, puck } = props as unknown as P<EvProps>;
		const events = [...(puck.metadata?.events ?? [])].sort((a, b) => b.start.localeCompare(a.start));
		const now = nowKey();
		const isPast = (e: EventSummary) => endKey(e.start, e.end) < now;
		const upcoming = events.filter((e) => !isPast(e)).reverse();
		const past = events.filter(isPast);
		const years = [...new Set(past.map((e) => yearOf(e.start)))];
		return (
			<div ref={puck.dragRef} className="el">
				<h2>{upcomingTitle}</h2>
				<div className="event-list" id="upcoming">
					{upcoming.map((e) => (
						<EventCard key={e.id} e={e} />
					))}
				</div>
				<div className="empty" id="no-upcoming" hidden={upcoming.length > 0} {...html(emptyText)} />
				<h2 style={{ marginTop: 96 }}>{pastTitle}</h2>
				<p style={{ color: "var(--muted)" }}>{pastIntro}</p>
				{years.map((y) => {
					const list = past.filter((e) => yearOf(e.start) === y);
					return (
						<div className="past-year" data-year={y} key={y}>
							<div className="year-heading">
								<h3>{y}</h3>
								<span>{list.length} events</span>
							</div>
							<div className="event-list">
								{list.map((e) => (
									<EventCard key={e.id} e={e} />
								))}
							</div>
						</div>
					);
				})}
				{!puck.isEditing && <script dangerouslySetInnerHTML={{ __html: recheck }} />}
			</div>
		);
	},
};

const sendMail = `(function(){var f=document.getElementById('contact-form');if(!f)return;f.addEventListener('submit',function(e){e.preventDefault();var v=function(n){return f.elements[n].value.trim();};var body=v('message')+'\\n\\n— '+v('first')+' '+v('last')+' ('+v('email')+')';location.href='mailto:'+f.dataset.to+'?subject='+encodeURIComponent(v('subject'))+'&body='+encodeURIComponent(body);});})();`;

export const ContactForm: ComponentConfig<{ email: string }> = {
	label: "Contact form",
	inline: true,
	fields: { email: { type: "text", label: "Send to (blank = the general email in Site settings)" } },
	defaultProps: { email: "" },
	render: (props) => {
		const { email, puck } = props as unknown as P<{ email: string }>;
		const to = email || puck.metadata?.site.generalEmail;
		return (
			<div ref={puck.dragRef} className="el">
				<form className="contact-form" id="contact-form" data-to={to}>
					<div className="row">
						<label>
							First name <small>(required)</small>
							<input name="first" autoComplete="given-name" required />
						</label>
						<label>
							Last name <small>(required)</small>
							<input name="last" autoComplete="family-name" required />
						</label>
					</div>
					<label>
						Email <small>(required)</small>
						<input name="email" type="email" autoComplete="email" required />
					</label>
					<label>
						Subject <small>(required)</small>
						<input name="subject" required />
					</label>
					<label>
						Message <small>(required)</small>
						<textarea name="message" required></textarea>
					</label>
					<div>
						<button className="btn btn-pill" type="submit">
							Submit
						</button>
					</div>
					<p className="note">Submitting opens your email app with the message addressed to {to}.</p>
				</form>
				{!puck.isEditing && <script dangerouslySetInnerHTML={{ __html: sendMail }} />}
			</div>
		);
	},
};

/* ---------------- Sections ---------------- */

export type SectionProps = {
	background: string;
	image: string;
	overlay: string;
	columns: string;
	split: string;
	valign: string;
	mobileOrder: string;
	width: string;
	align: string;
	spaceTop: string;
	spaceBottom: string;
	height: string;
	col1: Slot;
	col2: Slot;
	col3: Slot;
};

const sectionFields: Fields<SectionProps> = {
	background: {
		type: "select",
		label: "Background",
		options: opt(
			["navy", "Navy"],
			["navy2", "Blue"],
			["sage", "Sage green"],
			["light", "White"],
			["mist", "Light grey"],
			["shapes", "Home banner shapes"],
			["pattern", "ASOC pattern"],
			["photo", "Photo"],
			["photo-fixed", "Photo (stays still on scroll)"],
		),
	},
	image: imageField("Background photo") as any,
	overlay: { type: "radio", label: "Darken photo", options: opt(["light", "A little"], ["strong", "A lot"], ["none", "Not at all"]) },
	columns: { type: "radio", label: "Columns", options: opt(["1", "One"], ["2", "Two"], ["3", "Three"]) },
	split: { type: "radio", label: "Column widths", options: opt(["equal", "Equal"], ["wide-left", "Left wider"], ["wide-right", "Right wider"]) },
	valign: { type: "radio", label: "Line up columns", options: opt(["center", "Middle"], ["top", "Top"]) },
	mobileOrder: { type: "radio", label: "On phones, show first", options: opt(["normal", "Left column"], ["reverse", "Right column"]) },
	width: { type: "radio", label: "Content width", options: opt(["narrow", "Narrow"], ["normal", "Normal"]) },
	align: { type: "radio", label: "Text alignment", options: opt(["left", "Left"], ["center", "Centre"], ["right", "Right"]) },
	height: { type: "radio", label: "Minimum height", options: opt(["auto", "Fit content"], ["short", "Banner"], ["tall", "Full screen"]) },
	spaceTop: { type: "radio", label: "Space above", options: opt(["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]) },
	spaceBottom: { type: "radio", label: "Space below", options: opt(["none", "None"], ["small", "S"], ["normal", "M"], ["large", "L"]) },
	col1: { type: "slot" },
	col2: { type: "slot" },
	col3: { type: "slot" },
};

const sectionDefaults = {
	background: "navy",
	image: "",
	overlay: "light",
	columns: "1",
	split: "equal",
	valign: "center",
	mobileOrder: "normal",
	width: "normal",
	align: "left",
	spaceTop: "normal",
	spaceBottom: "normal",
	height: "auto",
	col1: [],
	col2: [],
	col3: [],
};

const BG_CLASS: Record<string, string> = {
	navy: "on-navy",
	navy2: "on-navy bg-navy2",
	sage: "on-sage",
	light: "on-light",
	mist: "on-mist",
	shapes: "on-mist bg-shapes",
	pattern: "on-navy bg-pattern",
	photo: "on-navy bg-photo",
	"photo-fixed": "on-navy bg-photo fixed",
};

function renderSection(props: any) {
	const p = props as unknown as P<SectionProps> & { col1: any; col2: any; col3: any };
	const photo = p.background.startsWith("photo");
	const n = Number(p.columns) || 1;
	const { col1: C1, col2: C2, col3: C3 } = p;
	const empty = p.puck.isEditing ? 80 : 0;
	return (
		<section
			ref={p.puck.dragRef as any}
			className={cx(
				"sec",
				BG_CLASS[p.background] ?? "on-navy",
				photo && `ov-${p.overlay}`,
				`pt-${p.spaceTop}`,
				`pb-${p.spaceBottom}`,
				`a-${p.align}`,
				p.height !== "auto" && `ht-${p.height}`,
			)}
			style={photo && p.image ? { backgroundImage: `url('${imgSrc(p.image)}')` } : undefined}
		>
			<div className={cx("wrap", p.width === "narrow" && "narrow")}>
				{n === 1 ? (
					<C1 className="col" minEmptyHeight={empty} />
				) : (
					<div className={cx("cols", `cols-${n}`, n === 2 && `split-${p.split}`, `v-${p.valign}`, p.mobileOrder === "reverse" && "m-rev")}>
						<C1 className="col" minEmptyHeight={empty} />
						<C2 className="col" minEmptyHeight={empty} />
						{n === 3 && <C3 className="col" minEmptyHeight={empty} />}
					</div>
				)}
			</div>
		</section>
	);
}

/** Only show the settings that matter for this section's current choices. */
function resolveSectionFields(data: { props: Partial<SectionProps> }) {
	const p = data.props;
	const f: any = { ...sectionFields };
	if (!String(p.background).startsWith("photo")) {
		delete f.image;
		delete f.overlay;
	}
	if (p.columns === "1" || !p.columns) {
		delete f.split;
		delete f.valign;
		delete f.mobileOrder;
	}
	if (p.columns === "3") delete f.split;
	return f;
}

const H = (text: string, size = "large", level = "h2", extra: object = {}) => ({ type: "Heading", props: { text: `<p>${text}</p>`, size, level, align: "inherit", tone: "auto", ...extra } });
const T = (text: string, extra: object = {}) => ({ type: "Text", props: { body: `<p>${text}</p>`, size: "normal", align: "inherit", tone: "auto", width: "full", ...extra } });
const Btn = (label: string, style = "pill", url = "/") => ({ type: "Button", props: { label, url, style, align: "inherit" } });
const Img = (extra: object = {}) => ({ type: "Image", props: { image: "", alt: "", ratio: "landscape", shape: "plain", size: "full", frame: "no", link: "", caption: "", ...extra } });

const section = (label: string, defaults: Record<string, unknown>): ComponentConfig<SectionProps> => ({
	label,
	inline: true,
	fields: sectionFields,
	resolveFields: resolveSectionFields as any,
	defaultProps: { ...sectionDefaults, ...defaults } as any,
	render: renderSection as any,
});

/** Section starting points in the left panel. They are all the same block with different defaults. */
export const sections = {
	Section: section("Section", {}),
	SectionText: section("Heading + text", { col1: [H("A heading."), T("Write something here.")] }),
	SectionSplit: section("Text + image", {
		background: "sage",
		columns: "2",
		col1: [H("Small intro line.", "eyebrow", "p"), H("A short, punchy heading.", "medium"), Btn("Learn More", "navy")],
		col2: [Img()],
	}),
	SectionHeader: section("Page banner", {
		background: "photo",
		image: "/images/site/page-header-crowd.jpg",
		align: "center",
		height: "short",
		spaceTop: "small",
		spaceBottom: "small",
		col1: [H("Page title.", "title", "h1"), T("A short line about this page.", { tone: "muted", width: "medium" })],
	}),
	SectionCta: section("Call to action", {
		align: "center",
		width: "narrow",
		col1: [H("Become a member."), T("A sentence on why.", { size: "small", tone: "muted" }), Btn("Sign Up")],
	}),
	SectionColumns: section("Three columns", {
		columns: "3",
		valign: "top",
		col1: [H("First.", "small", "h3"), T("Text.")],
		col2: [H("Second.", "small", "h3"), T("Text.")],
		col3: [H("Third.", "small", "h3"), T("Text.")],
	}),
};

export const elements = { Heading, Text, Button, Image, Spacer, Accordion };
export const society = { CommitteeGrid, Member, CardGrid, Card, EventsList, ContactForm };
