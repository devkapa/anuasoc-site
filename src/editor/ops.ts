// Pure edits on a page document. Each returns a new document.
import { COLS, uid, type Block, type BlockType, type PageDoc, type Section } from "../site/model";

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
			s.id === found.s.id ? { ...s, blocks: s.blocks.filter((o) => o.id !== bid) } : s.id === sid ? { ...s, blocks: [...s.blocks, b] } : s,
		),
	};
}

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
	const copy = JSON.parse(JSON.stringify(found.b)) as Block;
	copy.id = id;
	copy.y = found.b.y + found.b.h + 1;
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
};

/** Adds a block below everything else in the section. */
export function addBlock(doc: PageDoc, sid: string, type: BlockType): { doc: PageDoc; id: string } {
	const id = uid();
	const s = doc.sections.find((x) => x.id === sid);
	if (!s) return { doc, id };
	const bottom = s.blocks.length ? Math.max(...s.blocks.map((b) => b.y + b.h)) + 2 : 0;
	const base = NEW_BLOCK[type]();
	const x = Math.floor((COLS - base.w) / 2);
	const b = { ...base, id, x: type === "text" || type === "button" ? 0 : x, y: bottom } as Block;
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
