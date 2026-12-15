// Talks to GitHub through the signed-in proxy at /admin/api (functions/admin/api).
// The browser never holds a GitHub token: Cloudflare Access checks who you are,
// and the proxy adds the society's repo-only token.

export const REPO = "devkapa/anuasoc-site";
const [OWNER, NAME] = REPO.split("/");
const V3 = `/admin/api/v3/repos/${REPO}`;

async function call<T = any>(url: string, init?: RequestInit): Promise<T> {
	const res = await fetch(url, {
		...init,
		credentials: "same-origin",
		headers: { accept: "application/vnd.github+json", "content-type": "application/json", ...(init?.headers || {}) },
	});
	if (res.status === 401) {
		// Sign-in expired (or came from before a settings change): sign out and back in, once.
		if (!sessionStorage.getItem("asoc-relogin")) {
			sessionStorage.setItem("asoc-relogin", "1");
			document.cookie = "CF_Authorization=; Max-Age=0; path=/";
			await fetch("/cdn-cgi/access/logout", { credentials: "include" }).catch(() => {});
			location.reload();
			await new Promise(() => {});
		}
		throw new Error("Your sign-in has expired. Reload the page to sign in again.");
	}
	sessionStorage.removeItem("asoc-relogin");
	if (!res.ok) {
		let msg = `${res.status} ${res.statusText}`;
		const body = await res.text().catch(() => "");
		try {
			const j = JSON.parse(body);
			if (j.message) msg = j.message;
		} catch {
			if (body && body.length < 300) msg = body;
		}
		throw new Error(`GitHub: ${msg}`);
	}
	return res.status === 204 ? (undefined as T) : res.json();
}

export type Doc = { path: string; sha: string; text: string };

/** Reads every editor document (pages, events, site settings) in one request. */
export async function loadAll(branch: string): Promise<{ pages: Doc[]; events: Doc[]; site: Doc | null; library: Doc | null }> {
	const alias = (dir: string) => dir.replace(/\W/g, "_");
	const entries = (dir: string) => `
		${alias(dir)}: object(expression: "${branch}:${dir}") {
			... on Tree { entries { name oid object { ... on Blob { text } } } }
		}`;
	const q = `query { repository(owner: "${OWNER}", name: "${NAME}") {
		${entries("content/pages")}
		${entries("content/events")}
		site: object(expression: "${branch}:content/site.json") { oid ... on Blob { text } }
		library: object(expression: "${branch}:content/library.json") { oid ... on Blob { text } }
	} }`;
	const r = await call<any>("/admin/api/graphql", { method: "POST", body: JSON.stringify({ query: q }) });
	if (r.errors?.length) throw new Error(r.errors[0].message);
	const repo = r.data.repository;
	const list = (dir: string): Doc[] =>
		(repo[alias(dir)]?.entries ?? [])
			.filter((e: any) => e.name.endsWith(".json") && e.object?.text != null)
			.map((e: any) => ({ path: `${dir}/${e.name}`, sha: e.oid, text: e.object.text }));
	return {
		pages: list("content/pages"),
		events: list("content/events"),
		site: repo.site ? { path: "content/site.json", sha: repo.site.oid, text: repo.site.text } : null,
		library: repo.library ? { path: "content/library.json", sha: repo.library.oid, text: repo.library.text } : null,
	};
}

export type Version = { sha: string; message: string; author: string; date: string };

/** Earlier published versions of a file, newest first. */
export async function history(branch: string, path: string): Promise<Version[]> {
	const list = await call<any[]>(`${V3}/commits?sha=${encodeURIComponent(branch)}&path=${encodeURIComponent(path)}&per_page=30`);
	return list.map((c) => ({ sha: c.sha, message: String(c.commit.message).split("\n")[0], author: c.commit.author?.name ?? "", date: c.commit.author?.date ?? "" }));
}

/** A file's contents as of a given commit. */
export async function fileAt(sha: string, path: string): Promise<string> {
	const r = await call<any>(`${V3}/contents/${path}?ref=${sha}`);
	const bin = atob(String(r.content).replace(/\n/g, ""));
	return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Every image already in the site, for reuse. */
export async function listImages(branch: string): Promise<string[]> {
	const r = await call<any>(`${V3}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
	return (r.tree ?? [])
		.filter((t: any) => t.type === "blob" && /^public\/images\/.+\.(jpe?g|png|webp|gif|svg)$/i.test(t.path))
		.map((t: any) => t.path.replace(/^public/, ""));
}

/** Current blob id of a file on the branch, or null if it doesn't exist. */
export async function currentSha(branch: string, path: string): Promise<string | null> {
	const r = await call<any>("/admin/api/graphql", {
		method: "POST",
		body: JSON.stringify({
			query: `query { repository(owner: "${OWNER}", name: "${NAME}") { object(expression: "${branch}:${path}") { oid } } }`,
		}),
	});
	return r.data?.repository?.object?.oid ?? null;
}

export async function whoAmI(): Promise<string> {
	try {
		const u = await call<any>("/admin/api/v3/user");
		return u.email || u.login || "";
	} catch {
		return "";
	}
}

export type Change = { path: string; text?: string; base64?: string; delete?: boolean };

const toBase64 = (text: string) => {
	const bytes = new TextEncoder().encode(text);
	let s = "";
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
};

/** Saves several files as a single commit, so the site rebuilds once. */
export async function commit(branch: string, message: string, changes: Change[]): Promise<string> {
	const ref = await call<any>(`${V3}/git/ref/heads/${branch}`);
	const parent = await call<any>(`${V3}/git/commits/${ref.object.sha}`);
	const tree = await Promise.all(
		changes.map(async (c) => {
			if (c.delete) return { path: c.path, mode: "100644", type: "blob", sha: null };
			const blob = await call<any>(`${V3}/git/blobs`, {
				method: "POST",
				body: JSON.stringify({ content: c.base64 ?? toBase64(c.text ?? ""), encoding: "base64" }),
			});
			return { path: c.path, mode: "100644", type: "blob", sha: blob.sha };
		}),
	);
	const newTree = await call<any>(`${V3}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
	const created = await call<any>(`${V3}/git/commits`, {
		method: "POST",
		body: JSON.stringify({ message, tree: newTree.sha, parents: [parent.sha] }),
	});
	await call(`${V3}/git/refs/heads/${branch}`, { method: "PATCH", body: JSON.stringify({ sha: created.sha }) });
	return created.sha;
}
