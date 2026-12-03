// Cor do estúdio nos PDFs (organizations.pdf_accent, 0063). Módulo puro e sem
// @react-pdf: a tela de Ajustes usa as mesmas regras para a prévia, e importar
// o pdfTheme ali arrastaria o renderer (1,4 MB) para o carregamento do app.
//
// O profissional escolhe qualquer cor, mas o papel tem regras: linha clara
// demais some no branco, e texto claro demais não se lê. Em vez de recusar a
// cor, o PDF se adapta (escurece a linha, troca o texto por grafite) e a tela
// avisa o que vai acontecer.

export const PDF_ACCENT_RE = /^#[0-9a-fA-F]{6}$/

// Acento atual do Avalix: o roxo da marca. É o que sai quando o estúdio não
// escolheu cor, e o PDF fica idêntico ao de antes da 0063.
export const DEFAULT_ACCENT_HEX = '#66539A'
const INK = '#18181B'
const PAPER = '#FFFFFF'
// Massa gorda (magenta) no gráfico da composição: a massa magra usa o acento,
// e as duas fatias precisam continuar distinguíveis.
export const FAT_HEX = '#AD567B'

// WCAG: 3:1 para elementos gráficos (linha, traço da régua) e 4,5:1 para
// texto pequeno. Os PDFs usam texto de 7 a 9 pt, sempre "texto pequeno".
export const MIN_GRAPHIC_CONTRAST = 3
export const MIN_TEXT_CONTRAST = 4.5

// Cores prontas: sóbrias, todas legíveis como texto sobre o branco. A lista é
// curta de propósito; quem tem a cor da marca digita o código.
export const PDF_ACCENT_PRESETS: { hex: string; name: string }[] = [
  { hex: '#1F3A5F', name: 'Azul-marinho' },
  { hex: '#2D5F8B', name: 'Azul' },
  { hex: '#0E5E63', name: 'Petróleo' },
  { hex: '#2E6B47', name: 'Verde' },
  { hex: '#7D2E3E', name: 'Vinho' },
  { hex: '#A14B2A', name: 'Terracota' },
  { hex: '#3F3F46', name: 'Grafite' },
]

// Aceita o que a pessoa costuma digitar ("1f3a5f", "#1F3A5F", "#abc") e
// devolve no formato do CHECK do banco (#RRGGBB, maiúsculas). null = inválido.
export function normalizeHex(input: string | null | undefined): string | null {
  if (!input) return null
  const raw = input.trim().replace(/^#/, '')
  const full = /^[0-9a-fA-F]{3}$/.test(raw) ? raw.split('').map((c) => c + c).join('') : raw
  return /^[0-9a-fA-F]{6}$/.test(full) ? `#${full.toUpperCase()}` : null
}

type Rgb = [number, number, number]

function toRgb(hex: string): Rgb {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`
}

function channel(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = toRgb(hex)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

// Escurece mantendo o matiz (mistura com preto) até atingir o contraste com o
// branco. Passos de 4%: o resultado fica o mais perto possível da cor original.
export function darkenToContrast(hex: string, min: number): string {
  const rgb = toRgb(hex)
  for (let t = 0; t <= 1; t += 0.04) {
    const candidate = toHex(rgb.map((v) => v * (1 - t)) as Rgb)
    if (contrastRatio(candidate, PAPER) >= min) return candidate
  }
  return INK
}

export type PdfAccent = {
  // true quando a cor veio do estúdio; o cabeçalho só ganha o fio colorido
  // nesse caso, para o PDF sem cor escolhida continuar como era
  custom: boolean
  // linhas, pontos, traços e áreas: sempre com 3:1 sobre o branco
  fill: string
  // texto colorido sobre o branco (variação do gráfico, link do vídeo)
  text: string
  // texto sobre uma área cheia de `fill`
  onFill: string
}

export function resolvePdfAccent(hex: string | null | undefined): PdfAccent {
  const chosen = normalizeHex(hex)
  const base = chosen ?? DEFAULT_ACCENT_HEX
  const fill = contrastRatio(base, PAPER) >= MIN_GRAPHIC_CONTRAST ? base : darkenToContrast(base, MIN_GRAPHIC_CONTRAST)
  return {
    custom: chosen != null,
    fill,
    // Cor clara como texto não é escurecida: vira grafite. Um "verde-limão
    // escurecido" no meio do texto parece erro de impressão, não marca.
    text: contrastRatio(base, PAPER) >= MIN_TEXT_CONTRAST ? base : INK,
    onFill: contrastRatio(PAPER, fill) >= MIN_TEXT_CONTRAST ? PAPER : INK,
  }
}

// O que a cor vai sofrer no PDF, para a tela de Ajustes avisar antes de salvar.
export function accentAdjustments(hex: string): { darkened: boolean; textFallback: boolean } {
  const ratio = contrastRatio(hex, PAPER)
  return { darkened: ratio < MIN_GRAPHIC_CONTRAST, textFallback: ratio < MIN_TEXT_CONTRAST }
}

// Duas séries no mesmo gráfico (massa magra e massa gorda) não podem ter cores
// parecidas. Distância simples em RGB: basta para pegar "o estúdio escolheu
// um rosa quase igual ao magenta"; nesse caso a série volta ao roxo.
export function distinctFrom(color: string, other: string, fallback: string): string {
  const [r1, g1, b1] = toRgb(color)
  const [r2, g2, b2] = toRgb(other)
  const dist = Math.hypot(r1 - r2, g1 - g2, b1 - b2)
  return dist < 70 ? fallback : color
}
