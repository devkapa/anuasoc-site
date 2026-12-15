import type { ComponentConfig } from "@puckeditor/core";
import { endKey, fmtDate, fmtRange, nowKey, yearOf } from "./dates";
import { area, imageField, link, rich, text } from "./fields";
import { Emph, ext, html, imgSrc, initials, type EventSummary, type Metadata, type Txt } from "./shared";

type Ctx = { puck: { metadata: Metadata } };
const meta = (p: unknown) => (p as Ctx).puck?.metadata;

export const HomeHero: ComponentConfig<{ title: Txt; subtitle: Txt }> = {
	label: "Home banner",
	fields: { title: text("Title"), subtitle: text("Second line") },
	defaultProps: { title: "The ANU Actuarial Society.", subtitle: "Connecting ANU students to the actuarial world." },
	render: ({ title, subtitle }) => (
		<section className="hero">
			<div className="wrap">
				<h1>
					{title}
					<br />
					{subtitle}
				</h1>
			</div>
		</section>
	),
};

export const Intro: ComponentConfig<{ text: Txt }> = {
	label: "Intro paragraph",
	fields: { text: rich("Text") },
	defaultProps: { text: "<p>Write something here.</p>" },
	render: ({ text }) => (
		<section className="intro" aria-label="About ASOC">
			<div className="wrap" {...html(text)} />
		</section>
	),
};

export const Feature: ComponentConfig<{
	eyebrow: Txt;
	title: Txt;
	buttonLabel: Txt;
	buttonUrl: string;
	image: string;
	background: "sage" | "light" | "navy";
	imageSide: "right" | "left";
}> = {
	label: "Feature with image",
	fields: {
		eyebrow: text("Small heading"),
		title: text("Title"),
		buttonLabel: text("Button label"),
		buttonUrl: link("Button link"),
		image: imageField("Image"),
		background: {
			type: "radio",
			label: "Background",
			options: [
				{ label: "Sage", value: "sage" },
				{ label: "White", value: "light" },
				{ label: "Navy", value: "navy" },
			],
		},
		imageSide: {
			type: "radio",
			label: "Image on the",
			options: [
				{ label: "Right", value: "right" },
				{ label: "Left", value: "left" },
			],
		},
	},
	defaultProps: {
		eyebrow: "Small heading",
		title: "A short, punchy title.",
		buttonLabel: "Learn More",
		buttonUrl: "/about",
		image: "",
		background: "sage",
		imageSide: "right",
	},
	render: ({ eyebrow, title, buttonLabel, buttonUrl, image, background, imageSide }) => (
		<section className={`section feature on-${background}${imageSide === "left" ? " flip" : ""}`}>
			<div className="wrap">
				<div className="text">
					<p className="eyebrow">{eyebrow}</p>
					<h2>{title}</h2>
					{buttonUrl && (
						<a className={`btn ${background === "navy" ? "btn-pill" : "btn-dark"}`} href={buttonUrl} {...ext(buttonUrl)}>
							{buttonLabel}
						</a>
					)}
				</div>
				{image ? <img src={imgSrc(image)} alt="" loading="lazy" /> : <div />}
			</div>
		</section>
	),
};

export const CallToAction: ComponentConfig<{ title: Txt; text: Txt; buttonLabel: Txt; buttonUrl: string; style: "band" | "centered" }> = {
	label: "Call to action",
	fields: {
		title: text("Title"),
		text: area("Text"),
		buttonLabel: text("Button label"),
		buttonUrl: link("Button link"),
		style: {
			type: "radio",
			label: "Style",
			options: [
				{ label: "Band", value: "band" },
				{ label: "Centred", value: "centered" },
			],
		},
	},
	defaultProps: { title: "Become a member.", text: "Join ASOC to hear about events first.", buttonLabel: "Sign Up", buttonUrl: "/sign-up", style: "band" },
	render: ({ title, text, buttonLabel, buttonUrl, style }) => (
		<section className={style === "band" ? "section cta-band" : "section on-navy center"}>
			<div className="wrap narrow">
				<h2>{title}</h2>
				<p style={style === "band" ? undefined : { fontSize: 15, marginBottom: "1.8em" }}>{text}</p>
				{buttonUrl && (
					<a className="btn btn-pill" href={buttonUrl} {...ext(buttonUrl)}>
						{buttonLabel}
					</a>
				)}
			</div>
		</section>
	),
};

export const ContactBand: ComponentConfig<{ title: Txt; text: Txt; buttonLabel: Txt; buttonUrl: string }> = {
	label: "Contact band",
	fields: { title: text("Title"), text: area("Text"), buttonLabel: text("Button label"), buttonUrl: link("Button link") },
	defaultProps: {
		title: "Contact us.",
		text: "Feel free to contact us at any time if you have any questions or simply want to reach out!",
		buttonLabel: "Get in Touch",
		buttonUrl: "/contact",
	},
	render: ({ title, text, buttonLabel, buttonUrl }) => (
		<section className="section on-navy center">
			<div className="wrap narrow">
				<h2>
					<em>{title}</em>
				</h2>
				<p style={{ fontSize: 15, marginBottom: "1.8em" }}>{text}</p>
				<a className="btn btn-pill" href={buttonUrl} {...ext(buttonUrl)}>
					{buttonLabel}
				</a>
			</div>
		</section>
	),
};

export const PageHero: ComponentConfig<{ title: Txt; subtitle: Txt; image: string }> = {
	label: "Page header",
	fields: { title: text("Title (wrap words in _underscores_ for italics)"), subtitle: area("Subtitle"), image: imageField("Background image") },
	defaultProps: { title: "Page title.", subtitle: "", image: "/images/site/page-header-crowd.jpg" },
	render: ({ title, subtitle, image }) => (
		<section className="page-hero" style={{ backgroundImage: `url('${imgSrc(image) || "/images/site/page-header-crowd.jpg"}')` }}>
			<div>
				<h1>
					<Emph text={title} />
				</h1>
				{subtitle && typeof subtitle === "string" ? <p>{subtitle}</p> : subtitle ? <p>{subtitle}</p> : null}
			</div>
		</section>
	),
};

export const Vision: ComponentConfig<{ title: Txt; text: Txt }> = {
	label: "Statement",
	fields: { title: area("Statement"), text: area("Text") },
	defaultProps: { title: "A big statement.", text: "Some supporting text." },
	render: ({ title, text }) => (
		<section className="vision on-navy">
			<div className="wrap narrow">
				<h2>{title}</h2>
				<p>{text}</p>
			</div>
		</section>
	),
};

export const TextImage: ComponentConfig<{ body: Txt; image: string; alt: string }> = {
	label: "Text with image",
	fields: { body: rich("Text"), image: imageField("Image"), alt: { type: "text", label: "Image description (for screen readers)" } },
	defaultProps: { body: "<h2>Heading.</h2><p>Write something here.</p>", image: "", alt: "" },
	render: ({ body, image, alt }) => (
		<section className="section whatwedo on-navy" style={{ paddingTop: 0 }}>
			<div className="wrap">
				<div {...html(body)} />
				{image ? <img src={imgSrc(image)} alt={alt} loading="lazy" /> : <div />}
			</div>
		</section>
	),
};

type Member = { name: string; role: string; photo: string; linkedin: string };
export const Committee: ComponentConfig<{ title: Txt; members: Member[] }> = {
	label: "Committee",
	fields: {
		title: text("Title"),
		members: {
			type: "array",
			label: "Members",
			getItemSummary: (m) => (m.name ? `${m.name} — ${m.role}` : "New member"),
			defaultItemProps: { name: "", role: "", photo: "", linkedin: "" },
			arrayFields: {
				name: { type: "text", label: "Name" },
				role: { type: "text", label: "Role" },
				photo: imageField("Photo"),
				linkedin: { type: "text", label: "LinkedIn link" },
			},
		},
	},
	defaultProps: { title: "Meet the Committee.", members: [] },
	render: ({ title, members }) => (
		<section className="section on-light">
			<div className="wrap">
				<h2 className="center">{title}</h2>
				<div className="committee-grid">
					{members.map((m, i) => (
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
			</div>
		</section>
	),
};

export const PastCommittees: ComponentConfig<{ title: Txt; years: { year: string; members: string }[] }> = {
	label: "Past committees",
	fields: {
		title: text("Title"),
		years: {
			type: "array",
			label: "Years",
			getItemSummary: (y) => y.year || "New year",
			defaultItemProps: { year: "", members: "President – " },
			arrayFields: {
				year: { type: "text", label: "Year" },
				members: { type: "textarea", label: "Members, one per line as Role – Name" },
			},
		},
	},
	defaultProps: { title: "Past committees.", years: [] },
	render: ({ title, years }) => (
		<section className="section on-sage past">
			<div className="wrap">
				<h2 className="center" style={{ marginBottom: "1em" }}>
					{title}
				</h2>
				{years.map((y, i) => (
					<details key={i}>
						<summary>{y.year} Execs</summary>
						<ul>
							{String(y.members ?? "")
								.split("\n")
								.map((l) => l.trim())
								.filter(Boolean)
								.map((line, j) => {
									const [role, ...rest] = line.split(/\s+[–-]\s+/);
									return (
										<li key={j}>
											{rest.length ? (
												<>
													<strong>{role}</strong> – {rest.join(" – ")}
												</>
											) : (
												line
											)}
										</li>
									);
								})}
						</ul>
					</details>
				))}
			</div>
		</section>
	),
};

export const SponsorTiers: ComponentConfig<{ tiers: { name: string; image: string; sponsors: string }[] }> = {
	label: "Sponsor tiers",
	fields: {
		tiers: {
			type: "array",
			label: "Tiers",
			getItemSummary: (t) => t.name || "New tier",
			defaultItemProps: { name: "New Sponsors", image: "", sponsors: "" },
			arrayFields: {
				name: { type: "text", label: "Tier name" },
				image: imageField("Logos image"),
				sponsors: { type: "text", label: "Sponsor names, comma separated (shown when there's no logos image)" },
			},
		},
	},
	defaultProps: { tiers: [] },
	render: ({ tiers }) => (
		<>
			{tiers.map((t, i) => {
				const names = String(t.sponsors ?? "")
					.split(",")
					.map((s) => s.trim())
					.filter(Boolean);
				return (
					<section className="tier" key={i}>
						<div className="wrap">
							<h2>{t.name}.</h2>
							{t.image ? (
								<div className="logos">
									<img src={imgSrc(t.image)} alt={names.join(", ") || t.name} loading="lazy" />
								</div>
							) : (
								<p className="names">{names.join(" · ")}</p>
							)}
						</div>
					</section>
				);
			})}
		</>
	),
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

// Re-checks "upcoming" in the visitor's browser, so an event moves to Past
// even if nobody has published since it ended.
const recheck = `(function(){var now=new Date(Date.now()+10*3600e3).toISOString().slice(0,16);var up=document.getElementById('upcoming');if(!up)return;var moved=0;[].slice.call(up.querySelectorAll('.event-card')).forEach(function(c){if(c.dataset.end<now){c.remove();moved++;}});if(moved&&!up.children.length)document.getElementById('no-upcoming').hidden=false;})();`;

export const EventsList: ComponentConfig<{ upcomingTitle: Txt; emptyText: Txt; pastTitle: Txt; pastIntro: Txt }> = {
	label: "Events list",
	fields: {
		upcomingTitle: text("Upcoming heading"),
		emptyText: rich("Text when nothing is upcoming"),
		pastTitle: text("Past heading"),
		pastIntro: text("Past intro"),
	},
	defaultProps: {
		upcomingTitle: "Upcoming events.",
		emptyText: "<p>Our next events will be announced here soon.</p>",
		pastTitle: "Past events.",
		pastIntro: "A record of what ASOC has run over the years.",
	},
	render: (props) => {
		const { upcomingTitle, emptyText, pastTitle, pastIntro } = props;
		const events = [...(meta(props)?.events ?? [])].sort((a, b) => b.start.localeCompare(a.start));
		const now = nowKey();
		const isPast = (e: EventSummary) => endKey(e.start, e.end) < now;
		const upcoming = events.filter((e) => !isPast(e)).reverse();
		const past = events.filter(isPast);
		const years = [...new Set(past.map((e) => yearOf(e.start)))];
		return (
			<section className="section on-navy">
				<div className="wrap">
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
					{!meta(props)?.editing && <script dangerouslySetInnerHTML={{ __html: recheck }} />}
				</div>
			</section>
		);
	},
};

export const LinkCards: ComponentConfig<{ items: { title: string; description: string; url: string; image: string }[] }> = {
	label: "Link cards",
	fields: {
		items: {
			type: "array",
			label: "Cards",
			getItemSummary: (c) => c.title || "New card",
			defaultItemProps: { title: "New card", description: "", url: "", image: "" },
			arrayFields: {
				title: { type: "text", label: "Title" },
				description: { type: "textarea", label: "Description" },
				url: { type: "text", label: "Link" },
				image: imageField("Cover image (optional)"),
			},
		},
	},
	defaultProps: { items: [] },
	render: ({ items }) => (
		<section className="section on-navy">
			<div className="wrap cards">
				{items.map((c, i) => (
					<a className="card" href={c.url} target="_blank" rel="noopener" key={i}>
						{c.image && <img src={imgSrc(c.image)} alt="" loading="lazy" />}
						<h3>{c.title}</h3>
						{c.description && <p>{c.description}</p>}
					</a>
				))}
			</div>
		</section>
	),
};

const sendMail = `(function(){var f=document.getElementById('contact-form');if(!f)return;f.addEventListener('submit',function(e){e.preventDefault();var v=function(n){return f.elements[n].value.trim();};var body=v('message')+'\\n\\n— '+v('first')+' '+v('last')+' ('+v('email')+')';location.href='mailto:'+f.dataset.to+'?subject='+encodeURIComponent(v('subject'))+'&body='+encodeURIComponent(body);});})();`;

export const ContactForm: ComponentConfig<{ email: string }> = {
	label: "Contact form",
	fields: { email: { type: "text", label: "Send to (leave blank for the general email)" } },
	defaultProps: { email: "" },
	render: (props) => {
		const to = props.email || meta(props)?.site.generalEmail;
		return (
			<section className="section on-navy">
				<div className="wrap">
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
					{!meta(props)?.editing && <script dangerouslySetInnerHTML={{ __html: sendMail }} />}
				</div>
			</section>
		);
	},
};

export const InfoList: ComponentConfig<{ title: Txt; items: { title: string; body: Txt; open: "yes" | "no" }[] }> = {
	label: "Expandable list",
	fields: {
		title: text("Heading"),
		items: {
			type: "array",
			label: "Items",
			getItemSummary: (it) => it.title || "New item",
			defaultItemProps: { title: "New item", body: "<p></p>", open: "no" },
			arrayFields: {
				title: { type: "text", label: "Title" },
				body: { type: "richtext", label: "Text" },
				open: {
					type: "radio",
					label: "Open by default",
					options: [
						{ label: "Yes", value: "yes" },
						{ label: "No", value: "no" },
					],
				},
			},
		},
	},
	defaultProps: { title: "Heading", items: [] },
	render: ({ title, items }) => (
		<section className="section on-navy info-list" style={{ paddingTop: 0 }}>
			<div className="wrap">
				<h2>{title}</h2>
				{items.map((it, i) => (
					<details key={i} open={it.open === "yes"}>
						<summary>{it.title}</summary>
						<div {...html(it.body)} />
					</details>
				))}
			</div>
		</section>
	),
};

export const TextSection: ComponentConfig<{ title: Txt; body: Txt }> = {
	label: "Text",
	fields: { title: text("Heading (optional)"), body: rich("Text") },
	defaultProps: { title: "", body: "<p>Write something here.</p>" },
	render: ({ title, body }) => (
		<section className="section on-navy info-list">
			<div className="wrap">
				{title ? <h1>{title}</h1> : null}
				<div {...html(body)} />
			</div>
		</section>
	),
};

export const ImageSection: ComponentConfig<{ image: string; alt: string; caption: Txt }> = {
	label: "Image",
	fields: { image: imageField("Image"), alt: { type: "text", label: "Image description (for screen readers)" }, caption: text("Caption") },
	defaultProps: { image: "", alt: "", caption: "" },
	render: ({ image, alt, caption }) => (
		<section className="section on-navy">
			<div className="wrap narrow center">
				{image ? <img src={imgSrc(image)} alt={alt} loading="lazy" style={{ width: "100%" }} /> : <p>Choose an image in the panel on the right.</p>}
				{caption ? <p style={{ color: "var(--muted)", marginTop: 12 }}>{caption}</p> : null}
			</div>
		</section>
	),
};
