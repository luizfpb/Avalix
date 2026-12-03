import { supabase } from '../../lib/supabase'
import type { Database, Json } from '../../lib/database.types'
import type { GroupKind, Technique } from './groups'
import type { VolumeSnapshot } from './volume'

// A 0040 acrescenta os outros músculos principais, a 0042 o vídeo curado do
// catálogo e a 0047 os apelidos; opcionais até regenerar os tipos do banco. `own_video_url` não é
// coluna: é o vídeo que a organização escolheu (exercise_videos), juntado por
// listExercises.
export type ExerciseRow = Database['public']['Tables']['exercises']['Row'] & {
  additional_primary_muscles?: string[] | null
  catalog_video_url?: string | null
  aliases?: string[] | null
  own_video_url?: string | null
}
export type WorkoutPlanRow = Database['public']['Tables']['workout_plans']['Row']
export type WorkoutDayRow = Database['public']['Tables']['workout_days']['Row']
export type WorkoutExerciseRow = Database['public']['Tables']['workout_exercises']['Row']
export type WorkoutWeekOverrideRow = Database['public']['Tables']['workout_week_overrides']['Row']
export type WorkoutWeekRow = Database['public']['Tables']['workout_weeks']['Row']
// A 0038 acrescenta a sensação e a 0039, a sessão em andamento. Os campos
// opcionais preservam a leitura até regenerar os tipos do banco.
export type WorkoutLogRow = Database['public']['Tables']['workout_logs']['Row'] & {
  feel?: number | null
  in_progress?: boolean | null
}
// A 0032 acrescenta o descanso e a 0033, a marcação de falha. Os campos
// opcionais preservam a leitura legada até regenerar os tipos do banco.
export type WorkoutLogSetRow = Database['public']['Tables']['workout_log_sets']['Row'] & {
  rest_seconds?: number | null
  reached_failure?: boolean | null
}

// =====================================================================
// BIBLIOTECA DE EXERCICIOS
// =====================================================================

// Catalogo visivel: global (org_id null) + custom da org. A RLS ja garante isso;
// o filtro explicito usa o indice e deixa claro. Ordena por grupo e nome.
// Junto vem o vídeo que a organização escolheu para cada exercício: toda tela
// que lista exercícios já usa esta consulta, e o link de demonstração sai
// resolvido sem uma segunda busca por tela.
export async function listExercises(orgId: string): Promise<ExerciseRow[]> {
  const [exercises, videos] = await Promise.all([
    supabase
      .from('exercises')
      .select('*')
      .or(`org_id.is.null,org_id.eq.${orgId}`)
      .order('primary_muscle', { ascending: true })
      .order('name', { ascending: true }),
    exerciseVideosTable.from('exercise_videos').select('exercise_id, video_url').eq('org_id', orgId),
  ])
  if (exercises.error) throw exercises.error
  if (videos.error) throw videos.error
  const own = new Map((videos.data ?? []).map((v) => [v.exercise_id, v.video_url]))
  return (exercises.data ?? []).map((e) => ({ ...e, own_video_url: own.get(e.id) ?? null }))
}

// Contrato da tabela da 0042, até regenerar database.types.
type ExerciseVideoRow = { exercise_id: string; video_url: string }
type ExerciseVideosTable = {
  from(table: 'exercise_videos'): {
    select(columns: 'exercise_id, video_url'): {
      eq(column: 'org_id', value: string): PromiseLike<{ data: ExerciseVideoRow[] | null; error: unknown }>
    }
    upsert(
      values: { org_id: string; exercise_id: string; video_url: string },
      options: { onConflict: 'org_id,exercise_id' }
    ): PromiseLike<{ error: unknown }>
    delete(): {
      eq(column: 'org_id', value: string): {
        eq(column: 'exercise_id', value: string): PromiseLike<{ error: unknown }>
      }
    }
  }
}
const exerciseVideosTable = supabase as unknown as ExerciseVideosTable

// Vídeo escolhido pela organização para um exercício (global ou dela). O link
// chega já na forma canônica (demo.ts); o banco confere de novo.
export async function setExerciseVideo(orgId: string, exerciseId: string, videoUrl: string): Promise<void> {
  const { error } = await exerciseVideosTable
    .from('exercise_videos')
    .upsert({ org_id: orgId, exercise_id: exerciseId, video_url: videoUrl }, { onConflict: 'org_id,exercise_id' })
  if (error) throw error
}

// Sem escolha, o exercício volta ao vídeo do catálogo ou à busca.
export async function clearExerciseVideo(orgId: string, exerciseId: string): Promise<void> {
  const { error } = await exerciseVideosTable
    .from('exercise_videos')
    .delete()
    .eq('org_id', orgId)
    .eq('exercise_id', exerciseId)
  if (error) throw error
}

export type CreateExerciseInput = {
  orgId: string
  name: string
  primaryMuscle: string
  additionalPrimaryMuscles: string[]
  secondaryMuscles: string[]
  equipment: string
  movementPattern: string
  isUnilateral?: boolean
  cues?: string | null
  aliases?: string[]
  createdBy?: string | null
}

// Contrato da tabela com as colunas da 0040 e da 0047, até regenerar database.types.
type ExercisesWrite = {
  from(table: 'exercises'): {
    insert(values: Record<string, unknown>): { select(columns: '*'): { single(): PromiseLike<{ data: ExerciseRow | null; error: unknown }> } }
    update(values: Record<string, unknown>): {
      eq(column: 'id', value: string): { select(columns: '*'): { single(): PromiseLike<{ data: ExerciseRow | null; error: unknown }> } }
    }
  }
}
const exercisesWrite = supabase as unknown as ExercisesWrite

// Cria exercicio custom da org ("esta faltando, adiciona"). org_id obrigatorio
// (a RLS so deixa escrever linha custom); metadados de musculo/equipamento sao
// exigidos pelo schema — sem eles o volume nao significa nada.
export async function createCustomExercise(input: CreateExerciseInput): Promise<ExerciseRow> {
  const { data, error } = await exercisesWrite
    .from('exercises')
    .insert({
      org_id: input.orgId,
      name: input.name,
      primary_muscle: input.primaryMuscle,
      additional_primary_muscles: input.additionalPrimaryMuscles,
      secondary_muscles: input.secondaryMuscles,
      equipment: input.equipment,
      movement_pattern: input.movementPattern,
      is_unilateral: input.isUnilateral ?? false,
      cues: input.cues ?? null,
      aliases: input.aliases ?? [],
      created_by: input.createdBy ?? null,
    })
    .select('*')
    .single()
  if (error) throw error
  if (!data) throw new Error('Não foi possível confirmar o exercício criado.')
  return data
}

export type UpdateExerciseInput = {
  name: string
  primaryMuscle: string
  additionalPrimaryMuscles: string[]
  secondaryMuscles: string[]
  equipment: string
  movementPattern: string
  isUnilateral?: boolean
  cues?: string | null
  aliases?: string[]
}

// Edita um exercicio custom. org_id e congelado por trigger; o resto e livre.
// A RLS so deixa atualizar linha custom da org (global e read-only pro usuario).
export async function updateCustomExercise(
  id: string,
  input: UpdateExerciseInput
): Promise<ExerciseRow> {
  const { data, error } = await exercisesWrite
    .from('exercises')
    .update({
      name: input.name,
      primary_muscle: input.primaryMuscle,
      additional_primary_muscles: input.additionalPrimaryMuscles,
      secondary_muscles: input.secondaryMuscles,
      equipment: input.equipment,
      movement_pattern: input.movementPattern,
      is_unilateral: input.isUnilateral ?? false,
      cues: input.cues ?? null,
      aliases: input.aliases ?? [],
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  if (!data) throw new Error('Não foi possível confirmar a edição do exercício.')
  return data
}

export async function deleteCustomExercise(id: string): Promise<void> {
  // on delete restrict: o banco recusa se o exercicio estiver em uso por um plano
  const { error } = await supabase.from('exercises').delete().eq('id', id)
  if (error) throw error
}

// =====================================================================
// PLANOS DE TREINO
// =====================================================================

export async function listWorkoutPlans(subjectId: string): Promise<WorkoutPlanRow[]> {
  const { data, error } = await supabase
    .from('workout_plans')
    .select('*')
    .eq('subject_id', subjectId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export type WorkoutPlanDetail = {
  plan: WorkoutPlanRow | null
  days: WorkoutDayRow[]
  exercises: WorkoutExerciseRow[]
  overrides: WorkoutWeekOverrideRow[]
  weeks: WorkoutWeekRow[]
}

// Plano completo (linhas cruas, como getAssessment devolve as leituras). A UI
// monta a arvore dias->exercicios e casa os overrides por workout_exercise_id.
export async function getWorkoutPlan(id: string): Promise<WorkoutPlanDetail> {
  // A escrita substitui todas as filhas. Não devolver um subconjunto limitado
  // pelo PostgREST nem combinar cabeçalho antigo com filhas de outra revisão.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const detail = await readWorkoutPlan(id)
    if (!detail.plan) return detail
    const { data: version, error } = await supabase.from('workout_plans')
      .select('updated_at').eq('id', id).maybeSingle()
    if (error) throw error
    if (version?.updated_at === detail.plan.updated_at) return detail
  }
  throw new Error('Este plano foi atualizado durante a leitura. Tente abri-lo novamente.')
}

async function readAllPlanRows<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>
): Promise<T[]> {
  const rows: T[] = []
  // Avança pelo que o servidor entregou, inclusive se seu teto for menor que
  // 500. Somente uma página vazia prova que a coleção terminou.
  for (let from = 0; ; ) {
    const { data, error, count } = await read(from, from + 499)
    if (error) throw error
    if (!data?.length) return rows
    rows.push(...data)
    from += data.length
    if (count != null && from >= count) return rows
  }
}

async function readWorkoutPlan(id: string): Promise<WorkoutPlanDetail> {
  const { data: plan, error } = await supabase
    .from('workout_plans')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!plan) return { plan: null, days: [], exercises: [], overrides: [], weeks: [] }

  const days = await readAllPlanRows<WorkoutDayRow>((from, to) => supabase
    .from('workout_days')
    .select('*', { count: 'exact' })
    .eq('plan_id', id)
    .order('position', { ascending: true }).order('id', { ascending: true })
    .range(from, to))

  const dayIds = days.map((d) => d.id)
  let exercises: WorkoutExerciseRow[] = []
  if (dayIds.length > 0) {
    exercises = await readAllPlanRows<WorkoutExerciseRow>((from, to) => supabase
      .from('workout_exercises')
      .select('*', { count: 'exact' })
      .in('day_id', dayIds)
      .order('position', { ascending: true }).order('id', { ascending: true })
      .range(from, to))
  }

  const overrides = await readAllPlanRows<WorkoutWeekOverrideRow>((from, to) => supabase
    .from('workout_week_overrides')
    .select('*', { count: 'exact' })
    .eq('plan_id', id)
    .order('week_number', { ascending: true }).order('id', { ascending: true })
    .range(from, to))

  const weeks = await readAllPlanRows<WorkoutWeekRow>((from, to) => supabase
    .from('workout_weeks')
    .select('*', { count: 'exact' })
    .eq('plan_id', id)
    .order('week_number', { ascending: true }).order('id', { ascending: true })
    .range(from, to))

  return {
    plan,
    days,
    exercises,
    overrides,
    weeks,
  }
}

export type PlanExerciseInput = {
  // chave estavel do editor (temp no create, id do banco no edit). Alvo dos
  // overrides; mapeada para o id real do workout_exercise apos o insert.
  clientKey: string
  exerciseId: string
  sets: number
  // nulo = prescricao sem faixa de repeticao (aquecimento, mobilidade,
  // trabalho ate a falha). A coluna deixou de ser NOT NULL na migration 0030.
  reps: string | null
  rir: number | null
  restSeconds: number | null
  tempo: string | null
  notes: string | null
  // agrupamento contiguo dentro da divisao (super-serie/circuito) e tecnica de
  // intensidade do proprio exercicio. Ver features/workout/groups.ts.
  groupKey: string | null
  groupKind: GroupKind | null
  technique: Technique | null
}

export type PlanDayInput = {
  label: string
  name: string | null
  exercises: PlanExerciseInput[] // ordem do array = position
}

export type PlanWeekOverrideInput = {
  week: number
  exerciseKey: string // clientKey do exercicio sobrescrito
  sets: number | null
  reps: string | null
  rir: number | null
  restSeconds: number | null
  isSkipped: boolean
  notes: string | null
}

export type PlanWeekMetaInput = {
  week: number
  label: string | null
  isDeload: boolean
  notes: string | null
}

export type SaveWorkoutPlanInput = {
  orgId: string
  subjectId: string
  name: string
  goal: string | null
  weeks: number
  startsOn: string | null
  notes: string | null
  status: string
  sourceAssessmentId: string | null
  sourcePostureSessionId: string | null
  weeklySchedule: string[] // sequencia de sessoes da semana por rotulo (ex.: ABA)
  volume: VolumeSnapshot // snapshot calculado pelo motor no editor
  days: PlanDayInput[] // ordem do array = position
  overrides: PlanWeekOverrideInput[]
  weeksMeta: PlanWeekMetaInput[]
  // Só na criação: identidade da ação, gerada uma vez pela tela (0053). A nova
  // tentativa depois de uma resposta perdida devolve o mesmo plano.
  id?: string
}

// Regrava toda a estrutura filha (dias/exercicios/overrides/semanas) pela RPC
// replace_workout_plan_children (migration 0016): delete + reinsert numa
// transação só — falha no meio reverte inteiro, sem estado parcial. O mapa
// clientKey->workout_exercise_id (os overrides referenciam ids que só existem
// após o insert) é reconstruído dentro da função, no banco.
// Payload das filhas, compartilhado pelo caminho de criação (RPC
// replace_workout_plan_children) e pelo de edição (RPC save_workout_plan, que
// chama a mesma função dentro da própria transação).
function planChildrenPayload(input: SaveWorkoutPlanInput) {
  // descarta overrides/semanas fora do mesociclo (defesa; o b2 também barraria).
  // A semana 0 (adaptação, 0057) fica fora da contagem e vale em todo plano.
  const overrides = input.overrides
    .filter((o) => o.week >= 0 && o.week <= input.weeks)
    .map((o) => ({
      week: o.week,
      exercise_key: o.exerciseKey,
      sets: o.sets,
      reps: o.reps,
      rir: o.rir,
      rest_seconds: o.restSeconds,
      is_skipped: o.isSkipped,
      notes: o.notes,
    }))
  const weeks = input.weeksMeta
    .filter((w) => w.week >= 0 && w.week <= input.weeks)
    .map((w) => ({
      week: w.week,
      label: w.label,
      is_deload: w.isDeload,
      notes: w.notes,
    }))

  const days = input.days.map((day, i) => ({
    label: day.label,
    name: day.name,
    position: i,
    exercises: day.exercises.map((ex, pos) => ({
      client_key: ex.clientKey,
      exercise_id: ex.exerciseId,
      position: pos,
      sets: ex.sets,
      reps: ex.reps,
      rir: ex.rir,
      rest_seconds: ex.restSeconds,
      tempo: ex.tempo,
      notes: ex.notes,
      group_key: ex.groupKey,
      group_kind: ex.groupKind,
      technique: ex.technique,
    })),
  }))
  return {
    days: days as unknown as Json,
    overrides: overrides as unknown as Json,
    weeks: weeks as unknown as Json,
  }
}

// replace_workout_plan_children continua no banco (as duas RPCs de gravação a
// chamam por dentro), mas o cliente não a chama mais direto: a criação e a
// edição passam por create_workout_plan e save_workout_plan, que fecham
// cabeçalho e filhas na mesma transação.

// Cria cabeçalho E estrutura filha numa transação só (RPC create_workout_plan,
// migration 0031).
//
// Antes eram duas gravações independentes, e a primeira delas já trocava o
// treino vigente: o trigger da 0027 arquiva o plano ativo anterior no próprio
// insert do cabeçalho. Falhar na segunda deixava o aluno SEM treino — o
// anterior arquivado e o novo vazio (ou apagado pela limpeza do cliente, que
// também podia falhar). É o mesmo defeito que a 0023 corrigiu na edição e que
// não tinha sido replicado na criação, que é o caminho mais usado.
//
// evaluator_id continua omitido de propósito: a RPC é security invoker, então o
// default do banco (auth.uid()) assume e o trigger check_evaluator valida.
export async function createWorkoutPlan(input: SaveWorkoutPlanInput): Promise<WorkoutPlanRow> {
  const { days, overrides, weeks } = planChildrenPayload(input)
  // Contrato restrito até regenerar database.types após a 0053 (p_id).
  const client = supabase as unknown as {
    rpc(name: 'create_workout_plan', args: Record<string, unknown>):
      PromiseLike<{ data: WorkoutPlanRow | null; error: unknown }>
  }
  const { data, error } = await client.rpc('create_workout_plan', {
    p_org: input.orgId,
    p_subject: input.subjectId,
    p_name: input.name,
    p_weeks: input.weeks,
    p_status: input.status,
    p_weekly_schedule: input.weeklySchedule as unknown as Json,
    p_volume: input.volume as unknown as Json,
    p_volume_engine_version: input.volume.engineVersion,
    p_days: days,
    p_overrides: overrides,
    p_weeks_meta: weeks,
    // args com default null na RPC: omitir = deixar o campo nulo. Mesmo padrão
    // do updateWorkoutPlan (o gerador de tipos só marca o parâmetro como
    // opcional quando ele tem DEFAULT no SQL).
    ...(input.goal != null ? { p_goal: input.goal } : {}),
    ...(input.startsOn != null ? { p_starts_on: input.startsOn } : {}),
    ...(input.notes != null ? { p_notes: input.notes } : {}),
    ...(input.sourceAssessmentId != null
      ? { p_source_assessment_id: input.sourceAssessmentId }
      : {}),
    ...(input.sourcePostureSessionId != null
      ? { p_source_posture_session_id: input.sourcePostureSessionId }
      : {}),
    ...(input.id ? { p_id: input.id } : {}),
  })
  if (error) throw error
  return data as unknown as WorkoutPlanRow
}

// Atualiza cabeçalho E estrutura filha numa transação só (RPC save_workout_plan,
// migration 0023).
//
// Antes eram duas requisições independentes: um UPDATE em workout_plans que
// commitava sozinho e só depois a RPC das filhas. O comentário dizia "atômico
// via RPC", mas só a substituição das filhas era transacional — o par
// (cabeçalho, filhas) não era. Rede caindo entre as duas deixava o plano com
// semanas/sequência/volume NOVOS e dias/exercícios VELHOS. É o mesmo defeito
// que a 0019 corrigiu na avaliação física e que não tinha sido replicado aqui.
//
// expectedUpdatedAt implementa concorrência otimista: se a linha mudou depois
// que esta tela carregou (o educador editou pelo celular e voltou à aba antiga
// do PC), o banco recusa em vez de sobrescrever em silêncio. Omitir mantém o
// comportamento antigo de "último a salvar vence".
export async function updateWorkoutPlan(
  id: string,
  input: SaveWorkoutPlanInput,
  expectedUpdatedAt?: string | null
): Promise<WorkoutPlanRow> {
  const { days, overrides, weeks } = planChildrenPayload(input)
  const { data, error } = await supabase.rpc('save_workout_plan', {
    p_plan: id,
    p_name: input.name,
    p_weeks: input.weeks,
    p_status: input.status,
    p_weekly_schedule: input.weeklySchedule as unknown as Json,
    p_volume: input.volume as unknown as Json,
    p_volume_engine_version: input.volume.engineVersion,
    p_days: days,
    p_overrides: overrides,
    p_weeks_meta: weeks,
    // args com default null na RPC: omitir = limpar o campo. Mesmo padrão do
    // updateAssessment; o gerador de tipos do Supabase só marca o parâmetro
    // como opcional quando ele tem DEFAULT no SQL (migration 0025).
    ...(input.goal != null ? { p_goal: input.goal } : {}),
    ...(input.startsOn != null ? { p_starts_on: input.startsOn } : {}),
    ...(input.notes != null ? { p_notes: input.notes } : {}),
    ...(input.sourceAssessmentId != null
      ? { p_source_assessment_id: input.sourceAssessmentId }
      : {}),
    ...(input.sourcePostureSessionId != null
      ? { p_source_posture_session_id: input.sourcePostureSessionId }
      : {}),
    ...(expectedUpdatedAt != null ? { p_expected_updated_at: expectedUpdatedAt } : {}),
  })
  if (error) throw error
  return data as unknown as WorkoutPlanRow
}

export async function deleteWorkoutPlan(id: string): Promise<void> {
  // FK on delete cascade leva dias, exercicios, overrides e semanas; a auditoria
  // registra o DELETE do plano.
  const { error } = await supabase.from('workout_plans').delete().eq('id', id)
  if (error) throw error
}

// =====================================================================
// LOG DE EXECUCAO (fecha o ciclo prescrever -> executar -> medir)
// =====================================================================

export type NewLogSet = {
  exerciseId: string
  setNumber: number
  weightKg: number | null
  reps: number | null
  rir: number | null
  restSeconds?: number | null
  reachedFailure?: boolean | null
}

export type CreateWorkoutLogInput = {
  orgId: string
  subjectId: string
  planId: string
  dayLabel: string | null
  weekNumber: number | null
  performedAt: string
  notes: string | null
  sets: NewLogSet[]
  // Mesma referência em todas as tentativas de gravar a mesma sessão: se a
  // resposta se perder depois do commit, a nova tentativa não cria outra (0043).
  clientRef?: string | null
}

export type UpdateWorkoutLogInput = {
  id: string
  expectedUpdatedAt: string
  performedAt: string
  // Ausente mantém a semana registrada (0055).
  weekNumber?: number | null
  notes: string | null
  sets: NewLogSet[]
}

function logSetsPayload(sets: NewLogSet[]): Json {
  return sets.map((s) => ({
    exercise_id: s.exerciseId,
    set_number: s.setNumber,
    weight_kg: s.weightKg,
    reps: s.reps,
    rir: s.rir,
    rest_seconds: s.restSeconds ?? null,
    reached_failure: s.reachedFailure ?? null,
  }))
}

// Cria a sessao executada + as series numa transacao so (RPC create_workout_log,
// 0019). Antes eram duas chamadas: series falhando deixavam sessao vazia que
// contava na adesao. org_id/subject_id vem do plano pelo trigger b1.
export async function createWorkoutLog(input: CreateWorkoutLogInput): Promise<WorkoutLogRow> {
  // Contrato restrito até regenerar database.types após a 0043 (p_client_ref).
  const client = supabase as unknown as {
    rpc(name: 'create_workout_log', args: Record<string, unknown>):
      PromiseLike<{ data: WorkoutLogRow | null; error: unknown }>
  }
  const { data, error } = await client.rpc('create_workout_log', {
    p_plan: input.planId,
    // args com default null na RPC: omitidos quando não há valor
    ...(input.dayLabel != null ? { p_day_label: input.dayLabel } : {}),
    ...(input.weekNumber != null ? { p_week_number: input.weekNumber } : {}),
    p_performed_at: input.performedAt,
    ...(input.notes != null ? { p_notes: input.notes } : {}),
    p_sets: logSetsPayload(input.sets),
    ...(input.clientRef ? { p_client_ref: input.clientRef } : {}),
  })
  if (error) throw error
  return data as WorkoutLogRow
}

// A edição substitui as séries na mesma transação do cabeçalho e confere a
// versão com que o editor abriu. Uma consulta atualizada em segundo plano não
// pode autorizar a sobreposição de dados que o profissional ainda não viu.
export async function updateWorkoutLog(input: UpdateWorkoutLogInput): Promise<WorkoutLogRow> {
  // Contrato restrito da RPC até regenerar database.types após a 0055.
  const client = supabase as unknown as {
    rpc(name: 'update_workout_log', args: {
      p_log: string
      p_expected_updated_at: string
      p_performed_at: string
      p_sets: Json
      p_notes?: string
      p_week_number?: number
    }): PromiseLike<{ data: WorkoutLogRow | null; error: unknown }>
  }
  const { data, error } = await client.rpc('update_workout_log', {
    p_log: input.id,
    p_expected_updated_at: input.expectedUpdatedAt,
    p_performed_at: input.performedAt,
    p_sets: logSetsPayload(input.sets),
    ...(input.notes != null ? { p_notes: input.notes } : {}),
    ...(input.weekNumber != null ? { p_week_number: input.weekNumber } : {}),
  })
  if (error) throw error
  if (!data) throw new Error('Não foi possível confirmar a edição do treino.')
  return data
}

export type SaveTrainerSessionInput = {
  planId: string
  // sessão em andamento que está sendo continuada; ausente = cria uma nova
  logId: string | null
  expectedUpdatedAt: string | null
  inProgress: boolean
  dayLabel: string | null
  weekNumber: number | null
  performedAt: string
  notes: string | null
  sets: NewLogSet[]
  // Só na criação (sem logId): a nova tentativa grava na mesma sessão (0043).
  clientRef?: string | null
}

// "Salvar e continuar depois" da Execução (0041): grava a sessão no servidor
// como em andamento — ela não conta na adesão nem fecha a semana — e depois
// continua (ou conclui) a MESMA sessão, de qualquer aparelho. Contrato restrito
// até regenerar database.types após a 0041.
export async function saveTrainerSession(input: SaveTrainerSessionInput): Promise<WorkoutLogRow> {
  const client = supabase as unknown as {
    rpc(name: 'save_trainer_workout_session', args: Record<string, unknown>):
      PromiseLike<{ data: WorkoutLogRow | null; error: unknown }>
  }
  const { data, error } = await client.rpc('save_trainer_workout_session', {
    p_plan: input.planId,
    p_sets: logSetsPayload(input.sets),
    p_in_progress: input.inProgress,
    ...(input.logId ? { p_log: input.logId, p_expected_updated_at: input.expectedUpdatedAt } : {}),
    ...(!input.logId && input.clientRef ? { p_client_ref: input.clientRef } : {}),
    ...(input.dayLabel != null ? { p_day_label: input.dayLabel } : {}),
    ...(input.weekNumber != null ? { p_week_number: input.weekNumber } : {}),
    p_performed_at: input.performedAt,
    ...(input.notes != null ? { p_notes: input.notes } : {}),
  })
  if (error) throw error
  if (!data) throw new Error('Não foi possível confirmar o salvamento do treino.')
  return data
}

export async function listWorkoutLogs(planId: string): Promise<WorkoutLogRow[]> {
  const rows: WorkoutLogRow[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('workout_logs')
      .select('*')
      .eq('plan_id', planId)
      // Mesma ordem do pacote do aluno (0037/0039): sessões na mesma data se
      // desempatam pela criação. Com o desempate por id (UUID aleatório), a
      // semana sugerida podia sair diferente nas duas telas.
      .order('performed_at', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...((data ?? []) as WorkoutLogRow[]))
    if ((data?.length ?? 0) < pageSize) return rows
  }
}

// Uma sessão como está no servidor agora. A Execução lê na hora do conflito de
// versão: a lista de sessões da tela pode estar desatualizada justamente aí.
export async function getWorkoutLog(id: string): Promise<WorkoutLogRow | null> {
  const { data, error } = await supabase.from('workout_logs').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return (data as WorkoutLogRow | null) ?? null
}

// Na ordem em que foram feitas (0046): exercício por exercício, como estavam
// na tela. Sessão anterior à 0046 não tem essa ordem e sai como antes.
export async function listWorkoutLogSets(logId: string): Promise<WorkoutLogSetRow[]> {
  const { data, error } = await supabase
    .from('workout_log_sets')
    .select('*')
    .eq('log_id', logId)
    .order('entry_order', { ascending: true, nullsFirst: false })
    .order('set_number')
  if (error) throw error
  return data ?? []
}

export async function deleteWorkoutLog(id: string): Promise<void> {
  // cascade leva as series; a auditoria registra o DELETE do log
  const { error } = await supabase.from('workout_logs').delete().eq('id', id)
  if (error) throw error
}

// Última carga de cada exercício do avaliado, pela mesma regra do pacote do
// aluno (app.workout_last_sets, 0043): sessão mais recente em qualquer plano,
// registrada por quem for. Contrato restrito até regenerar database.types.
export type SubjectLastSet = {
  exercise_id: string
  performed_at: string
  weight_kg: number | null
  reps: number | null
  rir: number | null
  reached_failure?: boolean | null
  // séries da mesma sessão (0048)
  sets?: { set_number: number; weight_kg: number | null; reps: number | null; rir: number | null; rest_seconds?: number | null; reached_failure?: boolean | null }[] | null
}

export async function listSubjectLastSets(subjectId: string): Promise<SubjectLastSet[]> {
  const client = supabase as unknown as {
    rpc(name: 'subject_last_sets', args: { p_subject: string }):
      PromiseLike<{ data: unknown; error: unknown }>
  }
  const { data, error } = await client.rpc('subject_last_sets', { p_subject: subjectId })
  if (error) throw error
  return Array.isArray(data) ? (data as SubjectLastSet[]) : []
}

export type SetHistoryPoint = {
  exerciseId: string
  performedAt: string
  weightKg: number | null
  reps: number | null
  rir: number | null
}

// Todas as series executadas do plano com a data da sessao (via join), pra
// montar a progressao de carga / e1RM e as sugestoes por exercicio. RLS vale.
export async function listPlanSetHistory(planId: string): Promise<SetHistoryPoint[]> {
  const pages: unknown[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('workout_log_sets')
      .select('exercise_id, weight_kg, reps, rir, workout_logs!inner(plan_id, performed_at)')
      .eq('workout_logs.plan_id', planId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1)
    if (error) throw error
    pages.push(...(data ?? []))
    if ((data?.length ?? 0) < pageSize) break
  }
  const rows = pages as Array<{
    exercise_id: string
    weight_kg: number | null
    reps: number | null
    rir: number | null
    workout_logs: { performed_at: string } | { performed_at: string }[]
  }>
  return rows.map(({ exercise_id, weight_kg, reps, rir, workout_logs }) => {
    const l = Array.isArray(workout_logs) ? workout_logs[0] : workout_logs
    return {
      exerciseId: exercise_id,
      performedAt: l?.performed_at ?? '',
      weightKg: weight_kg,
      reps,
      rir,
    }
  })
}

// =====================================================================
// CARTEIRA (visao org-wide pro dashboard do treinador)
// =====================================================================

export type ActivePlanSummary = {
  planId: string
  subjectId: string
  name: string
  weeks: number
  sessionsPerWeek: number // weekly_schedule.length, ou nº de divisoes se vazio
  // As duas datas entram cruas, e nao ja resolvidas numa so: o inicio efetivo
  // depende tambem da primeira sessao registrada, que mora no resumo de logs.
  // Quem cruza os tres e effectivePlanStart, dentro de buildCarteira.
  startsOn: string | null
  createdOn: string | null
}

// Planos ativos da org com sessoes/semana (embed do count de divisoes). RLS vale.
export async function listOrgActivePlans(orgId: string): Promise<ActivePlanSummary[]> {
  // um plano ativo por avaliado: paginado, porque a API corta em 1000 linhas
  const data: unknown[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const page = await supabase
      .from('workout_plans')
      .select('id, subject_id, name, weeks, weekly_schedule, starts_on, created_at, workout_days(count)')
      .eq('org_id', orgId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1)
    if (page.error) throw page.error
    data.push(...(page.data ?? []))
    if ((page.data?.length ?? 0) < pageSize) break
  }
  const rows = data as unknown as Array<{
    id: string
    subject_id: string
    name: string
    weeks: number
    weekly_schedule: string[] | null
    starts_on: string | null
    created_at: string
    workout_days: { count: number }[]
  }>
  return rows.map((p) => {
    const dayCount = p.workout_days?.[0]?.count ?? 0
    const ws = p.weekly_schedule ?? []
    return {
      planId: p.id,
      subjectId: p.subject_id,
      name: p.name,
      weeks: p.weeks,
      sessionsPerWeek: ws.length > 0 ? ws.length : dayCount,
      startsOn: p.starts_on ?? null,
      createdOn: p.created_at ?? null,
    }
  })
}

export type RecentOrgLog = {
  id: string
  subjectId: string
  subjectName: string
  planId: string
  dayLabel: string | null
  performedAt: string
  feel: number | null
  // 'student' quando veio do link do aluno; o resto é registro do profissional
  source: string
}

// Últimas sessões concluídas da org, de qualquer aluno: o "o que aconteceu"
// do Início. Poucas linhas, então sem paginação. RLS vale.
export async function listOrgRecentLogs(orgId: string, limit = 6): Promise<RecentOrgLog[]> {
  const { data, error } = await supabase
    .from('workout_logs')
    .select('id, subject_id, plan_id, day_label, performed_at, feel, source, subjects(full_name)')
    .eq('org_id', orgId)
    .eq('in_progress', false)
    .order('performed_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  const rows = (data ?? []) as unknown as Array<{
    id: string
    subject_id: string
    plan_id: string
    day_label: string | null
    performed_at: string
    feel: number | null
    source: string
    subjects: { full_name: string } | null
  }>
  return rows.map((r) => ({
    id: r.id,
    subjectId: r.subject_id,
    subjectName: r.subjects?.full_name ?? '',
    planId: r.plan_id,
    dayLabel: r.day_label,
    performedAt: r.performed_at,
    feel: r.feel,
    source: r.source,
  }))
}

export type LogSummary = {
  // sessões concluídas (a partir da 0039; antes, todas)
  count: number
  lastDate: string | null
  firstDate: string | null
  // datas das últimas sessões concluídas (0039), para descontar da adesão as
  // da semana ainda aberta. Ausente antes da 0039.
  recentDates?: string[] | null
}

// Resumo de execucao por plano da org (qtde de sessoes + primeira e ultima
// data). A view workout_log_summary (0016) agrega no banco em vez de baixar
// todos os logs; security_invoker mantem a RLS valendo.
export async function listOrgWorkoutLogSummary(orgId: string): Promise<Record<string, LogSummary>> {
  // `select('*')` e o cast: first_date chega com a 0037, e o database.types so
  // conhece a coluna depois que o banco e atualizado e os tipos regenerados.
  // Ate la o campo vem ausente e o inicio efetivo cai no fallback de sempre.
  // uma linha por plano: paginada, porque a API corta em 1000 linhas sem erro
  const data: unknown[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    const page = await supabase
      .from('workout_log_summary')
      .select('*')
      .eq('org_id', orgId)
      .order('plan_id', { ascending: true })
      .range(from, from + pageSize - 1)
    if (page.error) throw page.error
    data.push(...(page.data ?? []))
    if ((page.data?.length ?? 0) < pageSize) break
  }
  const rows = data as unknown as Array<{
    plan_id: string | null
    log_count: number | null
    last_date: string | null
    first_date?: string | null
    recent_dates?: string[] | null
  }>
  const map: Record<string, LogSummary> = {}
  for (const r of rows) {
    if (!r.plan_id) continue
    map[r.plan_id] = {
      count: r.log_count ?? 0,
      lastDate: r.last_date,
      firstDate: r.first_date ?? null,
      recentDates: Array.isArray(r.recent_dates) ? r.recent_dates : null,
    }
  }
  return map
}

// Muda so o status (rascunho/ativo/arquivado) sem reescrever a estrutura. org_id/
// subject_id sao congelados por trigger; status e livre.
export async function setWorkoutPlanStatus(id: string, status: string): Promise<WorkoutPlanRow> {
  const { data, error } = await supabase
    .from('workout_plans')
    .update({ status })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data
}

// Mais semanas no mesociclo, direto da Execução: às vezes o aluno precisa de
// uma ou duas além das planejadas. Só aumenta (`lt`): dois cliques, ou duas
// abas, não encolhem o plano. As semanas novas usam a prescrição base, sem
// override, e se ajustam no editor. Devolve null quando o plano já tinha
// essas semanas.
export async function extendWorkoutPlanWeeks(id: string, weeks: number): Promise<WorkoutPlanRow | null> {
  const { data, error } = await supabase
    .from('workout_plans')
    .update({ weeks })
    .eq('id', id)
    .lt('weeks', weeks)
    .select('*')
    .maybeSingle()
  if (error) throw error
  return data
}
