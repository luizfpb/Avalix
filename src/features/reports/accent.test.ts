import { describe, expect, it } from 'vitest'
import {
  DEFAULT_ACCENT_HEX,
  FAT_HEX,
  MIN_GRAPHIC_CONTRAST,
  MIN_TEXT_CONTRAST,
  PDF_ACCENT_PRESETS,
  PDF_ACCENT_RE,
  accentAdjustments,
  contrastRatio,
  darkenToContrast,
  distinctFrom,
  normalizeHex,
  resolvePdfAccent,
} from './accent'

const WHITE = '#FFFFFF'
const INK = '#18181B'

describe('normalizeHex', () => {
  it('aceita o que a pessoa costuma digitar e devolve no formato do CHECK do banco', () => {
    expect(normalizeHex('1f3a5f')).toBe('#1F3A5F')
    expect(normalizeHex(' #1f3a5f ')).toBe('#1F3A5F')
    expect(normalizeHex('#abc')).toBe('#AABBCC')
    for (const v of ['1f3a5f', '#abc']) expect(PDF_ACCENT_RE.test(normalizeHex(v)!)).toBe(true)
  })

  it('recusa o que não é cor', () => {
    for (const v of ['', null, undefined, '#12345', '#GGGGGG', 'azul', '#1F3A5F0']) {
      expect(normalizeHex(v)).toBeNull()
    }
  })
})

describe('contraste', () => {
  it('segue a fórmula da WCAG nos extremos', () => {
    expect(contrastRatio('#000000', WHITE)).toBeCloseTo(21, 5)
    expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 5)
  })

  it('as cores prontas são legíveis como texto sobre o branco', () => {
    for (const p of PDF_ACCENT_PRESETS) {
      expect(PDF_ACCENT_RE.test(p.hex)).toBe(true)
      expect(contrastRatio(p.hex, WHITE)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })

  it('escurece mantendo o matiz até o contraste pedido', () => {
    const dark = darkenToContrast('#F2C94C', MIN_GRAPHIC_CONTRAST)
    expect(contrastRatio(dark, WHITE)).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
    // continua amarelado: vermelho e verde acima do azul, como na original
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(dark.slice(i, i + 2), 16))
    expect(r).toBeGreaterThan(b)
    expect(g).toBeGreaterThan(b)
  })
})

describe('resolvePdfAccent', () => {
  it('sem cor escolhida, devolve o roxo de sempre e não marca como do estúdio', () => {
    for (const v of [null, undefined, '', 'inválida']) {
      expect(resolvePdfAccent(v)).toEqual({ custom: false, fill: DEFAULT_ACCENT_HEX, text: DEFAULT_ACCENT_HEX, onFill: WHITE })
    }
  })

  it('cor escura entra como está, com texto branco por cima', () => {
    expect(resolvePdfAccent('#0e5e63')).toEqual({ custom: true, fill: '#0E5E63', text: '#0E5E63', onFill: WHITE })
  })

  it('cor clara demais: a linha escurece e o texto vira grafite', () => {
    const a = resolvePdfAccent('#F2C94C')
    expect(a.custom).toBe(true)
    expect(a.fill).not.toBe('#F2C94C')
    expect(contrastRatio(a.fill, WHITE)).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
    expect(a.text).toBe(INK)
  })

  it('cor média (boa para linha, fraca para texto) mantém a linha e troca só o texto', () => {
    // #2FA0A0: ~3,1:1 sobre o branco
    const ratio = contrastRatio('#2FA0A0', WHITE)
    expect(ratio).toBeGreaterThanOrEqual(MIN_GRAPHIC_CONTRAST)
    expect(ratio).toBeLessThan(MIN_TEXT_CONTRAST)
    const a = resolvePdfAccent('#2FA0A0')
    expect(a.fill).toBe('#2FA0A0')
    expect(a.text).toBe(INK)
    // texto branco sobre ela não chega a 4,5:1: o texto por cima fica escuro
    expect(a.onFill).toBe(INK)
    expect(accentAdjustments('#2FA0A0')).toEqual({ darkened: false, textFallback: true })
  })

  it('avisa a tela do que vai mudar no PDF', () => {
    expect(accentAdjustments('#1F3A5F')).toEqual({ darkened: false, textFallback: false })
    expect(accentAdjustments('#F2C94C')).toEqual({ darkened: true, textFallback: true })
  })
})

describe('distinctFrom', () => {
  it('troca a série quando ela se confunde com o magenta da massa gorda', () => {
    expect(distinctFrom('#B05A80', FAT_HEX, DEFAULT_ACCENT_HEX)).toBe(DEFAULT_ACCENT_HEX)
    expect(distinctFrom('#0E5E63', FAT_HEX, DEFAULT_ACCENT_HEX)).toBe('#0E5E63')
  })
})
