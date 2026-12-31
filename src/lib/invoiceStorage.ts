export interface InvoiceStorageClient {
  from(bucket: string): {
    download(path: string): PromiseLike<{
      data: Blob | null;
      error: { message: string } | null;
    }>;
  };
}

function getStorageKey(fileReference: string): string {
  const reference = fileReference.trim();
  if (!reference) {
    throw new Error("This invoice has no stored file reference.");
  }

  let objectPath = reference;
  if (/^https?:\/\//i.test(reference)) {
    let pathname: string;
    try {
      pathname = new URL(reference).pathname;
    } catch {
      throw new Error("The invoice file reference is not a valid URL.");
    }

    const marker = "/storage/v1/object/";
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex === -1) {
      throw new Error("The invoice URL does not point to Supabase Storage.");
    }

    const segments = pathname.slice(markerIndex + marker.length).split("/");
    if (["sign", "public", "authenticated"].includes(segments[0])) segments.shift();
    const bucket = segments.shift();
    if (bucket !== "invoices" || segments.length === 0) {
      throw new Error("The invoice URL does not reference a file in the invoices bucket.");
    }

    try {
      objectPath = segments.map(decodeURIComponent).join("/");
    } catch {
      throw new Error("The invoice URL contains an invalid storage path.");
    }
  }

  objectPath = objectPath.replace(/^\/+/, "");
  if (objectPath.startsWith("invoices/")) objectPath = objectPath.slice("invoices/".length);
  if (!objectPath || objectPath.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error("The invoice file reference contains an invalid storage path.");
  }

  return objectPath;
}

export async function downloadInvoiceAttachment(
  storage: InvoiceStorageClient,
  fileReference: string,
): Promise<{ blob: Blob; storageKey: string }> {
  const storageKey = getStorageKey(fileReference);
  const { data, error } = await storage.from("invoices").download(storageKey);
  if (error) {
    throw new Error(`Unable to retrieve invoice attachment from private storage: ${error.message}`);
  }
  if (!data) {
    throw new Error("The invoice attachment was not found in the private invoices bucket.");
  }

  return { blob: data, storageKey };
}
