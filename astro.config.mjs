import { defineConfig } from 'astro/config';
// Private test site: static output, no sitemap, nothing indexed.
export default defineConfig({
  output: 'static',
  build: { format: 'directory', assets: 'assets' },
  trailingSlash: 'ignore',
});
