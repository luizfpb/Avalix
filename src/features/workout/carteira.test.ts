import { describe, it, expect } from 'vitest'
import { buildCarteira, semanaDaCarteira } from './carteira'
import type { ActivePlanSummary, LogSummary } from './api'

const now = new Date('2026-06-24T10:00:00')

const subjects = [
  { id: 's1', full_name: 'Ana', is_active: true },
  { id: 's2', full_name: 'Bruno', is_active: true },
  { id: 's3', full_name: 'Carla', is_active: true },
  { id: 's4', full_name: 'Inativo', is_active: false },
]
// Ambos comecaram em 27/05/2026, ou seja, 4 semanas fechadas em 24/06 — o
// plano inteiro ja decorreu, entao o denominador cobravel e o total.
const activePlans: ActivePlanSummary[] = [
  { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 4, sessionsPerWeek: 3, startsOn: '2026-05-27', createdOn: null }, // 12 cobraveis
  { planId: 'p2', subjectId: 's2', name: 'AB', weeks: 4, sessionsPerWeek: 2, startsOn: '2026-05-27', createdOn: null }, // 8 cobraveis
]
const logSummary: Record<string, LogSummary> = {
  p1: { count: 10, lastDate: '2026-06-23', firstDate: '2026-05-27' }, // aderente, treinou ontem
  p2: { count: 1, lastDate: '2026-06-01', firstDate: '2026-06-01' }, // pouca adesão, sem treino recente (23 dias)
}
const lastAssessment: Record<string, string> = {
  s1: '2026-06-10', // recente
  s2: '2026-01-01', // antigo -> reavaliar
  // s3 nunca avaliado -> reavaliar
}

describe('buildCarteira', () => {
  const rows = buildCarteira({ subjects, lastAssessment, activePlans, logSummary, now })

  it('ignora inativos', () => {
    expect(rows.map((r) => r.subjectId)).not.toContain('s4')
    expect(rows).toHaveLength(3)
  })

  it('carrega o id do plano ativo, para a linha levar direto à execução', () => {
    // sem isto a Carteira aponta o problema ("sem treino recente") mas não
    // consegue levar a lugar nenhum além do cadastro do aluno
    expect(rows.find((r) => r.subjectId === 's1')!.planId).toBe('p1')
    expect(rows.find((r) => r.subjectId === 's2')!.planId).toBe('p2')
  })

  it('aluno sem plano ativo não tem para onde apontar', () => {
    expect(rows.find((r) => r.subjectId === 's3')!.planId).toBeNull()
  })

  it('calcula adesão, reavaliação e ausência de treino recente', () => {
    const ana = rows.find((r) => r.subjectId === 's1')!
    expect(ana.adherencePct).toBeCloseTo(10 / 12, 5)
    expect(ana.reassessDue).toBe(false)
    expect(ana.quiet).toBe(false)

    const bruno = rows.find((r) => r.subjectId === 's2')!
    expect(bruno.adherencePct).toBeCloseTo(1 / 8, 5)
    expect(bruno.reassessDue).toBe(true) // avaliacao antiga
    expect(bruno.quiet).toBe(true) // 23 dias sem treino

    const carla = rows.find((r) => r.subjectId === 's3')!
    expect(carla.reassessDue).toBe(true) // nunca avaliada
    expect(carla.adherencePct).toBeNull() // sem plano ativo
  })

  it('ordena por urgência (mais sinais primeiro)', () => {
    // Bruno tem reavaliar(2)+sem treino recente(2)+baixa adesão(1)=5; Carla reavaliar(2);
    // Ana 0 -> ordem Bruno, Carla, Ana
    expect(rows.map((r) => r.subjectId)).toEqual(['s2', 's3', 's1'])
  })

  // Regressao: o denominador era o plano INTEIRO, ignorando o tempo decorrido.
  // Como quase todo plano ativo esta na primeira metade, todo aluno em dia
  // aparecia como relapso — bem na tela desenhada para retencao.
  it('nao penaliza plano recem-criado nem aluno em dia no meio do plano', () => {
    const recemCriado = buildCarteira({
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-20' },
      activePlans: [
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3, startsOn: '2026-06-24', createdOn: null },
      ],
      logSummary: { p1: { count: 0, lastDate: null, firstDate: null } },
      now,
    })[0]
    // Antes: adherencePct 0, quiet true (Infinity >= 10), attention 3.
    expect(recemCriado.adherencePct).toBeNull()
    expect(recemCriado.quiet).toBe(false)
    expect(recemCriado.attention).toBe(0)

    const emDia = buildCarteira({
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-20' },
      activePlans: [
        // Semana 2 de um plano de 8; 1 semana fechada -> 3 sessoes cobraveis.
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3, startsOn: '2026-06-15', createdOn: null },
      ],
      logSummary: { p1: { count: 3, lastDate: '2026-06-22', firstDate: '2026-06-15' } },
      now,
    })[0]
    // Antes: 3/24 = 12,5% e barra laranja para quem nao faltou a nada.
    expect(emDia.adherencePct).toBe(1)
    expect(emDia.quiet).toBe(false)
    expect(emDia.attention).toBe(0)
  })

  it('conta o silencio a partir do inicio do plano quando nao ha log nenhum', () => {
    const abandonado = buildCarteira({
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-20' },
      activePlans: [
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3, startsOn: '2026-05-01', createdOn: null },
      ],
      logSummary: { p1: { count: 0, lastDate: null, firstDate: null } },
      now,
    })[0]
    expect(abandonado.quiet).toBe(true) // 54 dias desde o inicio, nenhum treino
    expect(abandonado.adherencePct).toBe(0)
  })
  // Regressao: o inicio era `starts_on ?? created_at`, entao o plano montado
  // com antecedencia cobrava as semanas em que o aluno ainda nem tinha
  // comecado — e a barra dele nascia vermelha.
  it('conta a partir do primeiro treino quando nao ha data de inicio informada', () => {
    const comecouDepois = buildCarteira({
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-20' },
      activePlans: [
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3,
          startsOn: null, createdOn: '2026-01-10T12:00:00Z' },
      ],
      // plano digitado em janeiro, primeiro treino so em 15/06
      logSummary: { p1: { count: 3, lastDate: '2026-06-22', firstDate: '2026-06-15' } },
      now,
    })[0]
    // Antes: 3 de 24 cobraveis (plano inteiro, decorrido desde janeiro) = 12,5%.
    expect(comecouDepois.adherencePct).toBe(1)
    expect(comecouDepois.attention).toBe(0)
  })

  it('data informada pelo profissional continua cobrando quem nao apareceu', () => {
    const faltou = buildCarteira({
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-20' },
      activePlans: [
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3,
          startsOn: '2026-06-03', createdOn: '2026-06-01T12:00:00Z' },
      ],
      // combinado para 03/06, so comecou no dia 17: as semanas perdidas sao
      // falta de verdade e continuam no denominador
      logSummary: { p1: { count: 3, lastDate: '2026-06-22', firstDate: '2026-06-17' } },
      now,
    })[0]
    // 3 semanas fechadas desde 03/06 = 9 cobraveis. Se o inicio tivesse sido
    // puxado para o primeiro treino, apareceria como 100%.
    expect(faltou.adherencePct).toBeCloseTo(1 / 3)
  })

  // Regressao: o numerador contava a semana em curso, o denominador nao. Tres
  // treinos na semana 1, nenhum na 2 e tres na 3 (aberta) davam 100%.
  it('a semana em curso nao esconde uma semana inteira de falta', () => {
    const base = {
      subjects: [{ id: 's1', full_name: 'Ana', is_active: true }],
      lastAssessment: { s1: '2026-06-18' },
      activePlans: [
        { planId: 'p1', subjectId: 's1', name: 'ABC', weeks: 8, sessionsPerWeek: 3,
          startsOn: '2026-06-03', createdOn: null },
      ],
      now: new Date('2026-06-19T10:00:00'), // 2 semanas fechadas: 03-09 e 10-16
    }
    const recentDates = ['2026-06-19', '2026-06-18', '2026-06-17', '2026-06-07', '2026-06-05', '2026-06-03']
    const comDatas = buildCarteira({
      ...base,
      logSummary: { p1: { count: 6, lastDate: '2026-06-19', firstDate: '2026-06-03', recentDates } },
    })[0]
    expect(comDatas.adherencePct).toBeCloseTo(3 / 6)

    // Banco anterior a 0039, sem as datas: fica a contagem total de antes.
    const semDatas = buildCarteira({
      ...base,
      logSummary: { p1: { count: 6, lastDate: '2026-06-19', firstDate: '2026-06-03' } },
    })[0]
    expect(semDatas.adherencePct).toBe(1)
  })
})

describe('semanaDaCarteira', () => {
  // 24/06/2026 é uma quarta: a semana começa na segunda, 22/06.
  it('soma os treinos de segunda até hoje contra o previsto da semana', () => {
    const r = semanaDaCarteira({
      activePlans,
      logSummary: {
        p1: { count: 3, lastDate: '2026-06-24', firstDate: '2026-05-27', recentDates: ['2026-06-24', '2026-06-22', '2026-06-19'] },
        p2: { count: 1, lastDate: '2026-06-23', firstDate: '2026-05-27', recentDates: ['2026-06-23'] },
      },
      now,
    })
    expect(r).toEqual({ feitos: 3, previstos: 5, desde: '2026-06-22' })
  })

  it('no domingo a semana ainda é a que começou na segunda anterior', () => {
    const r = semanaDaCarteira({
      activePlans,
      logSummary: { p1: { count: 1, lastDate: '2026-06-22', firstDate: null, recentDates: ['2026-06-22'] } },
      now: new Date('2026-06-28T20:00:00'),
    })
    expect(r.desde).toBe('2026-06-22')
    expect(r.feitos).toBe(1)
  })

  it('deixa de fora plano que ainda não começou e conta um plano por aluno', () => {
    const r = semanaDaCarteira({
      activePlans: [
        ...activePlans,
        { planId: 'p0', subjectId: 's1', name: 'antigo', weeks: 4, sessionsPerWeek: 4, startsOn: '2026-01-01', createdOn: null },
        { planId: 'p3', subjectId: 's3', name: 'futuro', weeks: 4, sessionsPerWeek: 3, startsOn: '2026-07-01', createdOn: null },
      ],
      logSummary: {},
      now,
    })
    expect(r).toEqual({ feitos: 0, previstos: 5, desde: '2026-06-22' })
  })

  it('sem as datas recentes (banco antes da 0039) não inventa treino', () => {
    const r = semanaDaCarteira({ activePlans, logSummary: { p1: { count: 9, lastDate: '2026-06-24', firstDate: null } }, now })
    expect(r.feitos).toBe(0)
  })
})
