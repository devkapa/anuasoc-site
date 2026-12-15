// Reads the editor's JSON documents at build time.
import type { AnyData } from "./configs";
import type { EventSummary, Metadata, SiteProps } from "./shared";

const pageFiles = import.meta.glob<AnyData>("../../content/pages/*.json", { eager: true, import: "default" });
const eventFiles = import.meta.glob<AnyData>("../../content/events/*.json", { eager: true, import: "default" });
const siteFile = import.meta.glob<AnyData>("../../content/site.json", { eager: true, import: "default" });

const idOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");

export const site = Object.values(siteFile)[0].root.props as SiteProps;

export const pages = Object.entries(pageFiles).map(([path, data]) => ({ id: idOf(path), data }));

export const events = Object.entries(eventFiles)
	.map(([path, data]) => ({ id: idOf(path), data }))
	.filter((e) => (e.data.root as any).props?.draft !== "yes" && (e.data.root as any).props?.start);

export const eventSummaries: EventSummary[] = events.map(({ id, data }) => {
	const p = (data.root as any).props;
	return { id, title: p.title, start: p.start, end: p.end || undefined, image: p.image || undefined };
});

/** URL path for a page document: "home" is the front page. */
export const pagePath = (id: string) => (id === "home" ? "/" : `/${id}`);

export const metaFor = (path: string): Metadata => ({ site, events: eventSummaries, path });
