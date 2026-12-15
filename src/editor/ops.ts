// Pure edits on a page document. Each returns a new document.
import { COLS, MCOLS, contentRows, mobileOrder, uid, type Block, type BlockType, type PageDoc, type Pos, type Section } from "../site/model";

export const findBlock = (doc: PageDoc, bid: string) => {
	for (const s of doc.sections) {
		const b = s.blocks.find((x) => x.id === bid);
		if (b) return { s, b };
	}
	return null;
};

const mapSection = (doc: PageDoc, sid: string, fn: (s: Section) => Section): PageDoc => ({ ...doc, sections: doc.sections.map((s) => (s.id === sid ? fn(s) : s)) });

export const updateBlock = (doc: PageDoc, bid: string, patch: Partial<Block>): PageDoc => ({
	...doc,
	sections: doc.sections.map((s) => (s.blocks.some((b) => b.id === bid) ? { ...s, blocks: s.blocks.map((b) => (b.id === bid ? ({ ...b, ...patch } as Block) : b)) } : s)),
});

export const updateSection = (doc: PageDoc, sid: string, patch: Partial<Section>): PageDoc => mapSection(doc, sid, (s) => ({ ...s, ...patch }));

/** Moves a block to a grid position, possibly in another section. */
export function placeBlock(doc: PageDoc, bid: string, sid: string, x: number, y: number): PageDoc {
	const found = findBlock(doc, bid);
	if (!found) return doc;
	const b = { ...found.b, x: Math.max(0, Math.min(COLS - found.b.w, x)), y: Math.max(0, y) } as Block;
	if (found.s.id === sid) return mapSection(doc, sid, (s) => ({ ...s, blocks: s.blocks.map((o) => (o.id === bid ? b : o)) }));
	return {
		...doc,
		sections: doc.sections.map((s) =>
			s.id === found.s.id ? { ...s, blocks: s.blocks.filter((o) => o.id !== bid) } : s.id === sid ? { ...s, blocks: [...s.blocks, withPhone(s, b)] } : s,
		),
	};
}

type Rect = { x: number; y: number; w: number; h: number };
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** The first free place for a w×h block at or below row `near`, as close as possible to column `prefX`. */
export function freeSpot(s: Section, w: number, h: number, near = 0, prefX?: number): { x: number; y: number } {
	w = Math.min(w, COLS);
	const want = prefX ?? Math.floor((COLS - w) / 2);
	const xs = Array.from({ length: COLS - w + 1 }, (_, i) => i).sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
	const others = s.blocks.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h }));
	for (let y = Math.max(0, near); y < near + 400; y++)
		for (const x of xs) {
			const r = { x, y, w, h };
			if (!others.some((o) => hits(r, { ...o, y: o.y - 1, h: o.h + 2 }))) return { x, y };
		}
	return { x: want, y: Math.max(0, near) };
}

/** Where a newly added block goes in a section's own phone layout: underneath everything else. */
const phoneSlot = (s: Section, b: Block): Pos => {
	const bottom = s.blocks.reduce((m, o) => (o.m ? Math.max(m, o.m.y + o.m.h) : m), 0);
	return { x: 0, y: bottom ? bottom + 1 : 0, w: MCOLS, h: b.h };
};
const withPhone = (s: Section, b: Block): Block => (s.mobile ? ({ ...b, m: phoneSlot(s, b) } as Block) : ({ ...b, m: undefined } as Block));

const overlapsX = (a: { x: number; w: number }, b: { x: number; w: number }) => a.x < b.x + b.w && b.x < a.x + a.w;

/** Makes a block taller and pushes down whatever sits below it, as Fluid Engine does. */
export function growBlock(doc: PageDoc, bid: string, h: number): PageDoc {
	const found = findBlock(doc, bid);
	if (!found || h <= found.b.h) return doc;
	const delta = h - found.b.h;
	const oldBottom = found.b.y + found.b.h;
	return mapSection(doc, found.s.id, (s) => {
		const moved = new Set<string>();
		const ranges: { x: number; w: number }[] = [found.b];
		const blocks = [...s.blocks].sort((a, b) => a.y - b.y);
		for (const o of blocks) {
			if (o.id === bid || o.y < oldBottom) continue;
			if (ranges.some((r) => overlapsX(r, o))) {
				moved.add(o.id);
				ranges.push(o);
			}
		}
		return { ...s, blocks: s.blocks.map((o) => (o.id === bid ? ({ ...o, h } as Block) : moved.has(o.id) ? ({ ...o, y: o.y + delta } as Block) : o)) };
	});
}

export function deleteBlock(doc: PageDoc, bid: string): PageDoc {
	return { ...doc, sections: doc.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => b.id !== bid) })) };
}

export function duplicateBlock(doc: PageDoc, bid: string): { doc: PageDoc; id: string } {
	const found = findBlock(doc, bid);
	if (!found) return { doc, id: bid };
	const id = uid();
	let copy = JSON.parse(JSON.stringify(found.b)) as Block;
	copy.id = id;
	Object.assign(copy, freeSpot(found.s, copy.w, copy.h, found.b.y + found.b.h + 1, found.b.x));
	copy = withPhone(found.s, copy);
	return { doc: mapSection(doc, found.s.id, (s) => ({ ...s, blocks: [...s.blocks, copy] })), id };
}

/** Brings a block in front of (or behind) the blocks it overlaps. */
export function restack(doc: PageDoc, bid: string, dir: "front" | "back"): PageDoc {
	const found = findBlock(doc, bid);
	if (!found) return doc;
	return mapSection(doc, found.s.id, (s) => {
		const order = [...s.blocks].sort((a, b) => (a.z ?? 1) - (b.z ?? 1)).filter((b) => b.id !== bid);
		if (dir === "front") order.push(found.b);
		else order.unshift(found.b);
		const z = new Map(order.map((b, i) => [b.id, i + 1]));
		return { ...s, blocks: s.blocks.map((b) => ({ ...b, z: z.get(b.id) }) as Block) };
	});
}

export const NEW_BLOCK: Record<BlockType, () => Omit<Block, "id" | "x" | "y">> = {
	text: () => ({ type: "text", w: 12, h: 4, html: "" }) as any,
	image: () => ({ type: "image", w: 10, h: 18, src: "", alt: "", fit: "cover", shape: "plain", frame: false, link: "" }) as any,
	button: () => ({ type: "button", w: 8, h: 4, label: "Learn More", url: "/", style: "pill", align: "left" }) as any,
	accordion: () => ({ type: "accordion", w: 24, h: 12, items: [{ title: "New item", html: "<p>Details here.</p>", open: false }], columns: 1 }) as any,
	committee: () => ({ type: "committee", w: 24, h: 24, members: [{ name: "Name", role: "Role", photo: "", linkedin: "" }] }) as any,
	cards: () => ({ type: "cards", w: 24, h: 16, items: [{ title: "New card", text: "", url: "", image: "" }] }) as any,
	events: () => ({ type: "events", w: 24, h: 40, upcomingTitle: "Upcoming events.", emptyHtml: "<p>Our next events will be announced here soon.</p>", pastTitle: "Past events.", pastIntro: "" }) as any,
	form: () => ({ type: "form", w: 16, h: 40, email: "" }) as any,
	video: () => ({ type: "video", w: 16, h: 28, url: "", title: "" }) as any,
	gallery: () => ({ type: "gallery", w: 24, h: 24, images: [], layout: "grid", columns: 3, gap: 12 }) as any,
	line: () => ({ type: "line", w: 12, h: 2, thickness: 1, color: "", style: "solid", direction: "horizontal" }) as any,
	quote: () => ({ type: "quote", w: 16, h: 8, text: "A memorable line from a member or sponsor.", cite: "Name, role", align: "left" }) as any,
	social: () => ({ type: "social", w: 8, h: 3, size: 26, align: "left", color: "" }) as any,
	map: () => ({ type: "map", w: 12, h: 20, address: "Australian National University, Canberra", zoom: 15 }) as any,
	embed: () => ({ type: "embed", w: 12, h: 12, html: "" }) as any,
	shape: () => ({ type: "shape", w: 6, h: 10, shape: "rect", color: "" }) as any,
};

/* ---------------- Several blocks at once ---------------- */

/** Where a block sits on the desktop grid, or on the phone grid. */
export const posOf = (b: Block, phone: boolean): Pos => (phone ? (b.m ?? { x: 0, y: 0, w: MCOLS, h: b.h }) : { x: b.x, y: b.y, w: b.w, h: b.h });
export const withPos = (b: Block, p: Pos, phone: boolean): Block => (phone ? ({ ...b, m: p } as Block) : ({ ...b, ...p } as Block));

/** Moves several blocks in one section by the same number of columns and rows, keeping them on the grid. */
export function shiftBlocks(doc: PageDoc, sid: string, ids: string[], dx: number, dy: number, phone: boolean, start: Map<string, Pos>): PageDoc {
	const cols = phone ? MCOLS : COLS;
	const ps = ids.map((id) => start.get(id)!).filter(Boolean);
	const minX = Math.min(...ps.map((p) => p.x));
	const maxX = Math.max(...ps.map((p) => p.x + p.w));
	const minY = Math.min(...ps.map((p) => p.y));
	const ddx = Math.max(-minX, Math.min(cols - maxX, dx));
	const ddy = Math.max(-minY, dy);
	return mapSection(doc, sid, (s) => ({
		...s,
		blocks: s.blocks.map((b) => {
			const p = start.get(b.id);
			return p && ids.includes(b.id) ? withPos(b, { ...p, x: p.x + ddx, y: p.y + ddy }, phone) : b;
		}),
	}));
}

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";
export function alignBlocks(doc: PageDoc, sid: string, ids: string[], how: Align, phone: boolean): PageDoc {
	return mapSection(doc, sid, (s) => {
		const sel = s.blocks.filter((b) => ids.includes(b.id));
		const ps = sel.map((b) => posOf(b, phone));
		const L = Math.min(...ps.map((p) => p.x));
		const R = Math.max(...ps.map((p) => p.x + p.w));
		const T = Math.min(...ps.map((p) => p.y));
		const B = Math.max(...ps.map((p) => p.y + p.h));
		return {
			...s,
			blocks: s.blocks.map((b) => {
				if (!ids.includes(b.id)) return b;
				const p = posOf(b, phone);
				const n = { ...p };
				if (how === "left") n.x = L;
				if (how === "right") n.x = R - p.w;
				if (how === "center") n.x = Math.round((L + R - p.w) / 2);
				if (how === "top") n.y = T;
				if (how === "bottom") n.y = B - p.h;
				if (how === "middle") n.y = Math.round((T + B - p.h) / 2);
				return withPos(b, n, phone);
			}),
		};
	});
}

export function deleteBlocks(doc: PageDoc, ids: string[]): PageDoc {
	return { ...doc, sections: doc.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => !ids.includes(b.id)) })) };
}

/** Pastes copied blocks into a section, keeping their layout; below everything if that spot is taken. */
export function pasteBlocks(doc: PageDoc, sid: string, blocks: Block[], near?: number): { doc: PageDoc; ids: string[] } {
	const s = doc.sections.find((x) => x.id === sid);
	if (!s || !blocks.length) return { doc, ids: [] };
	// Keep the copies' arrangement; put the group in the first free rows at or below where it was (or `near`).
	const top = Math.min(...blocks.map((b) => b.y));
	const start = near ?? top;
	let dy = start - top;
	while (dy < start - top + 400 && blocks.some((b) => s.blocks.some((o) => hits({ x: b.x, y: b.y + dy, w: b.w, h: b.h }, { x: o.x, y: o.y - 1, w: o.w, h: o.h + 2 })))) dy++;
	let sec = s;
	const copies: Block[] = [];
	for (const b of blocks) {
		const c = withPhone(sec, { ...JSON.parse(JSON.stringify(b)), id: uid(), y: b.y + dy } as Block);
		copies.push(c);
		sec = { ...sec, blocks: [...sec.blocks, c] };
	}
	return { doc: mapSection(doc, sid, (sec) => ({ ...sec, blocks: [...sec.blocks, ...copies] })), ids: copies.map((b) => b.id) };
}

/** Starts a section's own phone layout from how it stacks now (heights measured on the page, in rows). */
export function customisePhone(doc: PageDoc, sid: string, heights: Map<string, number>): PageDoc {
	return mapSection(doc, sid, (s) => {
		let y = 0;
		const m = new Map<string, Pos>();
		for (const b of mobileOrder(s.blocks)) {
			if (b.hide === "phone") continue;
			const h = Math.max(1, heights.get(b.id) ?? b.h);
			m.set(b.id, { x: 0, y, w: MCOLS, h });
			y += h + 1;
		}
		return { ...s, mobile: true, mrows: y, blocks: s.blocks.map((b) => (m.has(b.id) ? ({ ...b, m: m.get(b.id) } as Block) : b)) };
	});
}
export const resetPhone = (doc: PageDoc, sid: string): PageDoc =>
	mapSection(doc, sid, (s) => ({ ...s, mobile: false, mrows: undefined, blocks: s.blocks.map((b) => ({ ...b, m: undefined }) as Block) }));

/** Adds a block in the first free space from row `near` (the part of the section you're looking at). */
export function addBlock(doc: PageDoc, sid: string, type: BlockType, near = 0): { doc: PageDoc; id: string } {
	const id = uid();
	const s = doc.sections.find((x) => x.id === sid);
	if (!s) return { doc, id };
	const base = NEW_BLOCK[type]();
	const spot = freeSpot(s, base.w, base.h, near);
	const b = withPhone(s, { ...base, id, ...spot } as Block);
	return { doc: mapSection(doc, sid, (sec) => ({ ...sec, blocks: [...sec.blocks, b] })), id };
}

/* ---------------- Sections ---------------- */

const section = (patch: Partial<Section>): Section => ({
	id: uid("s"),
	bg: "navy",
	image: "",
	overlay: "light",
	height: "auto",
	padTop: "normal",
	padBottom: "normal",
	blocks: [],
	...patch,
});
const text = (x: number, y: number, w: number, h: number, html: string) => ({ id: uid(), type: "text", x, y, w, h, html }) as Block;

export const SECTION_TEMPLATES: { name: string; hint: string; make: () => Section }[] = [
	{ name: "Blank", hint: "An empty section to fill", make: () => section({ blocks: [] }) },
	{
		name: "Heading and text",
		hint: "A title with a paragraph under it",
		make: () => section({ blocks: [text(0, 0, 16, 4, "<h2>A heading.</h2>"), text(0, 5, 16, 6, "<p>Write something here.</p>")] }),
	},
	{
		name: "Text and image",
		hint: "Words on the left, a photo on the right",
		make: () =>
			section({
				bg: "sage",
				blocks: [
					text(0, 4, 11, 3, '<p style="--fs: 18"><span style="font-family: var(--serif)">Small intro line.</span></p>'),
					text(0, 7, 11, 6, '<h2 style="--fs: 37">A short, punchy heading.</h2>'),
					{ id: uid(), type: "button", x: 0, y: 14, w: 11, h: 4, label: "Learn More", url: "/", style: "navy", align: "left" } as Block,
					{ id: uid(), type: "image", x: 13, y: 0, w: 11, h: 24, src: "", alt: "", fit: "cover", shape: "plain", frame: false, link: "" } as Block,
				],
			}),
	},
	{
		name: "Banner",
		hint: "A photo strip with a big title, for the top of a page",
		make: () =>
			section({
				bg: "photo",
				image: "/images/site/page-header-crowd.jpg",
				height: "short",
				padTop: "small",
				padBottom: "small",
				blocks: [text(4, 0, 16, 5, '<h1 style="text-align: center">Page title.</h1>'), text(5, 6, 14, 3, '<p style="text-align: center"><span style="color: rgba(255, 255, 255, 0.78)">A short line about this page.</span></p>')],
			}),
	},
	{
		name: "Call to action",
		hint: "A heading, a line and a button, centred",
		make: () =>
			section({
				blocks: [
					text(4, 0, 16, 4, '<h2 style="text-align: center">Become a member.</h2>'),
					text(6, 5, 12, 3, '<p style="--fs: 15; text-align: center"><span style="color: rgba(255, 255, 255, 0.78)">A sentence on why.</span></p>'),
					{ id: uid(), type: "button", x: 4, y: 9, w: 16, h: 4, label: "Sign Up", url: "/", style: "pill", align: "center" } as Block,
				],
			}),
	},
];

export function insertSection(doc: PageDoc, afterSid: string | null, s: Section): PageDoc {
	const i = afterSid ? doc.sections.findIndex((x) => x.id === afterSid) + 1 : doc.sections.length;
	const sections = [...doc.sections];
	sections.splice(i, 0, s);
	return { ...doc, sections };
}

export function moveSection(doc: PageDoc, sid: string, dir: -1 | 1): PageDoc {
	const i = doc.sections.findIndex((s) => s.id === sid);
	const j = i + dir;
	if (i < 0 || j < 0 || j >= doc.sections.length) return doc;
	const sections = [...doc.sections];
	[sections[i], sections[j]] = [sections[j], sections[i]];
	return { ...doc, sections };
}

export function duplicateSection(doc: PageDoc, sid: string): PageDoc {
	const s = doc.sections.find((x) => x.id === sid);
	if (!s) return doc;
	const copy: Section = { ...JSON.parse(JSON.stringify(s)), id: uid("s") };
	copy.blocks = copy.blocks.map((b) => ({ ...b, id: uid() }));
	return insertSection(doc, sid, copy);
}

export const deleteSection = (doc: PageDoc, sid: string): PageDoc => ({ ...doc, sections: doc.sections.filter((s) => s.id !== sid) });
