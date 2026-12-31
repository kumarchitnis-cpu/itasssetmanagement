export function getApiBaseUrl(configuredUrl?: string): string {
  const value = configuredUrl?.trim();
  if (!value) {
    throw new Error(
      "Invoice extraction API is not configured. Set VITE_API_BASE_URL to the Render service URL, then rebuild the frontend.",
    );
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("VITE_API_BASE_URL must be an absolute Render service URL, such as https://your-service.onrender.com.");
  }

  if (
    !["http:", "https:"].includes(url.protocol)
    || url.pathname !== "/"
    || url.search
    || url.hash
    || url.username
    || url.password
    || url.hostname.toLowerCase() === "your-render-backend-url"
  ) {
    throw new Error("VITE_API_BASE_URL must be the actual HTTP(S) Render service origin, without placeholder values, credentials, a path, query, or fragment.");
  }

  return url.origin;
}
