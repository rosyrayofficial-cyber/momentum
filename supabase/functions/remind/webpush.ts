// Sending a web push message: the encryption of RFC 8291 and the sender's signature of RFC 8292,
// with nothing but the built-in WebCrypto. Checked against the example in RFC 8291.

const enc = new TextEncoder();
export const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const un = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...parts: (Uint8Array | number[])[]) => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) => new Uint8Array(await crypto.subtle.deriveBits(
  { name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), length * 8));
const jwk = (pub: Uint8Array, d?: string) => ({ kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ...(d && { d }) });
const P256 = { name: 'ECDH', namedCurve: 'P-256' };

// `test` fixes the one-time key and salt, only to compare with the RFC's example.
export async function encrypt(plain: Uint8Array, p256dh: string, auth: string, test?: { asPublic: string; asPrivate: string; salt: string }) {
  const theirs = un(p256dh);
  let ours: Uint8Array, key: CryptoKey;
  if (test) {
    ours = un(test.asPublic);
    key = await crypto.subtle.importKey('jwk', jwk(ours, test.asPrivate), P256, false, ['deriveBits']);
  } else {
    const pair = await crypto.subtle.generateKey(P256, true, ['deriveBits']) as CryptoKeyPair;
    ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    key = pair.privateKey;
  }
  const salt = test ? un(test.salt) : crypto.getRandomValues(new Uint8Array(16));
  const phone = await crypto.subtle.importKey('raw', theirs, P256, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: phone }, key, 256));
  const ikm = await hkdf(un(auth), shared, cat(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(plain, [2])));
  return cat(salt, [0, 0, 16, 0], [ours.length], ours, sealed);
}

// The Authorization header that proves the message comes from this app's server.
export async function vapid(endpoint: string, subject: string, publicKey: string, privateKey: string) {
  const part = (value: unknown) => b64u(enc.encode(JSON.stringify(value)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
  const key = await crypto.subtle.importKey('jwk', jwk(un(publicKey), privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)));
  return `vapid t=${unsigned}.${b64u(signature)}, k=${publicKey}`;
}
