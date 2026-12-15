/**
 * Renders pages for visitors (at build time) and for the editor (live, with editing
 * decorations added around each block). Both use these same components, so the editor
 * shows exactly what will be published.
 */
import type { CSSProperties, ReactNode } from "react";
import { endKey, fmtDate, fmtRange, nowKey, yearOf } from "./dates";
import { Chrome, ext, imgSrc, initials, type EventSummary, type Metadata, type SiteProps } from "./chrome";
import { COLS, GAP, ROW, mobileGaps, mobileOrder, mobileRows, rowsOf, type Block, type EventDoc, type PageDoc, type Section } from "./model";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export const BG_CLASS: Record<string, string> = {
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

/* ---------------- Blocks ---------------- */

const DESKTOP_STEP = (1128 + GAP) / COLS; // column pitch at full width, for image proportions on phones

const safeColor = (v?: string) => (v && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|transparent|var\(--[\w-]+\))$/i.test(v.trim()) ? v.trim() : undefined);

export function blockStyle(b: Block, order: number, gap = 0): CSSProperties {
	const d = b.design ?? {};
	const st: Record<string, string | number | undefined> = {
		"--x": b.x + 1,
		"--w": b.w,
		"--y": b.y + 1,
		"--h": b.h,
		"--z": b.z ?? 1,
		"--o": order,
		"--mt": gap,
		"--ar": ((b.w * DESKTOP_STEP - GAP) / (b.h * ROW)).toFixed(3),
	};
	if (b.m) Object.assign(st, { "--mx": b.m.x + 1, "--mw": b.m.w, "--my": b.m.y + 1, "--mh": b.m.h });
	if (b.mt?.scale && b.mt.scale !== 1) st["--ms"] = b.mt.scale;
	if (safeColor(d.bg)) st.background = safeColor(d.bg);
	if (d.radius) st.borderRadius = d.radius;
	if (d.pad) st.padding = d.pad;
	if (safeColor(d.border)) st.border = `1px solid ${safeColor(d.border)}`;
	if (d.shadow) st.boxShadow = "0 10px 30px rgba(0, 0, 0, .25)";
	if (d.opacity != null && d.opacity < 1) st.opacity = d.opacity;
	if (d.radius && (b.type === "image" || b.type === "video" || b.type === "map" || b.type === "gallery")) st.overflow = "hidden";
	return st as CSSProperties;
}

export function blockClass(b: Block) {
	return cx(
		"blk",
		`blk-${b.type}`,
		b.type === "text" && b.valign && b.valign !== "top" && `v-${b.valign}`,
		b.hide === "desktop" && "hide-d",
		b.hide === "phone" && "hide-m",
		b.anim && `anim anim-${b.anim}`,
		b.pin && "pin",
		b.mt?.align && `m-al-${b.mt.align}`,
	);
}

/** YouTube / Vimeo page links become their embeddable player URLs. */
export function videoEmbed(url: string): string | null {
	const u = url.trim();
	let m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
	if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
	m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
	if (m) return `https://player.vimeo.com/video/${m[1]}`;
	return null;
}

const SOCIAL_ICONS: Record<string, string> = {
	instagram: "M12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm0 7.6a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm4.8-8.9a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2zM20 7.2c0-1.6-.6-2.9-1.6-3.7C17.6 2.6 16.3 2 14.7 2H9.3C7.7 2 6.4 2.6 5.6 3.4 4.6 4.3 4 5.6 4 7.2v9.6c0 1.6.6 2.9 1.6 3.8.9.8 2.1 1.4 3.7 1.4h5.4c1.6 0 2.9-.6 3.7-1.4 1-.9 1.6-2.2 1.6-3.8V7.2zm-1.6 9.6c0 1.1-.4 2-1 2.6-.6.6-1.5.9-2.7.9H9.3c-1.2 0-2.1-.3-2.7-.9-.6-.6-1-1.5-1-2.6V7.2c0-1.1.4-2 1-2.6.6-.6 1.5-.9 2.7-.9h5.4c1.2 0 2.1.3 2.7.9.6.6 1 1.5 1 2.6v9.6z",
	linkedin: "M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4V21H3V9.75zM9.5 9.75h3.8v1.6h.05c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.78 2.65 4.78 6.1V21h-4v-5c0-1.2 0-2.73-1.66-2.73-1.67 0-1.93 1.3-1.93 2.64V21H9.5V9.75z",
	facebook: "M14 8.5V6.6c0-.8.2-1.3 1.4-1.3H17V2.2c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.6v3.3h2.7V22H14v-10.2h2.7l.4-3.3H14z",
	linktree: "M13.5 7.2l3.3-3.4 1.9 2-3.5 3.3h4.9v2.8h-4.9l3.5 3.4-1.9 1.9-4.7-4.7-4.7 4.7-1.9-1.9 3.5-3.4H4.1V9.1H9L5.5 5.8l1.9-2 3.3 3.4V2.5h2.8v4.7zm-2.8 8h2.8V22h-2.8v-6.8z",
	email: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2.2V17h16V7.2l-8 5.3-8-5.3zM5.6 7 12 11.2 18.4 7H5.6z",
	link: "M10.6 13.4a1 1 0 0 1 0-1.4l3.6-3.6a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zM8.5 19a4.5 4.5 0 0 1-3.2-7.7l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1a2.5 2.5 0 0 0 3.5 3.5l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1A4.5 4.5 0 0 1 8.5 19zm7.4-5a1 1 0 0 1-.7-1.7l2.1-2.1a2.5 2.5 0 0 0-3.5-3.5l-2.1 2.1a1 1 0 1 1-1.4-1.4l2.1-2.1a4.5 4.5 0 0 1 6.4 6.4l-2.1 2.1a1 1 0 0 1-.8.2z",
};
const iconFor = (name: string) => {
	const n = name.toLowerCase();
	return SOCIAL_ICONS[Object.keys(SOCIAL_ICONS).find((k) => n.includes(k)) ?? "link"];
};
export function socialLinks(site: SiteProps) {
	return [...site.socials.map((s) => ({ name: s.name, url: s.url })), { name: "Email", url: `mailto:${site.generalEmail}` }];
}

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

// Moves events to "Past" in the visitor's browser once they end, even if nobody has published since.
const recheck = `(function(){var now=new Date(Date.now()+10*3600e3).toISOString().slice(0,16);var up=document.getElementById('upcoming');if(!up)return;var moved=0;[].slice.call(up.querySelectorAll('.event-card')).forEach(function(c){if(c.dataset.end<now){c.remove();moved++;}});if(moved&&!up.children.length)document.getElementById('no-upcoming').hidden=false;})();`;
const sendMail = `(function(){var f=document.getElementById('contact-form');if(!f)return;f.addEventListener('submit',function(e){e.preventDefault();var v=function(n){return f.elements[n].value.trim();};var body=v('message')+'\\n\\n— '+v('first')+' '+v('last')+' ('+v('email')+')';location.href='mailto:'+f.dataset.to+'?subject='+encodeURIComponent(v('subject'))+'&body='+encodeURIComponent(body);});})();`;

/** What a block shows inside its grid cell. */
export function BlockContent({ b, meta }: { b: Block; meta: Metadata }) {
	const editing = !!meta.editing;
	switch (b.type) {
		case "text":
			return <div className="tx" dangerouslySetInnerHTML={{ __html: b.html }} />;
		case "image": {
			const img = b.src ? (
				<img src={imgSrc(b.src)} alt={b.alt} loading="lazy" style={b.focus ? { objectPosition: b.focus } : undefined} />
			) : (
				<div className="img-empty">{editing ? "Double-click to add an image" : ""}</div>
			);
			return (
				<div className={cx("img", `fit-${b.fit}`, `shape-${b.shape}`, b.frame && "framed")}>
					{b.link && !editing ? (
						<a href={b.link} {...(b.newTab ? { target: "_blank", rel: "noopener" } : ext(b.link))}>
							{img}
						</a>
					) : (
						img
					)}
					{b.overlay && b.overlay.opacity > 0 && safeColor(b.overlay.color) && <span className="img-overlay" style={{ background: safeColor(b.overlay.color), opacity: b.overlay.opacity }} />}
					{b.caption ? <span className="img-caption">{b.caption}</span> : null}
				</div>
			);
		}
		case "button": {
			const cls = ({ pill: "btn btn-pill", "pill-navy": "btn btn-pill-dark btn-sans", navy: "btn btn-dark", outline: "btn btn-outline" } as Record<string, string>)[b.style];
			return (
				<div className="bt" style={{ textAlign: b.align }}>
					<a className={cls ?? "btn btn-pill"} href={b.url || "#"} {...(b.newTab ? { target: "_blank", rel: "noopener" } : ext(b.url))}>
						{b.label}
					</a>
				</div>
			);
		}
		case "accordion":
			return (
				<div className="accs">
					{b.items.map((it, i) => (
						<details key={i} className="acc" open={editing || it.open}>
							<summary>{it.title}</summary>
							<div className={cx("acc-body tx", b.columns === 2 && "two")} dangerouslySetInnerHTML={{ __html: it.html }} />
						</details>
					))}
				</div>
			);
		case "committee":
			return (
				<div className="committee-grid">
					{b.members.map((m, i) => (
						<div className="member" key={i}>
							{m.photo ? (
								<img className="photo" src={imgSrc(m.photo)} alt={m.name} loading="lazy" />
							) : (
								<div className="ph" aria-hidden="true">
									{initials(m.name)}
								</div>
							)}
							<h3>{m.name}</h3>
							<p className="role">{m.role}</p>
							{m.linkedin && (
								<a className="btn btn-pill-dark btn-sans" href={m.linkedin} target="_blank" rel="noopener">
									LinkedIn
								</a>
							)}
						</div>
					))}
				</div>
			);
		case "cards":
			return (
				<div className="cards">
					{b.items.map((c, i) => (
						<a className="card" key={i} href={c.url || "#"} {...ext(c.url)}>
							{c.image && <img src={imgSrc(c.image)} alt="" loading="lazy" />}
							<h3>{c.title}</h3>
							{c.text ? <p>{c.text}</p> : null}
						</a>
					))}
				</div>
			);
		case "events": {
			const events = [...meta.events].sort((a, z) => z.start.localeCompare(a.start));
			const now = nowKey();
			const isPast = (e: EventSummary) => endKey(e.start, e.end) < now;
			const upcoming = events.filter((e) => !isPast(e)).reverse();
			const past = events.filter(isPast);
			const years = [...new Set(past.map((e) => yearOf(e.start)))];
			if (b.show === "next") {
				const n = Math.max(1, b.limit ?? 3);
				return (
					<div className="evs evs-next">
						{b.upcomingTitle && <h2>{b.upcomingTitle}</h2>}
						<div className="event-list" id="upcoming" data-limit={n}>
							{upcoming.slice(0, n).map((e) => (
								<EventCard key={e.id} e={e} />
							))}
						</div>
						<div id="no-upcoming" hidden={upcoming.length > 0}>
							<div className="empty" dangerouslySetInnerHTML={{ __html: b.emptyHtml }} />
							{b.pastTitle && <h3 className="recent-h">{b.pastTitle}</h3>}
							<div className="event-list">
								{past.slice(0, n).map((e) => (
									<EventCard key={e.id} e={e} />
								))}
							</div>
						</div>
						{!editing && <script dangerouslySetInnerHTML={{ __html: recheck }} />}
					</div>
				);
			}
			return (
				<div className="evs">
					<h2>{b.upcomingTitle}</h2>
					<div className="event-list" id="upcoming">
						{upcoming.map((e) => (
							<EventCard key={e.id} e={e} />
						))}
					</div>
					<div className="empty" id="no-upcoming" hidden={upcoming.length > 0} dangerouslySetInnerHTML={{ __html: b.emptyHtml }} />
					<h2 style={{ marginTop: 96 }}>{b.pastTitle}</h2>
					<p style={{ color: "var(--muted)" }}>{b.pastIntro}</p>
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
					{!editing && <script dangerouslySetInnerHTML={{ __html: recheck }} />}
				</div>
			);
		}
		case "video": {
			const src = videoEmbed(b.url);
			return (
				<div className="vid">
					{src ? (
						<iframe src={src} title={b.title || "Video"} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen style={editing ? { pointerEvents: "none" } : undefined} />
					) : (
						<div className="img-empty">{editing ? "Paste a YouTube or Vimeo link in the panel" : ""}</div>
					)}
				</div>
			);
		}
		case "gallery": {
			const imgs = b.images.filter((i) => i.src);
			if (!imgs.length) return <div className="img-empty">{editing ? "Add photos in the panel" : ""}</div>;
			if (b.layout === "slideshow")
				return (
					<div className="slides" data-slides>
						{imgs.map((i, n) => (
							<img key={n} src={imgSrc(i.src)} alt={i.alt} loading="lazy" className={n === 0 ? "on" : undefined} />
						))}
						{imgs.length > 1 && (
							<>
								<button type="button" className="sl-prev" aria-label="Previous photo">
									‹
								</button>
								<button type="button" className="sl-next" aria-label="Next photo">
									›
								</button>
							</>
						)}
					</div>
				);
			return (
				<div className="gal" style={{ gridTemplateColumns: `repeat(${Math.max(1, b.columns)}, 1fr)`, gap: b.gap }}>
					{imgs.map((i, n) => (
						<img key={n} src={imgSrc(i.src)} alt={i.alt} loading="lazy" />
					))}
				</div>
			);
		}
		case "line": {
			const border = `${b.thickness}px ${b.style} ${safeColor(b.color) ?? "currentColor"}`;
			return <div className="ln" style={b.direction === "vertical" ? { borderLeft: border, height: "100%", width: 0, margin: "0 auto" } : { borderTop: border, width: "100%" }} />;
		}
		case "quote":
			return (
				<figure className="qt" style={{ textAlign: b.align }}>
					<blockquote>{b.text}</blockquote>
					{b.cite ? <figcaption>— {b.cite}</figcaption> : null}
				</figure>
			);
		case "social":
			return (
				<div className="soc" style={{ justifyContent: b.align === "center" ? "center" : b.align === "right" ? "flex-end" : "flex-start" }}>
					{socialLinks(meta.site).map((l) => (
						<a key={l.name} href={l.url} aria-label={l.name} {...ext(l.url)} style={{ color: safeColor(b.color) }}>
							<svg viewBox="0 0 24 24" width={b.size} height={b.size} aria-hidden="true">
								<path d={iconFor(l.name)} fill="currentColor" />
							</svg>
						</a>
					))}
				</div>
			);
		case "map":
			return (
				<div className="vid">
					{b.address ? (
						<iframe
							title={`Map: ${b.address}`}
							loading="lazy"
							src={`https://maps.google.com/maps?q=${encodeURIComponent(b.address)}&z=${b.zoom || 15}&output=embed`}
							style={editing ? { pointerEvents: "none" } : undefined}
						/>
					) : (
						<div className="img-empty">{editing ? "Type an address in the panel" : ""}</div>
					)}
				</div>
			);
		case "embed":
			return b.html ? (
				<div className="emb" style={editing ? { pointerEvents: "none" } : undefined} dangerouslySetInnerHTML={{ __html: b.html }} />
			) : (
				<div className="img-empty">{editing ? "Paste embed code in the panel" : ""}</div>
			);
		case "shape":
			return <div className={`shp shp-${b.shape}`} style={{ background: safeColor(b.color) ?? "var(--sage)" }} />;
		case "form": {
			const to = b.email || meta.site.generalEmail;
			return (
				<div>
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
					{!editing && <script dangerouslySetInnerHTML={{ __html: sendMail }} />}
				</div>
			);
		}
	}
}

/* ---------------- Sections ---------------- */

export type BlockWrapper = (b: Block, props: { className: string; style: CSSProperties; children: ReactNode }) => ReactNode;
const plainWrapper: BlockWrapper = (b, { className, style, children }) => (
	<div key={b.id} className={className} style={style}>
		{children}
	</div>
);

export function sectionClass(s: Section) {
	const photo = s.bg.startsWith("photo");
	return cx(
		"sec",
		BG_CLASS[s.bg] ?? "on-navy",
		photo && `ov-${s.overlay}`,
		`pt-${s.padTop}`,
		`pb-${s.padBottom}`,
		s.height !== "auto" && `ht-${s.height}`,
		s.divider && s.divider !== "none" && "has-div",
		s.mb?.hide && "m-nobg",
		s.mb?.padTop && `mpt-${s.mb.padTop}`,
		s.mb?.padBottom && `mpb-${s.mb.padBottom}`,
	);
}
/** Sections with a shaped bottom edge paint their background on a separate layer, so only the background is cut. */
const DividerBg = ({ s }: { s: Section }) =>
	s.divider && s.divider !== "none" ? <div aria-hidden className={cx("sec-bg", BG_CLASS[s.bg] ?? "on-navy", s.bg.startsWith("photo") && `ov-${s.overlay}`, `div-${s.divider}`, s.mb?.hide && "m-nobg")} style={sectionStyle(s)} /> : null;
export function sectionStyle(s: Section): CSSProperties | undefined {
	const st: Record<string, string> = {};
	if (s.mb?.pos) st["--mbp"] = s.mb.pos;
	if (s.mb?.size && s.mb.size !== 100) st["--mbs"] = `${s.mb.size}%`;
	if (s.bg.startsWith("photo") && s.image) {
		st.backgroundImage = `url('${imgSrc(s.image)}')`;
		if (s.bgPos) st.backgroundPosition = s.bgPos;
	}
	return Object.keys(st).length ? (st as CSSProperties) : undefined;
}

export function SectionView({ s, meta, wrap = plainWrapper, extraRows = 0, gridRef, children }: { s: Section; meta: Metadata; wrap?: BlockWrapper; extraRows?: number; gridRef?: (el: HTMLDivElement | null) => void; children?: ReactNode }) {
	const ordered = mobileOrder(s.blocks);
	const order = new Map(ordered.map((b, i) => [b.id, i]));
	const gaps = mobileGaps(ordered);
	return (
		<section className={sectionClass(s)} style={s.divider && s.divider !== "none" ? undefined : sectionStyle(s)} data-sid={s.id}>
			<DividerBg s={s} />
			<div className={cx("wrap", s.width === "full" && "full")}>
				<div className={cx("g", s.mobile && "mgrid")} ref={gridRef} style={{ "--rows": rowsOf(s) + extraRows, "--mrows": mobileRows(s) } as CSSProperties}>
					{s.blocks.map((b) => wrap(b, { className: blockClass(b), style: blockStyle(b, order.get(b.id) ?? 0, gaps.get(b.id) ?? 0), children: <BlockContent b={b} meta={meta} /> }))}
				</div>
			</div>
			{children}
		</section>
	);
}

export function PageView({ doc, meta }: { doc: PageDoc; meta: Metadata }) {
	return (
		<Chrome meta={meta}>
			{doc.sections.map((s) => (
				<SectionView key={s.id} s={s} meta={meta} />
			))}
		</Chrome>
	);
}

/* ---------------- Events ---------------- */

export function EventBody({ doc, body, meta }: { doc: EventDoc; body: ReactNode; meta: Metadata }) {
	const { title, start, end, location, image, ticketUrl, instagramUrl, gallery } = doc.details;
	const upcoming = start ? endKey(start, end) >= nowKey() : true;
	return (
		<section className="sec on-navy pt-normal pb-normal">
			<div className="wrap">
				<a className="back" href="/events">
					← All events
				</a>
				<div className={cx("event-detail", !image && "solo")}>
					{image && (
						<div>
							<img className="poster" src={imgSrc(image)} alt={`${title} poster`} />
						</div>
					)}
					<div>
						{upcoming ? <span className="badge">Upcoming</span> : <span className="badge" style={{ opacity: 0.7 }}>Past event</span>}
						<h1 style={{ fontSize: "clamp(2rem,3.6vw,3rem)" }}>{title}</h1>
						<ul className="event-meta">
							{start && <li>🗓 {fmtRange(start, end)}</li>}
							{location && <li>📍 {location}</li>}
						</ul>
						{upcoming && ticketUrl && (
							<p>
								<a className="btn btn-pill" href={ticketUrl} target="_blank" rel="noopener">
									Get tickets
								</a>
							</p>
						)}
						<div className="event-body">{body}</div>
						{instagramUrl && (
							<p>
								<a href={instagramUrl} target="_blank" rel="noopener">
									View on Instagram →
								</a>
							</p>
						)}
					</div>
				</div>
				{gallery?.some((g) => g.image) && (
					<div className="gallery">
						{gallery
							.filter((g) => g.image)
							.map((g, i) => (
								<img key={i} src={imgSrc(g.image)} alt="" loading="lazy" />
							))}
					</div>
				)}
			</div>
		</section>
	);
}

export function EventView({ doc, meta }: { doc: EventDoc; meta: Metadata }) {
	return (
		<Chrome meta={meta}>
			<EventBody doc={doc} meta={meta} body={<div className="tx" dangerouslySetInnerHTML={{ __html: doc.body }} />} />
		</Chrome>
	);
}
