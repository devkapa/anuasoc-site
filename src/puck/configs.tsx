import type { ComponentConfig, Config, Data } from "@puckeditor/core";
import * as B from "./blocks";
import { endKey, fmtRange, nowKey } from "./dates";
import { dateTimeField, imageField, rich } from "./fields";
import { Chrome, html, imgSrc, type Metadata, type SiteProps } from "./shared";

type Ctx = { puck: { metadata: Metadata } };
const metaOf = (p: unknown) => (p as Ctx).puck.metadata;

const blocks = {
	HomeHero: B.HomeHero,
	PageHero: B.PageHero,
	Intro: B.Intro,
	Feature: B.Feature,
	TextImage: B.TextImage,
	TextSection: B.TextSection,
	ImageSection: B.ImageSection,
	Vision: B.Vision,
	CallToAction: B.CallToAction,
	ContactBand: B.ContactBand,
	Committee: B.Committee,
	PastCommittees: B.PastCommittees,
	SponsorTiers: B.SponsorTiers,
	EventsList: B.EventsList,
	LinkCards: B.LinkCards,
	InfoList: B.InfoList,
	ContactForm: B.ContactForm,
};

/* ---------- Pages ---------- */

export type PageRoot = { title: string; description: string };

export const pageConfig: Config<any, PageRoot> = {
	categories: {
		headers: { title: "Headers", components: ["HomeHero", "PageHero"] },
		content: { title: "Text & images", components: ["Intro", "TextSection", "TextImage", "Feature", "ImageSection", "Vision", "InfoList"] },
		actions: { title: "Calls to action", components: ["CallToAction", "ContactBand", "LinkCards", "ContactForm"] },
		society: { title: "Society", components: ["Committee", "PastCommittees", "SponsorTiers", "EventsList"] },
	},
	components: blocks as any,
	root: {
		label: "Page settings",
		fields: {
			title: { type: "text", label: "Browser tab title" },
			description: { type: "textarea", label: "Search engine description" },
		},
		render: (props) => <Chrome meta={metaOf(props)}>{props.children}</Chrome>,
	},
};

/* ---------- Events ---------- */

export type EventRoot = {
	title: string;
	start: string;
	end: string;
	location: string;
	image: string;
	ticketUrl: string;
	instagramUrl: string;
	gallery: { image: string }[];
	draft: "yes" | "no";
	source?: string;
};

const Text: ComponentConfig<{ body: string }> = {
	label: "Text",
	fields: { body: rich("Text") },
	defaultProps: { body: "<p>Describe the event here.</p>" },
	render: ({ body }) => <div {...html(body)} />,
};

const Picture: ComponentConfig<{ image: string; alt: string }> = {
	label: "Image",
	fields: { image: imageField("Image"), alt: { type: "text", label: "Image description" } },
	defaultProps: { image: "", alt: "" },
	render: ({ image, alt }) => (image ? <p><img src={imgSrc(image)} alt={alt} style={{ maxWidth: "100%", borderRadius: 12 }} /></p> : <p>Choose an image in the panel on the right.</p>),
};

const Button: ComponentConfig<{ label: string; url: string }> = {
	label: "Button",
	fields: { label: { type: "text", label: "Label", contentEditable: true }, url: { type: "text", label: "Link" } },
	defaultProps: { label: "Find out more", url: "" },
	render: ({ label, url }) => (
		<p>
			<a className="btn btn-pill" href={url} target="_blank" rel="noopener">
				{label}
			</a>
		</p>
	),
};

export const eventConfig: Config<any, EventRoot> = {
	components: { Text, Picture, Button } as any,
	root: {
		label: "Event details",
		fields: {
			title: { type: "text", label: "Event name", contentEditable: true },
			start: dateTimeField("Starts (Canberra time)"),
			end: dateTimeField("Ends (Canberra time)"),
			location: { type: "text", label: "Location" },
			image: imageField("Poster"),
			ticketUrl: { type: "text", label: "Tickets / sign-up link (shown until the event ends)" },
			instagramUrl: { type: "text", label: "Instagram post link" },
			gallery: {
				type: "array",
				label: "Photo gallery",
				getItemSummary: (_g, i) => `Photo ${(i ?? 0) + 1}`,
				defaultItemProps: { image: "" },
				arrayFields: { image: imageField("Photo") },
			},
			draft: {
				type: "radio",
				label: "Hidden from the site",
				options: [
					{ label: "No, show it", value: "no" },
					{ label: "Yes, hide it", value: "yes" },
				],
			},
		},
		defaultProps: {
			title: "New event",
			start: "",
			end: "",
			location: "",
			image: "",
			ticketUrl: "",
			instagramUrl: "",
			gallery: [],
			draft: "no",
		},
		render: (props) => {
			const { title, start, end, location, image, ticketUrl, instagramUrl, gallery, children } = props;
			const meta = metaOf(props);
			const upcoming = start ? endKey(start, end) >= nowKey() : true;
			return (
				<Chrome meta={meta}>
					<section className="section on-navy">
						<div className="wrap">
							<a className="back" href="/events">
								← All events
							</a>
							<div className={`event-detail${image ? "" : " solo"}`}>
								{image && (
									<div>
										<img className="poster" src={imgSrc(image)} alt={`${typeof title === "string" ? title : "Event"} poster`} />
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
									<div className="event-body">{children}</div>
									{instagramUrl && (
										<p>
											<a href={instagramUrl} target="_blank" rel="noopener">
												View on Instagram →
											</a>
										</p>
									)}
								</div>
							</div>
							{gallery?.length > 0 && (
								<div className="gallery">
									{gallery.filter((g) => g.image).map((g, i) => (
										<img key={i} src={imgSrc(g.image)} alt="" loading="lazy" />
									))}
								</div>
							)}
						</div>
					</section>
				</Chrome>
			);
		},
	},
};

/* ---------- Site settings (header, footer, contact details) ---------- */

export const siteConfig: Config<{}, SiteProps> = {
	components: {},
	root: {
		label: "Site settings",
		fields: {
			siteName: { type: "text", label: "Society name" },
			tagline: { type: "text", label: "Tagline" },
			membershipLabel: { type: "text", label: "Sign-up button label" },
			membershipUrl: { type: "text", label: "Sign-up button link" },
			generalEmail: { type: "text", label: "General email" },
			sponsorshipEmail: { type: "text", label: "Sponsorship email" },
			location: { type: "textarea", label: "Address" },
			nav: {
				type: "array",
				label: "Menu",
				getItemSummary: (n) => n.label || "New link",
				defaultItemProps: { label: "New link", href: "/" },
				arrayFields: { label: { type: "text", label: "Label" }, href: { type: "text", label: "Link (e.g. /about)" } },
			},
			socials: {
				type: "array",
				label: "Social links (footer)",
				getItemSummary: (s) => s.name || "New link",
				defaultItemProps: { name: "", url: "" },
				arrayFields: { name: { type: "text", label: "Name" }, url: { type: "text", label: "Link" } },
			},
		},
		render: (props) => {
			const meta = metaOf(props);
			const site = { ...meta.site, ...(props as unknown as SiteProps) };
			return (
				<Chrome meta={{ ...meta, site }}>
					<section className="section on-navy center">
						<div className="wrap narrow">
							<h2>Site settings</h2>
							<p style={{ color: "var(--muted)" }}>
								Change the menu, sign-up link, emails and footer links in the panel on the right. The header and footer above and below update as you type, and every page uses them.
							</p>
						</div>
					</section>
				</Chrome>
			);
		},
	},
};

export type Kind = "page" | "event" | "site";
export const configFor = (k: Kind) => (k === "event" ? eventConfig : k === "site" ? siteConfig : pageConfig);
export type AnyData = Data<any, any>;
