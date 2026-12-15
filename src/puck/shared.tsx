import type { ReactNode } from "react";

export type NavItem = { label: string; href: string };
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
};
export type EventSummary = { id: string; title: string; start: string; end?: string; image?: string };
export type Metadata = { site: SiteProps; events: EventSummary[]; path: string; editing?: boolean };

/** Inline-editable text is a string on the live site and a React node inside the editor. */
export type Txt = string | ReactNode;

const escapeHtml = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Renders `_word_` as italics on the live site; in the editor the text stays editable as typed. */
export function Emph({ text }: { text: Txt }) {
	if (typeof text !== "string") return <>{text}</>;
	const html = escapeHtml(text).replace(/_([^_]+)_/g, "<em>$1</em>");
	return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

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

/** Rich text is an HTML string on the live site and an editable React node inside the editor. */
export const html = (v: Txt) => (typeof v === "string" ? { dangerouslySetInnerHTML: { __html: v } } : { children: v });

export const initials = (name: unknown) =>
	String(name ?? "")
		.split(/\s+/)
		.map((w) => w[0])
		.slice(0, 2)
		.join("")
		.toUpperCase();

export const isExternal = (url?: string) => /^(https?:|mailto:)/.test(url ?? "") && !/^https?:\/\/(www\.)?anuasoc\.com/.test(url ?? "");
export const ext = (url?: string) => (/^https?:/.test(url ?? "") && isExternal(url) ? { target: "_blank", rel: "noopener" } : {});

export function SiteHeader({ site, path }: { site: SiteProps; path: string }) {
	const isCurrent = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
	return (
		<>
			<a className="skip" href="#main">
				Skip to content
			</a>
			<header className="site-header">
				<div className="wrap bar">
					<button className="burger" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">
						<span></span>
						<span></span>
					</button>
					<a className="logo" href="/" aria-label={`${site.siteName} home`}>
						<img src="/images/site/logo-white.png" alt="ASOC" width={46} height={46} />
					</a>
					<nav className="nav" aria-label="Main">
						{site.nav.map((n) => (
							<a key={n.href + n.label} href={n.href} aria-current={isCurrent(n.href) ? "page" : undefined}>
								{n.label}
							</a>
						))}
						<a className="btn btn-pill" href={site.membershipUrl} target="_blank" rel="noopener">
							{site.membershipLabel}
						</a>
					</nav>
				</div>
			</header>
			<nav id="mobile-menu" className="mobile-menu" aria-label="Mobile">
				{site.nav.map((n) => (
					<a key={n.href + n.label} href={n.href}>
						{n.label}
					</a>
				))}
				<a className="btn btn-pill" href={site.membershipUrl} target="_blank" rel="noopener">
					{site.membershipLabel}
				</a>
			</nav>
		</>
	);
}

export function SiteFooter({ site, path = "/" }: { site: SiteProps; path?: string }) {
	return (
		<footer className="site-footer">
			<div className="wrap">
				<a className="brand" href="/">
					<img src="/images/site/logo-white.png" alt="" width={36} height={36} />
					{site.siteName}
				</a>
				<div className="links">
					{site.socials.map((s) => (
						<a key={s.name} href={s.url} target="_blank" rel="noopener">
							{s.name}
						</a>
					))}
					<a href={`mailto:${site.generalEmail}`}>{site.generalEmail}</a>
					<a href="/privacy">Privacy</a>
					<a href={`/admin?page=${encodeURIComponent(path)}`} rel="nofollow">
						Committee login
					</a>
				</div>
				<p className="small">
					© {new Date().getFullYear()} {site.siteName}. Student-run at the Australian National University.
				</p>
			</div>
		</footer>
	);
}

export function Chrome({ meta, children }: { meta: Metadata; children: ReactNode }) {
	return (
		<>
			<SiteHeader site={meta.site} path={meta.path} />
			<main id="main">{children}</main>
			<SiteFooter site={meta.site} path={meta.path} />
		</>
	);
}
