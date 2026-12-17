// Imports nothing, so the client can use it without pulling in the field table.

/** Reads a postal code typed as 100-0001, １００－０００１ or 〒1000001 as seven ASCII digits. */
export function normalizePostalCode(text: string): string {
  return text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/[\s〒\-‐－ー−]/g, '');
}
