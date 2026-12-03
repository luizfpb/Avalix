// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import TreinoAluno from './TreinoAluno'
import { reconciliarRascunho, type PlanoVigente } from '../features/workout/studentDraft'
import { writeCachedHistory } from '../features/workout/studentStore'
import { captureStudentStorageAccess, STUDENT_TOKEN_KEY, StudentStorageError } from '../features/workout/studentStore'
import type {

  StudentHistorySession,
  StudentPlanDetail,
  StudentWorkout,
} from '../features/workout/studentApi'

// A linha "última:" tem o descanso num trecho à parte (não quebra no meio),
// então a busca compara o texto da linha inteira.
const linhaUltima = (texto: string) => (_: string, el: Element | null) =>
  el?.tagName === 'SPAN' && el.textContent === texto && !!el.textContent?.startsWith('última:')

// A página do aluno é a única superfície de escrita anônima do app, e a que
// tem de funcionar dentro da academia. Estes testes fixam o que não pode
// regredir: a prescrição da SEMANA escolhida aparece (não a base), sem rede o
// treino vai para a fila em vez de se perder, e o registro sai numerado por
// exercício.

const {
  getWorkoutMock,
  getHistoryPageMock,
  getPlanMock,
  submitMock,
  updateSessionMock,
  enqueueMock,
  dequeueMock,
  flushQueueMock,
  resolveTokenMock,
  readQueueMock,
  readDraftMock,
  writeDraftMock,
  reserveDraftRevisionMock,
  clearDraftMock,
  readCachedWorkoutMock,
  writeCachedWorkoutMock,
  readCachedHistoryMock,
  readCachedPlanMock,
  removeCachedPlanMock,
  purgeRevokedMock,
} = vi.hoisted(() => ({
  getWorkoutMock: vi.fn(),
  getHistoryPageMock: vi.fn(),
  getPlanMock: vi.fn(),
  submitMock: vi.fn(),
  updateSessionMock: vi.fn(),
  enqueueMock: vi.fn(),
  dequeueMock: vi.fn(),
  flushQueueMock: vi.fn(),
  resolveTokenMock: vi.fn(),
  readQueueMock: vi.fn(),
  readDraftMock: vi.fn(),
  writeDraftMock: vi.fn(),
  reserveDraftRevisionMock: vi.fn(),
  clearDraftMock: vi.fn(),
  readCachedWorkoutMock: vi.fn(),
  writeCachedWorkoutMock: vi.fn(),
  readCachedHistoryMock: vi.fn(),
  readCachedPlanMock: vi.fn(),
  removeCachedPlanMock: vi.fn(),
  purgeRevokedMock: vi.fn(),
}))

vi.mock('../features/workout/studentApi', async (original) => ({
  ...(await original<typeof import('../features/workout/studentApi')>()),
  getWorkoutForLink: (t: string) => getWorkoutMock(t),
  getHistoryPageForLink: (t: string, options: unknown) => getHistoryPageMock(t, options),
  getPlanForLink: (t: string, planId: string) => getPlanMock(t, planId),
  submitSession: (input: unknown) => submitMock(input),
  updateSessionForLink: (input: unknown) => updateSessionMock(input),
}))

vi.mock('../features/workout/studentStore', async (original) => ({
  ...(await original<typeof import('../features/workout/studentStore')>()),
  captureStudentStorageAccess: vi.fn(async () => ({ generation: '', localGeneration: 0, active: true })),
  readCachedWorkout: () => readCachedWorkoutMock(),
  writeCachedWorkout: (scope: string, data: unknown) => writeCachedWorkoutMock(scope, data),
  readCachedHistory: () => readCachedHistoryMock(),
  writeCachedHistory: vi.fn(async () => {}),
  readCachedPlan: (_scope: string, planId: string) => readCachedPlanMock(planId),
  writeCachedPlan: vi.fn(async () => {}),
  removeCachedPlan: (scope: string, planId: string) => removeCachedPlanMock(scope, planId),
  readQueue: () => readQueueMock(),
  dequeueSession: (scope: string, clientRef: string) => dequeueMock(scope, clientRef),
  enqueueSession: (scope: string, session: unknown) => enqueueMock(scope, session),
  readDraft: () => readDraftMock(),
  readReconciledDraft: async (_scope: string, _planId: string, plan: PlanoVigente) => {
    const draft = await readDraftMock()
    return draft ? reconciliarRascunho(draft, plan) : null
  },
  writeDraft: (scope: string, draft: unknown, required?: boolean) => writeDraftMock(scope, draft, required),
  reserveDraftRevision: (scope: string, draft: { revision?: number }, required?: boolean) =>
    reserveDraftRevisionMock(scope, draft, required),
  clearDraftSession: (scope: string, planId: string, dayId?: string, performedAt?: string) =>
    clearDraftMock(scope, planId, dayId, performedAt),
  requestPersistentStorage: vi.fn(async () => {}),
  forgetStudentDevice: vi.fn(async () => {}),
  purgeRevokedStudentDevice: () => purgeRevokedMock(),
}))

vi.mock('../features/workout/studentSession', async (original) => ({
  ...(await original<typeof import('../features/workout/studentSession')>()),
  resolveStudentToken: () => resolveTokenMock(),
  studentScope: vi.fn(async () => 'escopo-de-teste'),
  flushQueue: (token: string, scope: string) => flushQueueMock(token, scope),
}))

const TOKEN = 'C'.repeat(43)

function historicalSession(over: Partial<StudentHistorySession> = {}): StudentHistorySession {
  return { id: 'h1', plan_id: 'p1', updated_at: '2026-09-08T10:00:00.000Z',
    performed_at: '2026-09-08', day_label: 'A', week_number: 1, plan_name: 'Mesociclo 2',
    source: 'student', notes: 'Treino registrado',
    sets: [{ exercise_id: 'x1', exercise_name: 'Supino reto', set_number: 1,
      weight_kg: 40, reps: 10, rir: 0, rest_seconds: 75, reached_failure: false }], ...over }
}

function pacote(over: Partial<StudentWorkout> = {}): StudentWorkout {
  return {
    org_name: 'Estúdio Teste',
    subject_first_name: 'Marta',
    link_expires_at: '2099-08-26T12:00:00.000Z',
    current_plan_sessions: 0,
    plan: {
      id: 'p1',
      name: 'Mesociclo 2',
      goal: 'hypertrophy',
      weeks: 8,
      starts_on: null,
      notes: null,
      status: 'active',
      weekly_schedule: ['A'],
    },
    days: [{ id: 'd1', label: 'A', name: 'Superiores', position: 0 }],
    exercises: [
      {
        id: 'we1',
        day_id: 'd1',
        exercise_id: 'x1',
        name: 'Supino reto',
        position: 0,
        sets: 3,
        reps: '8-12',
        rir: 2,
        rest_seconds: 90,
        tempo: null,
        notes: null,
      },
    ],
    weeks: [{ week_number: 1, label: null, is_deload: false, notes: null }],
    overrides: [],
    last_sets: [],
    history_plans: [],
    ...over,
  }
}

beforeEach(() => {
  resolveTokenMock.mockReturnValue(TOKEN)
  readQueueMock.mockResolvedValue([])
  readDraftMock.mockResolvedValue(null)
  writeDraftMock.mockImplementation(async (_scope: string, draft: { revision: number }) => draft.revision + 1)
  reserveDraftRevisionMock.mockImplementation(
    async (_scope: string, draft: { revision?: number }) => (draft.revision ?? 0) + 1
  )
  clearDraftMock.mockResolvedValue(undefined)
  readCachedWorkoutMock.mockResolvedValue(null)
  writeCachedWorkoutMock.mockResolvedValue(undefined)
  readCachedHistoryMock.mockResolvedValue(null)
  readCachedPlanMock.mockResolvedValue(null)
  removeCachedPlanMock.mockResolvedValue(undefined)
  getWorkoutMock.mockResolvedValue(pacote())
  getHistoryPageMock.mockResolvedValue({ items: [], next_cursor: null })
  getPlanMock.mockResolvedValue(null)
  submitMock.mockResolvedValue({ logId: 'log1' })
  updateSessionMock.mockResolvedValue(historicalSession())
  enqueueMock.mockResolvedValue(undefined)
  dequeueMock.mockResolvedValue(undefined)
  flushQueueMock.mockResolvedValue({ sent: 0, pending: 0, rejected: [] })
  purgeRevokedMock.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function abrir() {
  render(<TreinoAluno />)
  await screen.findByText(/Olá, Marta/)
  return screen
}

// As linhas de série só aparecem depois da leitura do rascunho (assíncrona, do
// IndexedDB): esperar por elas é o que o aluno faz de qualquer jeito.
async function campoCarga() {
  return screen.findByLabelText(/Carga da série 1 de Supino reto/)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((next, fail) => {
    resolve = next
    reject = fail
  })
  return { promise, resolve, reject }
}

function hojeLocal(): string {
  const d = new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

// Dia anterior no calendário LOCAL, a partir de uma data 'aaaa-mm-dd'. Passar
// por Date.now()/toISOString deslocaria o dia pelo fuso.
function diaAnteriorLocal(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const anterior = new Date(y, m - 1, d - 1)
  const mm = String(anterior.getMonth() + 1).padStart(2, '0')
  const dd = String(anterior.getDate()).padStart(2, '0')
  return `${anterior.getFullYear()}-${mm}-${dd}`
}

describe('TreinoAluno', () => {
  it('observa saída de outra aba mesmo enquanto a inicialização do IndexedDB aguarda', async () => {
    const initializing = deferred<Awaited<ReturnType<typeof captureStudentStorageAccess>>>()
    vi.mocked(captureStudentStorageAccess).mockReturnValueOnce(initializing.promise)
    render(<TreinoAluno />)
    fireEvent(window, new StorageEvent('storage', { key: STUDENT_TOKEN_KEY, newValue: null }))
    expect(await screen.findByText('Link inválido ou expirado')).toBeTruthy()
    await act(async () => { initializing.resolve({ generation: 'nova', localGeneration: 0, active: true }) })
    expect(getWorkoutMock).not.toHaveBeenCalled()
    expect(screen.queryByText(/Olá, Marta/)).toBeNull()
  })

  it('uma resposta antiga inválida não apaga o novo token aberto em outra aba', async () => {
    const submission = deferred<unknown>()
    submitMock.mockReturnValue(submission.promise)
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1))
    fireEvent(window, new StorageEvent('storage', { key: STUDENT_TOKEN_KEY, newValue: 'B'.repeat(43) }))
    expect(await screen.findByText('Link inválido ou expirado')).toBeTruthy()
    // Um erro de request pendente chega depois de o token B estar ativo.
    await act(async () => { submission.reject(new Error('link invalido ou expirado')) })
    expect(purgeRevokedMock).not.toHaveBeenCalled()
  })

  it('termina a leitura do rascunho quando a resposta de rede substitui o cache com os mesmos IDs', async () => {
    const network = deferred<StudentWorkout>()
    const draft = deferred<null>()
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-09-08T12:00:00Z', data: pacote() })
    getWorkoutMock.mockReturnValue(network.promise)
    readDraftMock.mockReturnValue(draft.promise)
    await abrir()
    await waitFor(() => expect(readDraftMock).toHaveBeenCalledTimes(1))
    await act(async () => { network.resolve(pacote()) })
    await waitFor(() => expect(writeCachedWorkoutMock).toHaveBeenCalledTimes(1))
    await act(async () => { draft.resolve(null) })
    expect(await campoCarga()).toBeTruthy()
    expect(screen.getAllByLabelText(/Carga da série .* de Supino reto/)).toHaveLength(3)
    expect(readDraftMock).toHaveBeenCalledTimes(1)
  })

  it('aguarda o rascunho antes de habilitar semana, observação e conclusão', async () => {
    const draft = deferred<unknown>()
    readDraftMock.mockReturnValue(draft.promise)
    await abrir()
    expect(screen.getByLabelText('Semana').matches(':disabled')).toBe(true)
    expect(screen.getByLabelText('Quer contar alguma coisa? (opcional)').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Concluir treino' }).matches(':disabled')).toBe(true)
    await act(async () => { draft.resolve({ clientRef: 'salvo', revision: 1, planId: 'p1', dayId: 'd1',
      weekNumber: 1, performedAt: hojeLocal(), notes: 'Nota antiga', rows: {}, extras: [] }) })
    expect(screen.getByLabelText('Quer contar alguma coisa? (opcional)')).toHaveProperty('value', 'Nota antiga')
    expect(screen.getByLabelText('Semana').matches(':disabled')).toBe(false)
  })

  it('congela todos os campos e a navegação durante uma conclusão pendente', async () => {
    const submission = deferred<unknown>()
    submitMock.mockReturnValue(submission.promise)
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Quer contar alguma coisa? (opcional)'), { target: { value: 'Nota enviada' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText('Quer contar alguma coisa? (opcional)').matches(':disabled')).toBe(true)
    expect(screen.getByLabelText('Carga da série 2 de Supino reto').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Histórico' }).matches(':disabled')).toBe(true)
    await act(async () => { submission.resolve({ logId: 'log1' }) })
    await screen.findByText(/Treino concluído! Seu treinador/)
    expect(submitMock.mock.calls[0][0].notes).toBe('Nota enviada')
    expect(screen.getByLabelText('Quer contar alguma coisa? (opcional)').matches(':disabled')).toBe(false)
  })

  it('não confirma conclusão se a remoção durável do rascunho falhar', async () => {
    clearDraftMock.mockRejectedValueOnce(new Error('Armazenamento indisponível'))
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Armazenamento indisponível')
    expect(await campoCarga()).toHaveProperty('value', '40')
    expect(screen.queryByText(/Treino concluído!/)).toBeNull()
  })

  it('diferencia RIR 0 de falha explícita por série', async () => {
    await abrir()
    await campoCarga()
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('RIR da série 1 de Supino reto'), { target: { value: '0' } })
    expect((screen.getByLabelText('Falha na série 1 de Supino reto') as HTMLInputElement).checked).toBe(false)
    fireEvent.change(screen.getByLabelText('Repetições da série 2 de Supino reto'), { target: { value: '8' } })
    fireEvent.click(screen.getByLabelText('Falha na série 2 de Supino reto'))
    expect(screen.getByLabelText('RIR da série 2 de Supino reto')).toMatchObject({ value: '0', disabled: true })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))
    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets.map((s: { rir: number; reached_failure: boolean }) => [s.rir, s.reached_failure]))
      .toEqual([[0, false], [0, true]])
    expect(reserveDraftRevisionMock.mock.calls[0][1].rows.we1[1].failure).toBe(true)
  })

  it('não confirma envio antigo que perdeu para uma correção no histórico', async () => {
    submitMock.mockResolvedValue({ logId: 'h1', stale: true, corrected: true })
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/editado no histórico/)
    expect(clearDraftMock).not.toHaveBeenCalled()
    expect(screen.queryByText(/Treino concluído!/)).toBeNull()
    expect(await campoCarga()).toHaveProperty('value', '40')
  })
  it('mostra o treino vigente com a prescrição do exercício', async () => {
    await abrir()
    expect(screen.getByText('Supino reto')).toBeTruthy()
    expect(screen.getByText(/3×8-12/)).toBeTruthy()
  })

  it('abre a demonstração no treino e volta à mesma série com a carga preenchida', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({ exercises: [{ ...base.exercises[0], video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30' }] })
    )
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    expect(document.querySelector('iframe')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Ver vídeo de “Supino reto”/ }))
    const dialogo = within(screen.getByRole('dialog', { name: 'Supino reto' }))
    const player = dialogo.getByTitle('Demonstração de Supino reto')
    const src = new URL(player.getAttribute('src')!)
    expect(src.origin + src.pathname).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(src.searchParams.get('start')).toBe('30')
    expect(player.getAttribute('referrerpolicy')).toBe('strict-origin')
    expect(dialogo.getByRole('link', { name: 'Abrir no YouTube' }).getAttribute('href'))
      .toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30')
    fireEvent.click(dialogo.getByRole('button', { name: 'Voltar ao exercício' }))
    expect(document.querySelector('iframe')).toBeNull()
    expect(await campoCarga()).toHaveProperty('value', '40')
  })

  it('pacote sem vídeo (ou de antes da 0042) cai na busca pelo nome', async () => {
    await abrir()
    const link = screen.getByRole('link', { name: /Buscar vídeo/ })
    expect(link.getAttribute('href')).toContain('youtube.com/results?search_query=Supino')
  })

  it('explica RIR quando a prescrição do dia usa RIR', async () => {
    await abrir()
    expect(screen.getByText(/O que significa RIR/)).toBeTruthy()
  })

  it('não mostra glossário quando não há RIR nem cadência prescritos', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({ exercises: [{ ...base.exercises[0], rir: null, tempo: null }] })
    )
    await abrir()
    expect(screen.queryByText(/O que significa/)).toBeNull()
  })

  it('link sem treino publicado explica em vez de mostrar tela vazia', async () => {
    getWorkoutMock.mockResolvedValue(pacote({ plan: null, days: [], exercises: [] }))
    render(<TreinoAluno />)
    expect(await screen.findByText(/ainda não publicou um treino/)).toBeTruthy()
  })

  it.each(['imediata', 'pendente'])('aplica a alteração da semana escolhida, e não a prescrição base (leitura de rascunho %s)', async (leitura) => {
    const rascunho = deferred<null>()
    if (leitura === 'pendente') readDraftMock.mockReturnValue(rascunho.promise)
    getWorkoutMock.mockResolvedValue(
      pacote({
        overrides: [
          {
            week_number: 2,
            workout_exercise_id: 'we1',
            sets: 5,
            reps: '6-10',
            rir: 1,
            rest_seconds: 120,
            is_skipped: false,
            notes: null,
          },
        ],
      })
    )
    await abrir()
    if (leitura === 'pendente') {
      expect(screen.getByLabelText('Semana').matches(':disabled')).toBe(true)
      expect(screen.queryAllByLabelText(/Carga da série .* de Supino reto/)).toHaveLength(0)
      await act(async () => { rascunho.resolve(null) })
    }
    await campoCarga()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '2' } })
    await waitFor(() => expect(screen.getByText(/5×6-10/)).toBeTruthy())
    await waitFor(() =>
      expect(screen.getAllByLabelText(/Carga da série .* de Supino reto/)).toHaveLength(5)
    )
  })

  it('exercício pulado na semana aparece como não executar', async () => {
    getWorkoutMock.mockResolvedValue(
      pacote({
        overrides: [
          {
            week_number: 2,
            workout_exercise_id: 'we1',
            sets: null,
            reps: null,
            rir: null,
            rest_seconds: null,
            is_skipped: true,
            notes: null,
          },
        ],
      })
    )
    await abrir()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '2' } })
    await waitFor(() => expect(screen.getByText(/não executar/i)).toBeTruthy())
  })

  it('registra a sessão com as séries numeradas por exercício', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText(/Repetições da série 1 de Supino reto/), {
      target: { value: '10' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    const enviado = submitMock.mock.calls[0][0]
    expect(enviado.sets).toEqual([
      { exercise_id: 'x1', set_number: 1, weight_kg: 40, reps: 10, rir: null, rest_seconds: null, reached_failure: false },
    ])
    expect(enviado.dayLabel).toBe('A')
    expect(await screen.findByText(/Treino concluído/)).toBeTruthy()
  })

  it('salva progresso e conclui a mesma sessão com client_ref estável', async () => {
    await abrir()
    const carga = await campoCarga()
    fireEvent.change(carga, { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))

    expect(await screen.findByText(/Progresso salvo/)).toBeTruthy()
    expect((carga as HTMLInputElement).value).toBe('40')
    const concluir = screen.getByRole('button', { name: 'Concluir treino' }) as HTMLButtonElement
    await waitFor(() => expect(concluir.disabled).toBe(false))
    fireEvent.click(concluir)
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2))

    expect(submitMock.mock.calls[0][0].clientRef).toBe(submitMock.mock.calls[1][0].clientRef)
    expect(submitMock.mock.calls.map(([input]) => input.revision)).toEqual([1, 2])
    // "continuar depois" não é treino feito; concluir é (0039)
    expect(submitMock.mock.calls.map(([input]) => input.inProgress)).toEqual([true, false])
    expect(enqueueMock.mock.calls[0][1]).toMatchObject({ inProgress: true })
    expect(reserveDraftRevisionMock).toHaveBeenCalledWith(
      'escopo-de-teste',
      expect.objectContaining({ revision: 0, clientRef: submitMock.mock.calls[0][0].clientRef }),
      true
    )
  })

  it('salva descanso real por série, sem preencher com o tempo prescrito', async () => {
    await abrir()
    await campoCarga()
    const descanso = screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement
    expect(descanso.value).toBe('')
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.change(descanso, { target: { value: '75' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 2 de Supino reto'), { target: { value: '8' } })
    fireEvent.change(screen.getByLabelText('Descanso da série 2 de Supino reto'), { target: { value: '0' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 3 de Supino reto'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))

    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets.map((s: { rest_seconds: number | null }) => s.rest_seconds)).toEqual([75, 0, null])
    expect(reserveDraftRevisionMock.mock.calls[0][1].rows.we1[0].rest).toBe('75')
    expect(descanso.value).toBe('75')
  })

  it.each(['-1', '1.5', '3601'])('bloqueia descanso inválido (%s) e conserva os campos', async (value) => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    const descanso = screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement
    fireEvent.change(descanso, { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/segundos inteiros/)
    expect(descanso.value).toBe(value)
    expect(submitMock).not.toHaveBeenCalled()
  })

  it('avisa quando só o descanso foi preenchido, sem descartar a anotação', async () => {
    await abrir()
    await campoCarga()
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Supino reto'), { target: { value: '90' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/carga ou as repetições/)
    expect(submitMock).not.toHaveBeenCalled()
  })

  it('mostra o descanso registrado no histórico', async () => {
    getHistoryPageMock.mockResolvedValue({ items: [{
      id: 'h1', performed_at: hojeLocal(), day_label: 'A', week_number: 1,
      plan_name: 'Mesociclo 2', source: 'student', notes: null,
      sets: [{ exercise_id: 'x1', exercise_name: 'Supino reto', set_number: 1,
        weight_kg: 40, reps: 10, rir: 2, rest_seconds: 75 }],
    }], next_cursor: null })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    expect(await screen.findByText('Descanso 75 s')).toBeTruthy()
  })

  it('sem internet, guarda o treino na fila em vez de perder', async () => {
    submitMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText(/Repetições da série 1 de Supino reto/), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Supino reto'), { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await waitFor(() => expect(enqueueMock).toHaveBeenCalled())
    const [, sessao] = enqueueMock.mock.calls[0]
    expect(sessao.sets).toHaveLength(1)
    expect(sessao.sets[0].rest_seconds).toBe(120)
    // o client_ref é o que impede a fila de virar sessão duplicada ao subir
    expect(sessao.clientRef).toBeTruthy()
    expect(await screen.findByText(/salvo no aparelho/i)).toBeTruthy()
  })

  // A última carga vem do servidor pela mesma regra da Execução (0044), seja
  // quem for que registrou; o aluno passa a ver também a sugestão.
  it('mostra a última carga e a mesma sugestão que o profissional vê', async () => {
    getWorkoutMock.mockResolvedValue(pacote({
      last_sets: [{ exercise_id: 'x1', performed_at: '2026-09-30', weight_kg: 40, reps: 12, rir: 2 }],
    }))
    await abrir()
    await campoCarga()
    expect(screen.getByText('última vez: 40 kg × 12 (RIR 2) em 30/09 → sugestão: 42,5 kg × 8 (subir carga)')).toBeTruthy()
  })

  // 0048: o aluno vê a última vez de cada série; pacote antigo sem `sets` não quebra.
  it('mostra embaixo de cada série a última vez daquela série', async () => {
    getWorkoutMock.mockResolvedValue(pacote({
      last_sets: [{ exercise_id: 'x1', performed_at: '2026-09-30', weight_kg: 40, reps: 12, rir: 2,
        sets: [{ set_number: 1, weight_kg: 40, reps: 12, rir: 2, reached_failure: false }] }],
    }))
    await abrir()
    await campoCarga()
    expect(screen.getByText(linhaUltima('última: 40 kg × 12, RIR 2'))).toBeTruthy()
  })

  // 0054: o aluno vê também quanto descansou em cada série da última vez.
  it('mostra o descanso de cada série da última vez', async () => {
    getWorkoutMock.mockResolvedValue(pacote({
      last_sets: [{ exercise_id: 'x1', performed_at: '2026-09-30', weight_kg: 40, reps: 12, rir: 2,
        sets: [
          { set_number: 1, weight_kg: 40, reps: 12, rir: 2, rest_seconds: 75, reached_failure: false },
          { set_number: 2, weight_kg: 40, reps: 10, rir: 1, rest_seconds: 0, reached_failure: false },
          { set_number: 3, weight_kg: 37.5, reps: 10, rir: 1, rest_seconds: null, reached_failure: false },
        ] }],
    }))
    await abrir()
    await campoCarga()
    expect(screen.getByText(linhaUltima('última: 40 kg × 12, RIR 2 · descanso 75s'))).toBeTruthy()
    expect(screen.getByText(linhaUltima('última: 40 kg × 10, RIR 1 · sem descanso'))).toBeTruthy()
    expect(screen.getByText(linhaUltima('última: 37,5 kg × 10, RIR 1'))).toBeTruthy()
  })

  it('carga com vírgula do teclado brasileiro chega com a casa decimal', async () => {
    await abrir()
    const carga = await campoCarga()
    fireEvent.change(carga, { target: { value: '12,5' } })
    // na tela fica a vírgula; o valor enviado leva a casa decimal (abaixo)
    expect((carga as HTMLInputElement).value).toBe('12,5')
    fireEvent.change(screen.getByLabelText(/Repetições da série 1 de Supino reto/), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText(/RIR da série 1 de Supino reto/), { target: { value: '1,5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets[0]).toMatchObject({ weight_kg: 12.5, reps: 10, rir: 1.5 })
  })

  it('aparelho que não lê o rascunho não trava o formulário: dá para concluir com internet', async () => {
    // Antes, a leitura que falhava deixava o fieldset inteiro desabilitado,
    // inclusive o "Concluir treino", com o aviso em vermelho e sem saída.
    readDraftMock.mockRejectedValue(new StudentStorageError())
    await abrir()
    const carga = await campoCarga()
    expect((carga as HTMLInputElement).disabled).toBe(false)
    expect(screen.getByText(/Este aparelho não está guardando o que você digita/)).toBeTruthy()
    expect(screen.queryByText(/Libere o armazenamento/)).toBeNull()
    fireEvent.change(carga, { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    expect(await screen.findByText(/Treino concluído! Seu treinador já consegue ver/)).toBeTruthy()
  })

  it('troca a data mesmo quando o aparelho não lê o rascunho da outra sessão', async () => {
    // A troca lia o rascunho da sessão de destino como obrigatório: com o
    // aparelho falhando, não dava nem para mudar de divisão ou de data.
    readDraftMock.mockResolvedValueOnce(null).mockRejectedValue(new StudentStorageError())
    await abrir()
    await campoCarga()
    const data = screen.getByLabelText('Data') as HTMLInputElement
    const ontem = diaAnteriorLocal(data.value)
    fireEvent.change(data, { target: { value: ontem } })
    await waitFor(() => expect(data.value).toBe(ontem))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/Este aparelho não está guardando o que você digita/)).toBeTruthy()
  })

  it('rascunho que deixa de ser guardado vira aviso, não erro no botão', async () => {
    writeDraftMock.mockRejectedValue(new StudentStorageError())
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    expect(await screen.findByText(/Este aparelho não está guardando o que você digita/, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sem internet e sem armazenamento, pede para manter a tela aberta em vez de liberar espaço', async () => {
    submitMock.mockRejectedValue(new TypeError('Load failed'))
    enqueueMock.mockRejectedValue(new StudentStorageError())
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Mantenha esta tela aberta/)
    expect(screen.queryByText(/Libere o armazenamento/)).toBeNull()
  })

  it.each([
    { message: 'upstream connect error or disconnect/reset before headers', status: 503 },
    { message: 'Could not find the function public.get_workout_for_link(p_token) in the schema cache', code: 'PGRST202' },
    { message: 'AbortError: The operation was aborted.', code: '' },
  ])('falha do servidor ao abrir sem cache não manda pedir outro link (%#)', async (falha) => {
    getWorkoutMock.mockRejectedValue(falha)
    render(<TreinoAluno />)
    expect(await screen.findByText('Não foi possível abrir o treino')).toBeTruthy()
    expect(screen.queryByText(/Link inválido ou expirado/)).toBeNull()
    expect(purgeRevokedMock).not.toHaveBeenCalled()
  })

  it('não confirma salvamento offline quando o armazenamento falha', async () => {
    reserveDraftRevisionMock.mockRejectedValue(new Error('Não foi possível salvar no aparelho.'))
    await abrir()
    const carga = await campoCarga()
    fireEvent.change(carga, { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/não foi possível salvar no aparelho/i)
    expect(screen.queryByText(/Progresso salvo no aparelho/)).toBeNull()
    expect((carga as HTMLInputElement).value).toBe('40')
    expect(submitMock).not.toHaveBeenCalled()
    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('conclui quando o servidor recebeu, mesmo que o aparelho não apague o rascunho', async () => {
    clearDraftMock.mockRejectedValue(new StudentStorageError())
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    expect(await screen.findByText(/Treino concluído! Seu treinador já consegue ver/)).toBeTruthy()
    expect(screen.queryByText(/Libere o armazenamento/)).toBeNull()
  })

  it('recusa do servidor não vira "salvo": o aluno precisa saber', async () => {
    submitMock.mockRejectedValue({ message: 'limite de sessoes para esta data' })
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await waitFor(() => expect(screen.getByText(/limite de sessoes/)).toBeTruthy())
    // O outbox é gravado antes da rede, mas a recusa definitiva o remove para
    // não prometer sincronização futura de algo que o servidor rejeitou.
    expect(enqueueMock).toHaveBeenCalledTimes(1)
    expect(dequeueMock).toHaveBeenCalled()
  })

  it('salvar sem marcar nada avisa em vez de mandar sessão vazia', async () => {
    await abrir()
    await campoCarga()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(screen.getByText(/ao menos uma série/i)).toBeTruthy())
    expect(submitMock).not.toHaveBeenCalled()
  })

  it('link inválido não mostra treino nenhum', async () => {
    getWorkoutMock.mockResolvedValue(null)
    render(<TreinoAluno />)
    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(purgeRevokedMock).toHaveBeenCalled()
  })

  it('não renderiza cache expirado nem cache legado sem validade', async () => {
    // Vencido pelo relógio do aparelho: o cache não aparece e quem confirma é
    // o servidor (aqui, link que não vale mais).
    const expired = pacote({ link_expires_at: '2000-01-01T00:00:00.000Z' })
    readCachedWorkoutMock.mockResolvedValue({ at: '2000-01-01T00:00:00.000Z', data: expired })
    getWorkoutMock.mockResolvedValue(null)
    render(<TreinoAluno />)
    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(screen.queryByText('Supino reto')).toBeNull()
    expect(getWorkoutMock).toHaveBeenCalled()
    await waitFor(() => expect(purgeRevokedMock).toHaveBeenCalled())
    cleanup()

    const legacy = { ...pacote() } as Partial<StudentWorkout>
    delete legacy.link_expires_at
    const network = deferred<StudentWorkout>()
    readCachedWorkoutMock.mockResolvedValue({
      at: '2026-08-26T10:00:00.000Z',
      data: legacy as StudentWorkout,
    })
    getWorkoutMock.mockReturnValue(network.promise)
    render(<TreinoAluno />)
    expect(screen.queryByText('Supino reto')).toBeNull()
    network.resolve(pacote())
    expect(await screen.findByText('Supino reto')).toBeTruthy()
  })

  it('não ressuscita pacote nem cache após outra aba trocar a credencial', async () => {
    const cached = pacote()
    const network = deferred<StudentWorkout>()
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-08-26T10:00:00.000Z', data: cached })
    getWorkoutMock.mockReturnValue(network.promise)

    render(<TreinoAluno />)
    expect(await screen.findByText('Supino reto')).toBeTruthy()
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'avalix:treino:token',
        newValue: 'D'.repeat(43),
      })
    )
    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()

    network.resolve(pacote({ org_name: 'Pacote atrasado' }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText('Pacote atrasado')).toBeNull()
    expect(writeCachedWorkoutMock).not.toHaveBeenCalled()
  })

  it('limpa o aparelho quando o envio responde que o link expirou', async () => {
    submitMock.mockRejectedValue({ message: 'link invalido ou expirado' })
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(purgeRevokedMock).toHaveBeenCalled()
  })

  it('mantém visível a rejeição definitiva de uma sessão da fila', async () => {
    readQueueMock.mockResolvedValue([
      {
        clientRef: 'ref-rejeitada',
        planId: 'p1',
        dayLabel: 'A',
        weekNumber: 1,
        performedAt: '2026-08-26',
        notes: null,
        sets: [],
        queuedAt: '2026-08-26T12:00:00.000Z',
        error: 'data de execução fora da janela permitida',
      },
    ])
    await abrir()

    expect(await screen.findByText(/Treino A.*não foi enviado/i)).toBeTruthy()
    expect(screen.getByText(/fora da janela permitida/i)).toBeTruthy()
  })

  // "Descartar" era um X que apagava o treino recusado num toque. Agora o
  // aluno copia os dados para o treinador e confirma antes de descartar.
  it('copia o treino recusado e só descarta depois de confirmar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    readQueueMock.mockResolvedValue([{
      clientRef: 'ref-rejeitada', revision: 1, planId: 'p1', dayLabel: 'A', weekNumber: 1,
      performedAt: '2026-08-26', notes: null, queuedAt: '2026-08-26T12:00:00.000Z',
      sets: [{ exercise_id: 'x1', set_number: 1, weight_kg: 40, reps: 10, rir: 2 }],
      error: 'data de execucao fora da janela permitida',
    }])
    await abrir()
    await screen.findByText(/Treino A.*não foi enviado/i)

    fireEvent.click(screen.getByRole('button', { name: /Copiar dados/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls[0][0]).toContain('Supino reto: 40 kg × 10 reps (RIR 2)')
    expect(await screen.findByRole('button', { name: /Copiado/ })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Descartar Treino A · 26/08/2026' }))
    expect(screen.getByText('Descartar este treino?')).toBeTruthy()
    expect(dequeueMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Descartar treino' }))
    await waitFor(() => expect(dequeueMock).toHaveBeenCalledWith('escopo-de-teste', 'ref-rejeitada'))
  })

  // Reemitir o link apagava do aparelho, sem aviso, o treino feito sem
  // internet que ainda não tinha subido. A purga continua; o treino fica na
  // tela para ser copiado.
  it('link revogado com treino na fila: mostra o que não subiu para copiar antes de limpar', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    readQueueMock.mockResolvedValue([{
      clientRef: 'ref-offline', revision: 1, planId: 'p1', dayLabel: 'A', weekNumber: 1,
      performedAt: '2026-09-30', notes: null, queuedAt: '2026-09-30T12:00:00.000Z',
      sets: [{ exercise_id: 'x1', set_number: 1, weight_kg: 42.5, reps: 8, rir: 1 }],
    }])
    // Quem treinou sem internet tem o pacote guardado no aparelho.
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-09-30T10:00:00.000Z', data: pacote() })
    flushQueueMock.mockRejectedValue(new Error('link invalido ou expirado'))
    render(<TreinoAluno />)

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(await screen.findByText('Um treino seu ainda não tinha chegado ao treinador.')).toBeTruthy()
    await waitFor(() => expect(purgeRevokedMock).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /Copiar dados/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls[0][0]).toContain('Supino reto: 42,5 kg × 8 reps (RIR 1)')
  })

  it('"Sair deste aparelho" pergunta antes e avisa o treino que ainda não subiu', async () => {
    readQueueMock.mockResolvedValue([{
      clientRef: 'ref-offline', revision: 1, planId: 'p1', dayLabel: 'A', weekNumber: 1,
      performedAt: '2026-09-30', notes: null, queuedAt: '2026-09-30T12:00:00.000Z',
      sets: [{ exercise_id: 'x1', set_number: 1, weight_kg: 40, reps: 10, rir: null }],
    }])
    await abrir()
    await screen.findByText(/1 treino salvo no aparelho/)
    fireEvent.click(screen.getByRole('button', { name: 'Sair deste aparelho' }))
    expect(screen.getByText('Sair deste aparelho?')).toBeTruthy()
    expect(screen.getByText(/Um treino seu ainda não chegou ao treinador e será apagado/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.queryByText(/Link inválido ou expirado/)).toBeNull()
    expect(screen.getByText(/Olá, Marta/)).toBeTruthy()
  })

  it('sugere a próxima divisão pela sequência e sessões concluídas', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({
        current_plan_sessions: 1,
        plan: { ...base.plan!, weekly_schedule: ['A', 'B', 'A'] },
        days: [
          ...base.days,
          { id: 'd2', label: 'B', name: 'Inferiores', position: 1 },
        ],
      })
    )
    await abrir()

    expect(screen.getByRole('button', { name: /B.*Inferiores/ }).getAttribute('aria-pressed')).toBe('true')
  })

  it('após concluir limpa a sessão e prepara a próxima divisão com as séries prescritas', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({
        plan: { ...base.plan!, weekly_schedule: ['A', 'B'] },
        days: [
          ...base.days,
          { id: 'd2', label: 'B', name: 'Inferiores', position: 1 },
        ],
        exercises: [
          ...base.exercises,
          {
            ...base.exercises[0],
            id: 'we2',
            day_id: 'd2',
            exercise_id: 'x2',
            name: 'Agachamento',
          },
        ],
      })
    )
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await screen.findByText(/Treino concluído/)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /B.*Inferiores/ }).getAttribute('aria-pressed')).toBe('true')
    )
    expect(await screen.findByLabelText(/Carga da série 1 de Agachamento/)).toBeTruthy()
    expect(clearDraftMock).toHaveBeenCalledWith(
      'escopo-de-teste',
      'p1',
      'd1',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
    )
  })

  it('usa uma sessão independente ao trocar divisão ou data', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({
        plan: { ...base.plan!, weekly_schedule: ['A', 'B'] },
        days: [
          ...base.days,
          { id: 'd2', label: 'B', name: 'Inferiores', position: 1 },
        ],
        exercises: [
          ...base.exercises,
          {
            ...base.exercises[0],
            id: 'we2',
            day_id: 'd2',
            exercise_id: 'x2',
            name: 'Agachamento',
          },
        ],
      })
    )
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: /B.*Inferiores/ }))
    const cargaB = await screen.findByLabelText(/Carga da série 1 de Agachamento/)
    fireEvent.change(cargaB, { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2))

    // "Ontem" tem de sair do calendário LOCAL — é o que a tela usa (`hoje()`).
    // Calculado por UTC, o valor virava o MESMO dia do app depois das 21h em
    // Brasília, e o teste falhava por fuso, não por defeito da regra de sessão.
    const dateInput = screen.getByLabelText('Data') as HTMLInputElement
    const yesterday = diaAnteriorLocal(dateInput.value)
    fireEvent.change(dateInput, { target: { value: yesterday } })
    await waitFor(() => expect(dateInput.value).toBe(yesterday))
    const cargaOutroDia = await screen.findByLabelText(/Carga da série 1 de Agachamento/)
    fireEvent.change(cargaOutroDia, { target: { value: '62' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(3))

    const [a, b, otherDate] = submitMock.mock.calls.map(([input]) => input)
    expect(new Set([a.clientRef, b.clientRef, otherDate.clientRef]).size).toBe(3)
    expect([a.dayLabel, b.dayLabel]).toEqual(['A', 'B'])
    expect(otherDate.performedAt).toBe(yesterday)
  })

  it('mantém a sessão em andamento quando o treinador regrava o MESMO plano', async () => {
    // A gravação do plano apaga e recria divisões e exercícios: os ids filhos
    // mudam mesmo com o exercício do catálogo igual. Antes, o pacote novo
    // remontava o formulário e a carga já marcada sumia da tela.
    const antigo = pacote()
    const regravado = pacote({
      days: [{ id: 'd1-novo', label: 'A', name: 'Superiores', position: 0 }],
      exercises: [{ ...antigo.exercises[0], id: 'we1-novo', day_id: 'd1-novo' }],
    })
    const rede = deferred<StudentWorkout>()
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-09-04T10:00:00.000Z', data: antigo })
    readDraftMock.mockResolvedValue({
      clientRef: 'ref-1',
      revision: 1,
      planId: 'p1',
      dayId: 'd1',
      weekNumber: 1,
      performedAt: hojeLocal(),
      notes: '',
      rows: { we1: [{ weight: '40', reps: '10', rir: '2', rest: '75' }] },
      extras: [],
      identity: { dayLabel: 'A', rowExercises: { we1: 'x1' } },
    })
    getWorkoutMock.mockReturnValue(rede.promise)

    render(<TreinoAluno />)
    expect(((await campoCarga()) as HTMLInputElement).value).toBe('40')
    rede.resolve(regravado)

    // depois do pacote novo, a carga continua na tela — agora na linha nova
    await waitFor(async () =>
      expect(((await campoCarga()) as HTMLInputElement).value).toBe('40')
    )
    expect(await screen.findByText(/atualizou este treino/)).toBeTruthy()
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('75')
  })

  it('avisa quantas séries se perderam quando o exercício sai do plano', async () => {
    const antigo = pacote()
    const semSupino = pacote({
      days: [{ id: 'd1-novo', label: 'A', name: 'Superiores', position: 0 }],
      exercises: [
        { ...antigo.exercises[0], id: 'we2', day_id: 'd1-novo', exercise_id: 'x2', name: 'Remada' },
      ],
    })
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-09-04T10:00:00.000Z', data: antigo })
    readDraftMock.mockResolvedValue({
      clientRef: 'ref-1',
      revision: 1,
      planId: 'p1',
      dayId: 'd1',
      weekNumber: 1,
      performedAt: hojeLocal(),
      notes: '',
      rows: { we1: [{ weight: '40', reps: '10', rir: '2' }] },
      extras: [],
      identity: { dayLabel: 'A', rowExercises: { we1: 'x1' } },
    })
    getWorkoutMock.mockResolvedValue(semSupino)

    render(<TreinoAluno />)

    expect(await screen.findByText(/1 série de um exercício que saiu/)).toBeTruthy()
  })

  it('o autosave grava os exercícios avulsos, não só as séries', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({
        plan: { ...base.plan!, weekly_schedule: ['A', 'B'] },
        days: [...base.days, { id: 'd2', label: 'B', name: 'Inferiores', position: 1 }],
        exercises: [
          ...base.exercises,
          { ...base.exercises[0], id: 'we2', day_id: 'd2', exercise_id: 'x2', name: 'Agachamento' },
        ],
      })
    )
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await abrir()
      fireEvent.click(screen.getByRole('button', { name: 'Adicionar exercício' }))
      fireEvent.click(screen.getByRole('button', { name: /Agachamento/ }))
      await screen.findByLabelText(/Carga da série 1 de Agachamento/)

      // só o debounce do autosave, sem passar por "Salvar progresso"
      await vi.advanceTimersByTimeAsync(700)
    } finally {
      vi.useRealTimers()
    }

    const gravados = writeDraftMock.mock.calls.map(([, draft]) => draft as { extras?: string[] })
    expect(gravados.at(-1)?.extras).toEqual(['we2'])
  })

  it('isola o estado quando a rede substitui o plano cacheado', async () => {
    const old = pacote()
    const fresh = pacote({
      plan: { ...old.plan!, id: 'p2', name: 'Plano novo' },
      days: [{ id: 'd2', label: 'B', name: 'Inferiores', position: 0 }],
      exercises: [
        {
          ...old.exercises[0],
          id: 'we2',
          day_id: 'd2',
          exercise_id: 'x2',
          name: 'Agachamento',
        },
      ],
    })
    const network = deferred<StudentWorkout>()
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-08-26T10:00:00.000Z', data: old })
    readDraftMock.mockResolvedValue({
      clientRef: 'old-ref',
      planId: 'p1',
      dayId: 'd1',
      weekNumber: 1,
      // mesma razão: o app compara com a data local, não com a UTC
      performedAt: hojeLocal(),
      notes: 'rascunho antigo',
      rows: { we1: [{ weight: '99', reps: '1', rir: '0' }] },
    })
    getWorkoutMock.mockReturnValue(network.promise)

    render(<TreinoAluno />)
    expect(await screen.findByText('Supino reto')).toBeTruthy()
    network.resolve(fresh)

    const novaCarga = await screen.findByLabelText(/Carga da série 1 de Agachamento/)
    expect((novaCarga as HTMLInputElement).value).toBe('')
    expect(screen.queryByText('Supino reto')).toBeNull()
  })

  it('pagina o histórico com o cursor composto', async () => {
    const session = (id: string, performedAt: string): StudentHistorySession => ({
      id,
      performed_at: performedAt,
      day_label: 'A',
      week_number: 1,
      plan_name: 'Plano',
      source: 'student',
      notes: null,
      sets: [],
    })
    const first = Array.from({ length: 30 }, (_, index) => session(`s-${index}`, '2026-08-26'))
    const cursor = { performed_at: '2026-08-26', created_at: '2026-08-26T10:00:00Z', id: 's-29' }
    getHistoryPageMock
      .mockResolvedValueOnce({ items: first, next_cursor: cursor })
      .mockResolvedValueOnce({ items: [session('s-30', '2026-08-25')], next_cursor: null })

    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    expect(await screen.findByText(/Carregar sessões anteriores/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Carregar sessões anteriores/ }))

    await waitFor(() => expect(getHistoryPageMock).toHaveBeenLastCalledWith(TOKEN, { limit: 30, cursor }))
    expect(await screen.findByText(/25\/08/)).toBeTruthy()
  })

  it('não pagina o cache enquanto a primeira página fresca ainda está em voo', async () => {
    const cursor = { performed_at: '2026-08-20', created_at: '2026-08-20T10:00:00Z', id: 'cache-1' }
    readCachedHistoryMock.mockResolvedValue({
      sessions: [{
        id: 'cache-1',
        performed_at: '2026-08-20',
        day_label: 'A',
        week_number: 1,
        plan_name: 'Plano cacheado',
        source: 'student',
        notes: null,
        sets: [],
      }],
      nextCursor: cursor,
    })
    const fresh = deferred<{ items: StudentHistorySession[]; next_cursor: null }>()
    getHistoryPageMock.mockReturnValue(fresh.promise)

    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    await waitFor(() => expect(readCachedHistoryMock).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: /Carregar sessões anteriores/ })).toBeNull()

    fresh.resolve({ items: [], next_cursor: null })
    await waitFor(() => expect(getHistoryPageMock).toHaveBeenCalled())
  })

  it('purga o aparelho quando o histórico detecta link revogado', async () => {
    getHistoryPageMock.mockResolvedValue(null)
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(purgeRevokedMock).toHaveBeenCalled()
  })

  it('purga o aparelho quando o detalhe anterior detecta link revogado', async () => {
    getWorkoutMock
      .mockResolvedValueOnce(
        pacote({
          history_plans: [
            { id: 'pa', name: 'Plano antigo', goal: null, weeks: 4, starts_on: null, status: 'archived', sessions: 2 },
          ],
        })
      )
      .mockResolvedValueOnce(null)
    getPlanMock.mockResolvedValue(null)

    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Anteriores' }))
    fireEvent.click(screen.getByRole('button', { name: /Plano antigo/ }))

    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    expect(removeCachedPlanMock).toHaveBeenCalledWith('escopo-de-teste', 'pa')
    expect(purgeRevokedMock).toHaveBeenCalled()
  })

  it('ignora resposta atrasada de outro plano anterior', async () => {
    const base = pacote()
    getWorkoutMock.mockResolvedValue(
      pacote({
        history_plans: [
          { id: 'pa', name: 'Plano A', goal: null, weeks: 4, starts_on: null, status: 'archived', sessions: 2 },
          { id: 'pb', name: 'Plano B', goal: null, weeks: 4, starts_on: null, status: 'archived', sessions: 2 },
        ],
      })
    )
    const a = deferred<StudentPlanDetail | null>()
    const b = deferred<StudentPlanDetail | null>()
    getPlanMock.mockImplementation((_token: string, id: string) => (id === 'pa' ? a.promise : b.promise))
    const detail = (name: string, id: string): StudentPlanDetail => ({
      plan: { ...base.plan!, id, name, status: 'archived' },
      days: [{ id: `d-${id}`, label: 'A', name: null, position: 0 }],
      exercises: [{ ...base.exercises[0], id: `we-${id}`, day_id: `d-${id}`, name }],
      weeks: [],
      overrides: [],
    })

    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Anteriores' }))
    fireEvent.click(screen.getByRole('button', { name: /Plano A/ }))
    fireEvent.click(screen.getByRole('button', { name: /Plano B/ }))
    b.resolve(detail('Exercício B', 'pb'))
    expect(await screen.findByText(/Exercício B/)).toBeTruthy()
    a.resolve(detail('Exercício A', 'pa'))

    await waitFor(() => expect(screen.queryByText(/Exercício A/)).toBeNull())
    expect(screen.getByText(/Exercício B/)).toBeTruthy()
  })

  it('avisa que o registro é visível ao profissional', async () => {
    await abrir()
    expect(screen.getByText(/visível para o profissional/i)).toBeTruthy()
  })
})

describe('TreinoAluno — editar sessão enviada', () => {
  async function abrirEditor(session = historicalSession()) {
    getHistoryPageMock.mockResolvedValue({ items: [session], next_cursor: null })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    const button = await screen.findByRole('button', { name: 'Editar treino' })
    await waitFor(() => expect(button).toHaveProperty('disabled', false))
    fireEvent.click(button)
    return within(await screen.findByRole('dialog', { name: 'Editar treino' }))
  }

  it('corrige a mesma sessão com a versão carregada e preserva os outros valores', async () => {
    const editor = await abrirEditor()
    fireEvent.change(editor.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '42.5' } })
    fireEvent.click(editor.getByLabelText('Falha na série 1 de Supino reto'))
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    await waitFor(() => expect(updateSessionMock).toHaveBeenCalled())
    expect(updateSessionMock.mock.calls[0][0]).toMatchObject({ token: TOKEN, logId: 'h1',
      expectedUpdatedAt: '2026-09-08T10:00:00.000Z',
      sets: [{ exercise_id: 'x1', set_number: 1, weight_kg: 42.5, reps: 10,
        rir: 0, rest_seconds: 75, reached_failure: true }] })
    expect(await screen.findByText('Correções salvas no treino.')).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'Editar treino' })).toBeNull()
    expect(submitMock).not.toHaveBeenCalled()
    expect(enqueueMock).not.toHaveBeenCalled()
  })

  it('corrige a semana do mesociclo marcada errado', async () => {
    const editor = await abrirEditor()
    const week = editor.getByLabelText('Semana do mesociclo')
    expect(week).toHaveProperty('value', '1')
    expect(week).toHaveProperty('max', '8')
    fireEvent.change(week, { target: { value: '2' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    await waitFor(() => expect(updateSessionMock).toHaveBeenCalled())
    expect(updateSessionMock.mock.calls[0][0]).toMatchObject({ logId: 'h1', weekNumber: 2 })
  })

  it.each([
    { message: 'registro de treino alterado por outra pessoa; recarregue antes de salvar' },
    new TypeError('Failed to fetch'),
  ])('mantém as correções abertas quando salvar falha: %s', async (error) => {
    updateSessionMock.mockRejectedValue(error)
    const editor = await abrirEditor()
    fireEvent.change(editor.getByLabelText('Descanso da série 1 de Supino reto'), { target: { value: '120' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    expect(await editor.findByRole('alert')).toBeTruthy()
    expect(editor.getByLabelText('Descanso da série 1 de Supino reto')).toHaveProperty('value', '120')
    expect(enqueueMock).not.toHaveBeenCalled()
    expect(screen.queryByText('Correções salvas no treino.')).toBeNull()
  })

  it('permite completar um envio acidental com exercício faltante do plano original arquivado', async () => {
    const oldPlan: StudentPlanDetail = { ...pacote(), plan: { ...pacote().plan!, id: 'old', status: 'archived' },
      exercises: [{ ...pacote().exercises[0], id: 'we-old', exercise_id: 'x2', name: 'Remada do plano anterior' }] }
    getPlanMock.mockResolvedValue(oldPlan)
    const editor = await abrirEditor(historicalSession({ plan_id: 'old' }))
    expect(getPlanMock).toHaveBeenCalledWith(TOKEN, 'old')
    fireEvent.change(editor.getByLabelText('Adicionar exercício'), { target: { value: 'x2' } })
    fireEvent.click(editor.getByRole('button', { name: 'Adicionar exercício' }))
    fireEvent.change(editor.getByLabelText('Repetições da série 1 de Remada do plano anterior'), { target: { value: '12' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    await waitFor(() => expect(updateSessionMock).toHaveBeenCalled())
    expect(updateSessionMock.mock.calls[0][0].sets.map((s: { exercise_id: string }) => s.exercise_id)).toEqual(['x1', 'x2'])
    expect(submitMock).not.toHaveBeenCalled()
  })

  it('não oferece editar registro do treinador', async () => {
    getHistoryPageMock.mockResolvedValue({ items: [historicalSession({ source: 'trainer' })], next_cursor: null })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    expect(await screen.findByText('registrado pelo treinador')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar treino' })).toBeNull()
  })

  it('resposta de correção não repovoa o cache depois de trocar o acesso', async () => {
    const reply = deferred<StudentHistorySession>()
    updateSessionMock.mockReturnValue(reply.promise)
    const editor = await abrirEditor()
    fireEvent.change(editor.getByLabelText('Descanso da série 1 de Supino reto'), { target: { value: '90' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    await waitFor(() => expect(updateSessionMock).toHaveBeenCalled())
    window.dispatchEvent(new StorageEvent('storage', { key: 'avalix:treino:token', newValue: 'D'.repeat(43) }))
    expect(await screen.findByText(/Link inválido ou expirado/)).toBeTruthy()
    await act(async () => {
      reply.resolve(historicalSession({ notes: 'resposta tardia' }))
      await reply.promise
    })
    // Pelo conteúdo, e não pela contagem de chamadas: uma gravação atrasada de
    // outro teste, sob carga, mudava a contagem e deixava o teste intermitente.
    const gravadas = vi.mocked(writeCachedHistory).mock.calls
      .flatMap((call) => ((call as unknown[])[1] as StudentHistorySession[] | undefined) ?? [])
    expect(gravadas.some((sessao) => sessao.notes === 'resposta tardia')).toBe(false)
  })

  it('histórico legado sem carimbo não habilita gravação sem controle de versão', async () => {
    getHistoryPageMock.mockResolvedValue({ items: [historicalSession({ updated_at: undefined })], next_cursor: null })
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Histórico' }))
    expect(await screen.findByRole('button', { name: 'Editar treino' })).toHaveProperty('disabled', true)
  })
})

// Aparelho ocupado, dor no dia, fila na academia: a troca acontece e precisa
// caber no registro. Sem busca, o seletor mostra os exercícios das OUTRAS
// divisões do próprio plano; digitando, procura no catálogo da academia que
// vem no pacote (0056). Os dois funcionam offline, como o resto da tela.
describe('TreinoAluno — troca de exercício', () => {
  function pacoteDoisDias() {
    const base = pacote()
    return pacote({
      days: [
        { id: 'd1', label: 'A', name: 'Superiores', position: 0 },
        { id: 'd2', label: 'B', name: 'Inferiores', position: 1 },
      ],
      exercises: [
        ...base.exercises,
        {
          id: 'we2',
          day_id: 'd2',
          exercise_id: 'x2',
          name: 'Leg press',
          position: 0,
          sets: 3,
          reps: '10-12',
          rir: 2,
          rest_seconds: 90,
          tempo: null,
          notes: null,
        },
      ],
    })
  }

  async function trocar() {
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar exercício' }))
    fireEvent.click(screen.getByRole('button', { name: /Leg press/ }))
    return screen.findByLabelText(/Carga da série 1 de Leg press/)
  }

  const catalogo = [
    { id: 'x1', name: 'Supino reto', primary_muscle: 'chest', aliases: [] },
    { id: 'x2', name: 'Leg press', primary_muscle: 'quads', aliases: [] },
    { id: 'x9', name: 'Rosca direta', primary_muscle: 'biceps', aliases: ['rosca com barra'] },
  ]

  function buscar(texto: string) {
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar exercício' }))
    fireEvent.change(screen.getByLabelText('Adicionar exercício'), { target: { value: texto } })
  }

  it('envia o exercício trocado junto com o do dia, numerado por exercício', async () => {
    getWorkoutMock.mockResolvedValue(pacoteDoisDias())
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })

    const carga = await trocar()
    fireEvent.change(carga, { target: { value: '100' } })
    fireEvent.change(screen.getByLabelText(/Repetições da série 1 de Leg press/), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Leg press'), {
      target: { value: '120' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets).toEqual([
      { exercise_id: 'x1', set_number: 1, weight_kg: 40, reps: null, rir: null, rest_seconds: null, reached_failure: false },
      { exercise_id: 'x2', set_number: 1, weight_kg: 100, reps: 12, rir: null, rest_seconds: 120, reached_failure: false },
    ])
  })

  it('a troca entra no rascunho, para não sumir se a aba fechar no meio', async () => {
    getWorkoutMock.mockResolvedValue(pacoteDoisDias())
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    await trocar()
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))

    await waitFor(() => expect(reserveDraftRevisionMock).toHaveBeenCalled())
    expect(reserveDraftRevisionMock.mock.calls[0][1]).toEqual(
      expect.objectContaining({ extras: ['we2'] })
    )
  })

  it('o exercício escolhido sai da lista e volta ao ser removido', async () => {
    getWorkoutMock.mockResolvedValue(pacoteDoisDias())
    await abrir()
    await trocar()

    // sem outro exercício para oferecer, o seletor nem aparece
    expect(screen.queryByRole('button', { name: 'Adicionar exercício' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Leg press deste treino' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar exercício' }))
    expect(screen.getByRole('button', { name: /Leg press/ })).toBeTruthy()
    expect(screen.queryByLabelText(/Carga da série 1 de Leg press/)).toBeNull()
  })

  it('pacote sem catálogo (guardado antes da 0056) e de uma divisão só não mostra o seletor', async () => {
    await abrir()
    expect(screen.queryByRole('button', { name: 'Adicionar exercício' })).toBeNull()
  })

  it('plano de uma divisão só busca no catálogo e envia com o id do catálogo', async () => {
    getWorkoutMock.mockResolvedValue(pacote({ catalog: catalogo }))
    await abrir()
    // "re" bate no supino e na rosca, mas o supino já está no dia e não é
    // oferecido de novo
    buscar('re')
    const lista = screen.getByRole('list', { name: 'Exercícios encontrados' })
    expect(within(lista).queryByRole('button', { name: /Supino reto/ })).toBeNull()
    fireEvent.click(within(lista).getByRole('button', { name: /Rosca direta/ }))

    fireEvent.change(await screen.findByLabelText(/Carga da série 1 de Rosca direta/), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByLabelText(/Repetições da série 1 de Rosca direta/), {
      target: { value: '10' },
    })
    expect(screen.getByLabelText(/Carga da série 3 de Rosca direta/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets).toEqual([
      { exercise_id: 'x9', set_number: 1, weight_kg: 12, reps: 10, rir: null, rest_seconds: null, reached_failure: false },
    ])
  })

  it('acha pelo apelido e guarda a escolha do catálogo no rascunho', async () => {
    getWorkoutMock.mockResolvedValue(pacote({ catalog: catalogo }))
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    buscar('barra')
    fireEvent.click(screen.getByRole('button', { name: /Rosca direta/ }))
    await screen.findByLabelText(/Carga da série 1 de Rosca direta/)
    fireEvent.click(screen.getByRole('button', { name: /Parar por aqui/ }))

    await waitFor(() => expect(reserveDraftRevisionMock).toHaveBeenCalled())
    expect(reserveDraftRevisionMock.mock.calls[0][1]).toEqual(
      expect.objectContaining({ extras: ['cat:x9'] })
    )
  })

  it('o exercício de outra divisão aparece uma vez só, pela linha do plano', async () => {
    getWorkoutMock.mockResolvedValue({ ...pacoteDoisDias(), catalog: catalogo })
    await abrir()
    buscar('leg')
    expect(screen.getAllByRole('button', { name: /Leg press/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Leg press/ }))
    expect(await screen.findByText(/do treino B/)).toBeTruthy()
  })
})

// A semana escolhida aqui traz a prescrição da semana e fica gravada no
// histórico. Vinha do calendário, então errava para quem começou depois de
// receber o plano, faltou ou está repetindo a semana de propósito.
describe('TreinoAluno — semana do mesociclo', () => {
  const tresPorSemana = (log: { performed_at: string; week_number: number | null }[]) =>
    pacote({
      plan: { ...pacote().plan!, weekly_schedule: ['A', 'A', 'A'] },
      current_plan_sessions: log.length,
      plan_week_log: log,
    })

  it('continua na semana do último treino, contando o que já foi feito nela', async () => {
    getWorkoutMock.mockResolvedValue(tresPorSemana([{ performed_at: '2026-09-08', week_number: 3 }]))
    await abrir()
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('3')
    expect(screen.getByText('Semana 3 em andamento: 1 de 3 treinos feitos.')).toBeTruthy()
  })

  // Semana 0 = adaptação antes da semana 1 (0057): continua e depois avança para a 1.
  it('semana 0 de adaptação aparece na lista e conduz à semana 1', async () => {
    getWorkoutMock.mockResolvedValue(tresPorSemana([{ performed_at: '2026-09-08', week_number: 0 }]))
    await abrir()
    const select = screen.getByLabelText('Semana') as HTMLSelectElement
    expect(select.value).toBe('0')
    expect([...select.options].map((o) => o.value).slice(0, 3)).toEqual(['', '0', '1'])
    expect(screen.getByText('Semana 0 em andamento: 1 de 3 treinos feitos.')).toBeTruthy()
  })

  it('semana fechada oferece a próxima e deixa repetir em um clique', async () => {
    getWorkoutMock.mockResolvedValue(
      tresPorSemana([
        { performed_at: '2026-09-08', week_number: 3 },
        { performed_at: '2026-09-06', week_number: 3 },
        { performed_at: '2026-09-04', week_number: 3 },
      ])
    )
    await abrir()
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('4')
    expect(screen.getByText(/Você fechou a semana 3 \(3 de 3 treinos\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Repetir a semana 3' }))
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('3')
  })

  it('quem voltou uma semana recomeça a contagem dela', async () => {
    getWorkoutMock.mockResolvedValue(
      tresPorSemana([
        { performed_at: '2026-09-10', week_number: 2 },
        { performed_at: '2026-09-08', week_number: 3 },
        { performed_at: '2026-09-06', week_number: 3 },
        { performed_at: '2026-09-04', week_number: 3 },
      ])
    )
    await abrir()
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('2')
    expect(screen.getByText('Semana 2 em andamento: 1 de 3 treinos feitos.')).toBeTruthy()
  })

  it('envia a semana derivada do histórico, e não a do calendário', async () => {
    getWorkoutMock.mockResolvedValue(tresPorSemana([{ performed_at: '2026-09-08', week_number: 3 }]))
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino concluído! Seu treinador/)
    expect(submitMock.mock.calls[0][0].weekNumber).toBe(3)
  })

  it('a sessão concluída já conta para a semana da próxima', async () => {
    getWorkoutMock.mockResolvedValue(
      tresPorSemana([
        { performed_at: '2026-09-08', week_number: 3 },
        { performed_at: '2026-09-06', week_number: 3 },
      ])
    )
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino concluído! Seu treinador/)
    // o pacote só é rebuscado ao reabrir a página: sem contar a sessão local,
    // a tela ofereceria a semana 3 de novo
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('4')
  })

  // A sessão salva com "continuar depois" e concluída ao voltar, ou concluída
  // depois de o pacote ser rebuscado, era contada duas vezes: a tela anunciava
  // a semana fechada e a divisão seguinte um treino antes da hora.
  describe('sem contar duas vezes a mesma sessão', () => {
    const tresDivisoes = (over: Partial<StudentWorkout>) => {
      const base = pacote()
      return pacote({
        plan: { ...base.plan!, weekly_schedule: ['A', 'B', 'C'] },
        days: [
          { id: 'd1', label: 'A', name: null, position: 0 },
          { id: 'd2', label: 'B', name: null, position: 1 },
          { id: 'd3', label: 'C', name: null, position: 2 },
        ],
        exercises: [
          { ...base.exercises[0] },
          { ...base.exercises[0], id: 'we2', day_id: 'd2', exercise_id: 'x2', name: 'Agachamento' },
          { ...base.exercises[0], id: 'we3', day_id: 'd3', exercise_id: 'x3', name: 'Remada' },
        ],
        ...over,
      })
    }
    // Semana 1 completa e o A da semana 2 no servidor (0039: com client_ref).
    const semana1eA = (ontem: string) => [
      { performed_at: ontem, week_number: 2, client_ref: 'r4' },
      { performed_at: '2026-01-05', week_number: 1, client_ref: 'r3' },
      { performed_at: '2026-01-04', week_number: 1, client_ref: 'r2' },
      { performed_at: '2026-01-03', week_number: 1, client_ref: null },
    ]
    const divisaoMarcada = () =>
      screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent).filter((t) => /^[ABC]$/.test(t ?? ''))

    it('concluir a sessão salva para continuar depois conta uma vez só', async () => {
      const hoje = hojeLocal()
      const ontem = diaAnteriorLocal(hoje)
      // O B de hoje foi salvo com "continuar depois": em andamento, fora do
      // pacote (0039). O rascunho dele volta ao abrir.
      getWorkoutMock.mockResolvedValue(tresDivisoes({
        current_plan_sessions: 4,
        plan_week_log: semana1eA(ontem),
      }))
      readDraftMock.mockResolvedValue({
        clientRef: 'ref-parcial', revision: 1, planId: 'p1', dayId: 'd2', weekNumber: 2,
        performedAt: hoje, notes: '', feel: null,
        rows: { we2: [{ weight: '100', reps: '8', rir: '', rest: '', failure: false }] },
        extras: [], identity: { dayLabel: 'B', rowExercises: { we2: 'x2' } },
      })
      await abrir()
      await screen.findByLabelText(/Carga da série 1 de Agachamento/)
      fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
      await screen.findByText(/Treino concluído! Seu treinador/)
      // Concluir com internet rebusca o pacote; este ainda não traz o B.
      await waitFor(() => expect(getWorkoutMock).toHaveBeenCalledTimes(2))

      expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('2')
      expect(screen.getByText('Semana 2 em andamento: 2 de 3 treinos feitos.')).toBeTruthy()
      expect(divisaoMarcada()).toEqual(['C'])

      // O pacote rebuscado (voltar ao app) já traz o B concluído: nada muda.
      getWorkoutMock.mockResolvedValue(tresDivisoes({
        current_plan_sessions: 5,
        plan_week_log: [{ performed_at: hoje, week_number: 2, client_ref: 'ref-parcial' }, ...semana1eA(ontem)],
      }))
      await act(async () => { window.dispatchEvent(new Event('online')) })
      await waitFor(() => expect(getWorkoutMock).toHaveBeenCalledTimes(3))
      expect(screen.getByText('Semana 2 em andamento: 2 de 3 treinos feitos.')).toBeTruthy()

      // E o C, concluído em seguida, fecha a semana: próxima é a A da semana 3.
      fireEvent.change(await screen.findByLabelText(/Carga da série 1 de Remada/), { target: { value: '30' } })
      fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
      await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(2))
      await waitFor(() =>
        expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('3'))
      expect(screen.getByText(/Você fechou a semana 2 \(3 de 3 treinos\)/)).toBeTruthy()
      expect(divisaoMarcada()).toEqual(['A'])
    })
  })

  it('pacote guardado antes da 0037 não inventa semana', async () => {
    getWorkoutMock.mockResolvedValue(pacote()) // sem plan_week_log, sem starts_on
    await abrir()
    expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('')
    expect(screen.queryByText(/em andamento/)).toBeNull()
  })
  it('semana chega com o pacote do servidor, mesmo tendo aberto pelo cache antigo', async () => {
    // o cache do aparelho e anterior a 0037 e nao tem plan_week_log
    readCachedWorkoutMock.mockResolvedValue({ at: '2026-09-08T12:00:00Z', data: pacote() })
    getWorkoutMock.mockResolvedValue(tresPorSemana([{ performed_at: '2026-09-08', week_number: 3 }]))
    await abrir()
    await waitFor(() =>
      expect((screen.getByLabelText('Semana') as HTMLSelectElement).value).toBe('3')
    )
  })
})
// Quem treina sozinho também está com o celular na mão entre as séries: o
// cronômetro da Execução do profissional, com as mesmas regras.
describe('TreinoAluno — cronômetro de descanso', () => {
  it('marcar a série começa a contar, e "Começou a série" grava o descanso que vai no envio', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
      expect(screen.getByRole('timer').textContent).toBe('0:00')
      expect(screen.getByText(/alvo 90s/)).toBeTruthy()
      act(() => { vi.advanceTimersByTime(75_000) })
      expect(screen.getByRole('timer').textContent).toBe('1:15')
      fireEvent.click(screen.getByRole('button', { name: 'Começou a série' }))
      expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('75')
      expect(screen.queryByRole('timer')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await waitFor(() => expect(submitMock).toHaveBeenCalled())
    expect(submitMock.mock.calls[0][0].sets[0]).toMatchObject({ weight_kg: 40, rest_seconds: 75 })
  })

  it('a série seguinte reinicia a contagem sem gravar nada na anterior', async () => {
    await abrir()
    await campoCarga()
    vi.useFakeTimers()
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
      act(() => { vi.advanceTimersByTime(40_000) })
      fireEvent.click(screen.getByRole('button', { name: 'Série 2 de Supino reto feita' }))
      expect(screen.getByRole('timer').textContent).toBe('0:00')
      expect(screen.getByText(/descanso · série 2 de Supino reto/)).toBeTruthy()
      expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('desmarcar a série ou descartar cancela a contagem', async () => {
    await abrir()
    await campoCarga()
    const marcar = screen.getByRole('button', { name: 'Série 1 de Supino reto feita' })
    fireEvent.click(marcar)
    fireEvent.click(marcar)
    expect(screen.queryByRole('timer')).toBeNull()
    fireEvent.click(marcar)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar o cronômetro sem registrar o descanso' }))
    expect(screen.queryByRole('timer')).toBeNull()
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
  })

  it('concluir o treino encerra a contagem', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino A concluído/)
    expect(screen.queryByRole('timer')).toBeNull()
  })
})

// A tela era um formulário longo em que nada distinguia "série feita" de
// "campo ainda vazio", e terminar o treino devolvia uma linha de texto.
describe('TreinoAluno — execução da sessão', () => {
  it('marcar a série feita alimenta o progresso da sessão', async () => {
    await abrir()
    await campoCarga()
    const regua = () => screen.getByRole('progressbar', { name: 'Séries feitas no treino de hoje' })
    expect(regua().getAttribute('aria-valuetext')).toBe('0 de 3')
    fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
    expect(regua().getAttribute('aria-valuetext')).toBe('1 de 3')
    // e desmarcar volta atrás
    fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
    expect(regua().getAttribute('aria-valuetext')).toBe('0 de 3')
  })

  it('conclui com um resumo do que foi feito', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Carga da série 2 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 2 de Supino reto'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await screen.findByText(/Treino A concluído/)
    expect(screen.getByText(/2 séries · 1 exercício · 720 kg levantados/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o resumo do treino' }))
    expect(screen.queryByText(/Treino A concluído/)).toBeNull()
  })

  it('diz quantas séries marcadas ficaram sem número e não entraram', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Série 2 de Supino reto feita' }))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))

    await screen.findByText(/Treino A concluído/)
    expect(screen.getByText(/1 série marcada ficou sem carga e repetições/)).toBeTruthy()
    expect(submitMock.mock.calls[0][0].sets).toHaveLength(1)
  })
  it('a sensação vai junto com a sessão, em um toque', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Foi difícil' }))
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino A concluído/)
    expect(submitMock.mock.calls[0][0].feel).toBe(1)
  })

  // A data ficava presa no dia em que a tela abriu (ou do último treino): o
  // app instalado, voltando do segundo plano dias depois, gravava o treino de
  // hoje com a data antiga.
  it('a data de uma sessão nova acompanha o dia; a sessão em andamento não muda', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-09-20T23:50:00'))
      await abrir()
      await campoCarga()
      const data = screen.getByLabelText('Data') as HTMLInputElement
      expect(data.value).toBe('2026-09-20')

      vi.setSystemTime(new Date('2026-09-21T07:00:00'))
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await waitFor(() => expect(data.value).toBe('2026-09-21'))

      // com séries digitadas, a sessão é a de hoje e continua sendo
      fireEvent.change(await campoCarga(), { target: { value: '40' } })
      vi.setSystemTime(new Date('2026-09-22T07:00:00'))
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      expect(data.value).toBe('2026-09-21')
    } finally {
      vi.useRealTimers()
    }
  })

  // A sensação morava no rascunho, mas só a troca de sessão a restaurava:
  // reabrir a página perdia a carinha e o autosave gravava null por cima.
  it('a sensação volta com o rascunho ao reabrir a página', async () => {
    readDraftMock.mockResolvedValue({
      clientRef: 'ref-1', revision: 1, planId: 'p1', dayId: 'd1', weekNumber: 1,
      performedAt: hojeLocal(), notes: '', feel: 1,
      rows: { we1: [{ weight: '40', reps: '10', rir: '', rest: '', failure: false }] },
      extras: [], identity: { dayLabel: 'A', rowExercises: { we1: 'x1' } },
    })
    await abrir()
    await campoCarga()
    expect(screen.getByRole('button', { name: 'Foi difícil' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino A concluído/)
    expect(submitMock.mock.calls[0][0].feel).toBe(1)
  })

  it('tocar de novo desmarca, e quem não responde envia sem sensação', async () => {
    await abrir()
    fireEvent.change(await campoCarga(), { target: { value: '40' } })
    const carinha = screen.getByRole('button', { name: 'Foi bem' })
    fireEvent.click(carinha)
    expect(carinha.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(carinha)
    expect(carinha.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Concluir treino' }))
    await screen.findByText(/Treino A concluído/)
    expect(submitMock.mock.calls[0][0].feel).toBeNull()
  })
})
