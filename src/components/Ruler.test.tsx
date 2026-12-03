// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { Ruler } from './Ruler'

afterEach(cleanup)

function ticks() {
  const bar = screen.getByRole('progressbar')
  const all = [...bar.querySelectorAll('span')]
  return { bar, all, on: all.filter((t) => t.className.includes('bg-mark ')) }
}

describe('Ruler', () => {
  it('anuncia o progresso como "feito de total" para leitor de tela', () => {
    render(<Ruler value={2} total={5} label="Séries feitas" />)
    const { bar } = ticks()
    expect(bar.getAttribute('aria-label')).toBe('Séries feitas')
    expect(bar.getAttribute('aria-valuenow')).toBe('2')
    expect(bar.getAttribute('aria-valuemax')).toBe('5')
    expect(bar.getAttribute('aria-valuetext')).toBe('2 de 5')
  })

  it('mantém a densidade perto de 60 traços e pinta só o feito', () => {
    render(<Ruler value={1} total={3} label="x" />)
    const { all, on } = ticks()
    // 3 unidades x 20 traços, mais o traço do zero
    expect(all).toHaveLength(61)
    expect(on).toHaveLength(21)
  })

  it('não passa do total nem fica negativo, e zero não pinta nada', () => {
    render(<Ruler value={9} total={3} label="a" />)
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe('3 de 3')
    cleanup()
    render(<Ruler value={0} total={3} label="b" />)
    expect(ticks().on).toHaveLength(0)
  })

  it('com unidades demais vira escala contínua de 60 traços', () => {
    render(<Ruler value={50} total={200} label="c" />)
    const { all, on } = ticks()
    expect(all).toHaveLength(61)
    expect(on).toHaveLength(16)
  })
})
