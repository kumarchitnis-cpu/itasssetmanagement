/** Hides legacy auto-created hardware rows for invoices that contain software licenses only. */
export function isSoftwareOnlyInvoiceAsset(asset: {
  serial_number?: string | null;
  invoices?: { software_license_details?: unknown } | null;
}): boolean {
  const licenseDetails = asset.invoices?.software_license_details;
  return Array.isArray(licenseDetails)
    && licenseDetails.length > 0
    && !asset.serial_number?.trim();
}
