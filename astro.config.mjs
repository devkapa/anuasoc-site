import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://www.anuasoc.com',
  trailingSlash: 'never',
  build: { format: 'file' },
  integrations: [react()],
  // The editor at /admin is one large bundle; visitors never load it.
  vite: { build: { chunkSizeWarningLimit: 2500 } },
});
