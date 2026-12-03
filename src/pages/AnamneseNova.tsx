import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTrail } from '../components/PageTrail'
import { useSubjectTrail } from '../lib/subjectTrail'
import { useOrganization } from '../features/organization/context'
import { subjectTermLabels } from '../lib/subjectTerm'
import { useSubject } from '../features/subjects/hooks'
import { useActiveConsent } from '../features/consent/hooks'
import { useAnamnese, useCreateAnamnese, useUpdateAnamnese } from '../features/anamnesis/hooks'
import { computeGate, medicamentosRespondidos } from '../features/anamnesis/gate'
import { declaracaoFromAnswers } from '../features/anamnesis/clearance'
import { AnamneseCamadaA, AnamneseCamadaB, GateBox } from '../features/anamnesis/AnamneseForm'
import { PendenciasBar } from '../features/anamnesis/PendenciasBar'
import { parseAnswers } from '../features/anamnesis/parse'
import { emptyAnamnesis, type AnamnesisAnswers } from '../features/anamnesis/spec'
import type { AnamneseRow } from '../features/anamnesis/api'
import type { SubjectRow } from '../features/subjects/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { normalizeDbError } from '../lib/errors'
import { clearDraft, useFormDraft } from '../lib/draft'
import { useBaseVersion } from '../lib/baseVersion'
import { useUnsavedChanges } from '../lib/unsavedChanges'
import { UnsavedBadge, UnsavedChangesPrompt } from '../components/UnsavedChanges'
import { VersionConflictBanner } from '../components/VersionConflict'
import { PageSkeleton } from '@/components/Skeleton'

function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function AnamneseNova() {
  const { id, anamneseId } = useParams()
  const isEdit = !!anamneseId
  const subjectQuery = useSubject(id)
  const consentQuery = useActiveConsent(id)
  const anamneseQuery = useAnamnese(anamneseId)

  if (subjectQuery.isPending || consentQuery.isPending || (isEdit && anamneseQuery.isPending)) {
    return <PageSkeleton label="Carregando" />
  }
  if (subjectQuery.isError || !subjectQuery.data) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">Não foi possível carregar o cadastro.</p>
        <Button asChild variant="outline">
          <Link to="/avaliados">Voltar</Link>
        </Button>
      </div>
    )
  }
  if (!consentQuery.data) {
    return (
      <div className="max-w-xl space-y-3">
        <h1 className="text-xl font-semibold">
          {isEdit ? 'Editar anamnese e triagem' : 'Nova anamnese'}
        </h1>
        <p className="text-sm text-muted-foreground">
          É preciso ter consentimento vigente para registrar ou editar dados de saúde.
        </p>
        <Button asChild variant="outline">
          <Link to={`/avaliados/${subjectQuery.data.id}`}>Ir para o cadastro e registrar</Link>
        </Button>
      </div>
    )
  }
  // subject_id conferido de propósito: a URL traz avaliado e anamnese soltos e,
  // dentro da mesma organizacao, a RLS deixaria editar a anamnese de outro
  // aluno por link montado errado.
  if (isEdit && (!anamneseQuery.data || anamneseQuery.data.subject_id !== subjectQuery.data.id)) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">Não foi possível carregar a anamnese.</p>
        <Button asChild variant="outline">
          <Link to={`/avaliados/${subjectQuery.data.id}`}>Voltar</Link>
        </Button>
      </div>
    )
  }

  // key força remontar o formulário ao trocar de anamnese/rota (o estado
  // inicial vem de useState e não acompanharia a mudança de props)
  return (
    <Form
      key={`${subjectQuery.data.id}:${anamneseQuery.data?.id ?? 'nova'}`}
      subject={subjectQuery.data}
      existing={isEdit ? (anamneseQuery.data ?? undefined) : undefined}
    />
  )
}

function Form({ subject, existing }: { subject: SubjectRow; existing?: AnamneseRow }) {
  const { organization } = useOrganization()
  const labels = subjectTermLabels(organization?.subject_term)
  const navigate = useNavigate()
  const isEdit = !!existing
  const createMut = useCreateAnamnese(subject.id)
  const subjectTrail = useSubjectTrail(subject.id)
  // Identidade da anamnese nova, uma por abertura do formulário: a nova
  // tentativa depois de uma resposta perdida devolve a mesma anamnese.
  const [newId] = useState(() => crypto.randomUUID())
  const updateMut = useUpdateAnamnese(subject.id, existing?.id)
  // Versão que ESTA tela carregou, congelada — ver src/lib/baseVersion.ts. Vale
  // para o predicado de concorrência do update e para a chave do rascunho.
  const versao = useBaseVersion(existing?.updated_at)
  const mut = isEdit ? updateMut : createMut
  const isFemale = subject.sex === 'F'

  const [assessedAt, setAssessedAt] = useState(() => existing?.assessed_at ?? todayLocal())
  // payload pode ser de spec anterior: parseAnswers completa/converte campos
  const [a, setA] = useState<AnamnesisAnswers>(() =>
    existing ? parseAnswers(existing.payload) : emptyAnamnesis()
  )
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Rascunho local: anamnese é formulário longo; refresh não pode perder. Vale
  // também na edição — a chave carrega a versão que esta tela carregou, então
  // um rascunho feito contra outra versão do registro nem é encontrado (era o
  // risco que mantinha a edição sem rascunho).
  const draftKey = existing
    ? `anamnese:${subject.id}:${existing.id}:${versao.base}`
    : `anamnese:${subject.id}`
  const valorAtual = useMemo(() => ({ assessedAt, a }), [assessedAt, a])
  const draft = useFormDraft<{ assessedAt: string; a: AnamnesisAnswers }>(
    draftKey,
    valorAtual,
    (d) => {
      setAssessedAt(d.assessedAt)
      setA({ ...emptyAnamnesis(), ...d.a })
    }
  )

  // alterações pendentes, comparadas com o estado em que a tela abriu
  const baseline = useRef(JSON.stringify(valorAtual))
  const dirty = useMemo(() => JSON.stringify(valorAtual) !== baseline.current, [valorAtual])
  const guard = useUnsavedChanges(dirty)

  function set(patch: Partial<AnamnesisAnswers>) {
    setA((prev) => ({ ...prev, ...patch }))
  }

  const gate = computeGate(a)
  const gateComplete = gate.status !== 'incompleto'
  const medicamentosOk = medicamentosRespondidos(a)
  const canSave =
    gateComplete && medicamentosOk && a.declaracao_veracidade && a.consentimento_lgpd && !!organization

  async function handleSave() {
    setSubmitError(null)
    if (!organization) return
    if (!gateComplete) {
      return setSubmitError('Responda todos os itens da triagem, incluindo as confirmações da seção A2.')
    }
    if (!medicamentosOk) {
      return setSubmitError(
        `Responda os medicamentos em uso: liste os medicamentos ou marque que o ${labels.singular} não usa nenhum.`
      )
    }
    if (!a.declaracao_veracidade || !a.consentimento_lgpd) {
      return setSubmitError('Confirme a declaração de veracidade e o consentimento.')
    }
    try {
      const row = existing
        ? await updateMut.mutateAsync({
            assessedAt,
            answers: a,
            expectedUpdatedAt: versao.base,
          })
        : await createMut.mutateAsync({
            orgId: organization.id,
            subjectId: subject.id,
            assessedAt,
            answers: a,
            id: newId,
          })
      versao.adopt(row.updated_at)
      if (draftKey) clearDraft(draftKey)
      guard.allowNext()
      navigate(`/avaliados/${subject.id}/anamnese/${row.id}`)
    } catch (e) {
      setSubmitError(normalizeDbError(e))
    }
  }

  const backTo = existing
    ? `/avaliados/${subject.id}/anamnese/${existing.id}`
    : `/avaliados/${subject.id}`

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <PageTrail
          steps={existing
            ? [...subjectTrail, { label: `Anamnese de ${existing.assessed_at.split('-').reverse().join('/')}`, to: backTo }]
            : subjectTrail}
          current={isEdit ? 'Editar anamnese' : 'Nova anamnese'}
        />
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {isEdit ? 'Editar anamnese e triagem' : 'Anamnese e triagem'}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Triagem de prontidão baseada no PAR-Q+ e nas diretrizes de pré-participação do ACSM
          (redação própria). É triagem de segurança e não substitui avaliação médica.
        </p>
        {isEdit ? (
          <p className="mt-2 text-sm text-muted-foreground">
            As alterações corrigem esta anamnese e recalculam a triagem. Para registrar uma
            reavaliação sem apagar o histórico, use “Nova anamnese” no perfil do {labels.singular}.
          </p>
        ) : null}
      </div>

      {versao.conflict ? <VersionConflictBanner what="Esta anamnese" /> : null}

      {draft.restored ? (
        <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/50 px-3 py-2 text-sm">
          <span>Rascunho não salvo recuperado. Continue de onde parou.</span>
          <button
            type="button"
            onClick={draft.dismiss}
            className="text-muted-foreground hover:text-foreground"
            aria-label="Fechar aviso de rascunho"
          >
            ✕
          </button>
        </div>
      ) : null}

      {/* Travado enquanto salva: a resposta leva para o detalhe, e o que fosse
          digitado depois do clique ficava fora do envio e sumia sem aviso. */}
      <fieldset disabled={mut.isPending} className="min-w-0 space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="anamnesis-date">Data da anamnese</Label>
          <Input id="anamnesis-date" type="date" value={assessedAt} onChange={(e) => setAssessedAt(e.target.value)} />
        </div>
      </div>

      <AnamneseCamadaA a={a} set={set} />

      {/* O resultado da triagem não fica aberto enquanto se responde. Esta
          tela é usada com o aluno ao lado (e às vezes é ele quem digita): ver
          "encaminhamento recomendado" surgir ao marcar um "Sim" ensina qual
          resposta produz qual desfecho, e a próxima resposta deixa de ser
          honesta. É o mesmo motivo pelo qual a página pública nunca mostrou o
          gate. Incompleta, aparece só a pendência de preenchimento — que é
          estado do formulário, não resultado clínico. */}
      {gate.status === 'incompleto' ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          Triagem incompleta: responda todos os itens das seções A1 e A2 para salvar.
        </p>
      ) : (
        <details className="rounded-md border bg-card p-3">
          <summary className="cursor-pointer text-sm font-medium">
            Ver resultado da triagem
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              só para você, não mostre ao aluno enquanto ele responde
            </span>
          </summary>
          <div className="mt-3">
            <GateBox gate={gate} declaracao={declaracaoFromAnswers(a)} />
          </div>
        </details>
      )}

      <AnamneseCamadaB a={a} set={set} isFemale={isFemale} />

      <div className="space-y-2 rounded-md border p-4">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={a.declaracao_veracidade} onChange={(e) => set({ declaracao_veracidade: e.target.checked })} />
          Declaro que as informações fornecidas são verdadeiras.
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={a.consentimento_lgpd} onChange={(e) => set({ consentimento_lgpd: e.target.checked })} />
          Confirmo o consentimento para o tratamento dos dados de saúde (LGPD).
        </label>
      </div>
      </fieldset>

      {submitError ? <p role="alert" className="text-sm text-destructive">{submitError}</p> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleSave} disabled={!canSave || mut.isPending}>
          {mut.isPending ? 'Salvando...' : isEdit ? 'Salvar alterações' : 'Salvar anamnese'}
        </Button>
        <Button variant="outline" asChild>
          <Link to={backTo}>Cancelar</Link>
        </Button>
        {dirty ? <UnsavedBadge /> : null}
      </div>

      <UnsavedChangesPrompt guard={guard} what="nesta anamnese" />

      <PendenciasBar answers={a} />
    </div>
  )
}
