// The open-source packages whose code ends up inside Jim, read from package-lock.json.
// Shared by scripts/licenses.mjs and src/data/licenses.test.ts.

/** Dev-only packages that are still bundled: the service worker's Workbox modules. */
export const SERVICE_WORKER_PACKAGES = ['workbox-core', 'workbox-expiration', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-window'];

/** Runtime dependencies that contain no code (type declarations only). */
const TYPES_ONLY = /^(@types\/|csstype$)/;

/**
 * @param {{ packages: Record<string, { version?: string; license?: string; dev?: boolean }> }} lock
 * @returns {{ path: string; name: string; version: string; license: string }[]} sorted by name
 */
export function shippedPackages(lock) {
  const out = [];
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path.startsWith('node_modules/')) continue;
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    const shipped = (!p.dev && !TYPES_ONLY.test(name)) || (path === `node_modules/${name}` && SERVICE_WORKER_PACKAGES.includes(name));
    if (shipped) out.push({ path, name, version: p.version ?? '', license: p.license ?? 'see licence text' });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
}
