/** Returns +232XXXXXXXX, another international number if it starts with "+", or null. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  const international = trimmed.startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('232')) {
    let local = digits.slice(3);
    if (local.length === 9 && local.startsWith('0')) local = local.slice(1); // +232 076...
    return local.length === 8 ? `+232${local}` : null;
  }
  if (international) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (digits.length === 9 && digits.startsWith('0')) return `+232${digits.slice(1)}`; // 076 123456
  if (digits.length === 8 && !digits.startsWith('0')) return `+232${digits}`;       // 76 123456
  return null;
}

export const telLink = (e164: string) => `tel:${e164}`;
export const whatsappLink = (e164: string) => `https://wa.me/${e164.slice(1)}`;
