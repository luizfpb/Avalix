// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { FirstSteps } from './FirstSteps'
import type { OrgActivation } from './api'

const { activationMock, trackMock } = vi.hoisted(() => ({ activationMock: vi.fn(), trackMock: vi.fn() }))

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  useOrgActivation: activationMock,
}))
vi.mock('../../lib/track', () => ({ trackEvent: trackMock }))

const zero: OrgActivation = { subjects: 0, assessments: 0, plans: 0, links: 0, logs: 0, student_logs: 0 }

function renderSteps(a: OrgActivation | null) {
  activationMock.mockReturnValue({ data: a })
  return render(
    <MemoryRouter>
      <FirstSteps orgId="org-1" firstSubjectId="s-1" labels={{ singular: 'aluno' }} />
    </MemoryRouter>
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(cleanup)

describe('FirstSteps', () => {
  it('conta os passos pelo dado real e leva ao próximo dentro da ficha', () => {
    renderSteps({ ...zero, subjects: 2, assessments: 1 })
    expect(screen.getByRole('progressbar', { name: 'Primeiros passos feitos' }).getAttribute('aria-valuetext')).toBe('2 de 5')
    const next = screen.getByRole('link', { name: 'Montar um treino' })
    expect(next.getAttribute('href')).toBe('/avaliados/s-1/treinos/nova')
    fireEvent.click(next)
    expect(trackMock).toHaveBeenCalledWith('org-1', 'onboarding_passo_aberto', { passo: 'treino' })
    expect(trackMock).toHaveBeenCalledWith('org-1', 'onboarding_visto', { feitos: 2 })
  })

  it('no último passo explica como testar o link em vez de um botão', () => {
    renderSteps({ ...zero, subjects: 1, assessments: 1, plans: 1, links: 1 })
    expect(screen.getByText(/abra você mesmo o link no seu celular/)).toBeTruthy()
  })

  it('some quando tudo foi feito ou sem dado (banco sem a 0063)', () => {
    renderSteps({ subjects: 1, assessments: 1, plans: 1, links: 1, logs: 3, student_logs: 1 })
    expect(screen.queryByRole('heading', { name: 'Primeiros passos' })).toBeNull()
    cleanup()
    renderSteps(null)
    expect(screen.queryByRole('heading', { name: 'Primeiros passos' })).toBeNull()
  })

  it('dispensado fica dispensado neste aparelho', () => {
    renderSteps({ ...zero, subjects: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar primeiros passos' }))
    expect(screen.queryByRole('heading', { name: 'Primeiros passos' })).toBeNull()
    expect(trackMock).toHaveBeenCalledWith('org-1', 'onboarding_dispensado', { feitos: 1 })
    cleanup()
    renderSteps({ ...zero, subjects: 1 })
    expect(screen.queryByRole('heading', { name: 'Primeiros passos' })).toBeNull()
  })
})
