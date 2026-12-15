/**
 * Page model, after Squarespace's Fluid Engine: a page is a list of sections, and each
 * section is a 24-column grid. Every block stores its own grid position (x, y, w, h in
 * grid cells), so blocks can be placed anywhere, resized and overlapped. Rows have a
 * minimum height and grow to fit their content, so text that wraps pushes things down.
 */
export const COLS = 24;
export const MCOLS = 8; // phone grid, as in Squarespace
export const ROW = 16; // px, minimum row height
export const GAP = 16; // px, gap between columns

export type Bg = "navy" | "navy2" | "sage" | "light" | "mist" | "shapes" | "pattern" | "photo" | "photo-fixed";
export type Space = "none" | "small" | "normal" | "large";

export type Pos = { x: number; y: number; w: number; h: number };
export type Design = {
	bg?: string; // background colour
	radius?: number; // corner radius, px
	pad?: number; // inner padding, px
	border?: string; // border colour ("" = none)
	shadow?: boolean;
	opacity?: number; // 0.1–1
};
type Base = Pos & {
	id: string;
	z?: number;
	/** Position on the phone grid, once the section has its own phone layout. */
	m?: Pos;
	hide?: "desktop" | "phone";
	design?: Design;
	anim?: "fade" | "up" | "left" | "right" | "zoom";
	/** Stays in view while the rest of the section scrolls past. */
	pin?: boolean;
	/** Phone-only text tweaks: size as a fraction of the normal phone size, and alignment. */
	mt?: { scale?: number; align?: "left" | "center" | "right" };
};
export type TextBlock = Base & { type: "text"; html: string; valign?: "top" | "middle" | "bottom" };
export type ImageBlock = Base & {
	type: "image";
	src: string;
	alt: string;
	fit: "cover" | "contain";
	shape: "plain" | "slant" | "rounded" | "circle";
	frame: boolean;
	link: string;
	newTab?: boolean;
	focus?: string; // object-position, e.g. "50% 30%"
	overlay?: { color: string; opacity: number };
	caption?: string;
};
export type ButtonBlock = Base & { type: "button"; label: string; url: string; newTab?: boolean; style: "pill" | "pill-navy" | "navy" | "outline"; align: "left" | "center" | "right" };
export type AccordionBlock = Base & { type: "accordion"; items: { title: string; html: string; open: boolean }[]; columns: 1 | 2 };
export type CommitteeBlock = Base & { type: "committee"; members: { name: string; role: string; photo: string; linkedin: string }[] };
export type CardsBlock = Base & { type: "cards"; items: { title: string; text: string; url: string; image: string }[] };
export type EventsBlock = Base & {
	type: "events";
	upcomingTitle: string;
	emptyHtml: string;
	pastTitle: string;
	pastIntro: string;
	/** "all": upcoming and every past event (the Events page). "next": a few upcoming events, or the latest past ones when nothing is coming up (for the home page). */
	show?: "all" | "next";
	limit?: number;
};
export type FormBlock = Base & { type: "form"; email: string };
export type VideoBlock = Base & { type: "video"; url: string; title: string };
export type GalleryBlock = Base & { type: "gallery"; images: { src: string; alt: string }[]; layout: "grid" | "slideshow"; columns: number; gap: number };
export type LineBlock = Base & { type: "line"; thickness: number; color: string; style: "solid" | "dashed" | "dotted"; direction: "horizontal" | "vertical" };
export type QuoteBlock = Base & { type: "quote"; text: string; cite: string; align: "left" | "center" | "right" };
export type SocialBlock = Base & { type: "social"; size: number; align: "left" | "center" | "right"; color: string };
export type MapBlock = Base & { type: "map"; address: string; zoom: number };
export type EmbedBlock = Base & { type: "embed"; html: string };
export type ShapeBlock = Base & { type: "shape"; shape: "rect" | "circle" | "pill"; color: string };
export type Block =
	| TextBlock
	| ImageBlock
	| ButtonBlock
	| AccordionBlock
	| CommitteeBlock
	| CardsBlock
	| EventsBlock
	| FormBlock
	| VideoBlock
	| GalleryBlock
	| LineBlock
	| QuoteBlock
	| SocialBlock
	| MapBlock
	| EmbedBlock
	| ShapeBlock;
export type BlockType = Block["type"];

export type Section = {
	id: string;
	bg: Bg;
	image: string;
	overlay: "light" | "strong" | "none";
	height: "auto" | "short" | "tall";
	padTop: Space;
	padBottom: Space;
	/** Height of the grid in rows. Moving blocks up doesn't shrink the section; drag its bottom edge to change it. */
	rows?: number;
	/** "full" lets blocks reach the edges of the screen. */
	width?: "normal" | "full";
	divider?: "none" | "slant" | "curve" | "wave";
	/** Which part of the background photo stays in view, e.g. "50% 30%". */
	bgPos?: string;
	/** The section has its own phone layout (blocks' `m` positions) instead of stacking automatically. */
	mobile?: boolean;
	mrows?: number;
	/** Phone-only section tweaks: background focal point and zoom (%), hiding the background picture, spacing. */
	mb?: { pos?: string; size?: number; hide?: boolean; padTop?: Space; padBottom?: Space };
	blocks: Block[];
};
export type PageDoc = { title: string; description: string; image?: string; noindex?: boolean; sections: Section[] };

export type EventDetails = {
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
export type EventDoc = { details: EventDetails; body: string };

export const DARK_BGS = new Set<Bg>(["navy", "navy2", "pattern", "photo", "photo-fixed"]);

export const contentRows = (s: Section) => Math.max(0, ...s.blocks.map((b) => b.y + b.h));
export const mobileRows = (s: Section) => Math.max(1, s.mrows ?? 0, ...s.blocks.map((b) => (b.m ? b.m.y + b.m.h : 0)));
export const rowsOf = (s: Section) => Math.max(1, s.rows ?? 0, contentRows(s));

/**
 * Phones stack blocks in reading order. Blocks that sit side by side (their rows overlap)
 * form a band; a band is read column by column, left to right, then the next band below.
 */
export function mobileOrder(blocks: Block[]): Block[] {
	const byY = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
	const out: Block[] = [];
	let band: Block[] = [];
	let bottom = -1;
	const flush = () => {
		out.push(...band.sort((a, b) => a.x - b.x || a.y - b.y));
		band = [];
	};
	for (const b of byY) {
		if (band.length && b.y >= bottom) flush();
		band.push(b);
		bottom = Math.max(bottom, b.y + b.h);
	}
	flush();
	return out;
}

/** Empty rows above each block in phone order, so stacked blocks keep some of their spacing. */
export function mobileGaps(order: Block[]): Map<string, number> {
	const gaps = new Map<string, number>();
	let bottom = 0;
	for (const b of order) {
		gaps.set(b.id, Math.max(0, Math.min(b.y - bottom, 16)));
		bottom = Math.max(bottom, b.y + b.h);
	}
	return gaps;
}

export const uid = (p = "b") => p + Math.random().toString(36).slice(2, 9);
