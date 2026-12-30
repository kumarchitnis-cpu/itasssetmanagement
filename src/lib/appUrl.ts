/** Build an absolute URL that respects the app's deployment base path. */
export function appUrl(path = ""): string {
  const basePath = import.meta.env.BASE_URL;
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  return new URL(path.replace(/^\/+/, ""), `${window.location.origin}${normalizedBase}`).toString();
}
