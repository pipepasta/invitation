// Imports nothing, so the client can use it without pulling in the field table.

/** Reads a postal code typed as 650-0042, ６５０－００４２ or 〒6500042 as seven ASCII digits. */
export function normalizePostalCode(text: string): string {
  return text.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)).replace(/[\s〒\-‐－ー−]/g, '');
}
