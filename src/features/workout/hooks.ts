import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  listWorkoutTemplates,
  createWorkoutTemplate,
  deleteWorkoutTemplate,
} from './templatesApi'
import {
  createCustomExercise,
  createWorkoutLog,
  extendWorkoutPlanWeeks,
  createWorkoutPlan,
  clearExerciseVideo,
  deleteCustomExercise,
  deleteWorkoutLog,
  deleteWorkoutPlan,
  getWorkoutPlan,
  listExercises,
  listOrgActivePlans,
  listOrgWorkoutLogSummary,
  listOrgRecentLogs,
  listPlanSetHistory,
  listSubjectLastSets,
  listWorkoutLogSets,
  listWorkoutLogs,
  listWorkoutPlans,
  saveTrainerSession,
  setExerciseVideo,
  setWorkoutPlanStatus,
  updateCustomExercise,
  updateWorkoutPlan,
  updateWorkoutLog,
  type CreateExerciseInput,
  type CreateWorkoutLogInput,
  type SaveTrainerSessionInput,
  type SaveWorkoutPlanInput,
  type UpdateExerciseInput,
  type UpdateWorkoutLogInput,
} from './api'
import { getWorkoutLink, issueWorkoutLink, revokeWorkoutLink } from './link'

export function useExercises(orgId: string | undefined) {
  return useQuery({
    queryKey: ['exercises', orgId],
    queryFn: () => listExercises(orgId as string),
    enabled: !!orgId,
    // catalogo muda pouco; mantem em cache por mais tempo
    staleTime: 5 * 60 * 1000,
  })
}

export function useCreateCustomExercise(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateExerciseInput) => createCustomExercise(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises', orgId] })
    },
  })
}

export function useUpdateCustomExercise(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateExerciseInput }) =>
      updateCustomExercise(id, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises', orgId] })
    },
  })
}

export function useDeleteCustomExercise(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteCustomExercise(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises', orgId] })
    },
  })
}

// Escolher ou tirar o vídeo de um exercício: a lista de exercícios traz o
// vídeo junto (listExercises), então é ela que se atualiza.
export function useSetExerciseVideo(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ exerciseId, videoUrl }: { exerciseId: string; videoUrl: string | null }) =>
      videoUrl
        ? setExerciseVideo(orgId as string, exerciseId, videoUrl)
        : clearExerciseVideo(orgId as string, exerciseId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['exercises', orgId] })
    },
  })
}

export function useWorkoutPlans(subjectId: string | undefined) {
  return useQuery({
    queryKey: ['workout-plans', subjectId],
    queryFn: () => listWorkoutPlans(subjectId as string),
    enabled: !!subjectId,
  })
}

export function useWorkoutPlan(id: string | undefined) {
  return useQuery({
    queryKey: ['workout-plan', id],
    queryFn: () => getWorkoutPlan(id as string),
    enabled: !!id,
  })
}

export function useCreateWorkoutPlan(subjectId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveWorkoutPlanInput) => createWorkoutPlan(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans', subjectId] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

// expectedUpdatedAt: versao do plano que a tela carregou. O banco recusa o
// save se ela tiver mudado em outro dispositivo (migration 0023).
export function useUpdateWorkoutPlan(
  subjectId: string | undefined,
  planId: string | undefined,
  expectedUpdatedAt?: string | null
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveWorkoutPlanInput) =>
      updateWorkoutPlan(planId as string, input, expectedUpdatedAt),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans', subjectId] })
      qc.invalidateQueries({ queryKey: ['workout-plan', planId] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

export function useDeleteWorkoutPlan(subjectId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteWorkoutPlan(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans', subjectId] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

// Duplica um plano (mesmo ou outro avaliado). Invalida a lista do avaliado de
// destino, lido da linha criada (subject_id pode diferir do plano de origem).
export function useDuplicateWorkoutPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveWorkoutPlanInput) => createWorkoutPlan(input),
    onSuccess: (plan) => {
      qc.invalidateQueries({ queryKey: ['workout-plans', plan.subject_id] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

export function useOrgActivePlans(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ['org-active-plans', orgId],
    queryFn: () => listOrgActivePlans(orgId as string),
    enabled: !!orgId,
  })
}

export function useOrgWorkoutLogSummary(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ['org-log-summary', orgId],
    queryFn: () => listOrgWorkoutLogSummary(orgId as string),
    enabled: !!orgId,
  })
}

// Chave debaixo de 'org-log-summary': quem salva ou apaga sessão já invalida
// esse prefixo, e a lista de últimos treinos atualiza junto.
export function useOrgRecentLogs(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ['org-log-summary', orgId, 'recentes'],
    queryFn: () => listOrgRecentLogs(orgId as string),
    enabled: !!orgId,
  })
}

// Séries de UMA sessão, carregadas quando o educador abre a linha. Sob demanda
// porque a lista inteira de séries do plano só é necessária na progressão, que
// já tem a sua própria consulta.
export function useWorkoutLogSets(logId: string | undefined) {
  return useQuery({
    queryKey: ['workout-log-sets', logId],
    queryFn: () => listWorkoutLogSets(logId as string),
    enabled: !!logId,
  })
}

export function useWorkoutLogs(planId: string | undefined) {
  return useQuery({
    queryKey: ['workout-logs', planId],
    queryFn: () => listWorkoutLogs(planId as string),
    enabled: !!planId,
  })
}

export function usePlanSetHistory(planId: string | undefined) {
  return useQuery({
    queryKey: ['workout-set-history', planId],
    queryFn: () => listPlanSetHistory(planId as string),
    enabled: !!planId,
  })
}

export function useSubjectLastSets(subjectId: string | undefined) {
  return useQuery({
    queryKey: ['subject-last-sets', subjectId],
    queryFn: () => listSubjectLastSets(subjectId as string),
    enabled: !!subjectId,
  })
}

export function useCreateWorkoutLog(planId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateWorkoutLogInput) => createWorkoutLog(input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-logs', planId] })
      qc.invalidateQueries({ queryKey: ['workout-set-history', planId] })
      qc.invalidateQueries({ queryKey: ['subject-last-sets'] })
      qc.invalidateQueries({ queryKey: ['org-log-summary'] })
    },
  })
}

export function useSaveTrainerSession(planId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: SaveTrainerSessionInput) => saveTrainerSession(input),
    onSuccess: async (log) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['workout-logs', planId] }),
        qc.invalidateQueries({ queryKey: ['workout-log-sets', log.id] }),
        qc.invalidateQueries({ queryKey: ['workout-set-history', planId] }),
        qc.invalidateQueries({ queryKey: ['subject-last-sets'] }),
        qc.invalidateQueries({ queryKey: ['org-log-summary'] }),
      ])
    },
  })
}

export function useUpdateWorkoutLog(planId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateWorkoutLogInput) => updateWorkoutLog(input),
    onSuccess: async (_log, input) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['workout-logs', planId] }),
        qc.invalidateQueries({ queryKey: ['workout-log-sets', input.id] }),
        qc.invalidateQueries({ queryKey: ['workout-set-history', planId] }),
        qc.invalidateQueries({ queryKey: ['subject-last-sets'] }),
        qc.invalidateQueries({ queryKey: ['org-log-summary'] }),
      ])
    },
  })
}

export function useDeleteWorkoutLog(planId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteWorkoutLog(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-logs', planId] })
      qc.invalidateQueries({ queryKey: ['workout-set-history', planId] })
      qc.invalidateQueries({ queryKey: ['subject-last-sets'] })
      qc.invalidateQueries({ queryKey: ['org-log-summary'] })
    },
  })
}

export function useSetWorkoutPlanStatus(
  subjectId: string | undefined,
  planId: string | undefined
) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (status: string) => setWorkoutPlanStatus(planId as string, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plans', subjectId] })
      qc.invalidateQueries({ queryKey: ['workout-plan', planId] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

export function useExtendWorkoutPlanWeeks(planId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (weeks: number) => extendWorkoutPlanWeeks(planId as string, weeks),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-plan', planId] })
      qc.invalidateQueries({ queryKey: ['workout-plans'] })
      qc.invalidateQueries({ queryKey: ['org-active-plans'] })
    },
  })
}

// ---------------------------------------------------------------- modelos de treino

export function useWorkoutTemplates(orgId: string | undefined) {
  return useQuery({
    queryKey: ['workout-templates', orgId],
    queryFn: () => listWorkoutTemplates(orgId as string),
    enabled: !!orgId,
  })
}

export function useCreateWorkoutTemplate(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: createWorkoutTemplate,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-templates', orgId] })
    },
  })
}

export function useDeleteWorkoutTemplate(orgId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteWorkoutTemplate(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-templates', orgId] })
    },
  })
}

// ---------------------------------------------------------------- link do aluno

export function useWorkoutLink(subjectId: string | undefined) {
  return useQuery({
    queryKey: ['workout-link', subjectId],
    queryFn: () => getWorkoutLink(subjectId as string),
    enabled: !!subjectId,
  })
}

export function useIssueWorkoutLink(subjectId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => issueWorkoutLink(subjectId as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-link', subjectId] })
    },
  })
}

export function useRevokeWorkoutLink(subjectId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (linkId: string) => revokeWorkoutLink(linkId, subjectId as string),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workout-link', subjectId] })
    },
  })
}
