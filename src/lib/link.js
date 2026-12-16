// Relative links, so the built site works from any folder (Cloudflare Pages, a zip, or a preview host).
export function rootFor(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  // The 404 page is served at any address, so its links start from the site root.
  if (parts.length === 1 && parts[0].startsWith('404')) return '/';
  return parts.length ? '../'.repeat(parts.length) : './';
}
export function linkFrom(root, path) {
  const p = path.replace(/^\//, '');
  const [main, query = ''] = p.split('?');
  const file = main === '' || main.endsWith('/') ? main + 'index.html' : main;
  return root + file + (query ? '?' + query : '');
}
