export const SERVICE_WORKER_PACKAGES: string[];
export function shippedPackages(lock: { packages: Record<string, { version?: string; license?: string; dev?: boolean }> }): { path: string; name: string; version: string; license: string }[];
