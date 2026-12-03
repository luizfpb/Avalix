// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { useReducer } from 'react'
import Execucao from './Execucao'
import { setPrivateDraftScope } from '../lib/draft'
import type { WorkoutPlanDetail, WorkoutWeekOverrideRow } from '../features/workout/api'

// A linha "última:" tem o descanso num trecho à parte (não quebra no meio),
// então a busca compara o texto da linha inteira.
const linhaUltima = (texto: string) => (_: string, el: Element | null) =>
  el?.tagName === 'SPAN' && el.textContent === texto && !!el.textContent?.startsWith('última:')


// Registrar o treino que ACONTECEU, e não só o que estava no papel: aparelho
// ocupado, dor no dia e troca combinada na hora são rotina de academia. O banco
// sempre permitiu (workout_log_sets aponta para o catálogo, não para o
// exercício do plano — 0009); estes testes fixam o caminho na tela.

const { estenderMock, criarMock, planoMock, logsMock, setsMock, updateMock, salvarMock, listarSeriesMock, ultimasMock, lerSessaoMock } = vi.hoisted(() => ({
  lerSessaoMock: vi.fn(),
  estenderMock: vi.fn(),
  ultimasMock: vi.fn(),
  criarMock: vi.fn(),
  planoMock: vi.fn(),
  logsMock: vi.fn(),
  setsMock: vi.fn(),
  updateMock: vi.fn(),
  salvarMock: vi.fn(),
  listarSeriesMock: vi.fn(),
}))

// A trilha (nome do aluno) não é o assunto destes testes.
vi.mock('../lib/subjectTrail', () => ({
  useSubjectTrail: () => [{ label: 'Alunos', to: '/avaliados' }, { label: 'Aluno', to: '/avaliados/x' }],
}))
vi.mock('../features/workout/api', async (original) => ({
  ...(await original<typeof import('../features/workout/api')>()),
  listWorkoutLogSets: (id: string) => listarSeriesMock(id),
  getWorkoutLog: (id: string) => lerSessaoMock(id),
}))

// A leitura do plano refeita pelo React Query (foco, reconexão) chega como uma
// nova renderização com os dados novos, sem desmontar o formulário.
let refazerLeituraDoPlano: () => void = () => {}

vi.mock('../features/organization/context', () => ({
  useOrganization: () => ({ organization: { id: 'org-1' } }),
}))

const exercicio = (id: string, name: string) => ({
  id,
  org_id: null,
  name,
  primary_muscle: 'chest',
  secondary_muscles: [],
  equipment: 'barbell',
  movement_pattern: 'horizontal_push',
  is_unilateral: false,
  cues: null,
  created_by: null,
  created_at: 'x',
})

vi.mock('../features/workout/hooks', () => ({
  useWorkoutPlan: () => {
    const [, atualizar] = useReducer((n: number) => n + 1, 0)
    refazerLeituraDoPlano = atualizar
    return planoMock()
  },
  useExercises: () => ({
    data: [{ ...exercicio('ex-1', 'Supino reto'), catalog_video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12' }, exercicio('ex-2', 'Crucifixo')],
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useWorkoutLogs: () => logsMock(),
  usePlanSetHistory: () => ({ data: [], isPending: false, isError: false, refetch: vi.fn() }),
  useSubjectLastSets: () => ultimasMock(),
  useWorkoutLogSets: () => setsMock(),
  useCreateWorkoutLog: () => ({ mutateAsync: criarMock, isPending: false }),
  useUpdateWorkoutLog: () => ({ mutateAsync: updateMock, isPending: false }),
  useSaveTrainerSession: () => ({ mutateAsync: salvarMock, isPending: false }),
  useDeleteWorkoutLog: () => ({ mutate: vi.fn(), isPending: false, isError: false, error: null }),
  useExtendWorkoutPlanWeeks: () => ({ mutate: estenderMock, isPending: false }),
}))

function plano(): WorkoutPlanDetail {
  return {
    plan: {
      id: 'plan-1',
      org_id: 'org-1',
      subject_id: 'subject-1',
      evaluator_id: 'user-1',
      name: 'Mesociclo A',
      goal: 'hypertrophy',
      weeks: 4,
      starts_on: null,
      notes: null,
      status: 'active',
      source_assessment_id: null,
      source_posture_session_id: null,
      weekly_schedule: [],
      volume: null,
      volume_engine_version: null,
      created_at: '2026-08-01T10:00:00Z',
      updated_at: '2026-08-01T10:00:00Z',
    },
    days: [
      { id: 'day-1', org_id: 'org-1', plan_id: 'plan-1', label: 'A', name: 'Peito', position: 0, created_at: 'x' },
    ],
    exercises: [
      {
        id: 'we-1', org_id: 'org-1', day_id: 'day-1', exercise_id: 'ex-1', position: 0,
        sets: 3, reps: '8-12', rir: 2, rest_seconds: 90, tempo: null, notes: null,
        group_key: null, group_kind: null, technique: null, created_at: 'x',
      },
    ],
    overrides: [],
    weeks: [],
  } as unknown as WorkoutPlanDetail
}

function abrir(subjectId = 'subject-1') {
  const router = createMemoryRouter(
        [
          { path: '/avaliados/:id/treinos/:planId/execucao', element: <Execucao /> },
          { path: '/avaliados/:id/treinos/:planId', element: <div>detalhe do plano</div> },
        ],
        { initialEntries: [`/avaliados/${subjectId}/treinos/plan-1/execucao`] }
      )
  render(<RouterProvider router={router} />)
  return router
}

function adicionarCrucifixo() {
  fireEvent.click(screen.getByRole('button', { name: /Adicionar exercício/ }))
  fireEvent.click(screen.getByRole('button', { name: /Crucifixo/ }))
}

beforeEach(() => {
  criarMock.mockReset().mockResolvedValue({ id: 'log-1' })
  estenderMock.mockReset()
  planoMock.mockReset().mockReturnValue({ data: plano(), isPending: false, isError: false })
  logsMock.mockReset().mockReturnValue({ data: [], isPending: false, isError: false, refetch: vi.fn() })
  setsMock.mockReset().mockReturnValue({ data: [], isPending: false, isError: false })
  updateMock.mockReset().mockResolvedValue({ id: 'log-1' })
  salvarMock.mockReset().mockResolvedValue({ id: 'log-parcial', updated_at: '2026-09-20T10:00:00Z' })
  listarSeriesMock.mockReset().mockResolvedValue([])
  ultimasMock.mockReset().mockReturnValue({ data: undefined })
})
afterEach(cleanup)

describe('prescrição efetiva e proteção durante o envio', () => {
  it('aplica séries, repetições, RIR, descanso e observação da semana', () => {
    const detail = plano()
    detail.overrides = [{ week_number: 2, workout_exercise_id: 'we-1', sets: 1, reps: '4-6', rir: 4,
      rest_seconds: 180, is_skipped: false, notes: 'Reduzir intensidade' }] as WorkoutWeekOverrideRow[]
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '2' } })
    expect(screen.getByText(/plano: 1×4-6 · RIR 4/)).toBeTruthy()
    expect(screen.getAllByLabelText(/Carga da série .* de Supino reto/)).toHaveLength(1)
    expect(screen.getByLabelText('Repetições da série 1 de Supino reto')).toHaveProperty('placeholder', '4-6')
    expect(screen.getByLabelText('RIR da série 1 de Supino reto')).toHaveProperty('placeholder', '4')
    expect(screen.getByLabelText('Descanso da série 1 de Supino reto')).toHaveProperty('placeholder', '180')
    expect(screen.getByText('Reduzir intensidade')).toBeTruthy()
  })

  it('avisa que o exercício foi pulado, preservando séries já preenchidas', () => {
    const detail = plano()
    detail.overrides = [{ week_number: 2, workout_exercise_id: 'we-1', sets: null, reps: null, rir: null,
      rest_seconds: null, is_skipped: true, notes: null }] as WorkoutWeekOverrideRow[]
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '2' } })
    expect(screen.getAllByLabelText(/Carga da série .* de Supino reto/)).toHaveLength(1)
    expect(screen.getByLabelText('Carga da série 1 de Supino reto')).toHaveProperty('value', '40')
    expect(screen.getByText(/não executar/i)).toBeTruthy()
  })

  it('bloqueia séries, observações e avulsos enquanto registra o snapshot enviado', async () => {
    let resolve!: (value: unknown) => void
    criarMock.mockReturnValue(new Promise((next) => { resolve = next }))
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await waitFor(() => expect(criarMock).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText('Carga da série 2 de Supino reto').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: /Adicionar exercício/ }).matches(':disabled')).toBe(true)
    await act(async () => { resolve({ id: 'log-1' }) })
    await screen.findByText('Treino registrado!')
    expect(criarMock.mock.calls[0][0].sets).toHaveLength(1)
    expect(screen.getByLabelText('Carga da série 2 de Supino reto').matches(':disabled')).toBe(false)
  })
})

describe('demonstração na execução', () => {
  it('abre o vídeo curado sobre a sessão e volta com a carga preenchida', () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: /Ver vídeo de “Supino reto”/ }))
    const dialogo = within(screen.getByRole('dialog', { name: 'Supino reto' }))
    const src = new URL(dialogo.getByTitle('Demonstração de Supino reto').getAttribute('src')!)
    expect(src.origin + src.pathname).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(src.searchParams.get('start')).toBe('12')
    fireEvent.click(dialogo.getByRole('button', { name: 'Voltar ao exercício' }))
    expect(document.querySelector('iframe')).toBeNull()
    expect(screen.getByLabelText('Carga da série 1 de Supino reto')).toHaveProperty('value', '40')
  })

  it('exercício fora do plano sem vídeo escolhido oferece a busca pelo nome', () => {
    abrir()
    adicionarCrucifixo()
    const busca = screen.getByRole('link', { name: /Buscar vídeo no YouTube para “Crucifixo”/ })
    expect(busca.getAttribute('href')).toContain('youtube.com/results')
  })
})

describe('Execucao — exercício fora do plano', () => {
  it('registra o avulso junto do prescrito, numerando as séries por exercício', async () => {
    abrir()
    adicionarCrucifixo()

    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), {
      target: { value: '40' },
    })
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), {
      target: { value: '14' },
    })
    fireEvent.change(screen.getByLabelText('Repetições da série 2 de Crucifixo'), {
      target: { value: '12' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets).toEqual([
      { exerciseId: 'ex-1', setNumber: 1, weightKg: 40, reps: 10, rir: null, restSeconds: null, reachedFailure: false },
      { exerciseId: 'ex-2', setNumber: 1, weightKg: 14, reps: null, rir: null, restSeconds: null, reachedFailure: false },
      { exerciseId: 'ex-2', setNumber: 2, weightKg: null, reps: 12, rir: null, restSeconds: null, reachedFailure: false },
    ])
  })

  it('o avulso pertence à sessão gravada e não reaparece na próxima', async () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), {
      target: { value: '14' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await screen.findByText('Treino registrado!')
    expect(screen.queryByLabelText('Carga da série 1 de Crucifixo')).toBeNull()
  })

  // Conexão que cai depois de o banco gravar: o educador vê "Falha de conexão"
  // e toca de novo. Com a mesma referência, o banco reconhece a mesma sessão
  // (0043) em vez de criar outra; a sessão seguinte ganha referência nova.
  it('nova tentativa depois de uma falha reaproveita a referência; a próxima sessão ganha outra', async () => {
    criarMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    abrir()
    const carga = screen.getAllByLabelText(/Carga da série 1 de /)[0]
    fireEvent.change(carga, { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    expect(await screen.findByText(/Falha de conexão/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    const [primeira, segunda] = criarMock.mock.calls.map(([input]) => input.clientRef)
    expect(primeira).toBeTruthy()
    expect(segunda).toBe(primeira)

    fireEvent.change(screen.getAllByLabelText(/Carga da série 1 de /)[0], { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await waitFor(() => expect(criarMock).toHaveBeenCalledTimes(3))
    expect(criarMock.mock.calls[2][0].clientRef).not.toBe(primeira)
  })

  // A última carga vem da mesma regra que o aluno vê no link (0044): de outro
  // plano e registrada pelo aluno também conta, e a sugestão sai dela.
  it('mostra a última carga do aluno, de qualquer plano, com a sugestão', () => {
    ultimasMock.mockReturnValue({ data: [
      { exercise_id: 'ex-1', performed_at: '2026-09-30', weight_kg: 42.5, reps: 12, rir: 2, reached_failure: false },
    ] })
    abrir()
    expect(screen.getByText(/última vez: 42,5 kg × 12 \(RIR 2\) em 30\/09/)).toBeTruthy()
    expect(screen.getByText(/sugestão: 45 kg × 8 \(subir carga\)/)).toBeTruthy()
  })

  // 0048: cada série mostra a série de mesmo número da última sessão.
  it('mostra embaixo de cada série a última vez daquela série', () => {
    ultimasMock.mockReturnValue({ data: [
      { exercise_id: 'ex-1', performed_at: '2026-09-30', weight_kg: 55, reps: 8, rir: 1, reached_failure: false,
        sets: [
          { set_number: 1, weight_kg: 55, reps: 8, rir: 1, reached_failure: false },
          { set_number: 2, weight_kg: 50, reps: 12, rir: null, rest_seconds: 120, reached_failure: true },
        ] },
    ] })
    abrir()
    expect(screen.getByText(linhaUltima('última: 55 kg × 8, RIR 1'))).toBeTruthy()
    // 0054: o descanso realizado daquela série vem junto
    expect(screen.getByText(linhaUltima('última: 50 kg × 12, falha · descanso 120s'))).toBeTruthy()
  })

  it('não oferece exercício que já está na divisão do dia', () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: /Adicionar exercício/ }))

    expect(screen.getByRole('button', { name: /^Crucifixo/ })).toBeTruthy()
    // Supino reto já está prescrito hoje: dois cartões do mesmo movimento na
    // mesma sessão só confundiriam quem digita. Ele aparece apagado e com o
    // motivo, para não parecer que falta no catálogo. (O nome exato exclui os
    // botões de marcar série feita, que também citam o exercício.)
    const supino = screen.getByRole('button', { name: /^Supino reto/ }) as HTMLButtonElement
    expect(supino.disabled).toBe(true)
    expect(supino.textContent).toContain('já está nesta sessão')
  })

  it('remover o avulso tira as séries dele do registro', async () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), {
      target: { value: '14' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Remover Crucifixo da sessão' }))

    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), {
      target: { value: '40' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets).toEqual([
      { exerciseId: 'ex-1', setNumber: 1, weightKg: 40, reps: null, rir: null, restSeconds: null, reachedFailure: false },
    ])
  })
})

// O plano diz uma ordem, a academia impõe outra; e o que não vai ser feito
// hoje não pode ficar ocupando a tela nem entrar no registro.
describe('Execucao — ordem e exercícios da sessão', () => {
  const antes = (a: HTMLElement, b: HTMLElement) =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

  it('as setas no puxador mudam a ordem dos cartões', () => {
    abrir()
    adicionarCrucifixo()
    const supino = () => screen.getByLabelText('Carga da série 1 de Supino reto')
    const crucifixo = () => screen.getByLabelText('Carga da série 1 de Crucifixo')
    expect(antes(supino(), crucifixo())).toBe(true)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Mover Crucifixo' }), { key: 'ArrowUp' })
    expect(antes(crucifixo(), supino())).toBe(true)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Mover Crucifixo' }), { key: 'ArrowDown' })
    expect(antes(supino(), crucifixo())).toBe(true)
  })

  it('as setinhas sobem e descem o cartão, e ficam desligadas nas pontas', () => {
    abrir()
    adicionarCrucifixo()
    const supino = () => screen.getByLabelText('Carga da série 1 de Supino reto')
    const crucifixo = () => screen.getByLabelText('Carga da série 1 de Crucifixo')
    expect(screen.getByRole('button', { name: 'Subir Supino reto' }).matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Descer Crucifixo' }).matches(':disabled')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Subir Crucifixo' }))
    expect(antes(crucifixo(), supino())).toBe(true)
    expect(screen.getByRole('button', { name: 'Subir Crucifixo' }).matches(':disabled')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Descer Crucifixo' }))
    expect(antes(supino(), crucifixo())).toBe(true)
  })

  it('com um exercício só, não há o que reordenar', () => {
    abrir()
    expect(screen.queryByRole('button', { name: 'Subir Supino reto' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mover Supino reto' })).toBeNull()
  })

  it('arrastar pelo puxador leva o exercício para cima do outro', () => {
    abrir()
    adicionarCrucifixo()
    const cartaoSupino = screen.getByLabelText('Carga da série 1 de Supino reto').closest<HTMLElement>('[data-session-row]')!
    cartaoSupino.getBoundingClientRect = () => ({ top: 100, height: 100, bottom: 200, left: 0, right: 300, width: 300, x: 0, y: 100, toJSON: () => ({}) })
    const original = document.elementFromPoint
    document.elementFromPoint = () => cartaoSupino
    try {
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Mover Crucifixo' }), { pointerType: 'touch' })
      // ainda abaixo do meio do cartão de cima: não troca
      fireEvent.pointerMove(window, { clientX: 10, clientY: 170 })
      expect(antes(
        screen.getByLabelText('Carga da série 1 de Supino reto'),
        screen.getByLabelText('Carga da série 1 de Crucifixo')
      )).toBe(true)
      fireEvent.pointerMove(window, { clientX: 10, clientY: 120 })
      fireEvent.pointerUp(window)
    } finally {
      document.elementFromPoint = original
    }
    expect(antes(
      screen.getByLabelText('Carga da série 1 de Crucifixo'),
      screen.getByLabelText('Carga da série 1 de Supino reto')
    )).toBe(true)
  })

  it('tirar o exercício do plano da sessão tira as séries dele do registro, e dá para voltar', async () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Supino reto desta sessão' }))
    expect(screen.queryByLabelText('Carga da série 1 de Supino reto')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Voltar Supino reto para a sessão' }))
    expect(screen.getByLabelText('Carga da série 1 de Supino reto')).toHaveProperty('value', '40')

    fireEvent.click(screen.getByRole('button', { name: 'Tirar Supino reto desta sessão' }))
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets).toEqual([
      { exerciseId: 'ex-2', setNumber: 1, weightKg: 14, reps: null, rir: null, restSeconds: null, reachedFailure: false },
    ])
    // a próxima sessão começa como o plano diz
    expect(await screen.findByLabelText('Carga da série 1 de Supino reto')).toBeTruthy()
  })

  it('tirar da sessão o exercício que está cronometrando cancela a contagem', () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
    expect(screen.getByRole('timer')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Supino reto desta sessão' }))
    expect(screen.queryByRole('timer')).toBeNull()
  })
})

describe('Execucao — descanso realizado', () => {
  it('registra o descanso real do prescrito e do avulso, incluindo zero', async () => {
    abrir()
    adicionarCrucifixo()

    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Supino reto'), {
      target: { value: '75' },
    })
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Crucifixo'), {
      target: { value: '12' },
    })
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Crucifixo'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets).toEqual([
      { exerciseId: 'ex-1', setNumber: 1, weightKg: null, reps: 10, rir: null, restSeconds: 75, reachedFailure: false },
      { exerciseId: 'ex-2', setNumber: 1, weightKg: null, reps: 12, rir: null, restSeconds: 0, reachedFailure: false },
    ])
    await screen.findByText('Treino registrado!')
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
  })

  it('usa a prescrição da semana como referência, sem registrá-la como descanso realizado', async () => {
    const detail = plano()
    detail.overrides = [{
      workout_exercise_id: 'we-1', week_number: 2, rest_seconds: 120,
    } as WorkoutWeekOverrideRow]
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()

    const descanso = screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement
    expect(descanso.placeholder).toBe('90')
    expect(descanso.value).toBe('')
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '2' } })
    expect(descanso.placeholder).toBe('120')
    expect(descanso.value).toBe('')
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), {
      target: { value: '10' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets[0].restSeconds).toBeNull()
  })

  it.each(['-1', '1.5', '3601'])('recusa descanso inválido (%s) sem apagar o que foi preenchido', async (valor) => {
    abrir()
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), {
      target: { value: '10' },
    })
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Supino reto'), {
      target: { value: valor },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    expect(await screen.findByRole('alert')).toHaveProperty('textContent',
      'Informe o descanso em segundos inteiros, de 0 a 3600, ou deixe em branco.')
    expect(criarMock).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Repetições da série 1 de Supino reto') as HTMLInputElement).value).toBe('10')
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe(valor)
  })

  it('avisa quando o descanso foi registrado sem carga nem repetições', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Descanso da série 1 de Supino reto'), {
      target: { value: '60' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    expect(await screen.findByRole('alert')).toHaveProperty('textContent',
      'Preencha a carga ou as repetições da série em que registrou descanso.')
    expect(criarMock).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('60')
  })
})

describe('Execucao — falha na série', () => {
  it('registra falha separadamente de RIR 0 e bloqueia RIR ao marcar a falha', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('RIR da série 1 de Supino reto'), { target: { value: '2' } })
    fireEvent.click(screen.getByLabelText('Falha na série 1 de Supino reto'))
    const rir = screen.getByLabelText('RIR da série 1 de Supino reto') as HTMLInputElement
    expect(rir.value).toBe('0')
    expect(rir.disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Repetições da série 2 de Supino reto'), { target: { value: '9' } })
    fireEvent.change(screen.getByLabelText('RIR da série 2 de Supino reto'), { target: { value: '0' } })
    expect((screen.getByLabelText('Falha na série 2 de Supino reto') as HTMLInputElement).checked).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))

    await waitFor(() => expect(criarMock).toHaveBeenCalled())
    expect(criarMock.mock.calls[0][0].sets).toEqual([
      expect.objectContaining({ setNumber: 1, rir: 0, reachedFailure: true }),
      expect.objectContaining({ setNumber: 2, rir: 0, reachedFailure: false }),
    ])
    await screen.findByText('Treino registrado!')
    expect((screen.getByLabelText('Falha na série 1 de Supino reto') as HTMLInputElement).checked).toBe(false)
  })

  it('desmarcar falha libera novamente o RIR', () => {
    abrir()
    fireEvent.click(screen.getByLabelText('Falha na série 1 de Supino reto'))
    fireEvent.click(screen.getByLabelText('Falha na série 1 de Supino reto'))
    const rir = screen.getByLabelText('RIR da série 1 de Supino reto') as HTMLInputElement
    expect(rir.disabled).toBe(false)
    fireEvent.change(rir, { target: { value: '1' } })
    expect(rir.value).toBe('1')
  })
})

function sessao() {
  return {
    id: 'log-1', plan_id: 'plan-1', org_id: 'org-1', subject_id: 'subject-1',
    performed_at: '2026-09-08', day_label: 'A', week_number: 1, notes: 'Treino original',
    source: 'student', created_at: '2026-09-08T10:00:00Z', updated_at: '2026-09-08T10:00:00Z',
    client_ref: 'ref-1', client_revision: 1,
  }
}

function carregarSessao() {
  logsMock.mockReturnValue({ data: [sessao()], isPending: false, isError: false, refetch: vi.fn() })
  setsMock.mockReturnValue({ data: [
    { id: 'set-1', exercise_id: 'ex-1', set_number: 1, weight_kg: 40, reps: 10, rir: 1, rest_seconds: 90, reached_failure: false },
    { id: 'set-2', exercise_id: 'ex-1', set_number: 2, weight_kg: 40, reps: 9, rir: 0, rest_seconds: null, reached_failure: null },
  ], isPending: false, isError: false })
}

function editarSessao() {
  fireEvent.click(screen.getByRole('button', { name: /08\/09\/2026.*Treino A/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Editar treino' }))
  return within(screen.getByRole('dialog', { name: 'Editar treino' }))
}

describe('Execucao — editar sessão enviada', () => {
  it('corrige séries, descanso, falha, data e notas sem criar outro treino', async () => {
    carregarSessao()
    abrir()
    const editor = editarSessao()
    expect((editor.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40')
    fireEvent.change(editor.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '42' } })
    fireEvent.change(editor.getByLabelText('Descanso da série 1 de Supino reto'), { target: { value: '75' } })
    fireEvent.click(editor.getByLabelText('Falha na série 1 de Supino reto'))
    fireEvent.change(editor.getByLabelText('Data do treino'), { target: { value: '2026-09-07' } })
    fireEvent.change(editor.getByLabelText('Observações'), { target: { value: 'Carga corrigida' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))

    await screen.findByText('Treino atualizado!')
    expect(criarMock).not.toHaveBeenCalled()
    expect(updateMock).toHaveBeenCalledWith({
      id: 'log-1', expectedUpdatedAt: '2026-09-08T10:00:00Z', performedAt: '2026-09-07', notes: 'Carga corrigida',
      sets: [
        { exerciseId: 'ex-1', setNumber: 1, weightKg: 42, reps: 10, rir: 0, restSeconds: 75, reachedFailure: true },
        { exerciseId: 'ex-1', setNumber: 2, weightKg: 40, reps: 9, rir: 0, restSeconds: null, reachedFailure: null },
      ],
    })
    expect(screen.queryByRole('dialog', { name: 'Editar treino' })).toBeNull()
  })

  it('corrige a semana do mesociclo marcada errado, dentro do total do plano', async () => {
    carregarSessao()
    abrir()
    const editor = editarSessao()
    const week = editor.getByLabelText('Semana do mesociclo')
    expect(week).toHaveProperty('value', '1')
    fireEvent.change(week, { target: { value: '5' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    expect((await editor.findByRole('alert')).textContent).toMatch(/entre 0 \(adaptação\) e 4/)
    expect(updateMock).not.toHaveBeenCalled()

    fireEvent.change(week, { target: { value: '2' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))
    await screen.findByText('Treino atualizado!')
    expect(updateMock.mock.calls[0][0]).toMatchObject({ id: 'log-1', weekNumber: 2 })
    expect(criarMock).not.toHaveBeenCalled()
  })

  it('mantém a versão de abertura após atualizar a lista e preserva correções recusadas', async () => {
    carregarSessao()
    const router = abrir()
    const editor = editarSessao()
    fireEvent.change(editor.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '44' } })
    logsMock.mockReturnValue({ data: [{ ...sessao(), updated_at: '2026-09-08T11:00:00Z', day_label: 'B' }], isPending: false, isError: false, refetch: vi.fn() })
    await act(async () => { await router.navigate('/avaliados/subject-1/treinos/plan-1/execucao') })
    expect(screen.getByRole('button', { name: /08\/09\/2026.*Treino B/ })).toBeTruthy()
    updateMock.mockRejectedValue(new Error('Registro alterado por outra pessoa. Recarregue antes de salvar.'))
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))

    expect(await editor.findByRole('alert')).toHaveProperty('textContent', 'Registro alterado por outra pessoa. Recarregue antes de salvar.')
    expect(updateMock.mock.calls[0][0].expectedUpdatedAt).toBe('2026-09-08T10:00:00Z')
    expect((editor.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('44')
    expect(criarMock).not.toHaveBeenCalled()
  })

  it('não oferece edição quando as séries não puderam ser carregadas', () => {
    carregarSessao()
    setsMock.mockReturnValue({ data: undefined, isPending: false, isError: true })
    abrir()
    fireEvent.click(screen.getByRole('button', { name: /08\/09\/2026.*Treino A/ }))
    expect(screen.queryByRole('button', { name: 'Editar treino' })).toBeNull()
  })

  it('acrescenta exercício que faltou no envio à mesma sessão', async () => {
    carregarSessao()
    abrir()
    const editor = editarSessao()
    fireEvent.change(editor.getByLabelText('Adicionar exercício'), { target: { value: 'ex-2' } })
    fireEvent.click(editor.getByRole('button', { name: 'Adicionar exercício' }))
    fireEvent.change(editor.getByLabelText('Carga da série 1 de Crucifixo'), { target: { value: '14' } })
    fireEvent.change(editor.getByLabelText('Repetições da série 1 de Crucifixo'), { target: { value: '12' } })
    fireEvent.change(editor.getByLabelText('Descanso da série 1 de Crucifixo'), { target: { value: '60' } })
    fireEvent.click(editor.getByRole('button', { name: 'Salvar correções' }))

    await screen.findByText('Treino atualizado!')
    expect(criarMock).not.toHaveBeenCalled()
    expect(updateMock.mock.calls[0][0].id).toBe('log-1')
    expect(updateMock.mock.calls[0][0].sets).toHaveLength(3)
    expect(updateMock.mock.calls[0][0].sets[2]).toEqual({
      exerciseId: 'ex-2', setNumber: 1, weightKg: 14, reps: 12, rir: null,
      restSeconds: 60, reachedFailure: false,
    })
  })
})

// A semana gravada aqui escolhe o override aplicado na tela e segue para o
// histórico e para o PDF. Derivá-la da data de criação do plano acertava só
// para o aluno que começa no dia em que o plano foi montado e nunca falta.
describe('semana do mesociclo', () => {
  it('primeira sessão do plano começa na semana 1, e diz por quê', () => {
    abrir()
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('1')
    expect(screen.getByText(/Primeira sessão registrada neste plano/)).toBeTruthy()
  })

  it('semana fechada sugere a próxima, sem pular por causa do calendário', () => {
    carregarSessao() // uma sessão na semana 1, e o plano tem 1 divisão
    abrir()
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('2')
    expect(screen.getByText(/A semana 1 fechou \(1 de 1 sessão\)/)).toBeTruthy()
  })

  it('repetir a semana é um clique, e a escolha manda', () => {
    carregarSessao()
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Repetir a semana 1' }))
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('1')
    // e dá para voltar atrás
    fireEvent.click(screen.getByRole('button', { name: 'Usar a semana 2' }))
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('2')
  })

  it('grava a semana sugerida sem o educador precisar digitar', async () => {
    carregarSessao()
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Repetições da série 1 de Supino reto'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(criarMock.mock.calls[0][0].weekNumber).toBe(2)
  })

  it('sem as sessões carregadas não inventa semana nenhuma', () => {
    logsMock.mockReturnValue({ data: undefined, isPending: false, isError: true, refetch: vi.fn() })
    abrir()
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText(/Primeira sessão registrada/)).toBeNull()
  })

  it('mostra a defasagem entre o mesociclo e o calendário', () => {
    const detail = plano()
    detail.plan!.starts_on = '2026-01-05'
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()
    expect(screen.getByText(/Semana do mesociclo:/)).toBeTruthy()
    expect(screen.getByText(/atrás do calendário/)).toBeTruthy()
  })
})

// Quem fica com o celular na mão entre as séries é o profissional que conduz
// a sessão. O campo de descanso existe desde a 0032, mas dependia de alguém
// cronometrar de cabeça e digitar — na prática, um dado que nascia chutado.
describe('cronômetro de descanso', () => {
  it('marcar a série feita começa a contar, e o toque seguinte grava o descanso', () => {
    vi.useFakeTimers()
    try {
      abrir()
      fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
      expect(screen.getByRole('timer').textContent).toBe('0:00')
      act(() => { vi.advanceTimersByTime(75_000) })
      expect(screen.getByRole('timer').textContent).toBe('1:15')

      fireEvent.click(screen.getByRole('button', { name: 'Começou a série' }))
      expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('75')
      expect(screen.queryByRole('timer')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('desmarcar a série cancela a contagem sem gravar nada', () => {
    abrir()
    const marcar = screen.getByRole('button', { name: 'Série 1 de Supino reto feita' })
    fireEvent.click(marcar)
    expect(screen.getByRole('timer')).toBeTruthy()
    fireEvent.click(marcar)
    expect(screen.queryByRole('timer')).toBeNull()
    expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
  })

  it('a série seguinte reinicia a contagem a partir dela', () => {
    vi.useFakeTimers()
    try {
      abrir()
      fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
      act(() => { vi.advanceTimersByTime(40_000) })
      fireEvent.click(screen.getByRole('button', { name: 'Série 2 de Supino reto feita' }))
      expect(screen.getByRole('timer').textContent).toBe('0:00')
      // nada foi gravado na série 1: o intervalo entre duas séries concluídas
      // inclui a execução da segunda, e não é descanso
      expect((screen.getByLabelText('Descanso da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
      expect(screen.getByText(/descanso · série 2 de Supino reto/)).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('avisa quando o descanso prescrito foi cumprido', () => {
    vi.useFakeTimers()
    try {
      abrir() // prescrição do fixture: 90 s
      fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Supino reto feita' }))
      expect(screen.getByText(/alvo 90s/)).toBeTruthy()
      act(() => { vi.advanceTimersByTime(90_000) })
      expect(screen.getByText(/alvo de 90s cumprido/)).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  // O descanso de uma série que saiu da sessão ia parar numa linha escondida.
  it('remover o avulso que está cronometrando cancela a contagem', () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.click(screen.getByRole('button', { name: 'Série 1 de Crucifixo feita' }))
    expect(screen.getByText(/descanso · série 1 de Crucifixo/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Remover Crucifixo da sessão' }))
    expect(screen.queryByRole('timer')).toBeNull()
  })
})

// A semana gravada escolhe o override e segue para o histórico e o PDF.
describe('semana digitada', () => {
  it.each(['-1', '2.5', '53'])('recusa semana fora do mesociclo (%s) sem apagar o preenchido', async (valor) => {
    abrir() // plano de 4 semanas
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: valor } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent',
      'Informe a semana com um número inteiro de 0 a 4, ou deixe em branco.')
    expect(criarMock).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40')
  })

  // Às vezes o aluno precisa de semanas além das planejadas: a semana 6 de
  // um plano de 4 não é erro de digitação, é o plano que precisa crescer.
  it('semana além do mesociclo oferece estender o plano até ela', async () => {
    abrir() // plano de 4 semanas
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '6' } })
    expect(screen.getByText(/O mesociclo tem 4 semanas\. Estendendo, a semana 6 entra no plano/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent',
      'O mesociclo tem 4 semanas. Estenda o plano até a semana 6 ou corrija o número.')
    expect(criarMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Estender para 6 semanas' }))
    expect(estenderMock).toHaveBeenCalledWith(6, expect.anything())
    expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40')
  })

  it('confirma a extensão e some quando a semana muda de novo', async () => {
    estenderMock.mockImplementation((_n: number, opts: { onSuccess?: () => void }) => opts.onSuccess?.())
    abrir()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Estender para 5 semanas' }))
    // o plano só cresce quando o React Query relê; aqui o aviso já confirma
    planoMock.mockReturnValue({ data: { ...plano(), plan: { ...plano().plan!, weeks: 5 } }, isPending: false, isError: false })
    act(() => refazerLeituraDoPlano())
    expect(screen.getByRole('status').textContent).toBe('Mesociclo estendido para 5 semanas.')
    expect(screen.queryByRole('button', { name: /Estender para/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '4' } })
    expect(screen.queryByText(/Mesociclo estendido/)).toBeNull()
  })

  it('falha ao estender aparece como erro e o plano continua igual', async () => {
    estenderMock.mockImplementation((_n: number, opts: { onError?: (e: unknown) => void }) =>
      opts.onError?.(new Error('Failed to fetch')))
    abrir()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Estender para 5 semanas' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Estender para 5 semanas' })).toBeTruthy()
    expect(screen.queryByText(/Mesociclo estendido/)).toBeNull()
  })

  it('semana 52 é o teto do plano: num plano de 52 não oferece estender', () => {
    const detail = plano()
    detail.plan!.weeks = 52
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '53' } })
    expect(screen.queryByRole('button', { name: /Estender para/ })).toBeNull()
  })

  it('depois de estendido, a semana nova grava normalmente', async () => {
    const detail = plano()
    detail.plan!.weeks = 6
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '6' } })
    expect(screen.queryByRole('button', { name: /Estender para/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(criarMock.mock.calls[0][0].weekNumber).toBe(6)
  })

  it('mesociclo encerrado oferece mais uma semana', () => {
    const detail = plano()
    detail.plan!.weeks = 1
    planoMock.mockReturnValue({ data: detail, isPending: false, isError: false })
    carregarSessao() // a única semana já fechou
    abrir()
    expect(screen.getByText(/era a última do mesociclo e já fechou/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fazer mais uma semana' }))
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('2')
    expect(screen.getByRole('button', { name: 'Estender para 2 semanas' })).toBeTruthy()
    expect(estenderMock).not.toHaveBeenCalled()
  })

  // Semana 0 = adaptação antes da semana 1 (0057), fora da contagem do mesociclo.
  it('semana 0 grava como semana de adaptação', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '0' } })
    expect(screen.queryByRole('button', { name: /Estender para/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(criarMock.mock.calls[0][0].weekNumber).toBe(0)
  })

  it('semana em branco continua permitida', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Semana'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(criarMock.mock.calls[0][0].weekNumber).toBeNull()
  })
})

// "Parar por aqui e continuar depois" do aluno cria o registro no servidor,
// mas não é treino feito (0039).
describe('sessão não concluída pelo aluno', () => {
  it('aparece marcada, fora da adesão e da semana do mesociclo', () => {
    logsMock.mockReturnValue({
      data: [{ ...sessao(), id: 'log-2', in_progress: true, performed_at: '2026-09-09' }, sessao()],
      isPending: false, isError: false, refetch: vi.fn(),
    })
    abrir()
    expect(screen.getByText('não concluído')).toBeTruthy()
    expect(screen.getByText(/1 sessão não concluída pelo aluno fica fora da conta/)).toBeTruthy()
    // só a sessão concluída da semana 1 conta: a semana 1 fechou (1 de 1)
    expect(screen.getByText(/A semana 1 fechou \(1 de 1 sessão\)/)).toBeTruthy()
  })
})

// Parar no meio e continuar depois, de qualquer aparelho (0041). O rascunho no
// aparelho não servia para quem troca de aparelho, e nada na tela dizia que ele
// existia: quem precisava sair no meio perdia a sessão.
describe('salvar e continuar depois', () => {
  it('salva a sessão como não concluída e, ao registrar, conclui a mesma sessão', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
    expect(await screen.findByText(/Progresso salvo às/)).toBeTruthy()
    expect(salvarMock.mock.calls[0][0]).toMatchObject({
      planId: 'plan-1', logId: null, inProgress: true,
      sets: [expect.objectContaining({ exerciseId: 'ex-1', setNumber: 1, weightKg: 40 })],
    })

    fireEvent.change(screen.getByLabelText('Carga da série 2 de Supino reto'), { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(salvarMock.mock.calls[1][0]).toMatchObject({
      logId: 'log-parcial', expectedUpdatedAt: '2026-09-20T10:00:00Z', inProgress: false,
    })
    expect(salvarMock.mock.calls[1][0].sets).toHaveLength(2)
    expect(criarMock).not.toHaveBeenCalled()
  })

  it('sem nenhuma série preenchida, explica em vez de salvar vazio', async () => {
    abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent',
      'Registre ao menos uma série com carga ou repetições.')
    expect(salvarMock).not.toHaveBeenCalled()
  })

  it('oferece continuar o treino salvo, traz as séries e conclui a mesma sessão', async () => {
    logsMock.mockReturnValue({
      data: [{ ...sessao(), id: 'log-9', source: 'trainer', in_progress: true, week_number: 2,
        performed_at: '2026-09-20', notes: 'parou no supino', updated_at: '2026-09-20T09:00:00Z' }],
      isPending: false, isError: false, refetch: vi.fn(),
    })
    listarSeriesMock.mockResolvedValue([
      { id: 's1', exercise_id: 'ex-1', set_number: 1, weight_kg: 40, reps: 10, rir: 2, rest_seconds: 90, reached_failure: false },
      { id: 's2', exercise_id: 'ex-2', set_number: 1, weight_kg: 14, reps: 12, rir: null, rest_seconds: null, reached_failure: null },
    ])
    abrir()
    expect(screen.getByText(/Há um treino de 20\/09\/2026 \(Treino A\) salvo/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar esse treino' }))

    await waitFor(() =>
      expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40'))
    expect((screen.getByLabelText('Carga da série 1 de Crucifixo') as HTMLInputElement).value).toBe('14')
    expect((screen.getByLabelText('Semana') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Data') as HTMLInputElement).value).toBe('2026-09-20')
    expect((screen.getByLabelText('Observações (opcional)') as HTMLTextAreaElement).value).toBe('parou no supino')
    expect(screen.queryByText(/Há um treino de/)).toBeNull()
    expect(listarSeriesMock).toHaveBeenCalledWith('log-9')

    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    expect(salvarMock.mock.calls[0][0]).toMatchObject({
      logId: 'log-9', expectedUpdatedAt: '2026-09-20T09:00:00Z', inProgress: false, weekNumber: 2,
      performedAt: '2026-09-20',
    })
    expect(salvarMock.mock.calls[0][0].sets).toHaveLength(2)
  })

  it('sessão salva pelo aluno não é oferecida para continuar aqui', () => {
    logsMock.mockReturnValue({
      data: [{ ...sessao(), id: 'log-9', source: 'student', in_progress: true }],
      isPending: false, isError: false, refetch: vi.fn(),
    })
    abrir()
    expect(screen.queryByText(/salvo para continuar/)).toBeNull()
  })
})

describe('rota e registro', () => {
  it('recusa o plano de outro avaliado em vez de misturar os dois na tela', () => {
    abrir('outro-avaliado')
    expect(screen.getByRole('alert').textContent).toMatch(/Este plano não pertence a este avaliado/)
    expect(screen.queryByRole('button', { name: 'Registrar treino' })).toBeNull()
  })
})

// A data ficava presa no dia em que a tela abriu.
describe('data da sessão', () => {
  it('acompanha o dia enquanto o educador não escolhe outra', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-09-20T23:50:00'))
      abrir()
      const data = screen.getByLabelText('Data') as HTMLInputElement
      expect(data.value).toBe('2026-09-20')
      vi.setSystemTime(new Date('2026-09-21T07:00:00'))
      act(() => { window.dispatchEvent(new Event('focus')) })
      expect(data.value).toBe('2026-09-21')

      // escolhida à mão, ela manda
      fireEvent.change(data, { target: { value: '2026-09-19' } })
      vi.setSystemTime(new Date('2026-09-22T07:00:00'))
      act(() => { window.dispatchEvent(new Event('focus')) })
      expect(data.value).toBe('2026-09-19')
    } finally {
      vi.useRealTimers()
    }
  })
})

// Uma hora de séries vivia só na memória: "Início" na barra do celular, a
// aba descartada pelo Android ou o "Atualizar" do PWA levavam tudo.
describe('rascunho da sessão', () => {
  beforeEach(() => {
    localStorage.clear()
    setPrivateDraftScope('user-1', 'org-1')
  })
  afterEach(() => {
    setPrivateDraftScope(null, null)
    localStorage.clear()
  })

  it('sobrevive a fechar e reabrir a tela, com o avulso e a observação', async () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), { target: { value: '14' } })
    fireEvent.change(screen.getByLabelText('Observações (opcional)'), { target: { value: 'ombro ok' } })
    cleanup() // desmontar grava o que estava pendente

    abrir()
    expect(await screen.findByText(/Sessão não registrada recuperada/)).toBeTruthy()
    expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40')
    expect((screen.getByLabelText('Carga da série 1 de Crucifixo') as HTMLInputElement).value).toBe('14')
    expect((screen.getByLabelText('Observações (opcional)') as HTMLTextAreaElement).value).toBe('ombro ok')
  })

  it('a ordem e o exercício tirado da sessão sobrevivem a fechar e reabrir', async () => {
    abrir()
    adicionarCrucifixo()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Crucifixo'), { target: { value: '14' } })
    fireEvent.keyDown(screen.getByRole('button', { name: 'Mover Crucifixo' }), { key: 'ArrowUp' })
    fireEvent.click(screen.getByRole('button', { name: 'Tirar Supino reto desta sessão' }))
    cleanup()

    abrir()
    expect(await screen.findByText(/Sessão não registrada recuperada/)).toBeTruthy()
    expect(screen.queryByLabelText('Carga da série 1 de Supino reto')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar Supino reto para a sessão' }))
    const crucifixo = screen.getByLabelText('Carga da série 1 de Crucifixo')
    const supino = screen.getByLabelText('Carga da série 1 de Supino reto')
    expect(crucifixo.compareDocumentPosition(supino) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('depois de registrar, reabrir começa uma sessão nova', async () => {
    abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    cleanup()

    abrir()
    expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('')
    expect(screen.queryByText(/Sessão não registrada recuperada/)).toBeNull()
  })

  it('pergunta antes de sair com séries preenchidas', async () => {
    const router = abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    await act(async () => { await router.navigate('/avaliados/subject-1/treinos/plan-1') })
    expect(await screen.findByText('Sair do registro?')).toBeTruthy()
    expect(screen.queryByText('detalhe do plano')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ficar' }))
    expect((screen.getByLabelText('Carga da série 1 de Supino reto') as HTMLInputElement).value).toBe('40')
  })

  it('"Salvar e sair" grava a sessão como não concluída e sai', async () => {
    const router = abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    await act(async () => { await router.navigate('/avaliados/subject-1/treinos/plan-1') })
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar e sair' }))
    expect(await screen.findByText('detalhe do plano')).toBeTruthy()
    expect(salvarMock.mock.calls[0][0]).toMatchObject({ inProgress: true, logId: null })
    expect(criarMock).not.toHaveBeenCalled()
  })

  it('depois de salvar no servidor, sair não pergunta nada', async () => {
    const router = abrir()
    fireEvent.change(screen.getByLabelText('Carga da série 1 de Supino reto'), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
    await screen.findByText(/Progresso salvo às/)
    await act(async () => { await router.navigate('/avaliados/subject-1/treinos/plan-1') })
    expect(await screen.findByText('detalhe do plano')).toBeTruthy()
  })

  it('sem nada preenchido, sai sem perguntar', async () => {
    const router = abrir()
    await act(async () => { await router.navigate('/avaliados/subject-1/treinos/plan-1') })
    expect(await screen.findByText('detalhe do plano')).toBeTruthy()
  })
})

// Auditoria de 06/10/2026: o que a sessão em andamento perdia quando o plano
// mudava por baixo da tela (A03), quando a resposta de uma gravação se perdia
// e a tela era reaberta (A07), e quando a confirmação de um "salvar e
// continuar depois" não chegava (A09).
describe('continuidade da sessão', () => {
  beforeEach(() => {
    localStorage.clear()
    setPrivateDraftScope('user-1', 'org-1')
  })
  afterEach(() => {
    setPrivateDraftScope(null, null)
    localStorage.clear()
  })

  const carga = (serie: number) =>
    (screen.getByLabelText(`Carga da série ${serie} de Supino reto`) as HTMLInputElement)

  it('plano regravado em outra aba: o preenchido continua na tela e no rascunho', async () => {
    abrir()
    fireEvent.change(carga(1), { target: { value: '40' } })
    const regravado = plano()
    regravado.days[0].id = 'day-new'
    regravado.exercises[0].id = 'we-new'
    regravado.exercises[0].day_id = 'day-new'
    planoMock.mockReturnValue({ data: regravado, isPending: false, isError: false })
    await act(async () => { refazerLeituraDoPlano() })

    expect(carga(1).value).toBe('40')
    expect(screen.getByText(/O plano foi alterado em outra tela ou aparelho/)).toBeTruthy()
    cleanup()
    abrir()
    await waitFor(() => expect(carga(1).value).toBe('40'))
  })

  it('resposta perdida e tela reaberta: a nova tentativa reencontra a mesma sessão', async () => {
    criarMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    abrir()
    fireEvent.change(carga(1), { target: { value: '40' } })
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText(/Falha de conexão/)
    cleanup()

    abrir()
    await waitFor(() => expect(carga(1).value).toBe('40'))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar treino' }))
    await screen.findByText('Treino registrado!')
    const [primeira, segunda] = criarMock.mock.calls.map(([input]) => input.clientRef)
    expect(primeira).toBeTruthy()
    expect(segunda).toBe(primeira)
  })

  describe('confirmação do "salvar e continuar depois" que não chegou', () => {
    const V1 = '2026-10-05T10:00:00Z'
    const V2 = '2026-10-05T10:01:00Z'
    const V3 = '2026-10-05T10:02:00Z'

    // A segunda gravação chega ao banco (V2), mas a resposta se perde; a
    // terceira, com a versão que a tela conhece (V1), é recusada por conflito.
    async function chegarAoConflito() {
      let versao = V1
      salvarMock.mockImplementation(async (input) => {
        if (input.logId == null) return { id: 'log-1', updated_at: V1 }
        if (input.expectedUpdatedAt !== versao) {
          throw Object.assign(new Error('esta sessao foi salva em outro aparelho; abra-a de novo antes de continuar'), { code: '40001' })
        }
        if (versao === V1) {
          versao = V2
          throw new TypeError('Failed to fetch')
        }
        versao = V3
        return { id: 'log-1', updated_at: V3 }
      })
      lerSessaoMock.mockImplementation(async () => ({
        ...sessao(), id: 'log-1', source: 'trainer', in_progress: true, performed_at: '2026-10-05',
        notes: null, updated_at: versao,
      }))
      abrir()
      fireEvent.change(carga(1), { target: { value: '40' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
      await screen.findByText(/Progresso salvo às/)
      fireEvent.change(carga(2), { target: { value: '42' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
      await screen.findByText(/Falha de conexão/)
      fireEvent.change(carga(3), { target: { value: '44' } })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar depois' }))
      await screen.findByText(/A sessão salva no servidor mudou depois do último salvamento desta tela/)
    }

    it('salvar o que está na tela grava por cima da versão do servidor', async () => {
      await chegarAoConflito()
      fireEvent.click(screen.getByRole('button', { name: 'Salvar o que está nesta tela' }))
      await screen.findByText(/Progresso salvo às/)
      const ultima = salvarMock.mock.calls.at(-1)![0]
      expect(ultima).toMatchObject({ logId: 'log-1', expectedUpdatedAt: V2, inProgress: true })
      expect(ultima.sets.map((s: { weightKg: number }) => s.weightKg)).toEqual([40, 42, 44])
      expect(screen.queryByText(/A sessão salva no servidor mudou/)).toBeNull()
    })

    it('abrir a versão salva traz as séries do servidor', async () => {
      await chegarAoConflito()
      listarSeriesMock.mockResolvedValue([
        { id: 's1', exercise_id: 'ex-1', set_number: 1, weight_kg: 40, reps: null, rir: null, rest_seconds: null, reached_failure: null },
        { id: 's2', exercise_id: 'ex-1', set_number: 2, weight_kg: 42, reps: null, rir: null, rest_seconds: null, reached_failure: null },
      ])
      fireEvent.click(screen.getByRole('button', { name: 'Abrir a versão salva' }))
      // A versão do servidor substitui o que estava na tela: a série 3 era só daqui.
      await waitFor(() => expect(screen.queryByLabelText('Carga da série 3 de Supino reto')).toBeNull())
      expect(carga(1).value).toBe('40')
      expect(carga(2).value).toBe('42')
      expect(listarSeriesMock).toHaveBeenCalledWith('log-1')
      expect(screen.queryByText(/A sessão salva no servidor mudou/)).toBeNull()
    })
  })
})
