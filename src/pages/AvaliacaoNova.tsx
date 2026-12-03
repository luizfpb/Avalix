import { cloneElement, useId, useMemo, useRef, useState, type ReactElement } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PageTrail } from '../components/PageTrail'
import { useSubjectTrail } from '../lib/subjectTrail'
import { Plus, Trash2 } from 'lucide-react'
import { useOrganization } from '../features/organization/context'
import { useSubject } from '../features/subjects/hooks'
import { useActiveConsent } from '../features/consent/hooks'
import {
  useCreateAssessment,
  useUpdateAssessment,
  useAssessment,
} from '../features/assessment/hooks'
import type { SubjectRow } from '../features/subjects/api'
import {
  circumferenceSitesFor,
  listProtocols,
  type CircumferenceSite,
  type ProtocolInput,
  type Sex,
  type SkinfoldSite,
} from '../features/assessment/protocols'
import {
  SKINFOLD_LABELS,
  CIRCUMFERENCE_CATALOG,
  circumferenceLabel,
  meanReading,
} from '../features/assessment/sites'
import { buildAssessmentResult, type AssessmentResultSnapshot } from '../features/assessment/result'
import { ProtocolDomainError } from '../features/assessment/protocols'
import type {
  AssessmentRow,
  CircumferenceReadingRow,
  NewCircumferenceReading,
  NewSkinfoldReading,
  SkinfoldReadingRow,
} from '../features/assessment/api'
import { ageFromBirthDate } from '../lib/age'
import { clearDraft, useFormDraft } from '../lib/draft'
import { useBaseVersion } from '../lib/baseVersion'
import { useUnsavedChanges } from '../lib/unsavedChanges'
import { UnsavedBadge, UnsavedChangesPrompt } from '../components/UnsavedChanges'
import { VersionConflictBanner } from '../components/VersionConflict'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DecimalInput } from '@/components/DecimalInput'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'

import { controlClass } from '@/lib/ui'
import { normalizeDbError } from '../lib/errors'
import { PageSkeleton } from '@/components/Skeleton'

function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`
}

function asSex(s: string): Sex {
  return s === 'F' ? 'F' : 'M'
}

type ExistingAssessment = {
  assessment: AssessmentRow
  skinfolds: SkinfoldReadingRow[]
  circumferences: CircumferenceReadingRow[]
}

const CATALOG_KEYS = new Set(CIRCUMFERENCE_CATALOG.flatMap((g) => g.items.map((i) => i.key)))

export default function AvaliacaoNova() {
  const { id, assessmentId } = useParams()
  const isEdit = !!assessmentId
  const subjectQuery = useSubject(id)
  const consentQuery = useActiveConsent(id)
  const assessmentQuery = useAssessment(assessmentId)

  if (subjectQuery.isPending || consentQuery.isPending || (isEdit && assessmentQuery.isPending)) {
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
        <h1 className="text-xl font-semibold">{isEdit ? 'Editar avaliação' : 'Nova avaliação'}</h1>
        <p className="text-sm text-muted-foreground">
          É preciso ter consentimento vigente para registrar ou editar avaliações.
        </p>
        <Button asChild variant="outline">
          <Link to={`/avaliados/${subjectQuery.data.id}`}>Ir para o cadastro e registrar</Link>
        </Button>
      </div>
    )
  }
  if (isEdit && (!assessmentQuery.data?.assessment || assessmentQuery.data.assessment.subject_id !== subjectQuery.data.id)) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-destructive">Não foi possível carregar a avaliação.</p>
        <Button asChild variant="outline">
          <Link to={`/avaliados/${subjectQuery.data.id}`}>Voltar</Link>
        </Button>
      </div>
    )
  }

  const existing: ExistingAssessment | undefined =
    isEdit && assessmentQuery.data?.assessment
      ? {
          assessment: assessmentQuery.data.assessment,
          skinfolds: assessmentQuery.data.skinfolds,
          circumferences: assessmentQuery.data.circumferences,
        }
      : undefined

  // key força remontar o formulário ao trocar de avaliação/rota (o estado
  // inicial vem de useState e não acompanharia a mudança de props)
  return (
    <Form
      key={`${subjectQuery.data.id}:${existing?.assessment.id ?? 'nova'}`}
      subject={subjectQuery.data}
      existing={existing}
    />
  )
}

function Field({
  label,
  children,
}: {
  label: string
  children: ReactElement<{ id?: string }>
}) {
  const generatedId = useId()
  const id = children.props.id ?? generatedId
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {cloneElement(children, { id })}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="block text-base font-semibold">{value}</span>
    </div>
  )
}

type CustomCirc = { site: string; value: string }

// Onde medir, quando o protocolo depende disso. No US Navy o sítio do tronco
// muda com o sexo, e "cintura" na avaliação brasileira é o ponto mais
// estreito: sem a indicação, o homem era medido no lugar errado.
function protocolMeasureHint(protocolId: string | undefined, sex: Sex): string | null {
  if (protocolId !== 'usNavy') return null
  return sex === 'M'
    ? 'US Navy, homens: abdômen na altura do umbigo, com o abdômen relaxado.'
    : 'US Navy, mulheres: cintura no ponto mais estreito do tronco e quadril na maior circunferência dos glúteos.'
}

// Avaliação US Navy masculina gravada até a 1.1.0 do motor, quando o cálculo
// usava a cintura no lugar do abdômen.
function navyMasculinoComCintura(results: unknown): boolean {
  const medidas = (results as { inputs?: { circumferencesCm?: Record<string, number> } } | null)
    ?.inputs?.circumferencesCm
  return !!medidas && medidas.waist != null && medidas.abdomen == null
}

function CircumferencesCard({
  values,
  onChange,
  neededCircs,
  measureHint,
  custom,
  setCustom,
}: {
  values: Record<string, string>
  onChange: (key: string, v: string) => void
  neededCircs: CircumferenceSite[]
  measureHint: string | null
  custom: CustomCirc[]
  setCustom: (updater: (prev: CustomCirc[]) => CustomCirc[]) => void
}) {
  const needed = new Set<string>(neededCircs)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Circunferências (cm)</CardTitle>
        <CardDescription>
          Opcionais. Registre quantas quiser para acompanhar a evolução.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {CIRCUMFERENCE_CATALOG.map((group) => (
          <div key={group.group} className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{group.group}</p>
            {/* Duas colunas em qualquer largura, e não três no desktop: o
                catálogo lista os pontos bilaterais em pares (D, E) seguidos, e
                com duas colunas cada linha é um par — "Coxa proximal (D)" ao
                lado de "Coxa proximal (E)". Com três colunas o par quebrava
                entre linhas e a grade virava uma lista de rótulos parecidos.
                Nos grupos sem lado (Tronco) o efeito é só uma coluna a menos. */}
            <div className="grid grid-cols-2 gap-3">
              {group.items.map((item) => (
                <Field key={item.key} label={needed.has(item.key) ? `${item.label} *` : item.label}>
                  <DecimalInput
                    value={values[item.key] ?? ''}
                    onValueChange={(value) => onChange(item.key, value)}
                  />
                </Field>
              ))}
            </div>
          </div>
        ))}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-muted-foreground">Outras (personalizadas)</p>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setCustom((p) => [...p, { site: '', value: '' }])}
            >
              <Plus /> Adicionar
            </Button>
          </div>
          {custom.map((c, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Nome da circunferência personalizada ${i + 1}`}
                placeholder="Nome (ex.: Tornozelo D)"
                value={c.site}
                onChange={(e) =>
                  setCustom((p) => p.map((x, idx) => (idx === i ? { ...x, site: e.target.value } : x)))
                }
              />
              <DecimalInput
                aria-label={`Medida da circunferência personalizada ${i + 1} em centímetros`}
                className="w-24"
                placeholder="cm"
                value={c.value}
                onValueChange={(value) =>
                  setCustom((p) => p.map((x, idx) => (idx === i ? { ...x, value } : x)))
                }
              />
              <button
                type="button"
                onClick={() => setCustom((p) => p.filter((_, idx) => idx !== i))}
                className="text-destructive"
                title="Remover"
                aria-label={`Remover circunferência ${c.site || 'personalizada'}`}
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>

        {neededCircs.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            * necessário para o protocolo selecionado.
            {measureHint ? ` ${measureHint}` : ''}
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

function Form({ subject, existing }: { subject: SubjectRow; existing?: ExistingAssessment }) {
  const { organization } = useOrganization()
  const navigate = useNavigate()
  const isEdit = !!existing
  const ea = existing?.assessment
  const trail = useSubjectTrail(subject.id)
  const createMut = useCreateAssessment(subject.id)
  // Identidade da avaliação nova, uma por abertura do formulário (0053): a
  // nova tentativa depois de uma resposta perdida devolve a mesma avaliação.
  const [newId] = useState(() => crypto.randomUUID())
  // A versao que ESTA tela carregou, CONGELADA (useBaseVersion). Se o educador
  // editar a mesma avaliacao pelo celular e depois salvar numa aba antiga do PC,
  // o banco recusa em vez de sobrescrever em silencio (migration 0023).
  //
  // Congelada, e nao lida do resultado da query: a revalidacao por foco/reconexao
  // do React Query trocava o carimbo sem trocar os valores do formulario, e a
  // aba antiga passava a mandar a versao nova com os dados velhos — desarmando
  // exatamente o guard que existe para esse caso.
  const versao = useBaseVersion(ea?.updated_at)
  const updateMut = useUpdateAssessment(subject.id, ea?.id, versao.base)
  const mut = isEdit ? updateMut : createMut
  const sex = asSex(subject.sex)
  const protocols = listProtocols(sex)

  const [assessedAt, setAssessedAt] = useState(() => ea?.assessed_at ?? todayLocal())
  const [protocolId, setProtocolId] = useState(() => ea?.protocol_id ?? protocols[0]?.id ?? '')
  const [weight, setWeight] = useState(() => (ea ? String(ea.weight_kg) : ''))
  const [height, setHeight] = useState(() =>
    ea ? String(ea.height_cm) : subject.height_cm != null ? String(subject.height_cm) : ''
  )
  // Medicamentos em uso saíram DESTE formulário e passaram a ser resposta
  // obrigatória da anamnese. O valor gravado antes disso continua sendo
  // reenviado na edição de propósito: `save_assessment` trata argumento
  // omitido como "limpar o campo", então não repassar apagaria o que foi
  // registrado quando o campo ainda existia aqui. Ele segue visível no detalhe
  // e no laudo — só não é mais editável nesta tela.
  const legacyMedications = ea?.medications ?? null
  const [notes, setNotes] = useState(() => ea?.notes ?? '')
  const [skinfolds, setSkinfolds] = useState<Record<string, [string, string, string]>>(() => {
    const m: Record<string, [string, string, string]> = {}
    for (const s of existing?.skinfolds ?? []) {
      m[s.site] = [
        s.reading_1 != null ? String(s.reading_1) : '',
        s.reading_2 != null ? String(s.reading_2) : '',
        s.reading_3 != null ? String(s.reading_3) : '',
      ]
    }
    return m
  })
  const [circumferences, setCircumferences] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {}
    for (const c of existing?.circumferences ?? []) {
      if (CATALOG_KEYS.has(c.site)) m[c.site] = String(c.value_cm)
    }
    return m
  })
  const [customCircs, setCustomCircs] = useState<{ site: string; value: string }[]>(() =>
    (existing?.circumferences ?? [])
      .filter((c) => !CATALOG_KEYS.has(c.site))
      .map((c) => ({ site: c.site, value: String(c.value_cm) }))
  )
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Rascunho local: restaura ao montar, salva com debounce, limpa no save. Vale
  // também na edição — a chave carrega a versão que esta tela carregou, então
  // um rascunho feito contra outra versão da avaliação nem é encontrado (era o
  // risco que mantinha a edição sem rascunho). Mesma versão que a concorrência
  // otimista já usava logo acima.
  const draftKey = ea ? `avaliacao:${subject.id}:${ea.id}:${versao.base}` : `avaliacao:${subject.id}`
  type AvaliacaoDraft = {
    assessedAt: string
    protocolId: string
    weight: string
    height: string
    notes: string
    skinfolds: Record<string, [string, string, string]>
    circumferences: Record<string, string>
    customCircs: { site: string; value: string }[]
  }
  const valorAtual = useMemo<AvaliacaoDraft>(
    () => ({ assessedAt, protocolId, weight, height, notes, skinfolds, circumferences, customCircs }),
    [assessedAt, protocolId, weight, height, notes, skinfolds, circumferences, customCircs]
  )
  const draft = useFormDraft<AvaliacaoDraft>(
    draftKey,
    valorAtual,
    (d) => {
      setAssessedAt(d.assessedAt)
      setProtocolId(d.protocolId)
      setWeight(d.weight)
      setHeight(d.height)
      setNotes(d.notes)
      setSkinfolds(d.skinfolds ?? {})
      setCircumferences(d.circumferences ?? {})
      setCustomCircs(d.customCircs ?? [])
    }
  )

  // alterações pendentes, comparadas com o estado em que a tela abriu
  const baseline = useRef(JSON.stringify(valorAtual))
  const dirty = useMemo(() => JSON.stringify(valorAtual) !== baseline.current, [valorAtual])
  const guard = useUnsavedChanges(dirty)

  const protocol = protocols.find((p) => p.id === protocolId) ?? protocols[0]
  const neededCircs: CircumferenceSite[] = protocol ? circumferenceSitesFor(protocol, sex) : []
  const navyRecalculado =
    isEdit && ea?.protocol_id === 'usNavy' && protocol?.id === 'usNavy' && sex === 'M' && navyMasculinoComCintura(ea.results)

  const weightKg = Number(weight)
  const heightCm = Number(height)
  const ageYears = ageFromBirthDate(subject.birth_date, new Date(`${assessedAt}T00:00:00`))

  function trioOf(site: string): [string, string, string] {
    return skinfolds[site] ?? ['', '', '']
  }
  function setSkinfold(site: string, idx: number, value: string) {
    setSkinfolds((prev) => {
      const trio = [...trioOf(site)] as [string, string, string]
      trio[idx] = value
      return { ...prev, [site]: trio }
    })
  }

  function currentInput(): ProtocolInput {
    const skinfoldsMm: Partial<Record<SkinfoldSite, number>> = {}
    for (const site of protocol?.skinfoldSites ?? []) {
      const m = meanReading(trioOf(site).map(Number))
      if (m != null) skinfoldsMm[site] = m
    }
    const circumferencesCm: Partial<Record<CircumferenceSite, number>> = {}
    for (const site of neededCircs) {
      const v = Number(circumferences[site])
      if (v > 0) circumferencesCm[site] = v
    }
    return { sex, ageYears: ageYears ?? 0, heightCm, skinfoldsMm, circumferencesCm }
  }

  // Antes isto engolia qualquer erro e devolvia null, entao uma medida
  // impossivel (cintura menor que o pescoco, por exemplo) sumia da tela sem
  // explicacao nenhuma e o botao Salvar so ficava desabilitado. Agora o motivo
  // sobe junto: erro de dominio e uma frase acionavel para o profissional.
  function currentResult(): {
    snapshot: AssessmentResultSnapshot | null
    domainError: string | null
  } {
    if (!protocol || ageYears == null || !(weightKg > 0) || !(heightCm > 0)) {
      return { snapshot: null, domainError: null }
    }
    try {
      return { snapshot: buildAssessmentResult(protocol.id, currentInput(), weightKg), domainError: null }
    } catch (e) {
      if (e instanceof ProtocolDomainError) {
        return { snapshot: null, domainError: e.message }
      }
      return { snapshot: null, domainError: null }
    }
  }
  const { snapshot: result, domainError } = currentResult()

  async function handleSave() {
    setSubmitError(null)
    if (!organization || !protocol) return
    if (ageYears == null) return setSubmitError('Data de avaliação inválida.')
    if (!(weightKg >= 20 && weightKg <= 400)) return setSubmitError('Peso deve estar entre 20 e 400 kg.')
    if (!(heightCm >= 50 && heightCm <= 250)) return setSubmitError('Altura deve estar entre 50 e 250 cm.')

    const skinfoldRows: NewSkinfoldReading[] = []
    for (const site of protocol.skinfoldSites) {
      const nums = trioOf(site).filter((raw) => raw.trim() !== '').map(Number)
      if (nums.length === 0) continue
      if (nums.some((n) => !Number.isFinite(n) || n < 1 || n > 99)) {
        return setSubmitError(`Dobra ${SKINFOLD_LABELS[site as SkinfoldSite]} deve estar entre 1 e 99 mm.`)
      }
      skinfoldRows.push({
        site,
        reading_1: nums[0],
        reading_2: nums[1] ?? null,
        reading_3: nums[2] ?? null,
      })
    }

    const circRows: NewCircumferenceReading[] = []
    // todas as circunferências do catálogo que foram preenchidas (não só as do
    // protocolo) — pra acompanhar a evolução
    for (const [site, raw] of Object.entries(circumferences)) {
      if (raw.trim() === '') continue
      const v = Number(raw)
      if (!Number.isFinite(v) || v < 10 || v > 250) {
        return setSubmitError(`Circunferência ${circumferenceLabel(site)} deve estar entre 10 e 250 cm.`)
      }
      circRows.push({ site, value_cm: v })
    }
    // customizadas (texto livre)
    const seen = new Set(circRows.map((c) => c.site))
    for (const c of customCircs) {
      const name = c.site.trim()
      if (!name && c.value.trim() === '') continue
      if (!name || c.value.trim() === '') return setSubmitError('Preencha o nome e a medida de cada circunferência personalizada, ou remova a linha.')
      const v = Number(c.value)
      if (seen.has(name)) return setSubmitError(`Circunferência "${name}" está duplicada.`)
      if (!Number.isFinite(v) || v < 10 || v > 250) {
        return setSubmitError(`Circunferência "${name}" deve estar entre 10 e 250 cm.`)
      }
      seen.add(name)
      circRows.push({ site: name, value_cm: v, is_custom: true })
    }

    const { snapshot, domainError: saveDomainError } = currentResult()
    // Medida impossível é barrada aqui com o motivo exato, em vez de deixar
    // NaN/percentual negativo virar snapshot no banco e número no laudo.
    if (saveDomainError) return setSubmitError(saveDomainError)
    if (!snapshot) return setSubmitError('Preencha as medidas necessárias para o protocolo escolhido.')

    try {
      const assessment = await mut.mutateAsync({
        orgId: organization.id,
        subjectId: subject.id,
        assessedAt,
        protocolId: protocol.id,
        weightKg,
        heightCm,
        medications: legacyMedications,
        notes: notes.trim() || null,
        result: snapshot,
        skinfolds: skinfoldRows,
        circumferences: circRows,
        ...(isEdit ? {} : { id: newId }),
      })
      versao.adopt(assessment.updated_at)
      if (draftKey) clearDraft(draftKey)
      guard.allowNext()
      navigate(`/avaliados/${subject.id}/avaliacoes/${assessment.id}`)
    } catch (e) {
      setSubmitError(normalizeDbError(e))
    }
  }

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <PageTrail steps={trail} current={isEdit ? 'Editar avaliação' : 'Nova avaliação'} />
        <h1 className="mt-2 text-xl font-semibold lg:text-2xl">
          {isEdit ? 'Editar avaliação' : 'Nova avaliação'}
        </h1>
      </div>

      {versao.conflict ? <VersionConflictBanner what="Esta avaliação" /> : null}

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

      {/* Computador: medidas à esquerda e o resultado parado à direita,
          recalculando enquanto se digita. A ordem no código é a do celular
          (medidas, resultado, observações), e o grid só reposiciona. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] xl:gap-8">
        <div className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-1">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Data">
              <Input type="date" value={assessedAt} onChange={(e) => setAssessedAt(e.target.value)} />
            </Field>
            <Field label="Protocolo">
              <select
                className={controlClass}
                value={protocolId}
                onChange={(e) => setProtocolId(e.target.value)}
              >
                {protocols.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Peso (kg)">
              <DecimalInput value={weight} onValueChange={setWeight} />
            </Field>
            <Field label="Altura (cm)">
              <DecimalInput value={height} onValueChange={setHeight} />
            </Field>
          </div>

          {protocol?.kind === 'skinfold' ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Dobras cutâneas (mm)</CardTitle>
                <CardDescription>Até 3 aferições por ponto; usamos a média.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {protocol.skinfoldSites.map((site) => {
                  const trio = trioOf(site)
                  const mean = meanReading(trio.map(Number))
                  return (
                    <div
                      key={site}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="w-28 text-sm">{SKINFOLD_LABELS[site]}</span>
                      <div className="flex items-center gap-2">
                        {[0, 1, 2].map((i) => (
                          <DecimalInput
                            key={i}
                            className="w-16"
                            aria-label={`${SKINFOLD_LABELS[site]}, aferição ${i + 1}`}
                            value={trio[i]}
                            onValueChange={(value) => setSkinfold(site, i, value)}
                          />
                        ))}
                        <span className="w-16 text-right text-xs text-muted-foreground">
                          {mean != null ? `méd ${mean.toFixed(1).replace('.', ',')}` : '—'}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </CardContent>
            </Card>
          ) : null}

          <CircumferencesCard
            values={circumferences}
            onChange={(key, v) => setCircumferences((prev) => ({ ...prev, [key]: v }))}
            neededCircs={neededCircs}
            measureHint={protocolMeasureHint(protocol?.id, sex)}
            custom={customCircs}
            setCustom={setCustomCircs}
          />
        </div>

        <div className="min-w-0 space-y-6 xl:sticky xl:top-6 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:self-start">
          {navyRecalculado ? (
            <p role="status" className="rounded-md border border-amber-300 bg-amber-50/60 px-3 py-2 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200">
              Esta avaliação foi calculada com a cintura, como o app fazia até 06/10/2026. No método US Navy, o
              homem é medido no abdômen, na altura do umbigo. Para salvar alterações, informe o abdômen: o
              percentual será recalculado.
            </p>
          ) : null}

          {result ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resultado</CardTitle>
                <CardDescription>
                  {protocol?.label} · motor {result.engineVersion}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">
                <Stat label="% Gordura" value={`${result.bodyFatPct.toFixed(1).replace('.', ',')}%`} />
                {result.bodyDensity != null ? (
                  <Stat label="Densidade" value={result.bodyDensity.toFixed(4).replace('.', ',')} />
                ) : null}
                <Stat label="Massa gorda" value={`${result.fatMassKg.toFixed(1).replace('.', ',')} kg`} />
                <Stat label="Massa magra" value={`${result.leanMassKg.toFixed(1).replace('.', ',')} kg`} />
                {result.conversions ? (
                  <p className="col-span-2 text-xs text-muted-foreground sm:col-span-4 xl:col-span-2">
                    Siri {result.conversions.siri.toFixed(1).replace('.', ',')}% · Brozek{' '}
                    {result.conversions.brozek.toFixed(1).replace('.', ',')}% (principal: Siri)
                  </p>
                ) : null}
                {result.warnings?.length ? (
                  <div className="col-span-2 space-y-1.5 sm:col-span-4 xl:col-span-2">
                    {result.warnings.map((w) => (
                      <p
                        key={w.code}
                        role="status"
                        className="rounded-md border border-amber-300 bg-amber-50/60 px-3 py-2 text-xs text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
                      >
                        {w.message}
                      </p>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ) : domainError ? (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              {domainError}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Preencha peso, altura e as medidas do protocolo para ver o resultado.
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-6 xl:col-start-1 xl:row-start-2">
          <Field label="Observações (opcional)">
            <textarea
              rows={3}
              className={controlClass}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>

          {submitError ? <p role="alert" className="text-sm text-destructive">{submitError}</p> : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleSave} disabled={mut.isPending || !result}>
              {mut.isPending ? 'Salvando...' : isEdit ? 'Salvar alterações' : 'Salvar avaliação'}
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/avaliados/${subject.id}`}>Cancelar</Link>
            </Button>
            {dirty ? <UnsavedBadge /> : null}
          </div>
        </div>
      </div>

      <UnsavedChangesPrompt guard={guard} what="nesta avaliação" />
    </div>
  )
}
