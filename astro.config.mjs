import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://www.anuasoc.com',
  trailingSlash: 'never',
  build: { format: 'file' },
});
