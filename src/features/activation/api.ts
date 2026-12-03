import { useQuery } from '@tanstack/react-query'
import { supabase } from '../../lib/supabase'

// Quanto a organização já usou o app (0063). Contagens sem dado pessoal; quem
// decide o que mostrar com elas são os Primeiros passos e o aviso de fim do
// teste.
export type OrgActivation = {
  subjects: number
  assessments: number
  plans: number
  links: number
  logs: number
  student_logs: number
}

export async function getOrgActivation(orgId: string): Promise<OrgActivation | null> {
  const { data, error } = await supabase.rpc('get_org_activation' as never, { p_org: orgId } as never)
  // Banco anterior à 0063 (sem a RPC) ou falha: sem dado, as telas só deixam
  // de mostrar o que dependia dele.
  if (error || !data) return null
  const d = data as Record<string, unknown>
  const n = (k: string) => Number(d[k] ?? 0) || 0
  return {
    subjects: n('subjects'),
    assessments: n('assessments'),
    plans: n('plans'),
    links: n('links'),
    logs: n('logs'),
    student_logs: n('student_logs'),
  }
}

// Chave debaixo de 'org-log-summary': salvar sessão já invalida esse prefixo.
export function useOrgActivation(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ['org-log-summary', orgId, 'ativacao'],
    queryFn: () => getOrgActivation(orgId as string),
    enabled: !!orgId,
    staleTime: 1000 * 30,
  })
}

export type ActivationStep = {
  id: 'aluno' | 'avaliacao' | 'treino' | 'link' | 'registro'
  label: string
  hint: string
  done: boolean
}

// Os passos até o momento em que o app mostra a que veio: o aluno registra o
// treino no celular e o profissional vê. Ordem fixa; cada passo conta pelo
// dado real, não por clique, então quem já usa o app vê tudo feito.
export function activationSteps(a: OrgActivation, labels: { singular: string }): ActivationStep[] {
  return [
    {
      id: 'aluno',
      label: `Cadastrar o primeiro ${labels.singular}`,
      hint: 'Nome, nascimento e contato. O resto pode vir depois.',
      done: a.subjects > 0,
    },
    {
      id: 'avaliacao',
      label: 'Fazer uma avaliação física',
      hint: 'Dobras ou bioimpedância. Vira a linha de base da evolução.',
      done: a.assessments > 0,
    },
    {
      id: 'treino',
      label: 'Montar um treino',
      hint: 'Do zero ou a partir de um modelo. Cada exercício já vem com vídeo.',
      done: a.plans > 0,
    },
    {
      id: 'link',
      label: 'Enviar o link do treino',
      hint: `O ${labels.singular} abre no celular, sem login e sem instalar nada.`,
      done: a.links > 0,
    },
    {
      id: 'registro',
      label: `Ver o ${labels.singular} registrar o treino`,
      hint: 'As séries e cargas marcadas no celular aparecem aqui no Início, em Últimos treinos.',
      done: a.student_logs > 0,
    },
  ]
}
