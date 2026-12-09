// Passkeys (WebAuthn) in the browser: turn the server's JSON options into what navigator.credentials wants, and the
// resulting credential back into JSON. Uses the browser's own JSON helpers when it has them.

const b64urlToBuf = (s) => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer
}
const bufToB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

// Passkeys belong to a site name: they can't work at a bare IP address (http://127.0.0.1:8080 — use localhost).
const onIpAddress = () => /^(\d+\.){3}\d+$|^\[?[0-9a-f]*:[0-9a-f:.]*\]?$/i.test(window.location.hostname)
export const passkeysSupported = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials && !onIpAddress()
export const passkeysNeedName = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && onIpAddress()

function creationOptions(o) {
  if (PublicKeyCredential.parseCreationOptionsFromJSON) return PublicKeyCredential.parseCreationOptionsFromJSON(o)
  return {
    ...o,
    challenge: b64urlToBuf(o.challenge),
    user: { ...o.user, id: b64urlToBuf(o.user.id) },
    excludeCredentials: (o.excludeCredentials || []).map((c) => ({ ...c, id: b64urlToBuf(c.id) })),
  }
}

function requestOptions(o) {
  if (PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(o)
  return { ...o, challenge: b64urlToBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map((c) => ({ ...c, id: b64urlToBuf(c.id) })) }
}

function toJSON(cred) {
  try { if (cred.toJSON) return cred.toJSON() } catch { /* some browsers have it but fail on it: fall through */ }
  const r = cred.response
  const response = { clientDataJSON: bufToB64url(r.clientDataJSON) }
  if (r.attestationObject) {
    response.attestationObject = bufToB64url(r.attestationObject)
    response.transports = r.getTransports ? r.getTransports() : []
  }
  if (r.authenticatorData) response.authenticatorData = bufToB64url(r.authenticatorData)
  if (r.signature) response.signature = bufToB64url(r.signature)
  if (r.userHandle) response.userHandle = bufToB64url(r.userHandle)
  return { id: cred.id, rawId: bufToB64url(cred.rawId), type: cred.type, response,
    clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
    authenticatorAttachment: cred.authenticatorAttachment ?? undefined }
}

// The user closing the browser's passkey dialog isn't an error worth shouting about.
export const cancelled = (err) => err?.name === 'NotAllowedError' || err?.name === 'AbortError'

export async function createPasskey(options) {
  const cred = await navigator.credentials.create({ publicKey: creationOptions(options) })
  return toJSON(cred)
}

export async function getPasskey(options) {
  const cred = await navigator.credentials.get({ publicKey: requestOptions(options) })
  return toJSON(cred)
}
