// Reads the editor's JSON documents at build time.
import type { EventSummary, Metadata, SiteProps } from "./chrome";
import type { EventDoc, PageDoc } from "./model";

const pageFiles = import.meta.glob<PageDoc>("../../content/pages/*.json", { eager: true, import: "default" });
const eventFiles = import.meta.glob<EventDoc>("../../content/events/*.json", { eager: true, import: "default" });
const siteFile = import.meta.glob<{ site: SiteProps }>("../../content/site.json", { eager: true, import: "default" });

const idOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");

export const site = Object.values(siteFile)[0].site;

export const pages = Object.entries(pageFiles).map(([path, doc]) => ({ id: idOf(path), doc }));

export const events = Object.entries(eventFiles)
	.map(([path, doc]) => ({ id: idOf(path), doc }))
	.filter((e) => e.doc.details?.draft !== "yes" && e.doc.details?.start);

export const eventSummaries: EventSummary[] = events.map(({ id, doc }) => {
	const d = doc.details;
	return { id, title: d.title, start: d.start, end: d.end || undefined, image: d.image || undefined };
});

/** URL path for a page document: "home" is the front page. */
export const pagePath = (id: string) => (id === "home" ? "/" : `/${id}`);

export const metaFor = (path: string): Metadata => ({ site, events: eventSummaries, path });
