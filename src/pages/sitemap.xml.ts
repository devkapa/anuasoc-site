import { pages, events, pagePath } from '../puck/content';

export async function GET({ site }: { site: URL }) {
  const paths = [...pages.filter((p) => p.id !== 'privacy').map((p) => pagePath(p.id)), ...events.map((e) => `/events/${e.id}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${new URL(p, site).href}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
}
