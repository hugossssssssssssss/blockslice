export function resolveAssetUrl(
  relativePath: string,
  version?: number,
  baseUrl?: string,
): string {
  const base = baseUrl ?? import.meta.env.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanRel = relativePath.replace(/^\/+/, '');
  const full = `${normalizedBase}${cleanRel}`;
  if (version === undefined) return full;
  const sep = full.includes('?') ? '&' : '?';
  return `${full}${sep}v=${encodeURIComponent(String(version))}`;
}
