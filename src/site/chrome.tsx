import type { CSSProperties, ReactNode } from "react";

export type NavItem = { label: string; href: string };
/** Header options from Site settings. Missing values keep the original look. */
export type HeaderSettings = {
	logo?: string;
	logoHeight?: number;
	bg?: string;
	text?: string;
	button?: boolean;
	sticky?: boolean;
	navAlign?: "right" | "center";
};
/** Footer options from Site settings. */
export type FooterSettings = {
	logo?: string;
	showLogo?: boolean;
	showName?: boolean;
	bg?: string;
	text?: string;
	showSocials?: boolean;
	showEmail?: boolean;
	links?: NavItem[];
	note?: string;
};
export type Social = { name: string; url: string };
export type SiteProps = {
	siteName: string;
	tagline: string;
	membershipLabel: string;
	membershipUrl: string;
	generalEmail: string;
	sponsorshipEmail: string;
	location: string;
	nav: NavItem[];
	socials: Social[];
	/** Site-wide colours; empty keeps the default. */
	palette?: { navy?: string; navy2?: string; sage?: string; mist?: string; accent?: string };
	fonts?: { heading?: string; body?: string };
	announcement?: { on: boolean; text: string; url: string };
	header?: HeaderSettings;
	footer?: FooterSettings;
};
export type EventSummary = { id: string; title: string; start: string; end?: string; image?: string };
export type Metadata = { site: SiteProps; events: EventSummary[]; path: string; editing?: boolean };

declare global {
	interface Window {
		__asocUploads?: Record<string, string>;
	}
}

/** Freshly uploaded images aren't on the site until it rebuilds, so the editor previews them locally. */
export function imgSrc(path?: string): string {
	if (!path) return "";
	if (typeof window !== "undefined") {
		let w: Window | null = window;
		try {
			while (w) {
				const hit = w.__asocUploads?.[path];
				if (hit) return hit;
				w = w.parent === w ? null : w.parent;
			}
		} catch {
			/* cross-origin parent */
		}
	}
	return path;
}

export const initials = (name: unknown) =>
	String(name ?? "")
		.split(/\s+/)
		.map((w) => w[0])
		.slice(0, 2)
		.join("")
		.toUpperCase();

export const isExternal = (url?: string) => /^(https?:|mailto:)/.test(url ?? "") && !/^https?:\/\/(www\.)?anuasoc\.com/.test(url ?? "");
export const ext = (url?: string) => (/^https?:/.test(url ?? "") && isExternal(url) ? { target: "_blank", rel: "noopener" } : {});

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
type EditChrome = (part: "header" | "footer") => void;
const EditPill = ({ part, edit }: { part: "header" | "footer"; edit?: EditChrome }) =>
	edit ? (
		<button type="button" className={`ed-chrome-edit ed-ui ${part}`} onClick={() => edit(part)}>
			{part === "header" ? "Edit header" : "Edit footer"}
		</button>
	) : null;

export function SiteHeader({ site, path, edit }: { site: SiteProps; path: string; edit?: EditChrome }) {
	const isCurrent = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
	const h = site.header ?? {};
	const style: Record<string, string> = {};
	if (cssColor(h.bg)) style.background = cssColor(h.bg);
	if (cssColor(h.text)) style["--htx"] = cssColor(h.text);
	const lh = Math.max(24, Math.min(90, h.logoHeight ?? 46));
	const button = h.button !== false && site.membershipLabel;
	return (
		<>
			<a className="skip" href="#main">
				Skip to content
			</a>
			<header className={cx("site-header", h.sticky === false && "no-sticky", h.navAlign === "center" && "nav-center")} style={style as CSSProperties}>
				<div className="wrap bar">
					<button className="burger" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">
						<span></span>
						<span></span>
					</button>
					<a className="logo" href="/" aria-label={`${site.siteName} home`}>
						<img src={h.logo ? imgSrc(h.logo) : "/images/site/logo-white.png"} alt="ASOC" style={{ height: lh }} height={lh} />
					</a>
					<nav className="nav" aria-label="Main">
						{site.nav.map((n) => (
							<a key={n.href + n.label} href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined} {...ext(n.href)}>
								{n.label}
							</a>
						))}
						{button && (
							<a className="btn btn-pill" href={site.membershipUrl} target="_blank" rel="noopener">
								{site.membershipLabel}
							</a>
						)}
					</nav>
				</div>
				<EditPill part="header" edit={edit} />
			</header>
			<nav id="mobile-menu" className="mobile-menu" aria-label="Mobile" style={cssColor(h.bg) ? { background: cssColor(h.bg) } : undefined}>
				{site.nav.map((n) => (
					<a key={n.href + n.label} href={n.href} {...ext(n.href)}>
						{n.label}
					</a>
				))}
				{button && (
					<a className="btn btn-pill" href={site.membershipUrl} target="_blank" rel="noopener">
						{site.membershipLabel}
					</a>
				)}
			</nav>
		</>
	);
}

export function SiteFooter({ site, path = "/", edit }: { site: SiteProps; path?: string; edit?: EditChrome }) {
	const f = site.footer ?? {};
	const style: Record<string, string> = {};
	if (cssColor(f.bg)) style.background = cssColor(f.bg);
	const note = f.note ?? "Student-run at the Australian National University.";
	return (
		<footer className="site-footer" style={style as CSSProperties}>
			<div className="wrap">
				{(f.showLogo !== false || f.showName !== false) && (
					<a className="brand" href="/">
						{f.showLogo !== false && <img src={f.logo ? imgSrc(f.logo) : "/images/site/logo-white.png"} alt="" height={36} />}
						{f.showName !== false && site.siteName}
					</a>
				)}
				<div className="links">
					{f.showSocials !== false &&
						site.socials.map((s) => (
							<a key={s.name} href={s.url} target="_blank" rel="noopener">
								{s.name}
							</a>
						))}
					{(f.links ?? []).map((l) => (
						<a key={l.href + l.label} href={l.href} {...ext(l.href)}>
							{l.label}
						</a>
					))}
					{f.showEmail !== false && site.generalEmail && <a href={`mailto:${site.generalEmail}`}>{site.generalEmail}</a>}
					<a href="/privacy">Privacy</a>
					<a href={`/admin?page=${encodeURIComponent(path)}`} rel="nofollow">
						Committee login
					</a>
				</div>
				<p className="small">
					© {new Date().getFullYear()} {site.siteName}
					{note ? `. ${note}` : "."}
					{/* Built-in credit: not editable from the editor. */}
					<span className="credit">
						Website by{" "}
						<a href="https://www.linkedin.com/in/devkapa" target="_blank" rel="noopener">
							Dev Kapadia
						</a>
					</span>
				</p>
			</div>
			<EditPill part="footer" edit={edit} />
		</footer>
	);
}

/** Fonts the site can use (all self-hosted under /fonts, SIL Open Font License). */
export const FONTS: Record<string, { stack: string; kind: "serif" | "sans" }> = {
	"Playfair Display": { stack: "'Playfair Display', Georgia, serif", kind: "serif" },
	"DM Serif Display": { stack: "'DM Serif Display', Georgia, serif", kind: "serif" },
	Lora: { stack: "'Lora', Georgia, serif", kind: "serif" },
	Lato: { stack: "'Lato', 'Helvetica Neue', Arial, sans-serif", kind: "sans" },
	Inter: { stack: "'Inter', 'Helvetica Neue', Arial, sans-serif", kind: "sans" },
	Montserrat: { stack: "'Montserrat', 'Helvetica Neue', Arial, sans-serif", kind: "sans" },
};
const cssColor = (v?: string) => (v && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(v.trim()) ? v.trim() : "");

/** Site-wide colours and fonts from Site settings. */
export function SiteStyle({ site }: { site: SiteProps }) {
	const p = site.palette ?? {};
	const vars: string[] = [];
	if (cssColor(p.navy)) vars.push(`--navy:${cssColor(p.navy)};--ink:${cssColor(p.navy)}`);
	if (cssColor(p.navy2)) vars.push(`--navy-2:${cssColor(p.navy2)}`);
	if (cssColor(p.sage)) vars.push(`--sage:${cssColor(p.sage)}`);
	if (cssColor(p.mist)) vars.push(`--mist:${cssColor(p.mist)}`);
	if (cssColor(p.accent)) vars.push(`--accent:${cssColor(p.accent)}`);
	if (site.fonts?.heading && FONTS[site.fonts.heading]) vars.push(`--serif:${FONTS[site.fonts.heading].stack}`);
	if (site.fonts?.body && FONTS[site.fonts.body]) vars.push(`--sans:${FONTS[site.fonts.body].stack}`);
	return vars.length ? <style dangerouslySetInnerHTML={{ __html: `:root{${vars.join(";")}}` }} /> : null;
}

export function Announcement({ site }: { site: SiteProps }) {
	const a = site.announcement;
	if (!a?.on || !a.text) return null;
	return (
		<div className="announce">
			{a.url ? (
				<a href={a.url} {...ext(a.url)}>
					{a.text} <span aria-hidden="true">→</span>
				</a>
			) : (
				<span>{a.text}</span>
			)}
		</div>
	);
}

export function Chrome({ meta, children, edit }: { meta: Metadata; children: ReactNode; edit?: EditChrome }) {
	return (
		<>
			<SiteStyle site={meta.site} />
			<Announcement site={meta.site} />
			<SiteHeader site={meta.site} path={meta.path} edit={edit} />
			<main id="main">{children}</main>
			<SiteFooter site={meta.site} path={meta.path} edit={edit} />
		</>
	);
}
