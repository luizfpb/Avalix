// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import Dashboard from './Dashboard'

const {
  useAuthMock,
  useOrganizationMock,
  useSubjectsMock,
  usePendingIntakesMock,
  useUpcomingAppointmentsMock,
  useLastAssessmentBySubjectMock,
  useOrgActivePlansMock,
  useOrgWorkoutLogSummaryMock,
  useOrgRecentLogsMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useOrganizationMock: vi.fn(),
  useSubjectsMock: vi.fn(),
  usePendingIntakesMock: vi.fn(),
  useUpcomingAppointmentsMock: vi.fn(),
  useLastAssessmentBySubjectMock: vi.fn(),
  useOrgActivePlansMock: vi.fn(),
  useOrgWorkoutLogSummaryMock: vi.fn(),
  useOrgRecentLogsMock: vi.fn(),
}))

vi.mock('../features/auth/context', () => ({
  useAuth: useAuthMock,
}))

vi.mock('../features/organization/context', () => ({
  useOrganization: useOrganizationMock,
}))

vi.mock('../features/subjects/hooks', () => ({
  useSubjects: useSubjectsMock,
}))

vi.mock('../features/anamnesis/intakeHooks', () => ({
  usePendingIntakes: usePendingIntakesMock,
}))

vi.mock('../features/appointments/hooks', () => ({
  useUpcomingAppointments: useUpcomingAppointmentsMock,
}))

vi.mock('../features/assessment/hooks', () => ({
  useLastAssessmentBySubject: useLastAssessmentBySubjectMock,
}))

// Primeiros passos têm teste próprio (FirstSteps.test.tsx).
vi.mock('../features/activation/FirstSteps', () => ({ FirstSteps: () => null }))

vi.mock('../features/workout/hooks', () => ({
  useOrgActivePlans: useOrgActivePlansMock,
  useOrgWorkoutLogSummary: useOrgWorkoutLogSummaryMock,
  useOrgRecentLogs: useOrgRecentLogsMock,
}))

function query<T>(data: T, overrides: Record<string, unknown> = {}) {
  return {
    data,
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    ...overrides,
  }
}

const subject = {
  id: 'subject-1',
  full_name: 'Ana Souza',
  is_active: true,
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-08-27T12:00:00.000Z'))

  useAuthMock.mockReturnValue({ user: { id: 'user-1', factors: [] } })
  useOrganizationMock.mockReturnValue({
    organization: { id: 'org-1', name: 'Estúdio Teste', subject_term: 'aluno' },
  })
  useSubjectsMock.mockReturnValue(query([subject]))
  usePendingIntakesMock.mockReturnValue(query([]))
  useUpcomingAppointmentsMock.mockReturnValue(query([]))
  useLastAssessmentBySubjectMock.mockReturnValue(query({ 'subject-1': '2026-08-01' }))
  useOrgActivePlansMock.mockReturnValue(query([]))
  useOrgWorkoutLogSummaryMock.mockReturnValue(query({}))
  useOrgRecentLogsMock.mockReturnValue(query([]))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Dashboard', () => {
  it('leva os sinais operacionais da antiga Carteira para Precisam de atenção', () => {
    useLastAssessmentBySubjectMock.mockReturnValue(
      query({ 'subject-1': '2025-01-10' })
    )
    useOrgActivePlansMock.mockReturnValue(
      query([
        {
          planId: 'plan-1',
          subjectId: 'subject-1',
          name: 'Plano força',
          weeks: 16,
          sessionsPerWeek: 3,
          startsOn: '2026-06-01',
          createdOn: '2026-05-20T10:00:00Z',
        },
      ])
    )
    useOrgWorkoutLogSummaryMock.mockReturnValue(
      query({ 'plan-1': { count: 1, lastDate: '2026-07-01', firstDate: '2026-06-02' } })
    )

    renderDashboard()

    const section = screen.getByRole('heading', { name: 'Precisam de atenção' }).closest('section')
    expect(section).not.toBeNull()
    const attention = within(
      within(section as HTMLElement).getByRole('list', { name: 'Alunos que precisam de atenção' })
    )
    expect(attention.getByText('Ana Souza')).toBeTruthy()
    expect(attention.getByText('Reavaliar')).toBeTruthy()
    expect(attention.getByText('Sem treino recente')).toBeTruthy()
    expect(attention.getByText(/\d+% de adesão/)).toBeTruthy()
    expect(attention.getByRole('link', { name: /Execução/ }).getAttribute('href')).toBe(
      '/avaliados/subject-1/treinos/plan-1/execucao'
    )
  })

  it('os números viram filtros da lista de atenção', () => {
    useSubjectsMock.mockReturnValue(
      query([subject, { id: 'subject-2', full_name: 'Bruno Lima', is_active: true }])
    )
    useLastAssessmentBySubjectMock.mockReturnValue(
      query({ 'subject-1': '2025-01-10', 'subject-2': '2025-01-10' })
    )
    useOrgActivePlansMock.mockReturnValue(
      query([
        {
          planId: 'plan-1',
          subjectId: 'subject-1',
          name: 'Plano força',
          weeks: 16,
          sessionsPerWeek: 3,
          startsOn: '2026-06-01',
          createdOn: '2026-05-20T10:00:00Z',
        },
      ])
    )
    useOrgWorkoutLogSummaryMock.mockReturnValue(
      query({ 'plan-1': { count: 1, lastDate: '2026-07-01', firstDate: '2026-06-02' } })
    )

    renderDashboard()

    const lista = () => screen.getByRole('list', { name: 'Alunos que precisam de atenção' })
    expect(within(lista()).getByText('Bruno Lima')).toBeTruthy()
    const filtro = screen.getByRole('button', { name: /Sem treino recente/ })
    expect(filtro.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(filtro)

    expect(filtro.getAttribute('aria-pressed')).toBe('true')
    expect(within(lista()).getByText('Ana Souza')).toBeTruthy()
    expect(within(lista()).queryByText('Bruno Lima')).toBeNull()
  })

  it('mostra quantos alunos estão ativos e quantos estão em dia fora da lista', () => {
    useSubjectsMock.mockReturnValue(
      query([subject, { id: 'subject-2', full_name: 'Bruno Lima', is_active: true }])
    )
    useLastAssessmentBySubjectMock.mockReturnValue(
      query({ 'subject-1': '2025-01-10', 'subject-2': '2026-08-01' })
    )

    renderDashboard()

    expect(screen.getByText(/2 alunos ativos/)).toBeTruthy()
    const lista = screen.getByRole('list', { name: 'Alunos que precisam de atenção' })
    expect(within(lista).getByText('Ana Souza')).toBeTruthy()
    expect(within(lista).queryByText('Bruno Lima')).toBeNull()
    expect(screen.getByText('O outro aluno ativo está em dia.')).toBeTruthy()
  })

  it('não cobra a verificação em dois fatores no Início (ativar é escolha em Ajustes)', () => {
    renderDashboard()
    expect(screen.queryByText(/dois fatores/)).toBeNull()
  })

  it('mostra Compromissos somente com compromisso futuro e leva ao aluno', () => {
    useUpcomingAppointmentsMock.mockReturnValue(
      query([
        {
          id: 'appointment-1',
          subject_id: 'subject-1',
          subjectName: 'Ana Souza',
          title: 'Reavaliação física',
          starts_at: '2026-08-29T14:30:00.000Z',
        },
      ])
    )

    renderDashboard()

    const heading = screen.getByRole('heading', { name: 'Próximos compromissos' })
    const card = heading.closest('[data-slot="card"]') ?? heading.parentElement?.parentElement
    expect(card).not.toBeNull()
    expect(within(card as HTMLElement).getByRole('link', { name: /Ana Souza/ }).getAttribute('href')).toBe(
      '/avaliados/subject-1'
    )
  })

  it('sem compromisso não exibe nenhuma chamada visual para a Agenda', () => {
    renderDashboard()

    expect(screen.queryByRole('heading', { name: 'Próximos compromissos' })).toBeNull()
    expect(screen.queryByRole('link', { name: /agenda/i })).toBeNull()
    expect(screen.queryByLabelText('Abrir agenda completa')).toBeNull()
  })

  it('falha só de compromissos preserva o resumo principal e oferece retry isolado', () => {
    const retryAppointments = vi.fn()
    useUpcomingAppointmentsMock.mockReturnValue(
      query(undefined, { isError: true, refetch: retryAppointments })
    )

    renderDashboard()

    expect(screen.getByRole('heading', { name: 'Precisam de atenção' })).toBeTruthy()

    const alert = screen.getByRole('alert')
    expect(within(alert).getByText('Não foi possível verificar os próximos compromissos.')).toBeTruthy()
    fireEvent.click(within(alert).getByRole('button', { name: 'Tentar novamente' }))
    expect(retryAppointments).toHaveBeenCalledTimes(1)
  })

  it('oferece criar aluno de exemplo quando a conta ainda não tem cadastros', () => {
    useSubjectsMock.mockReturnValue(query([]))
    renderDashboard()
    expect(screen.getByRole('button', { name: /Explorar com aluno de exemplo/i })).toBeTruthy()
  })

  it('mostra a semana em régua: treinos feitos desde segunda contra o previsto', () => {
    // 27/08/2026 é quinta; a semana começou na segunda, 24/08.
    useOrgActivePlansMock.mockReturnValue(
      query([
        { planId: 'plan-1', subjectId: 'subject-1', name: 'ABC', weeks: 8, sessionsPerWeek: 3, startsOn: '2026-08-01', createdOn: null },
      ])
    )
    useOrgWorkoutLogSummaryMock.mockReturnValue(
      query({ 'plan-1': { count: 5, lastDate: '2026-08-26', firstDate: '2026-08-03', recentDates: ['2026-08-26', '2026-08-24', '2026-08-21'] } })
    )

    renderDashboard()

    const section = screen.getByRole('heading', { name: 'Esta semana' }).closest('section') as HTMLElement
    expect(within(section).getByText('desde segunda, 24/08')).toBeTruthy()
    expect(
      within(section).getByRole('progressbar', { name: /Treinos feitos na semana/ }).getAttribute('aria-valuetext')
    ).toBe('2 de 3')
    expect(within(section).getByText(/Faltam 1 até domingo/)).toBeTruthy()
  })

  it('sem plano ativo não mostra a semana', () => {
    renderDashboard()
    expect(screen.queryByRole('heading', { name: 'Esta semana' })).toBeNull()
  })

  it('lista os últimos treinos e leva à execução do plano', () => {
    useOrgRecentLogsMock.mockReturnValue(
      query([
        { id: 'log-1', subjectId: 'subject-1', subjectName: 'Ana Souza', planId: 'plan-1', dayLabel: 'B', performedAt: '2026-08-26', feel: 1, source: 'student' },
        { id: 'log-2', subjectId: 'subject-2', subjectName: 'Bruno Lima', planId: 'plan-2', dayLabel: 'A', performedAt: '2026-08-27', feel: 2, source: 'trainer' },
      ])
    )

    renderDashboard()

    const lista = screen.getByRole('list', { name: 'Últimos treinos registrados' })
    const ana = within(lista).getByRole('link', { name: /Ana Souza/ })
    expect(ana.getAttribute('href')).toBe('/avaliados/subject-1/treinos/plan-1/execucao')
    expect(within(ana).getByText('Ontem')).toBeTruthy()
    expect(within(ana).getByText('Foi difícil')).toBeTruthy()
    const bruno = within(lista).getByRole('link', { name: /Bruno Lima/ })
    expect(within(bruno).getByText(/registrado por você/)).toBeTruthy()
    // "Normal" não aparece: só o que destoa
    expect(within(bruno).queryByText('Normal')).toBeNull()
  })

  it('enquanto carrega, a lista de atenção mostra o esqueleto com texto para leitor de tela', () => {
    useSubjectsMock.mockReturnValue(query(undefined, { isPending: true }))
    renderDashboard()
    expect(screen.getByRole('status').textContent).toContain('Carregando acompanhamentos')
  })
})
