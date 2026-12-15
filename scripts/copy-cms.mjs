// Copies the Sveltia CMS bundle into public/admin/cms so /admin works without a CDN.
import { cpSync, rmSync } from 'node:fs';
const dest = 'public/admin/cms';
rmSync(dest, { recursive: true, force: true });
cpSync('node_modules/@sveltia/cms/dist', dest, { recursive: true, filter: (p) => !p.endsWith('.map') });
console.log('Sveltia CMS copied to', dest);
