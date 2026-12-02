// Certificates: share links, LinkedIn, QR codes and direct downloads (PDF / PNG) — no print dialog.
// The heavy libraries (html-to-image, jsPDF, qrcode) load only when they're used.

/** The link people share: /c/<code> shows a preview card on LinkedIn, WhatsApp, Slack and X, then opens the page. */
export const shareUrl = (cert) => `${window.location.origin}/c/${encodeURIComponent(cert.code)}`

/** LinkedIn's "Add licence or certification" form, pre-filled with this certificate. */
export function linkedInUrl(cert) {
  const issued = new Date(cert.issued_at)
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: `${cert.topic.title} — SkillForge Certificate of Completion`,
    organizationName: 'SkillForge',
    issueYear: String(issued.getFullYear()),
    issueMonth: String(issued.getMonth() + 1),
    certUrl: shareUrl(cert),
    certId: cert.code,
  })
  return `https://www.linkedin.com/profile/add?${params}`
}

/** A QR code (data: URL) that opens the certificate's share link — printed on the certificate itself. */
export async function qrDataUrl(text) {
  const QR = await import('qrcode')
  return QR.toDataURL(text, { margin: 1, width: 240, color: { dark: '#1d1b2c', light: '#fffdf8' }, errorCorrectionLevel: 'M' })
}

const fileName = (cert, ext) => `skillforge-${cert.topic.slug}-certificate${cert.code ? `-${cert.code}` : ''}.${ext}`

function save(url, name) {
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a); a.click(); a.remove()
}

async function snapshot(node, format = 'png') {
  const { toJpeg, toPng } = await import('html-to-image')
  // Render at 2× for a crisp file; skip anything marked no-export (the sample watermark is kept on samples).
  const opts = { pixelRatio: 2, cacheBust: true, filter: (el) => !(el.classList && el.classList.contains('no-export')) }
  // Exports always use the same wide layout (not whatever width the modal or window has right now).
  node.classList.add('cert-exporting')
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  try {
    // The PDF embeds a high-quality JPEG: a PNG of this size would make a ~14 MB file, the JPEG well under 1 MB.
    return format === 'jpeg' ? await toJpeg(node, { ...opts, quality: 0.92, backgroundColor: '#ffffff' }) : await toPng(node, opts)
  } finally {
    node.classList.remove('cert-exporting')
  }
}

/** Download the rendered certificate as a PNG image. */
export async function downloadPng(node, cert) {
  save(await snapshot(node), fileName(cert, 'png'))
}

/** Download the rendered certificate as an A4 landscape PDF. */
export async function downloadPdf(node, cert) {
  const jpg = await snapshot(node, 'jpeg')
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth(), pageH = pdf.internal.pageSize.getHeight()
  const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = jpg })
  const margin = 8
  const scale = Math.min((pageW - 2 * margin) / img.width, (pageH - 2 * margin) / img.height)
  const w = img.width * scale, h = img.height * scale
  pdf.addImage(jpg, 'JPEG', (pageW - w) / 2, (pageH - h) / 2, w, h)
  pdf.setProperties({ title: `${cert.name} — ${cert.topic.title} certificate`, author: 'SkillForge', subject: `Certificate ID ${cert.code}` })
  const url = URL.createObjectURL(pdf.output('blob'))
  save(url, fileName(cert, 'pdf'))
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
