/** Basic structural GSTIN validation (the official 15-character GSTIN format). */
export function normalizeGstin(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

export function isValidGstin(value: string): boolean {
  const gstin = normalizeGstin(value);
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return false;

  // GSTIN's final character is a base-36 check character. Keep this a local
  // format/checksum check; registration status must be verified with GSTN.
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let factor = 2;
  let sum = 0;
  for (let i = gstin.length - 2; i >= 0; i--) {
    const product = alphabet.indexOf(gstin[i]) * factor;
    sum += Math.floor(product / 36) + (product % 36);
    factor = factor === 2 ? 1 : 2;
  }
  const check = (36 - (sum % 36)) % 36;
  return gstin[14] === alphabet[check];
}

export function splitGst(amount: number, rate: number, interState: boolean) {
  const totalTax = Math.round(amount * rate) / 100;
  return interState
    ? { cgst: 0, sgst: 0, igst: totalTax, totalTax }
    : { cgst: totalTax / 2, sgst: totalTax / 2, igst: 0, totalTax };
}
