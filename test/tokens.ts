// Makes sign-in tokens with a throw-away key, so tests never need a real Firebase account.
export async function testKeys() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'test-key' };
  return { pair, jwk, source: async (kid: string) => (kid === 'test-key' ? jwk : undefined) };
}
export async function makeToken(keys: Awaited<ReturnType<typeof testKeys>>, now: number, claims: Record<string, unknown>) {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const body = `${b64({ alg: 'RS256', kid: 'test-key' })}.${b64({
    aud: 'salonex-test', iss: 'https://securetoken.google.com/salonex-test', iat: now, auth_time: now, exp: now + 3600, ...claims })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.pair.privateKey, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(sig).toString('base64url')}`;
}
