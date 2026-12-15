/**
 * Renders pages for visitors (at build time) and for the editor (live, with editing
 * decorations added around each block). Both use these same components, so the editor
 * shows exactly what will be published.
 */
import type { CSSProperties, ReactNode } from "react";
import { endKey, fmtDate, fmtRange, nowKey, yearOf } from "./dates";
import { Chrome, ext, imgSrc, initials, type EventSummary, type Metadata } from "./chrome";
import { COLS, GAP, ROW, mobileGaps, mobileOrder, rowsOf, type Block, type EventDoc, type PageDoc, type Section } from "./model";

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

export function blockStyle(b: Block, order: number, gap = 0): CSSProperties {
	return {
		"--mt": gap,
		"--x": b.x + 1,
		"--w": b.w,
		"--y": b.y + 1,
		"--h": b.h,
		"--z": b.z ?? 1,
		"--o": order,
		"--ar": ((b.w * DESKTOP_STEP - GAP) / (b.h * ROW)).toFixed(3),
	} as CSSProperties;
}

export function blockClass(b: Block) {
	return cx("blk", `blk-${b.type}`, b.type === "text" && b.valign && b.valign !== "top" && `v-${b.valign}`);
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
				<img src={imgSrc(b.src)} alt={b.alt} loading="lazy" />
			) : (
				<div className="img-empty">{editing ? "Double-click to add an image" : ""}</div>
			);
			return (
				<div className={cx("img", `fit-${b.fit}`, `shape-${b.shape}`, b.frame && "framed")}>
					{b.link && !editing ? (
						<a href={b.link} {...ext(b.link)}>
							{img}
						</a>
					) : (
						img
					)}
				</div>
			);
		}
		case "button": {
			const cls = ({ pill: "btn btn-pill", "pill-navy": "btn btn-pill-dark btn-sans", navy: "btn btn-dark", outline: "btn btn-outline" } as Record<string, string>)[b.style];
			return (
				<div className="bt" style={{ textAlign: b.align }}>
					<a className={cls ?? "btn btn-pill"} href={b.url || "#"} {...ext(b.url)}>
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
	return cx("sec", BG_CLASS[s.bg] ?? "on-navy", photo && `ov-${s.overlay}`, `pt-${s.padTop}`, `pb-${s.padBottom}`, s.height !== "auto" && `ht-${s.height}`);
}
export function sectionStyle(s: Section): CSSProperties | undefined {
	return s.bg.startsWith("photo") && s.image ? { backgroundImage: `url('${imgSrc(s.image)}')` } : undefined;
}

export function SectionView({ s, meta, wrap = plainWrapper, extraRows = 0, gridRef, children }: { s: Section; meta: Metadata; wrap?: BlockWrapper; extraRows?: number; gridRef?: (el: HTMLDivElement | null) => void; children?: ReactNode }) {
	const ordered = mobileOrder(s.blocks);
	const order = new Map(ordered.map((b, i) => [b.id, i]));
	const gaps = mobileGaps(ordered);
	return (
		<section className={sectionClass(s)} style={sectionStyle(s)} data-sid={s.id}>
			<div className="wrap">
				<div className="g" ref={gridRef} style={{ "--rows": rowsOf(s) + extraRows } as CSSProperties}>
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
