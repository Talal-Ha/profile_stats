export function parseShorthand(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  if (!s) return null;

  // Match optional suffix (K/M/B) at the end
  const suffixMatch = s.match(/^([\d,. ]+)\s*([KMB])$/i);
  if (suffixMatch) {
    // Has a suffix — treat decimal separator as period or comma (single group)
    const rawNum = suffixMatch[1].trim().replace(/,/g, '.');
    const num = Number(rawNum);
    if (!Number.isFinite(num)) return null;
    const suffix = suffixMatch[2].toUpperCase();
    const mult = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
    return Math.round(num * mult);
  }

  // No suffix — treat commas as thousands separators
  const plain = Number(s.replace(/,/g, ''));
  if (Number.isFinite(plain)) return plain;
  return null;
}
