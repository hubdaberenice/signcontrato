import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { sha256 } from 'js-sha256'

// ─── helpers ───────────────────────────────────────────────
function wrapText(text, maxChars) {
  const words = text.split(' ')
  const lines = []
  let line = ''
  for (const word of words) {
    if ((line + ' ' + word).trim().length > maxChars) {
      if (line) lines.push(line.trim())
      line = word
    } else {
      line = (line + ' ' + word).trim()
    }
  }
  if (line) lines.push(line.trim())
  return lines
}

function base64ToUint8Array(dataUrl) {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
  const raw = atob(base64)
  const arr = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i)
  return arr
}

// ─── cores ─────────────────────────────────────────────────
const C = {
  verdeEscuro:  rgb(0.10, 0.23, 0.16),
  verdeMedio:   rgb(0.18, 0.39, 0.28),
  verdeClaro:   rgb(0.30, 0.62, 0.47),
  cinzaEscuro:  rgb(0.24, 0.23, 0.20),
  cinzaMedio:   rgb(0.48, 0.46, 0.44),
  cinzaClaro:   rgb(0.88, 0.87, 0.84),
  branco:       rgb(1, 1, 1),
  ouro:         rgb(0.72, 0.53, 0.07),
  fundoAudit:   rgb(0.96, 0.97, 0.96),
  fundoCliente: rgb(0.94, 0.97, 0.95),
}

// ─── constantes A4 ─────────────────────────────────────────
const A4_W   = 595.28
const A4_H   = 841.89
const MARGIN = 55
const CW     = A4_W - MARGIN * 2  // content width = 485.28

// ───────────────────────────────────────────────────────────
// FUNÇÃO PRINCIPAL
// ───────────────────────────────────────────────────────────
/**
 * @param {Object} params
 * @param {Object} params.contrato     - { titulo, empresa, token, corpo }
 * @param {Object} params.cliente      - { nome, cpf, dob, whatsapp, email }
 * @param {Object} params.vendedor     - { nome, matricula }
 * @param {string} params.sigCliente   - base64 PNG da assinatura do cliente  (pode ser null)
 * @param {string} params.sigVendedor  - base64 PNG da assinatura do vendedor (pode ser null)
 * @param {Object} params.auditoria    - { ip, timestamp, userAgent }
 * @returns {Promise<{ bytes: Uint8Array, hash: string, nomeArquivo: string }>}
 */
export async function gerarPDFAssinado({
  contrato,
  cliente,
  vendedor,
  sigCliente   = null,
  sigVendedor  = null,
  auditoria    = {},
}) {
  const agora = auditoria.timestamp ?? new Date().toISOString()

  // Hash do documento
  const conteudoHash = [
    contrato.titulo, contrato.token, contrato.corpo,
    cliente.nome, cliente.cpf, agora,
  ].join('|')
  const hashDoc = sha256(conteudoHash)

  // ── Cria PDF ──────────────────────────────────────────────
  const pdfDoc = await PDFDocument.create()

  pdfDoc.setTitle(contrato.titulo)
  pdfDoc.setAuthor(contrato.empresa)
  pdfDoc.setSubject(`Contrato — ${cliente.nome}`)
  pdfDoc.setKeywords([contrato.empresa, 'assinatura digital', contrato.token])
  pdfDoc.setCreator('AssineJá — Sistema de Assinatura Digital')
  pdfDoc.setProducer('pdf-lib')
  pdfDoc.setCreationDate(new Date())

  const fReg  = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const fMono = await pdfDoc.embedFont(StandardFonts.Courier)

  // ── PÁGINA 1 — Contrato ───────────────────────────────────
  const p1 = pdfDoc.addPage([A4_W, A4_H])
  _drawHeader(p1, contrato, agora, fBold, fReg, fMono)

  let y = A4_H - 125
  // Título
  p1.drawText(contrato.titulo.toUpperCase(), { x: MARGIN, y, size: 13, font: fBold, color: C.verdeEscuro })
  y -= 8
  p1.drawRectangle({ x: MARGIN, y, width: CW, height: 1.5, color: C.verdeClaro })
  y -= 22

  // Box beneficiário
  p1.drawRectangle({ x: MARGIN, y: y - 84, width: CW, height: 84, color: C.fundoCliente, borderColor: C.verdeClaro, borderWidth: 0.5 })
  p1.drawText('IDENTIFICAÇÃO DO BENEFICIÁRIO', { x: MARGIN + 12, y: y - 16, size: 8, font: fBold, color: C.verdeMedio })
  const campos = [
    ['Nome completo', cliente.nome],
    ['CPF',           cliente.cpf],
    ['Data de nascimento', cliente.dob ? new Date(cliente.dob + 'T12:00:00').toLocaleDateString('pt-BR') : '—'],
    ['WhatsApp',      cliente.whatsapp ?? '—'],
  ]
  campos.forEach(([label, valor], i) => {
    const col = i % 2 === 0 ? MARGIN + 12 : MARGIN + CW / 2 + 6
    const row = i < 2 ? y - 32 : y - 54
    p1.drawText(label + ':', { x: col, y: row,      size: 8,  font: fBold, color: C.cinzaMedio })
    p1.drawText(valor,        { x: col, y: row - 11, size: 10, font: fReg,  color: C.cinzaEscuro })
  })
  y -= 100

  // Corpo do contrato
  const paragrafos = contrato.corpo.split('\n').filter(l => l.trim())
  for (const para of paragrafos) {
    const ehTitulo = /^\d+\./.test(para.trim())
    const font     = ehTitulo ? fBold : fReg
    const cor      = ehTitulo ? C.verdeEscuro : C.cinzaEscuro
    const size     = ehTitulo ? 10.5 : 10
    const linhas   = wrapText(para, ehTitulo ? 80 : 90)
    const blocoH   = linhas.length * 15 + (ehTitulo ? 8 : 4)
    if (y - blocoH < MARGIN + 50) break // não transborda (página 2 tem as assinaturas)
    if (ehTitulo) y -= 6
    for (const linha of linhas) { p1.drawText(linha, { x: MARGIN, y, size, font, color: cor }); y -= 15 }
    y -= ehTitulo ? 4 : 2
  }

  _drawFooter(p1, 1, 2, contrato.titulo, hashDoc, fReg, fMono)

  // ── PÁGINA 2 — Assinaturas + Auditoria ───────────────────
  const p2 = pdfDoc.addPage([A4_W, A4_H])
  _drawHeader(p2, contrato, agora, fBold, fReg, fMono, 'TERMO DE ASSINATURA DIGITAL')

  let y2 = A4_H - 100
  _sectionTitle(p2, 'ASSINATURAS', y2, fBold, fReg)
  y2 -= 24

  const SW = (CW - 24) / 2
  const SH = 110

  // Caixas de assinatura
  for (const [ox, titulo, nome, doc] of [
    [MARGIN,        'BENEFICIÁRIO',  cliente.nome,   cliente.cpf],
    [MARGIN + SW + 24, 'REPRESENTANTE', vendedor.nome, vendedor.matricula],
  ]) {
    p2.drawRectangle({ x: ox, y: y2 - SH, width: SW, height: SH, color: C.branco, borderColor: C.cinzaClaro, borderWidth: 0.8 })
    p2.drawText(titulo, { x: ox + 8, y: y2 - 16, size: 7, font: fBold, color: C.verdeMedio })
    p2.drawRectangle({ x: ox, y: y2 - SH + 26, width: SW, height: 0.5, color: C.cinzaClaro })
    p2.drawText(nome, { x: ox + 8, y: y2 - SH + 16, size: 8, font: fBold, color: C.cinzaEscuro })
    p2.drawText(doc,  { x: ox + 8, y: y2 - SH + 5,  size: 7, font: fMono, color: C.cinzaMedio })
  }

  // Embed assinaturas PNG
  for (const [sig, ox] of [[sigCliente, MARGIN], [sigVendedor, MARGIN + SW + 24]]) {
    if (!sig) continue
    try {
      const imgBytes = base64ToUint8Array(sig)
      const png      = await pdfDoc.embedPng(imgBytes)
      const dims     = png.scaleToFit(SW - 16, SH - 36)
      p2.drawImage(png, {
        x: ox + (SW - dims.width) / 2,
        y: y2 - SH + 32 + (SH - 36 - dims.height) / 2,
        width: dims.width, height: dims.height, opacity: 0.92,
      })
    } catch (_) { /* ignora se PNG inválido */ }
  }

  y2 -= SH + 36

  // Auditoria
  _sectionTitle(p2, 'TRILHA DE AUDITORIA', y2, fBold, fReg)
  y2 -= 14

  const auditRows = [
    ['Hash SHA-256',          hashDoc],
    ['Data/hora UTC',         agora],
    ['IP do signatário',      auditoria.ip ?? '—'],
    ['Referência',            contrato.token],
    ['Vendedor',              `${vendedor.nome} — ${vendedor.matricula}`],
    ['Plataforma',            'AssineJá — Assinatura Digital Avançada'],
  ]
  p2.drawRectangle({ x: MARGIN, y: y2 - auditRows.length * 22 - 10, width: CW, height: auditRows.length * 22 + 10, color: C.fundoAudit, borderColor: C.verdeClaro, borderWidth: 0.5 })
  auditRows.forEach(([campo, valor], i) => {
    const ay = y2 - 14 - i * 22
    p2.drawText(campo + ':', { x: MARGIN + 10, y: ay,      size: 8, font: fBold, color: C.cinzaMedio })
    p2.drawText(valor.length > 82 ? valor.slice(0, 82) + '…' : valor, { x: MARGIN + 10, y: ay - 10, size: 8, font: fMono, color: C.cinzaEscuro })
    if (i < auditRows.length - 1) p2.drawRectangle({ x: MARGIN + 10, y: ay - 14, width: CW - 20, height: 0.4, color: C.cinzaClaro })
  })
  y2 -= auditRows.length * 22 + 28

  // Declaração de validade
  const decl = 'Este documento foi assinado eletronicamente conforme a MP nº 2.200-2/2001. Constitui assinatura eletrônica avançada, com validade jurídica garantida pela trilha de auditoria, identificação do signatário e hash SHA-256 do documento.'
  const declLinhas = wrapText(decl, 98)
  p2.drawRectangle({ x: MARGIN, y: y2 - declLinhas.length * 11 - 10, width: CW, height: declLinhas.length * 11 + 10, color: rgb(0.95, 0.97, 0.94), borderColor: C.verdeClaro, borderWidth: 0.5 })
  declLinhas.forEach((linha, i) => p2.drawText(linha, { x: MARGIN + 10, y: y2 - 9 - i * 11, size: 7.5, font: fReg, color: C.cinzaMedio }))

  _drawFooter(p2, 2, 2, 'Termo de Assinatura', hashDoc, fReg, fMono)

  // ── Serializa ─────────────────────────────────────────────
  const bytes = await pdfDoc.save()
  const nomeArquivo = `contrato-${contrato.token}-${cliente.cpf.replace(/\D/g, '')}.pdf`

  return { bytes, hash: hashDoc, nomeArquivo }
}

// ─── helpers de desenho ────────────────────────────────────
function _drawHeader(page, contrato, agora, fBold, fReg, fMono, subtitulo = 'Sistema de Assinatura Digital') {
  page.drawRectangle({ x: 0, y: A4_H - 90, width: A4_W, height: 90, color: C.verdeEscuro })
  page.drawRectangle({ x: 0, y: A4_H - 93, width: A4_W, height: 3,  color: C.ouro })
  page.drawText(contrato.empresa,  { x: MARGIN, y: A4_H - 38, size: 22, font: fBold, color: C.branco })
  page.drawText(subtitulo,         { x: MARGIN, y: A4_H - 56, size: 10, font: fReg,  color: rgb(0.7, 0.85, 0.76) })
  const tokenLabel = 'Nº ' + contrato.token
  page.drawText(tokenLabel, { x: A4_W - MARGIN - fMono.widthOfTextAtSize(tokenLabel, 10), y: A4_H - 38, size: 10, font: fMono, color: rgb(0.7, 0.85, 0.76) })
  const dataLabel = 'Gerado em ' + new Date(agora).toLocaleDateString('pt-BR')
  page.drawText(dataLabel, { x: A4_W - MARGIN - fReg.widthOfTextAtSize(dataLabel, 9), y: A4_H - 54, size: 9, font: fReg, color: rgb(0.6, 0.75, 0.66) })
}

function _drawFooter(page, num, total, titulo, hash, fReg, fMono) {
  page.drawRectangle({ x: 0, y: 0, width: A4_W, height: 30, color: C.verdeEscuro })
  page.drawText(`Página ${num} de ${total} — ${titulo}`, { x: MARGIN, y: 11, size: 8, font: fReg, color: rgb(0.7, 0.85, 0.76) })
  page.drawText('Hash: ' + hash.slice(0, 40) + '...', { x: A4_W - MARGIN - 230, y: 11, size: 7, font: fMono, color: rgb(0.5, 0.65, 0.56) })
}

function _sectionTitle(page, texto, y, fBold, fReg) {
  page.drawText(texto, { x: MARGIN, y, size: 9, font: fBold, color: C.verdeMedio })
  page.drawRectangle({ x: MARGIN, y: y - 6, width: CW, height: 1, color: C.verdeClaro })
}
