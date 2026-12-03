// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MonthlyReportCard } from './MonthlyReportCard'
import type { WorkoutLogRow, WorkoutPlanDetail } from './api'

vi.mock('../organization/context', () => ({
  useOrganization: () => ({ organization: { id: 'org-1', name: 'Estúdio', subject_term: 'aluno', logo_path: null } }),
}))
vi.mock('../auth/context', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../subjects/hooks', () => ({
  useSubject: () => ({ isPending: false, data: { full_name: 'Fulana' } }),
}))
vi.mock('../assessment/hooks', () => ({
  useAssessments: () => ({ isPending: false, isError: false, data: [] }),
}))

afterEach(cleanup)

const detail = {
  plan: { id: 'p1', subject_id: 's1', evaluator_id: 'e1', name: 'Plano', weeks: 16 },
  days: [{ label: 'A', name: 'Superiores' }],
  exercises: [],
  overrides: [],
  weeks: [],
} as unknown as WorkoutPlanDetail

const log = (performed_at: string, in_progress = false) =>
  ({ performed_at, day_label: 'A', week_number: 1, feel: 3, in_progress }) as unknown as WorkoutLogRow

function renderCard(logs: WorkoutLogRow[]) {
  render(
    <MonthlyReportCard
      detail={detail}
      logs={logs}
      history={[]}
      names={{}}
      startedOn="2026-09-07"
      sessionsPerWeek={3}
      now={new Date('2026-12-03T10:00:00')}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Montar relatório' }))
}

describe('Relatório do mês na execução', () => {
  it('abre no mês que acabou de fechar e habilita quando há sessão concluída', () => {
    renderCard([log('2026-11-10'), log('2026-11-12')])
    expect(screen.getByLabelText('Mês')).toHaveProperty('value', '2026-11')
    expect(screen.getByText('2 sessões concluídas em novembro de 2026.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Baixar PDF' })).toHaveProperty('disabled', false)
  })

  it('mês sem dados fica desabilitado, com a explicação', () => {
    // a sessão em andamento não conta como treino feito
    renderCard([log('2026-11-10', true)])
    expect(screen.getByText(/Nenhuma sessão concluída nem avaliação em novembro de 2026/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Baixar PDF' })).toHaveProperty('disabled', true)
  })
})
