/**
 * Text editing, the way Wix and Squarespace do it: formatting applies to the selected
 * words. Size is a number you can nudge with − / + or type, colour is a swatch, and so on.
 * Sizes are stored as a CSS variable (--fs) so the live site can scale them down on phones.
 */
import { Extension, type Editor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { BackgroundColor, Color, FontFamily, TextStyle } from "@tiptap/extension-text-style";
import Superscript from "@tiptap/extension-superscript";
import Subscript from "@tiptap/extension-subscript";
import { useEd } from "./ctx";
import { Placeholder } from "@tiptap/extensions";
import { AlignCenter, AlignLeft, AlignRight, Bold, CaseUpper, Highlighter, Italic, Link2, Strikethrough, Subscript as SubIcon, Superscript as SupIcon, List, ListOrdered, Minus, Plus, RemoveFormatting, Underline, UnfoldVertical, Unlink } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const FontSizeVar = Extension.create({
	name: "fontSizeVar",
	addGlobalAttributes() {
		return [
			{
				types: ["textStyle", "paragraph", "heading", "bulletList", "orderedList"],
				attributes: {
					fs: {
						default: null,
						parseHTML: (el: HTMLElement) => {
							const v = parseFloat(el.style.getPropertyValue("--fs"));
							return Number.isFinite(v) ? v : null;
						},
						renderHTML: (a: { fs?: number | null }) => (a.fs ? { style: `--fs: ${a.fs}` } : {}),
					},
				},
			},
		];
	},
});

/** Letter spacing and ALL CAPS on selected words. */
const LetterCase = Extension.create({
	name: "letterCase",
	addGlobalAttributes() {
		return [
			{
				types: ["textStyle"],
				attributes: {
					ls: {
						default: null,
						parseHTML: (el: HTMLElement) => {
							const v = parseFloat(el.style.letterSpacing);
							return Number.isFinite(v) && el.style.letterSpacing.endsWith("em") ? v : null;
						},
						renderHTML: (a: { ls?: number | null }) => (a.ls ? { style: `letter-spacing: ${a.ls}em` } : {}),
					},
					caps: {
						default: null,
						parseHTML: (el: HTMLElement) => (el.style.textTransform === "uppercase" ? true : null),
						renderHTML: (a: { caps?: boolean | null }) => (a.caps ? { style: "text-transform: uppercase" } : {}),
					},
				},
			},
		];
	},
});

/** Line height and space after a paragraph, set from the toolbar's Spacing control. */
const Spacing = Extension.create({
	name: "spacing",
	addGlobalAttributes() {
		return [
			{
				types: ["paragraph", "heading"],
				attributes: {
					lh: {
						default: null,
						parseHTML: (el: HTMLElement) => {
							const v = parseFloat(el.style.lineHeight);
							return Number.isFinite(v) && !/px|em|%/.test(el.style.lineHeight) ? v : null;
						},
						renderHTML: (a: { lh?: number | null }) => (a.lh ? { style: `line-height: ${a.lh}` } : {}),
					},
					sa: {
						default: null,
						parseHTML: (el: HTMLElement) => {
							const v = parseFloat(el.style.marginBottom);
							return Number.isFinite(v) ? v : null;
						},
						renderHTML: (a: { sa?: number | null }) => (a.sa != null ? { style: `margin-bottom: ${a.sa}px` } : {}),
					},
				},
			},
		];
	},
});

/** Enter inside a heading starts another line of the same heading (same font, size and spacing), not a paragraph. */
const HeadingEnter = Extension.create({
	name: "headingEnter",
	addKeyboardShortcuts() {
		return {
			Enter: ({ editor }) => {
				const node = editor.state.selection.$from.parent;
				if (node.type.name !== "heading") return false;
				const marks = editor.state.storedMarks ?? editor.state.selection.$from.marks();
				return editor
					.chain()
					.splitBlock({ keepMarks: true })
					.command(({ tr, state }) => {
						const $p = tr.selection.$from;
						tr.setNodeMarkup($p.before($p.depth), state.schema.nodes.heading, { ...node.attrs, ...$p.parent.attrs, level: node.attrs.level });
						tr.ensureMarks(marks); // keep bold/italic/colour going on the new line
						return true;
					})
					.run();
			},
		};
	},
});

export const textExtensions = (placeholder = "Type here…") => [
	StarterKit.configure({
		heading: { levels: [1, 2, 3] },
		codeBlock: false,
		code: false,
		blockquote: false,
		horizontalRule: false,
		// Don't add an empty paragraph after a heading: it showed "Type here…" and added space under the text.
		trailingNode: false,
		link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } },
	}),
	TextStyle,
	Color,
	BackgroundColor,
	LetterCase,
	Superscript,
	Subscript,
	FontFamily,
	TextAlign.configure({ types: ["heading", "paragraph"] }),
	FontSizeVar,
	Spacing,
	HeadingEnter,
	Placeholder.configure({ placeholder }),
];

const SIZES = [12, 13, 14, 15, 17, 19, 21, 24, 28, 32, 37, 45, 54, 64, 74, 90, 110, 140];
const DEFAULT_SIZE: Record<string, number> = { h1: 64, h2: 45, h3: 26, p: 17 };
const COLORS: [string, string | null][] = [
	["Default", null],
	["White", "#ffffff"],
	["Navy", "#0f2037"],
	["Soft white", "rgba(255, 255, 255, 0.78)"],
	["Blue", "#1d3557"],
	["Sage", "#d9e3dd"],
	["Grey", "#8b96a8"],
	["Gold", "#f6c453"],
];

/** Sizes the whole paragraph when the selection covers it (keeps line spacing right), else just the selected words. */
function applySize(editor: Editor, size: number) {
	const { state, view } = editor;
	const { from, to, empty } = state.selection;
	const blocks: { node: any; pos: number }[] = [];
	state.doc.nodesBetween(from, to, (node, pos) => {
		if (node.isTextblock) {
			blocks.push({ node, pos });
			return false;
		}
		return true;
	});
	const whole = empty || blocks.every(({ node, pos }) => from <= pos + 1 && to >= pos + 1 + node.content.size);
	if (!whole) {
		editor.chain().focus().setMark("textStyle", { fs: size }).run();
		return;
	}
	let tr = state.tr;
	const ts = state.schema.marks.textStyle;
	for (const { node, pos } of blocks) {
		tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, fs: size });
		node.descendants((child: any, p: number) => {
			if (!child.isText) return;
			const m = child.marks.find((mk: any) => mk.type === ts && mk.attrs.fs);
			if (!m) return;
			const start = pos + 1 + p;
			const end = start + child.nodeSize;
			tr = tr.removeMark(start, end, m);
			const rest = { ...m.attrs, fs: null };
			if (Object.values(rest).some(Boolean)) tr = tr.addMark(start, end, ts.create(rest));
		});
	}
	view.dispatch(tr);
	view.focus();
}

/** Sets attributes on every paragraph/heading the selection touches. */
function setBlocks(editor: Editor, attrs: Record<string, unknown>) {
	const { state, view } = editor;
	const { from, to } = state.selection;
	let tr = state.tr;
	state.doc.nodesBetween(from, to, (node, pos) => {
		if (!node.isTextblock) return true;
		tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
		return false;
	});
	view.dispatch(tr);
	view.focus();
}

/** The spacing the selected paragraph has now, read from the page. */
function currentSpacing(editor: Editor): { lh: number; sa: number } {
	const { $from } = editor.state.selection;
	const pos = $from.before($from.depth);
	const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
	if (!dom || !dom.ownerDocument) return { lh: 1.5, sa: 16 };
	const cs = dom.ownerDocument.defaultView!.getComputedStyle(dom);
	const lh = parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
	return { lh: Math.round((Number.isFinite(lh) ? lh : 1.5) * 20) / 20, sa: Math.round(parseFloat(cs.marginBottom) || 0) };
}

function currentSize(editor: Editor): number {
	const mark = editor.getAttributes("textStyle").fs;
	if (mark) return Number(mark);
	const parent = editor.state.selection.$from.parent;
	if (parent.attrs.fs) return Number(parent.attrs.fs);
	const tag = parent.type.name === "heading" ? `h${parent.attrs.level}` : "p";
	return DEFAULT_SIZE[tag] ?? 17;
}

function Btn({ on, title, onClick, children, disabled }: { on?: boolean; title: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
	return (
		<button
			type="button"
			className={on ? "on" : undefined}
			title={title}
			disabled={disabled}
			onMouseDown={(e) => e.preventDefault()}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

export function TextToolbar({ editor, place = "above" }: { editor: Editor; place?: "above" | "below" }) {
	const s = useEditorState({
		editor,
		selector: ({ editor: e }) => ({
			size: currentSize(e),
			p: e.isActive("paragraph"),
			h1: e.isActive("heading", { level: 1 }),
			h2: e.isActive("heading", { level: 2 }),
			h3: e.isActive("heading", { level: 3 }),
			bold: e.isActive("bold"),
			italic: e.isActive("italic"),
			underline: e.isActive("underline"),
			link: e.isActive("link"),
			href: e.getAttributes("link").href as string | undefined,
			bullet: e.isActive("bulletList"),
			ordered: e.isActive("orderedList"),
			left: e.isActive({ textAlign: "left" }),
			center: e.isActive({ textAlign: "center" }),
			right: e.isActive({ textAlign: "right" }),
			serif: String(e.getAttributes("textStyle").fontFamily ?? "").includes("serif") && !String(e.getAttributes("textStyle").fontFamily).includes("sans"),
			sans: String(e.getAttributes("textStyle").fontFamily ?? "").includes("sans"),
			color: e.getAttributes("textStyle").color as string | undefined,
			highlight: e.getAttributes("textStyle").backgroundColor as string | undefined,
			ls: Number(e.getAttributes("textStyle").ls ?? 0),
			caps: !!e.getAttributes("textStyle").caps,
			strike: e.isActive("strike"),
			sup: e.isActive("superscript"),
			sub: e.isActive("subscript"),
			newTab: e.getAttributes("link").target === "_blank",
		}),
	});
	const [sizeText, setSizeText] = useState(String(s.size));
	const [pop, setPop] = useState<null | "color" | "link" | "spacing" | "more">(null);
	const [newTab, setNewTab] = useState(false);
	const { links } = useEd();
	const [spacing, setSpacing] = useState({ lh: 1.5, sa: 16 });
	const [href, setHref] = useState("");
	const bar = useRef<HTMLDivElement>(null);
	useEffect(() => setSizeText(String(s.size)), [s.size]);

	// Keep the toolbar inside the page horizontally.
	useEffect(() => {
		const el = bar.current;
		if (!el) return;
		el.style.left = "0px";
		const r = el.getBoundingClientRect();
		const vw = el.ownerDocument.documentElement.clientWidth;
		const shift = r.right > vw - 8 ? vw - 8 - r.right : 0;
		el.style.left = `${Math.max(shift, -r.left + 8)}px`;
	});

	const step = (dir: 1 | -1) => {
		const cur = s.size;
		const next = dir > 0 ? (SIZES.find((x) => x > cur) ?? cur + 10) : ([...SIZES].reverse().find((x) => x < cur) ?? Math.max(8, cur - 1));
		applySize(editor, next);
	};
	const typed = () => {
		const n = Math.round(Number(sizeText));
		if (n >= 8 && n <= 200) applySize(editor, n);
		else setSizeText(String(s.size));
	};
	const style = (k: "p" | 1 | 2 | 3) => {
		const c = editor.chain().focus();
		(k === "p" ? c.setParagraph() : c.setHeading({ level: k })).run();
	};
	const font = (f: "serif" | "sans") => {
		const want = f === "serif" ? "var(--serif)" : "var(--sans)";
		const active = f === "serif" ? s.serif : s.sans;
		const c = editor.chain().focus();
		(active ? c.unsetFontFamily() : c.setFontFamily(want)).run();
	};
	const setLink = () => {
		const url = href.trim();
		const c = editor.chain().focus().extendMarkRange("link");
		const full = /^(https?:|mailto:|tel:|\/|#)/.test(url) ? url : `https://${url}`;
		(url ? c.setLink({ href: full, target: newTab ? "_blank" : null, rel: newTab ? "noopener" : null } as any) : c.unsetLink()).run();
		setPop(null);
	};

	return (
		<div ref={bar} className={`ed-tb ed-ui ${place}`} onMouseDown={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
			<span className="style" style={{ display: "inline-flex" }}>
				<Btn title="Paragraph" on={s.p} onClick={() => style("p")}>
					¶
				</Btn>
				<Btn title="Big heading" on={s.h1} onClick={() => style(1)}>
					<b>H1</b>
				</Btn>
				<Btn title="Heading" on={s.h2} onClick={() => style(2)}>
					<b>H2</b>
				</Btn>
				<Btn title="Small heading" on={s.h3} onClick={() => style(3)}>
					<b>H3</b>
				</Btn>
			</span>
			<span className="sep" />
			<span className="size" title="Text size (px) for the selected text">
				<Btn title="Smaller" onClick={() => step(-1)}>
					<Minus size={15} />
				</Btn>
				<input
					value={sizeText}
					inputMode="numeric"
					aria-label="Text size"
					onChange={(e) => setSizeText(e.currentTarget.value.replace(/[^\d]/g, ""))}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							typed();
						}
						if (e.key === "ArrowUp") {
							e.preventDefault();
							step(1);
						}
						if (e.key === "ArrowDown") {
							e.preventDefault();
							step(-1);
						}
					}}
					onBlur={typed}
				/>
				<Btn title="Bigger" onClick={() => step(1)}>
					<Plus size={15} />
				</Btn>
			</span>
			<span className="sep" />
			<Btn title="Serif font" on={s.serif} onClick={() => font("serif")}>
				<span style={{ fontFamily: "Georgia, serif", fontSize: 15 }}>Aa</span>
			</Btn>
			<Btn title="Sans-serif font" on={s.sans} onClick={() => font("sans")}>
				<span style={{ fontFamily: "Arial, sans-serif", fontSize: 14 }}>Aa</span>
			</Btn>
			<span className="sep" />
			<Btn title="Bold" on={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
				<Bold size={16} />
			</Btn>
			<Btn title="Italic" on={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
				<Italic size={16} />
			</Btn>
			<Btn title="Underline" on={s.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}>
				<Underline size={16} />
			</Btn>
			<span style={{ position: "relative", display: "inline-flex" }}>
				<Btn title="More: strikethrough, highlight, letter spacing, capitals" on={pop === "more" || s.strike || s.sup || s.sub || !!s.highlight || s.caps || !!s.ls} onClick={() => setPop(pop === "more" ? null : "more")}>
					<span style={{ fontWeight: 700, fontSize: 13, letterSpacing: ".04em" }}>Aa+</span>
				</Btn>
				{pop === "more" && (
					<div className="ed-tb-pop ed-spacing" style={{ left: -90, width: 250 }}>
						<div className="row" style={{ justifyContent: "flex-start", gap: 4 }}>
							<Btn title="Strikethrough" on={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}>
								<Strikethrough size={16} />
							</Btn>
							<Btn title="Superscript (like 1st)" on={s.sup} onClick={() => editor.chain().focus().toggleSuperscript().run()}>
								<SupIcon size={16} />
							</Btn>
							<Btn title="Subscript" on={s.sub} onClick={() => editor.chain().focus().toggleSubscript().run()}>
								<SubIcon size={16} />
							</Btn>
							<Btn title="ALL CAPS" on={s.caps} onClick={() => editor.chain().focus().setMark("textStyle", { caps: s.caps ? null : true }).removeEmptyTextStyle().run()}>
								<CaseUpper size={17} />
							</Btn>
						</div>
						<div className="row">
							<span>Letter spacing</span>
							<span className="size">
								<Btn title="Tighter" onClick={() => editor.chain().focus().setMark("textStyle", { ls: Math.round((s.ls - 0.02) * 100) / 100 || null }).removeEmptyTextStyle().run()}>
									<Minus size={14} />
								</Btn>
								<b>{s.ls.toFixed(2)}</b>
								<Btn title="Wider" onClick={() => editor.chain().focus().setMark("textStyle", { ls: Math.round((s.ls + 0.02) * 100) / 100 || null }).removeEmptyTextStyle().run()}>
									<Plus size={14} />
								</Btn>
							</span>
						</div>
						<div className="row" style={{ display: "block" }}>
							<span style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
								<Highlighter size={14} /> Highlight
							</span>
							<div className="ed-colors">
								{[["None", null], ["Gold", "#f6c453"], ["Sage", "#d9e3dd"], ["Navy", "#0f2037"], ["White", "#ffffff"], ["Pink", "#f4c2c2"], ["Blue", "#bcd4f6"]].map(([name, c]) => (
									<button
										key={name}
										type="button"
										title={name!}
										className={`ed-color${c ? "" : " none"}`}
										style={c ? { background: c } : undefined}
										onMouseDown={(e) => e.preventDefault()}
										onClick={() => {
											const ch = editor.chain().focus();
											(c ? ch.setBackgroundColor(c) : ch.unsetBackgroundColor()).run();
										}}
									/>
								))}
							</div>
						</div>
					</div>
				)}
			</span>
			<span style={{ position: "relative", display: "inline-flex" }}>
				<Btn title="Text colour" on={pop === "color"} onClick={() => setPop(pop === "color" ? null : "color")}>
					<span style={{ display: "grid", justifyItems: "center", lineHeight: 1 }}>
						<span style={{ fontWeight: 700, fontSize: 14 }}>A</span>
						<span style={{ width: 16, height: 3, marginTop: 2, borderRadius: 2, background: s.color || "currentColor" }} />
					</span>
				</Btn>
				{pop === "color" && (
					<div className="ed-tb-pop" style={{ left: -60 }}>
						<div className="ed-colors">
							{COLORS.map(([name, c]) => (
								<button
									key={name}
									type="button"
									title={name}
									className={`ed-color${c ? "" : " none"}`}
									style={c ? { background: c } : undefined}
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => {
										const ch = editor.chain().focus();
										(c ? ch.setColor(c) : ch.unsetColor()).run();
										setPop(null);
									}}
								/>
							))}
						</div>
					</div>
				)}
			</span>
			<span style={{ position: "relative", display: "inline-flex" }}>
				<Btn
					title={s.link ? "Edit link" : "Add link"}
					on={s.link || pop === "link"}
					onClick={() => {
						setHref(s.href ?? "");
						setNewTab(s.newTab);
						setPop(pop === "link" ? null : "link");
					}}
				>
					<Link2 size={16} />
				</Btn>
				{pop === "link" && (
					<div className="ed-tb-pop" style={{ left: -140 }}>
						<form
							className="ed-linkpop"
							onSubmit={(e) => {
								e.preventDefault();
								setLink();
							}}
						>
							<input className="ed-input" autoFocus list="ed-tb-links" placeholder="Pick a page, or paste https://…" value={href} onChange={(e) => setHref(e.currentTarget.value)} />
							<datalist id="ed-tb-links">
								{links.map((l) => (
									<option key={l.url} value={l.url}>
										{l.label}
									</option>
								))}
							</datalist>
							<label className="ed-check" title="Open in a new tab">
								<input type="checkbox" checked={newTab} onChange={(e) => setNewTab(e.currentTarget.checked)} /> New tab
							</label>
							<button className="ed-btn small" type="submit">
								Apply
							</button>
							{s.link && (
								<button className="ed-btn small quiet" type="button" title="Remove link" onClick={() => { editor.chain().focus().extendMarkRange("link").unsetLink().run(); setPop(null); }}>
									<Unlink size={14} />
								</button>
							)}
						</form>
					</div>
				)}
			</span>
			<span style={{ position: "relative", display: "inline-flex" }}>
				<Btn
					title="Line and paragraph spacing"
					on={pop === "spacing"}
					onClick={() => {
						setSpacing(currentSpacing(editor));
						setPop(pop === "spacing" ? null : "spacing");
					}}
				>
					<UnfoldVertical size={16} />
				</Btn>
				{pop === "spacing" && (
					<div className="ed-tb-pop ed-spacing" style={{ left: -110 }}>
						<div className="row">
							<span>Line height</span>
							<span className="size">
								<Btn title="Tighter lines" onClick={() => { const lh = Math.max(0.8, Math.round((spacing.lh - 0.1) * 10) / 10); setSpacing({ ...spacing, lh }); setBlocks(editor, { lh }); }}>
									<Minus size={14} />
								</Btn>
								<b>{spacing.lh.toFixed(1)}</b>
								<Btn title="Looser lines" onClick={() => { const lh = Math.min(3, Math.round((spacing.lh + 0.1) * 10) / 10); setSpacing({ ...spacing, lh }); setBlocks(editor, { lh }); }}>
									<Plus size={14} />
								</Btn>
							</span>
						</div>
						<div className="row">
							<span>Space after paragraph</span>
							<span className="size">
								<Btn title="Less space" onClick={() => { const sa = Math.max(0, spacing.sa - 4); setSpacing({ ...spacing, sa }); setBlocks(editor, { sa }); }}>
									<Minus size={14} />
								</Btn>
								<b>{spacing.sa}</b>
								<Btn title="More space" onClick={() => { const sa = Math.min(120, spacing.sa + 4); setSpacing({ ...spacing, sa }); setBlocks(editor, { sa }); }}>
									<Plus size={14} />
								</Btn>
							</span>
						</div>
						<button type="button" className="reset" onMouseDown={(e) => e.preventDefault()} onClick={() => { setBlocks(editor, { lh: null, sa: null }); setSpacing(currentSpacing(editor)); }}>
							Reset to default
						</button>
					</div>
				)}
			</span>
			<span className="sep" />
			<Btn title="Bulleted list" on={s.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>
				<List size={16} />
			</Btn>
			<Btn title="Numbered list" on={s.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
				<ListOrdered size={16} />
			</Btn>
			<span className="sep" />
			<Btn title="Align left" on={s.left} onClick={() => editor.chain().focus().setTextAlign("left").run()}>
				<AlignLeft size={16} />
			</Btn>
			<Btn title="Centre" on={s.center} onClick={() => editor.chain().focus().setTextAlign("center").run()}>
				<AlignCenter size={16} />
			</Btn>
			<Btn title="Align right" on={s.right} onClick={() => editor.chain().focus().setTextAlign("right").run()}>
				<AlignRight size={16} />
			</Btn>
			<span className="sep" />
			<Btn title="Clear formatting" onClick={() => editor.chain().focus().unsetAllMarks().run()}>
				<RemoveFormatting size={16} />
			</Btn>
		</div>
	);
}

/** Drops empty paragraphs left at the end, so they don't add space under the text. */
const clean = (html: string) => html.replace(/(<p[^>]*>(\s|<br[^>]*>)*<\/p>)+$/, "");

/** An editable rich-text area with its formatting toolbar. */
export function RichText({
	html,
	onChange,
	onReady,
	toolbar = "above",
	showToolbar = true,
	placeholder,
	autofocus = true,
	onFocusChange,
}: {
	html: string;
	onChange: (html: string) => void;
	onReady?: (e: Editor) => void;
	toolbar?: "above" | "below";
	showToolbar?: boolean;
	placeholder?: string;
	autofocus?: boolean | "end" | "all";
	onFocusChange?: (focused: boolean) => void;
}) {
	const change = useRef(onChange);
	change.current = onChange;
	const editor = useEditor({
		extensions: textExtensions(placeholder),
		content: html,
		autofocus: autofocus === true ? "end" : autofocus,
		editorProps: { attributes: { class: "tx" } },
		onUpdate: ({ editor: e }) => change.current(e.isEmpty ? "" : clean(e.getHTML())),
		onFocus: () => onFocusChange?.(true),
		onBlur: () => onFocusChange?.(false),
	});
	useEffect(() => {
		if (editor) onReady?.(editor);
	}, [editor]);
	if (!editor) return null;
	return (
		<>
			{showToolbar && <TextToolbar editor={editor} place={toolbar} />}
			<EditorContent editor={editor} />
		</>
	);
}
