import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CloudOff, Copy, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { ExerciseDemoLink } from '../features/workout/ExerciseDemoLink'
import { LastLoadLine } from '../features/workout/LastLoadLine'
import { lastLoadFromServer, previousSetAt, type LastLoad } from '../features/workout/lastLoad'
import { parseRepRange } from '../features/workout/progression'
import { videoOrSearch } from '../features/workout/demo'
import {
  getHistoryPageForLink,
  getPlanForLink,
  getWorkoutForLink,
  submitSession,
  updateSessionForLink,
  type StudentExercise,
  type StudentHistoryCursor,
  type StudentHistorySession,
  type StudentPlanDetail,
  type StudentWorkout,
} from '../features/workout/studentApi'
import {
  buildSets,
  CORRECTED_SESSION_MESSAGE,
  draftAsQueuedSession,
  flushQueue,
  isInvalidStudentLinkError,
  isNetworkFailure,
  isQueuedSessionPending,
  isTransientStudentError,
  isStudentLinkExpired,
  queuedSessionLabel,
  queuedSessionText,
  reconcileSetRows,
  resolveStudentToken,
  sessionsToRescue,
  studentScope,
  suggestedWorkoutDayId,
  tokenFromPastedLink,
  withStudentSyncLock,
} from '../features/workout/studentSession'
import {
  clearDraftSession,
  captureStudentStorageAccess,
  invalidateStudentStorageAccess,
  isStudentStorageAccessCurrent,
  dequeueSession,
  enqueueSession,
  forgetStudentDevice,
  purgeRevokedStudentDevice,
  readCachedHistory,
  readCachedPlan,
  readCachedWorkout,
  readDraftSessions,
  readReconciledDraft,
  readQueue,
  removeCachedPlan,
  reserveDraftRevision,
  requestPersistentStorage,
  saveStudentToken,
  writeCachedHistory,
  writeCachedPlan,
  writeCachedWorkout,
  writeDraft,
  STUDENT_TOKEN_KEY,
  StudentStorageError,
  type QueuedSession,
  type StudentStorageAccess,
  type DraftSession,
} from '../features/workout/studentStore'
import { chaveDoCatalogo, exercicioDaChave, identidadeDaSessao } from '../features/workout/studentDraft'
import { StudentExtraPicker, type StudentExtraOption } from '../features/workout/StudentExtraPicker'
import { MUSCLE_LABELS } from '../features/workout/volume/labels'
import type { MuscleGroup } from '../features/workout/volume/types'
import { applyStudentManifest } from '../features/workout/studentPwa'
import {
  effectivePrescription,
  formatSetsReps,
  overrideFor,
  overrideIndex,
} from '../features/workout/effective'
import { GroupBlock } from '../features/workout/GroupBlock'
import { PlanNotes } from '../features/workout/PlanNotes'
import { groupLabel, techniqueLabel, toRowBlocks } from '../features/workout/groups'
import { SessionSets } from '../features/workout/SessionSets'
import { FEEL_OPTIONS } from '../features/workout/feel'
import { SessionFeel } from '../features/workout/SessionFeel'
import {
  tallySession,
  updateLogRow,
  validateLogRows,
  type LogRow,
  type SessionTally,
} from '../features/workout/logRows'
import { Ruler } from '../components/Ruler'
import { SetRowFields } from '../features/workout/SetRowFields'
import { RestTimerBar, type RestTimer } from '../features/workout/RestTimerBar'
import { SessionEditForm, type SessionEditValues } from '../features/workout/SessionEditForm'
import { StudentEvolutionTab } from '../features/workout/StudentEvolutionTab'
import {
  currentWeek,
  sessionsPerWeek,
  suggestedPlanWeek,
  type PlanWeekSuggestion,
  type WeekLogPoint,
} from '../features/workout/progress'
import type { WorkoutExerciseRow, WorkoutWeekOverrideRow } from '../features/workout/api'
import { BrandMark } from '../components/BrandLogo'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { controlClass } from '@/lib/ui'
import { useClock } from '../lib/useClock'
import { reportHandledError, setErrlogLink } from '../lib/errlog'
import { ListSkeleton } from '@/components/Skeleton'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-2xl px-4 py-6">{children}</div>
    </div>
  )
}

function Aviso({ titulo, texto, acao }: { titulo: string; texto: string; acao?: React.ReactNode }) {
  return (
    <Shell>
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <BrandMark size={40} />
        <h1 className="text-xl font-semibold">{titulo}</h1>
        <p className="max-w-sm text-sm text-muted-foreground">{texto}</p>
        {acao}
      </div>
    </Shell>
  )
}

function hoje(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dataBr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? `${m[3]}/${m[2]}` : iso
}

function errorMessage(error: unknown, fallback: string): string {
  return error && typeof error === 'object' && 'message' in error
    ? String((error as { message?: unknown }).message ?? fallback)
    : fallback
}

// Treinos que o servidor não recebeu antes de o link deixar de valer. A tela
// os mostra uma vez, só da memória, para o aluno mandar ao treinador — que
// registra a sessão na data certa pela tela dele. Entram também os que ainda
// estavam em andamento (rascunho ou "salvar progresso"), marcados como tal.
function TreinosNaoEnviados({ itens, nomes }: { itens: QueuedSession[]; nomes: Record<string, string> }) {
  const [copiado, setCopiado] = useState<string | null>(null)
  const [falhou, setFalhou] = useState(false)
  async function copiar(item: QueuedSession) {
    try {
      await navigator.clipboard.writeText(queuedSessionText(item, nomes))
      setCopiado(item.clientRef)
      setFalhou(false)
    } catch {
      setFalhou(true)
    }
  }
  return (
    <div role="status" className="w-full max-w-sm space-y-2 rounded-md border border-amber-300/60 bg-amber-50 p-3 text-left text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
      <p className="font-medium">
        {itens.length === 1
          ? 'Um treino seu ainda não tinha chegado ao treinador.'
          : `${itens.length} treinos seus ainda não tinham chegado ao treinador.`}
      </p>
      <p>Copie e mande para ele: ele consegue registrar na data certa. Ao sair desta tela, eles não ficam neste aparelho.</p>
      <ul className="space-y-1.5">
        {itens.map((item) => (
          <li key={item.clientRef} className="flex items-center justify-between gap-2">
            <span>
              {queuedSessionLabel(item)}
              {item.inProgress ? ' · não concluído' : ''}
            </span>
            <Button size="xs" variant="outline" onClick={() => void copiar(item)}>
              <Copy /> {copiado === item.clientRef ? 'Copiado' : 'Copiar dados'}
            </Button>
          </li>
        ))}
      </ul>
      {falhou ? <p>Não foi possível copiar neste aparelho. Anote os números antes de fechar.</p> : null}
    </div>
  )
}

// Campo para colar o link do treinador. Quem decide o que fazer com o token é a
// tela: sem link no aparelho ele entra direto; depois de um link revogado a
// página recarrega, porque a montagem que viu a revogação nunca reativa outro.
function ColarLink({ atual = null, onToken }: { atual?: string | null; onToken: (token: string) => void }) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  return (
    <form
      className="flex w-full max-w-sm flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        const colado = tokenFromPastedLink(texto)
        if (!colado) {
          setErro('Não encontramos o link do treino nesse texto. Copie o link inteiro que seu treinador mandou.')
          return
        }
        if (colado === atual) {
          setErro('Este é o mesmo link que deixou de valer. Peça um novo ao seu treinador.')
          return
        }
        onToken(colado)
      }}
    >
      <Input
        aria-label="Link do treino"
        placeholder="Cole aqui o link do treino"
        value={texto}
        onChange={(event) => {
          setTexto(event.target.value)
          setErro(null)
        }}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      {erro ? <p role="alert" className="text-xs text-destructive">{erro}</p> : null}
      <Button type="submit" variant="outline" disabled={!texto.trim()}>
        Abrir treino
      </Button>
    </form>
  )
}

// Captura o token uma vez por carga: o StrictMode monta duas vezes em dev, e a
// segunda leitura já encontraria a URL limpa. Mesmo cuidado da página pública
// da anamnese.
let tokenCapturado: string | null | undefined
function capturarTokenUmaVez(): string | null {
  if (tokenCapturado === undefined) tokenCapturado = resolveStudentToken()
  return tokenCapturado
}

type Aba = 'treino' | 'historico' | 'evolucao' | 'anteriores'

// Treino concluído nesta página que o pacote ainda não conhece (ver
// TreinoDoDia). Mora na página, e não na tela do treino: trocar para o
// Histórico desmonta aquela tela, e a contagem perdida fazia a semana voltar.
type ConclusaoLocal = WeekLogPoint & { client_ref: string; plan_id: string }

export default function TreinoAluno() {
  const [token, setToken] = useState(capturarTokenUmaVez)
  const [scope, setScope] = useState<string | null>(null)
  const [pacote, setPacote] = useState<StudentWorkout | null>(null)
  const [sincronizadoEm, setSincronizadoEm] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [semRede, setSemRede] = useState(false)
  const [invalido, setInvalido] = useState(false)
  const [erroLimpeza, setErroLimpeza] = useState(false)
  const [fila, setFila] = useState<QueuedSession[]>([])
  const [erroFila, setErroFila] = useState<string | null>(null)
  // Treinos que não chegaram ao servidor quando o link deixou de valer. Só em
  // memória: o aparelho é limpo do mesmo jeito, mas o aluno pode copiá-los.
  const [filaPerdida, setFilaPerdida] = useState<{ itens: QueuedSession[]; nomes: Record<string, string> } | null>(null)
  const [confirmarSaida, setConfirmarSaida] = useState(false)
  const [aba, setAba] = useState<Aba>('treino')
  const [conclusoesLocais, setConclusoesLocais] = useState<ConclusaoLocal[]>([])
  const accessEpoch = useRef(0)
  const storageAccess = useRef<StudentStorageAccess | null>(null)
  const scopeRef = useRef(scope)
  scopeRef.current = scope
  const filaRef = useRef(fila)
  filaRef.current = fila
  const pacoteRef = useRef(pacote)
  pacoteRef.current = pacote
  const [registrando, setRegistrando] = useState(false)
  // O servidor entregou o treino com o link valendo, mas pelo relógio do
  // aparelho a validade já passou: o relógio está adiantado. Daí em diante só
  // o servidor diz quando o link venceu; o relógio decidia sozinho e apagava
  // rascunho e fila de um link ainda válido.
  const relogioAdiantado = useRef(false)
  const savingActive = useRef(false)
  const pendingPackage = useRef<StudentWorkout | null>(null)
  const receberPacote = useCallback((next: StudentWorkout) => {
    if (savingActive.current) pendingPackage.current = next
    else setPacote(next)
  }, [])
  const aoRegistrar = useCallback((busy: boolean) => {
    savingActive.current = busy
    setRegistrando(busy)
    if (!busy && pendingPackage.current) {
      setPacote(pendingPackage.current)
      pendingPackage.current = null
    }
  }, [])

  // `recusados`: o envio que o servidor acabou de recusar por link inválido.
  // Vai junto no resgate mesmo quando o aparelho não guardou a fila.
  const invalidarAcesso = useCallback(async (limpar = true, recusados: QueuedSession[] = []) => {
    // Esta montagem nunca reativa outro token. Respostas antigas não podem
    // executar uma segunda purga depois de outra aba ter aberto um novo link.
    if (accessEpoch.current > 0 || (storageAccess.current && !isStudentStorageAccessCurrent(storageAccess.current))) return
    const epoch = ++accessEpoch.current
    const filaAntes = filaRef.current
    const pacoteAntes = pacoteRef.current
    if (storageAccess.current) invalidateStudentStorageAccess(storageAccess.current)
    pendingPackage.current = null
    setPacote(null)
    setFila([])
    setInvalido(true)
    if (!limpar) return
    // A purga continua (aparelho perdido ou emprestado não pode guardar nada do
    // link revogado), mas reemitir o link apagava calado o treino que ainda não
    // tinha subido. Ele fica na tela para ser copiado: a fila, o envio recusado
    // agora e os rascunhos do treino em andamento, que também se perdiam.
    const escopo = scopeRef.current
    const naFila = escopo ? await readQueue(escopo).catch(() => filaAntes) : filaAntes
    // A revogação pode chegar antes do treino carregar: plano e nomes vêm do
    // pacote guardado, lido antes da purga.
    const guardado = pacoteAntes
      ?? (escopo ? (await readCachedWorkout(escopo).catch(() => null))?.data ?? null : null)
    const rascunhos = escopo && guardado?.plan
      ? (await readDraftSessions(escopo, guardado.plan.id).catch(() => []))
          .flatMap((rascunho) => draftAsQueuedSession(rascunho, guardado.exercises, guardado.days) ?? [])
      : []
    const naoEnviados = sessionsToRescue(naFila, recusados, rascunhos)
    if (epoch === accessEpoch.current && naoEnviados.length > 0) {
      setFilaPerdida({
        itens: naoEnviados,
        nomes: Object.fromEntries((guardado?.exercises ?? []).map((ex) => [ex.exercise_id, ex.name])),
      })
    }
    try {
      await purgeRevokedStudentDevice()
      if (epoch === accessEpoch.current) setErroLimpeza(false)
    } catch {
      if (epoch === accessEpoch.current) setErroLimpeza(true)
    }
  }, [])

  useEffect(() => {
    if (!token) return
    let mounted = true
    const epoch = accessEpoch.current
    void Promise.all([studentScope(token), captureStudentStorageAccess()]).then(([nextScope, access]) => {
      if (!mounted || epoch !== accessEpoch.current) { invalidateStudentStorageAccess(access); return }
      storageAccess.current = access
      setScope(nextScope)
    })
    void requestPersistentStorage()
    return () => {
      mounted = false
      if (storageAccess.current) invalidateStudentStorageAccess(storageAccess.current)
    }
  }, [token])

  useEffect(() => {
    if (!token) return
    const outraAba = (event: StorageEvent) => {
      if (event.key === STUDENT_TOKEN_KEY && event.newValue !== token) void invalidarAcesso(false)
    }
    window.addEventListener('storage', outraAba)
    return () => window.removeEventListener('storage', outraAba)
  }, [token, invalidarAcesso])

  // manifest próprio enquanto a página do aluno está aberta
  useEffect(() => applyStudentManifest(), [])

  // Erros desta página chegam ao treinador em /auditoria pelo token do link.
  useEffect(() => {
    setErrlogLink('treino', token)
    return () => setErrlogLink(null, null)
  }, [token])

  const recarregarFila = useCallback(async (expectedEpoch = accessEpoch.current) => {
    if (!scope) return
    try {
      const next = await readQueue(scope)
      if (expectedEpoch !== accessEpoch.current) return
      setFila(next)
      setErroFila(null)
    } catch (error) {
      if (expectedEpoch !== accessEpoch.current) return
      reportHandledError('treino:fila-ler', error)
      setErroFila(errorMessage(error, 'Não foi possível ler os treinos salvos neste aparelho.'))
    }
  }, [scope])

  // Cache primeiro, rede depois: dentro da academia a página abre com o treino
  // na tela antes de saber se há internet.
  useEffect(() => {
    const access = storageAccess.current
    if (!token || !scope || !access) return
    let vivo = true
    const epoch = accessEpoch.current

    void (async () => {
      const cache = await readCachedWorkout(scope)
      if (!vivo || epoch !== accessEpoch.current) return
      const cacheLegado = cache && !cache.data.link_expires_at
      // Vencido pelo relógio do aparelho: o cache não aparece, mas quem
      // confirma é o servidor. O relógio pode estar adiantado, e a purga apaga
      // rascunho e fila; sem rede, vale o relógio (com o resgate antes).
      const vencidoNoAparelho = !!cache && isStudentLinkExpired(cache.data.link_expires_at)
      // A fila vem antes do treino: o que foi concluído sem internet conta na
      // semana sugerida, e a tela do treino a fixa ao montar.
      await recarregarFila(epoch)
      if (!vivo || epoch !== accessEpoch.current) return
      if (cache && !cacheLegado && !vencidoNoAparelho) {
        setPacote(cache.data)
        setSincronizadoEm(cache.at)
        setCarregando(false)
      }

      try {
        const fresco = await getWorkoutForLink(token)
        if (!vivo || epoch !== accessEpoch.current) return
        if (!fresco) {
          // O servidor respondeu que o link não vale mais. Aí o cache também
          // não vale: seria mostrar um treino que o profissional revogou.
          await invalidarAcesso()
        } else {
          // O servidor só entrega o pacote de link válido. Se o relógio daqui
          // discorda, quem está errado é o relógio.
          if (isStudentLinkExpired(fresco.link_expires_at)) relogioAdiantado.current = true
          await writeCachedWorkout(scope, fresco, access)
          if (!vivo || epoch !== accessEpoch.current) return
          setInvalido(false)
          setErroLimpeza(false)
          receberPacote(fresco)
          setSincronizadoEm(new Date().toISOString())
          setSemRede(false)
        }
      } catch (error) {
        if (!vivo || epoch !== accessEpoch.current) return
        // Só o servidor dizendo que o link não vale (nulo ou a recusa explícita)
        // mostra "inválido". Qualquer outra falha — rede, prazo, instabilidade
        // do servidor — mantém o cache ou cai em "não foi possível abrir", com
        // tentar de novo: mandar o aluno pedir outro link por um erro
        // passageiro fazia o treinador revogar um link que ainda valia. A
        // exceção é o cache vencido: sem servidor, a validade guardada decide.
        if (isInvalidStudentLinkError(error) || vencidoNoAparelho) await invalidarAcesso()
        else {
          if (!isNetworkFailure(error)) reportHandledError('treino:abrir', error)
          setSemRede(true)
        }
      } finally {
        if (vivo && epoch === accessEpoch.current) setCarregando(false)
      }
    })()

    return () => {
      vivo = false
    }
  }, [token, scope, recarregarFila, invalidarAcesso, receberPacote])

  // Sobe a fila quando a rede volta e quando o app volta ao primeiro plano.
  const enviando = useRef(false)
  const revalidarRef = useRef<() => Promise<void>>(async () => {})
  const enviarFila = useCallback(async (force = false) => {
    const access = storageAccess.current
    if (!token || !scope || !access || !isStudentStorageAccessCurrent(access) || enviando.current) return
    const epoch = accessEpoch.current
    enviando.current = true
    try {
      const r = await withStudentSyncLock(scope, () => flushQueue(token, scope, access, force))
      if (epoch !== accessEpoch.current) return
      if (r.sent > 0) {
        setSemRede(false)
        // O que subiu sai da fila; o pacote novo traz essas sessões na
        // contagem da semana. Sem ele, quem reabre a página sem internet
        // depois veria a semana anterior.
        void revalidarRef.current()
      }
      for (const recusa of r.rejected) reportHandledError('treino:fila-recusada', { message: recusa.message })
      await recarregarFila()
    } catch (error) {
      if (epoch !== accessEpoch.current) return
      if (isInvalidStudentLinkError(error)) await invalidarAcesso()
      else {
        reportHandledError('treino:fila', error)
        setErroFila(errorMessage(error, 'Não foi possível sincronizar os treinos salvos.'))
      }
    } finally {
      enviando.current = false
    }
  }, [token, scope, recarregarFila, invalidarAcesso])

  // Expiração local, retorno ao primeiro plano e outras abas convergem para a
  // mesma invalidação. A revalidação online também detecta revogação antecipada.
  const revalidando = useRef(false)
  const revalidarAcesso = useCallback(async () => {
    const access = storageAccess.current
    if (!token || !scope || !access || invalido || revalidando.current) return
    const offline = typeof navigator !== 'undefined' && !navigator.onLine
    // Vencido pelo relógio do aparelho: sem rede, vale o relógio; com rede, o
    // servidor confirma logo abaixo.
    const vencidoNoAparelho = !!pacote && !relogioAdiantado.current && isStudentLinkExpired(pacote.link_expires_at)
    if (vencidoNoAparelho && offline) {
      await invalidarAcesso()
      return
    }
    if (offline) return
    revalidando.current = true
    const epoch = accessEpoch.current
    try {
      const fresco = await getWorkoutForLink(token)
      if (epoch !== accessEpoch.current) return
      if (!fresco) {
        await invalidarAcesso()
        return
      }
      if (isStudentLinkExpired(fresco.link_expires_at)) relogioAdiantado.current = true
      await writeCachedWorkout(scope, fresco, access)
      if (epoch !== accessEpoch.current) return
      receberPacote(fresco)
      setSincronizadoEm(new Date().toISOString())
      setSemRede(false)
    } catch (error) {
      if (isInvalidStudentLinkError(error) || vencidoNoAparelho) await invalidarAcesso()
    } finally {
      revalidando.current = false
    }
  }, [invalido, invalidarAcesso, pacote, scope, token, receberPacote])
  revalidarRef.current = revalidarAcesso

  // A validade chega com a página aberta: quem confirma é o servidor (com
  // rede) ou o relógio (sem rede), pela mesma revalidação do retorno ao app.
  useEffect(() => {
    if (!pacote?.link_expires_at || invalido) return
    let timer: number | undefined
    const schedule = () => {
      if (relogioAdiantado.current) return
      const remaining = Date.parse(pacote.link_expires_at) - Date.now()
      if (remaining <= 0) {
        void revalidarRef.current()
        return
      }
      timer = window.setTimeout(schedule, Math.min(remaining, 2_000_000_000))
    }
    schedule()
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [invalido, pacote?.link_expires_at])

  useEffect(() => {
    if (!token || !scope) return
    const aoVoltar = () => void revalidarAcesso()
    const aoFocar = () => {
      if (document.visibilityState === 'visible') void revalidarAcesso()
    }
    window.addEventListener('online', aoVoltar)
    document.addEventListener('visibilitychange', aoFocar)
    return () => {
      window.removeEventListener('online', aoVoltar)
      document.removeEventListener('visibilitychange', aoFocar)
    }
  }, [invalidarAcesso, revalidarAcesso, scope, token])

  useEffect(() => {
    if (!token || !scope) return
    void enviarFila()
    const aoVoltar = () => void enviarFila()
    const aoFocar = () => {
      if (document.visibilityState === 'visible') void enviarFila()
    }
    window.addEventListener('online', aoVoltar)
    document.addEventListener('visibilitychange', aoFocar)
    return () => {
      window.removeEventListener('online', aoVoltar)
      document.removeEventListener('visibilitychange', aoFocar)
    }
  }, [token, scope, enviarFila])

  useEffect(() => {
    if (!fila.some(isQueuedSessionPending)) return
    const timer = window.setInterval(() => { void enviarFila() }, 30_000)
    return () => window.clearInterval(timer)
  }, [fila, enviarFila])

  // Sem token não é link inválido: é este aparelho (ou o app instalado no
  // iPhone, que não enxerga o que o Safari guardou) que ainda não recebeu o
  // link. Dizer "inválido" fazia o aluno pedir outro link, e o treinador, ao
  // reemitir, derrubava o que ainda valia.
  if (!token) {
    return (
      <Aviso
        titulo="Abra o seu treino"
        texto="Este aparelho ainda não tem o link do seu treino. Toque no link que seu treinador mandou ou cole-o abaixo. No iPhone, o app instalado na tela de início precisa receber o link colado uma vez."
        acao={
          <ColarLink
            onToken={(colado) => {
              saveStudentToken(colado)
              tokenCapturado = colado
              setToken(colado)
            }}
          />
        }
      />
    )
  }

  if (invalido) {
    return (
      <Aviso
        titulo="Link inválido ou expirado"
        texto={
          erroLimpeza
            ? 'Este link não vale mais. Não foi possível apagar o treino salvo neste aparelho; libere o armazenamento e tente limpar novamente.'
            : 'Este link não vale mais. Peça um novo ao seu treinador. Se ele já mandou, toque no link novo ou cole-o abaixo.'
        }
        acao={
          <div className="flex w-full flex-col items-center gap-4">
            {filaPerdida ? <TreinosNaoEnviados itens={filaPerdida.itens} nomes={filaPerdida.nomes} /> : null}
            {erroLimpeza ? (
              <Button
                variant="outline"
                onClick={() => {
                  void purgeRevokedStudentDevice()
                    .then(() => window.location.replace('/t'))
                    .catch(() => setErroLimpeza(true))
                }}
              >
                Limpar dados deste aparelho
              </Button>
            ) : (
              <ColarLink
                atual={token}
                onToken={(colado) => {
                  saveStudentToken(colado)
                  window.location.replace(`/t#${colado}`)
                  window.location.reload()
                }}
              />
            )}
          </div>
        }
      />
    )
  }

  if (carregando || !scope) {
    return (
      <Shell>
        <ListSkeleton label="Carregando seu treino" rows={2} />
      </Shell>
    )
  }

  if (!pacote) {
    return (
      <Aviso
        titulo="Não foi possível abrir o treino"
        texto="Confira sua conexão e tente de novo."
        acao={
          <Button variant="outline" onClick={() => window.location.reload()}>
            Tentar de novo
          </Button>
        }
      />
    )
  }

  return (
    <Shell>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{pacote.org_name}</p>
          <h1 className="text-xl font-semibold">Olá, {pacote.subject_first_name}</h1>
        </div>
        <BrandMark size={28} />
      </header>

      <StatusBar
        semRede={semRede}
        sincronizadoEm={sincronizadoEm}
        fila={fila}
        erro={erroFila}
        nomes={Object.fromEntries([
          ...(pacote.catalog ?? []).map((ex) => [ex.id, ex.name]),
          ...pacote.exercises.map((ex) => [ex.exercise_id, ex.name]),
        ])}
        onEnviar={() => void enviarFila(true)}
        onDescartar={(clientRef) => {
          if (!scope) return
          void dequeueSession(scope, clientRef, true, storageAccess.current ?? undefined).then(() => recarregarFila()).catch((error) => {
            setErroFila(errorMessage(error, 'Não foi possível remover este aviso.'))
          })
        }}
      />

      <nav className="mb-4 flex gap-1 rounded-lg bg-muted p-1" aria-label="Seções">
        {(
          [
            ['treino', 'Treino'],
            ['historico', 'Histórico'],
            ['evolucao', 'Evolução'],
            ['anteriores', 'Anteriores'],
          ] as const
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            disabled={registrando}
            onClick={() => setAba(id)}
            aria-current={aba === id ? 'page' : undefined}
            className={`flex-1 rounded-md px-1 py-1.5 text-sm transition min-[390px]:px-3 ${
              aba === id ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'
            }`}
          >
            {rotulo}
          </button>
        ))}
      </nav>

      {aba === 'treino' ? (
        pacote.plan ? (
          <TreinoDoDia
            key={`${pacote.plan.id}:${pacote.days.map((day) => day.id).join(',')}`}
            token={token}
            scope={scope}
            pacote={pacote}
            access={storageAccess.current!}
            fila={fila}
            conclusoesLocais={conclusoesLocais}
            setConclusoesLocais={setConclusoesLocais}
            onSavingChange={aoRegistrar}
            onFilaMudou={recarregarFila}
            onSemRede={() => setSemRede(true)}
            // O pacote é rebuscado depois de concluir com internet: traz a
            // sessão na contagem e a última carga para o próximo treino.
            onConcluidoOnline={() => void revalidarAcesso()}
            onLinkInvalid={(recusados) => invalidarAcesso(true, recusados)}
          />
        ) : (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Seu treinador ainda não publicou um treino para você. Assim que publicar, ele aparece
              aqui.
            </CardContent>
          </Card>
        )
      ) : null}

      {aba === 'historico' ? (
        <Historico token={token} scope={scope} access={storageAccess.current!} onLinkInvalid={invalidarAcesso}
          planId={pacote.plan?.id ?? null}
          planWeeks={Object.fromEntries([
            ...pacote.history_plans.map((p) => [p.id, p.weeks] as const),
            ...(pacote.plan ? [[pacote.plan.id, pacote.plan.weeks] as const] : []),
          ])}
          exerciseOptions={[
            ...pacote.exercises.map((ex) => ({ id: ex.exercise_id, name: ex.name })),
            ...(pacote.catalog ?? []).map((ex) => ({ id: ex.id, name: ex.name, aliases: ex.aliases })),
          ]}
          onEdited={async () => {
            const epoch = accessEpoch.current
            try {
              const next = await getWorkoutForLink(token)
              if (epoch !== accessEpoch.current) return
              if (!next || isStudentLinkExpired(next.link_expires_at)) {
                await invalidarAcesso()
                return
              }
              receberPacote(next)
              await writeCachedWorkout(scope, next, storageAccess.current!)
            } catch {
              // A correção já foi salva; a referência de carga pode ser
              // atualizada na próxima conexão sem desfazer esse sucesso.
            }
          }} />
      ) : null}

      {aba === 'evolucao' ? (
        <StudentEvolutionTab evolution={pacote.evolution} />
      ) : null}

      {aba === 'anteriores' ? (
        <Anteriores
          token={token}
          scope={scope}
          access={storageAccess.current!}
          pacote={pacote}
          onLinkInvalid={invalidarAcesso}
        />
      ) : null}

      <footer className="mt-8 border-t pt-4 text-center">
        <p className="text-xs text-muted-foreground">
          O que você registrar aqui fica visível para o profissional responsável pelo seu treino.
        </p>
        <button
          type="button"
          className="mt-2 text-xs text-muted-foreground underline"
          disabled={registrando}
          onClick={() => setConfirmarSaida(true)}
        >
          Sair deste aparelho
        </button>
        {/* Quem treina com link às vezes também dá aula: a linha diz o que é o
            Avalix e leva à página para profissionais, sem disputar com o treino. */}
        <p className="mt-3 text-[11px] text-muted-foreground/80">
          Treino montado com o{' '}
          <a
            href="https://avalixfit.com.br/app-para-personal-trainer"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            Avalix
          </a>
          , app de avaliação física e treino para personal trainers.
        </p>
        <ConfirmDialog
          open={confirmarSaida}
          title="Sair deste aparelho?"
          description={
            fila.length > 0
              ? `${fila.length === 1 ? 'Um treino seu ainda não chegou' : `${fila.length} treinos seus ainda não chegaram`} ao treinador e ${fila.length === 1 ? 'será apagado' : 'serão apagados'} deste aparelho. Com internet, toque em Enviar antes de sair.`
              : 'O treino e o histórico guardados neste aparelho serão apagados. Para voltar, abra de novo o link do seu treinador.'
          }
          confirmLabel="Sair deste aparelho"
          cancelLabel="Voltar"
          onConfirm={() => {
            setConfirmarSaida(false)
            void invalidarAcesso(false).then(() => forgetStudentDevice())
              .then(() => window.location.replace('/t')).catch(() => setErroLimpeza(true))
          }}
          onCancel={() => setConfirmarSaida(false)}
        />
      </footer>
    </Shell>
  )
}

// RIR e cadência são abreviações de quem prescreve, não de quem treina. Elas
// aparecem na ficha do aluno desde sempre; quem está começando lia "RIR 2" sem
// nenhuma pista do que fazer com aquilo. A explicação é curta, fica recolhida e
// SÓ aparece quando a prescrição do dia realmente usa o termo — glossário que
// aparece sem ter o que explicar vira ruído e ensina a fechar sem ler.
function GlossarioDoDia({
  exercicios,
  indice,
  semana,
}: {
  exercicios: StudentExercise[]
  indice: ReturnType<typeof overrideIndex>
  semana: number | null
}) {
  const temRir = exercicios.some(
    (ex) =>
      effectivePrescription(ex as unknown as WorkoutExerciseRow, overrideFor(indice, semana, ex.id))
        .rir != null
  )
  const temCadencia = exercicios.some((ex) => !!ex.tempo)
  if (!temRir && !temCadencia) return null

  return (
    <details className="rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">
      <summary className="cursor-pointer">
        O que significa {temRir ? 'RIR' : ''}
        {temRir && temCadencia ? ' e cadência' : temCadencia ? 'cadência' : ''}?
      </summary>
      <div className="mt-2 space-y-1.5">
        {temRir ? (
          <p>
            <strong>RIR</strong> é quantas repetições você ainda conseguiria fazer ao parar a
            série. RIR 2 significa terminar sentindo que daria para fazer mais duas. Não é para
            ir até não conseguir mais. RIR 0 significa que você estimou não conseguir outra repetição.
            Marque Falha se tentou continuar e não conseguiu completar a repetição.
          </p>
        ) : null}
        {temCadencia ? (
          <p>
            <strong>Cadência</strong> é o ritmo do movimento em segundos, na ordem descida ·
            pausa · subida · pausa. Em "3010": desce em 3 segundos, sobe em 1, sem pausas.
          </p>
        ) : null}
      </div>
    </details>
  )
}

function StatusBar({
  semRede,
  sincronizadoEm,
  fila,
  erro,
  nomes,
  onEnviar,
  onDescartar,
}: {
  semRede: boolean
  sincronizadoEm: string | null
  fila: QueuedSession[]
  erro: string | null
  // exercício do catálogo -> nome, para o texto copiado
  nomes: Record<string, string>
  onEnviar: () => void
  onDescartar: (clientRef: string) => void
}) {
  // Treino recusado em definitivo (data fora da janela de 7 dias, limite da
  // data...) só tinha "Descartar", que apagava o que a pessoa fez, num toque e
  // sem pergunta. Agora dá para copiar os dados e mandar ao treinador — que
  // registra a sessão pela tela dele, na data certa — e descartar pede
  // confirmação.
  const [descartar, setDescartar] = useState<QueuedSession | null>(null)
  const [copia, setCopia] = useState<{ clientRef: string; ok: boolean } | null>(null)
  async function copiar(item: QueuedSession) {
    try {
      await navigator.clipboard.writeText(queuedSessionText(item, nomes))
      setCopia({ clientRef: item.clientRef, ok: true })
    } catch {
      setCopia({ clientRef: item.clientRef, ok: false })
    }
  }
  // Erro passageiro (cota do link, servidor fora) continua pendente: a fila
  // tenta de novo sozinha, e mostrar "não foi enviado" mandaria descartar.
  const pendentes = fila.filter(isQueuedSessionPending)
  const rejeitados = fila.filter((item) => !isQueuedSessionPending(item))

  if (fila.length === 0 && !semRede && !erro) {
    return sincronizadoEm ? (
      <p className="mb-3 text-xs text-muted-foreground">
        Atualizado em {new Date(sincronizadoEm).toLocaleString('pt-BR')}
      </p>
    ) : null
  }

  return (
    <div className="mb-3 space-y-2" aria-live="polite">
      {pendentes.length > 0 || semRede ? (
        <div className="flex items-center gap-2 rounded-md border border-amber-300/60 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
          <CloudOff className="size-4 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            {pendentes.length > 0 ? (
              <p>
                {pendentes.length === 1
                  ? '1 treino salvo no aparelho, aguardando sincronização.'
                  : `${pendentes.length} treinos salvos no aparelho, aguardando sincronização.`}
              </p>
            ) : (
              <p>Sem internet. Você pode treinar e registrar normalmente.</p>
            )}
            {sincronizadoEm ? (
              <p className="opacity-80">
                Treino atualizado em {new Date(sincronizadoEm).toLocaleString('pt-BR')}
              </p>
            ) : null}
          </div>
          {pendentes.length > 0 ? (
            <Button size="xs" variant="outline" onClick={onEnviar}>
              <RefreshCw /> Enviar
            </Button>
          ) : null}
        </div>
      ) : null}

      {erro ? (
        <div role="alert" className="flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          <p>{erro}</p>
        </div>
      ) : null}

      {rejeitados.map((item) => (
        <div
          key={item.clientRef}
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{queuedSessionLabel(item)} não foi enviado.</p>
            <p className="mt-0.5 break-words opacity-90">{item.error}</p>
            {item.sets.length > 0 ? (
              <p className="mt-1 opacity-90">
                Copie os dados e mande ao seu treinador: ele consegue registrar o treino na data certa.
              </p>
            ) : null}
            <div className="mt-1.5 flex flex-wrap gap-2">
              {item.sets.length > 0 ? (
                <Button size="xs" variant="outline" onClick={() => void copiar(item)}>
                  <Copy /> {copia?.clientRef === item.clientRef && copia.ok ? 'Copiado' : 'Copiar dados'}
                </Button>
              ) : null}
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setDescartar(item)}
                aria-label={`Descartar ${queuedSessionLabel(item)}`}
              >
                Descartar
              </Button>
            </div>
            {copia?.clientRef === item.clientRef && !copia.ok ? (
              <p className="mt-1">Não foi possível copiar neste aparelho. Anote os números antes de descartar.</p>
            ) : null}
          </div>
        </div>
      ))}

      <ConfirmDialog
        open={descartar != null}
        title="Descartar este treino?"
        description={
          descartar
            ? `${queuedSessionLabel(descartar)} sai deste aparelho e não poderá ser recuperado. Se ainda não copiou os dados para o seu treinador, volte e copie antes.`
            : undefined
        }
        confirmLabel="Descartar treino"
        cancelLabel="Voltar"
        onConfirm={() => {
          if (descartar) onDescartar(descartar.clientRef)
          setDescartar(null)
        }}
        onCancel={() => setDescartar(null)}
      />
    </div>
  )
}

type Linha = LogRow
const studentDraftOperations = new Map<string, Promise<unknown>>()


// Explica na língua do aluno de onde saiu a semana pré-selecionada. A regra é
// a mesma da tela do profissional (`suggestedPlanWeek`); só o texto muda.
function dicaSemanaAluno(s: PlanWeekSuggestion): string {
  const feitos =
    `${s.sessionsInCurrentPass} de ${s.sessionsPerWeek} ` +
    `${s.sessionsPerWeek === 1 ? 'treino' : 'treinos'}`
  switch (s.basis) {
    case 'first':
      return 'Primeiro treino deste plano: você começa pela semana 1.'
    case 'continue':
      return s.sessionsPerWeek > 0
        ? `Semana ${s.lastLoggedWeek} em andamento: ${feitos} feitos.`
        : `Continuando na semana ${s.lastLoggedWeek}, a do seu último treino.`
    case 'advance':
      return `Você fechou a semana ${s.lastLoggedWeek} (${feitos}). Agora começa a semana ${s.week}.`
    case 'end':
      return `A semana ${s.lastLoggedWeek} era a última do plano e já fechou. Fale com seu treinador sobre o próximo.`
  }
}

function TreinoDoDia({
  token,
  scope,
  pacote,
  access,
  fila,
  conclusoesLocais,
  setConclusoesLocais,
  onSavingChange,
  onFilaMudou,
  onSemRede,
  onConcluidoOnline,
  onLinkInvalid,
}: {
  token: string
  scope: string
  pacote: StudentWorkout
  access: StudentStorageAccess
  fila: QueuedSession[]
  conclusoesLocais: ConclusaoLocal[]
  setConclusoesLocais: React.Dispatch<React.SetStateAction<ConclusaoLocal[]>>
  onSavingChange: (saving: boolean) => void
  onFilaMudou: () => Promise<void>
  onSemRede: () => void
  onConcluidoOnline: () => void
  onLinkInvalid: (recusados?: QueuedSession[]) => Promise<void>
}) {
  const plano = pacote.plan!
  const dias = useMemo(
    () => pacote.days.slice().sort((a, b) => a.position - b.position),
    [pacote.days]
  )

  // Treinos concluídos que o pacote ainda não conhece: ele só é rebuscado ao
  // reabrir a página, voltar ao app ou concluir com internet, então sem isto a
  // semana sugerida ficaria parada até lá — o aluno que fecha a semana de
  // manhã e volta à tarde continuaria vendo a semana anterior.
  //
  // Cada conclusão local leva o client_ref da sessão. A partir da 0039 o pacote
  // traz o client_ref de cada sessão concluída, e a que já aparece lá deixa de
  // ser contada aqui. Antes a tela descontava pela quantidade
  // (`current_plan_sessions` crescendo), e contava duas vezes a sessão que o
  // pacote já trazia — a salva com "continuar depois" e concluída ao voltar, ou
  // a concluída depois de o pacote ser rebuscado: a tela anunciava a semana
  // fechada e a divisão seguinte um treino antes da hora.
  //
  // As conclusões desta página vêm de cima (sobrevivem à troca de seção), e
  // as que estão na fila do aparelho entram também: recarregar a página sem
  // internet zera a memória, e a fila continua lá.
  const doServidor = pacote.plan_week_log
  // Pacote da 0039: cada item traz a chave client_ref (nula nos registros do
  // profissional). Lista vazia não tem o que deduplicar.
  const pacoteComIdentidade = !!doServidor &&
    (doServidor.length === 0 || doServidor.some((log) => 'client_ref' in log))
  const logsLocais = useMemo(() => {
    const daPagina = conclusoesLocais.filter((log) => log.plan_id === plano.id)
    // Sem identidade no pacote não dá para saber se a sessão da fila já foi
    // contada: aí só vale o que foi concluído nesta página, como antes.
    if (!pacoteComIdentidade) return daPagina
    const refs = new Set(daPagina.map((log) => log.client_ref))
    const daFila = fila
      .filter((item) => item.planId === plano.id && item.inProgress !== true &&
        isQueuedSessionPending(item) && !refs.has(item.clientRef))
      .map((item) => ({
        performed_at: item.performedAt, week_number: item.weekNumber,
        client_ref: item.clientRef, plan_id: plano.id,
      }))
    return [...daPagina, ...daFila]
  }, [conclusoesLocais, fila, plano.id, pacoteComIdentidade])
  const sessoesNoPacote = useRef(pacote.current_plan_sessions)
  useEffect(() => {
    const antes = sessoesNoPacote.current
    const agora = pacote.current_plan_sessions
    sessoesNoPacote.current = agora
    if (pacoteComIdentidade) return
    // Pacote anterior à 0039, sem identidade: o melhor que dá é descontar
    // pela quantidade que o pacote novo já contabilizou.
    if (agora > antes) {
      const contabilizadas = agora - antes
      setConclusoesLocais((atuais) => {
        const doPlano = atuais.filter((log) => log.plan_id === plano.id)
        const descontadas = new Set(doPlano.slice(Math.max(0, doPlano.length - contabilizadas)))
        return atuais.filter((log) => !descontadas.has(log))
      })
    }
  }, [pacote.current_plan_sessions, pacoteComIdentidade, plano.id, setConclusoesLocais])
  const refsNoServidor = useMemo(
    () => pacoteComIdentidade && doServidor
      ? new Set(doServidor.flatMap((log) => (log.client_ref ? [log.client_ref] : [])))
      : null,
    [doServidor, pacoteComIdentidade]
  )
  const pendentesDe = useCallback(
    <T extends { client_ref: string }>(locais: T[]): T[] =>
      refsNoServidor ? locais.filter((log) => !refsNoServidor.has(log.client_ref)) : locais,
    [refsNoServidor]
  )
  const locaisPendentes = useMemo(() => pendentesDe(logsLocais), [pendentesDe, logsLocais])
  const divisaoSugerida = suggestedWorkoutDayId(
    plano.weekly_schedule,
    dias,
    pacote.current_plan_sessions + locaisPendentes.length
  )

  const sessoesPorSemana = sessionsPerWeek(plano.weekly_schedule, dias.length)
  // A semana vem do que o aluno REALMENTE registrou, não da data: ele pode ter
  // recebido o plano semanas antes de começar, faltado, ou estar repetindo a
  // semana de propósito. `plan_week_log` é opcional porque um pacote guardado
  // no aparelho antes da 0037 não tem o campo — aí não há o que derivar, e a
  // tela volta ao palpite antigo pelo calendário em vez de ficar sem semana.
  const sugerirSemana = useCallback(
    (locais: WeekLogPoint[]): PlanWeekSuggestion | null => {
      if (!doServidor) return null
      return suggestedPlanWeek({
        weeks: plano.weeks,
        sessionsPerWeek: sessoesPorSemana,
        logs: [...locais, ...doServidor],
      })
    },
    [doServidor, plano.weeks, sessoesPorSemana]
  )
  const sugestao = useMemo(() => sugerirSemana(locaisPendentes), [sugerirSemana, locaisPendentes])
  const semanaSugerida = sugestao?.week ?? currentWeek(plano.weeks, plano.starts_on, new Date())

  const [dayId, setDayId] = useState(divisaoSugerida)
  const [semana, setSemana] = useState<number | null>(semanaSugerida)
  const [data, setData] = useState(hoje())
  // O aluno escolheu a data de propósito (registrar um treino de ontem). Sem
  // isso, a data acompanha o dia de hoje — ver o efeito junto de trocarSessao.
  const [dataEscolhida, setDataEscolhida] = useState(false)
  const hojeNoRelogio = hoje(useClock())
  const [notas, setNotas] = useState('')
  // Como foi o treino, em um toque: 1 difícil, 2 normal, 3 bem. O texto livre
  // continua do lado, para quem tem algo a contar.
  const [sensacao, setSensacao] = useState<number | null>(null)
  const [linhas, setLinhas] = useState<Record<string, Linha[]>>({})
  // Exercícios fora da prescrição do dia feitos nesta sessão: equipamento
  // ocupado, dor no dia, troca combinada na hora, um exercício a mais. A chave
  // é o id do exercício DO PLANO (quando veio de outra divisão) ou
  // `cat:<id do catálogo>` (0056) — é a mesma chave de `linhas`, e o buildSets
  // traduz as duas para o exercício do catálogo.
  const [extras, setExtras] = useState<string[]>([])
  const [clientRef, setClientRef] = useState<string>(() => crypto.randomUUID())
  const revision = useRef(0)
  const revisions = useRef(new Map<string, number>())
  const draftOperations = useRef<Promise<unknown>>(Promise.resolve())
  const saving = useRef(false)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  // O que a sessão que acabou de ser concluída teve. Fica na tela até o aluno
  // fechar: terminar o treino e receber só uma linha de texto verde era pouco
  // para o esforço de registrar tudo.
  const [resumo, setResumo] = useState<
    (SessionTally & { dayLabel: string; weekNumber: number | null }) | null
  >(null)
  const [salvando, setSalvando] = useState<'progresso' | 'concluir' | null>(null)
  const [rascunhoLido, setRascunhoLido] = useState(false)
  // O aparelho deixou de guardar o rascunho (cota, armazenamento bloqueado).
  // Não é erro do treino: vira aviso e muda a promessa do rodapé.
  const [aparelhoFalhou, setAparelhoFalhou] = useState(false)
  // aviso de "o plano foi regravado e o rascunho foi remapeado"
  const [planoMudou, setPlanoMudou] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [switchingSession, setSwitchingSession] = useState(false)
  const [resetEpoch, setResetEpoch] = useState(0)
  // Cronômetro de descanso, o mesmo da Execução do profissional: quem treina
  // sozinho é quem está com o celular na mão entre as séries. Fica só na
  // memória da tela — o rascunho guarda o que vai para o registro, e o tempo
  // que importa já vai para o campo de descanso ao tocar "Começou a série".
  const [cronometro, setCronometro] = useState<RestTimer | null>(null)
  const draftPlan = useRef({ days: dias, exercises: pacote.exercises })
  draftPlan.current = { days: dias, exercises: pacote.exercises }
  const switchGeneration = useRef(0)
  const switchAccess = useRef<StudentStorageAccess | null>(null)

  const exerciciosDoDia = useMemo(
    () =>
      pacote.exercises
        .filter((e) => e.day_id === dayId)
        .slice()
        .sort((a, b) => a.position - b.position),
    [pacote.exercises, dayId]
  )

  const catalogo = useMemo(() => pacote.catalog ?? [], [pacote.catalog])

  // Um plano editado pode ter perdido o exercício que estava no rascunho; o
  // filter é o que impede a tela de quebrar nesse caso. O do catálogo vira uma
  // linha sem prescrição: 3 séries para começar, e o aluno acrescenta ou deixa
  // em branco o que não fez.
  const exerciciosExtras = useMemo(
    () =>
      extras
        .map((id): StudentExercise | undefined => {
          const doCatalogo = exercicioDaChave(id)
          if (!doCatalogo) return pacote.exercises.find((e) => e.id === id)
          const item = catalogo.find((e) => e.id === doCatalogo)
          if (!item) return undefined
          return {
            id, day_id: '', exercise_id: item.id, name: item.name, position: 0,
            sets: 3, reps: null, rir: null, rest_seconds: null, tempo: null, notes: null,
          }
        })
        .filter((e): e is StudentExercise => e != null),
    [extras, pacote.exercises, catalogo]
  )

  // Nenhum movimento repetido na sessão: o mesmo exercício duas vezes faria as
  // duas grades numerarem a série 1 e o servidor recusaria o envio inteiro por
  // série repetida. O que está em outra divisão do plano entra pela linha do
  // plano (traz a prescrição de lá); o resto do catálogo, pela chave `cat:`.
  const opcoesExtras = useMemo((): StudentExtraOption[] => {
    const usados = new Set([
      ...exerciciosDoDia.map((e) => e.exercise_id),
      ...exerciciosExtras.map((e) => e.exercise_id),
    ])
    const opcoes: StudentExtraOption[] = []
    const doPlano = new Set<string>()
    for (const e of pacote.exercises
      .filter((x) => x.day_id !== dayId)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))) {
      if (usados.has(e.exercise_id) || doPlano.has(e.exercise_id)) continue
      doPlano.add(e.exercise_id)
      const origem = dias.find((d) => d.id === e.day_id)
      const apelidos = catalogo.find((c) => c.id === e.exercise_id)?.aliases
      opcoes.push({
        key: e.id, name: e.name, aliases: apelidos,
        detail: origem ? `treino ${origem.label}` : null, fromPlan: true,
      })
    }
    for (const c of catalogo) {
      if (usados.has(c.id) || doPlano.has(c.id)) continue
      opcoes.push({
        key: chaveDoCatalogo(c.id), name: c.name, aliases: c.aliases,
        detail: MUSCLE_LABELS[c.primary_muscle as MuscleGroup] ?? null, fromPlan: false,
      })
    }
    return opcoes
  }, [pacote.exercises, catalogo, dias, dayId, exerciciosDoDia, exerciciosExtras])

  const indice = useMemo(
    () => overrideIndex(pacote.overrides as unknown as WorkoutWeekOverrideRow[]),
    [pacote.overrides]
  )

  const ultimaPorExercicio = useMemo(
    () => new Map<string, LastLoad>(pacote.last_sets.map((s) => [s.exercise_id, lastLoadFromServer(s)])),
    [pacote.last_sets]
  )

  // Rascunho: fechar a aba no meio do treino não pode custar o que já foi
  // marcado. Lido uma vez, e reconciliado com a prescrição vigente — o
  // treinador pode ter regravado o plano (o que troca TODOS os ids filhos)
  // enquanto o aluno treinava. Ver features/workout/studentDraft.ts.
  useEffect(() => {
    let vivo = true
    const readAccess = { ...access, parent: access }
    void (async () => {
      await studentDraftOperations.get(`${scope}:${plano.id}`)
      const conciliado = await readReconciledDraft(scope, plano.id, draftPlan.current, readAccess)
      if (!vivo) return
      if (conciliado) {
        const d = conciliado.draft
        if (d.dayId) setDayId(d.dayId)
        setSemana(d.weekNumber)
        setData(d.performedAt)
        setNotas(d.notes)
        // A sensação mora no rascunho desde a 0038, mas só a troca de sessão a
        // restaurava: reabrir a página perdia a carinha, e o autosave seguinte
        // gravava `feel: null` por cima dela.
        setSensacao(d.feel ?? null)
        setLinhas(d.rows)
        setExtras(d.extras ?? [])
        setClientRef(d.clientRef)
        revision.current = d.revision ?? 0
        revisions.current.set(d.clientRef, revision.current)
        setDirty(true)
        // O aviso só aparece quando houve remapeamento de verdade: dizer "o
        // treino mudou" a cada abertura ensinaria a ignorar o recado.
        if (conciliado.remapeado || conciliado.perdidas > 0) {
          setPlanoMudou(
            conciliado.perdidas > 0
              ? `Seu treinador atualizou este treino. O que você já tinha marcado foi mantido, menos ${conciliado.perdidas === 1 ? '1 série de um exercício que saiu' : `${conciliado.perdidas} séries de exercícios que saíram`} do plano.`
              : 'Seu treinador atualizou este treino. O que você já tinha marcado foi mantido.'
          )
        }
      }
      setRascunhoLido(true)
    })().catch((error) => {
      if (!vivo || !isStudentStorageAccessCurrent(access)) return
      // O rascunho é conveniência; treinar e concluir com internet não podem
      // depender dele. Antes, uma leitura que falhava deixava o formulário
      // inteiro desabilitado, inclusive o "Concluir treino", até recarregar.
      reportHandledError('treino:rascunho-ler', error)
      if (error instanceof StudentStorageError) setAparelhoFalhou(true)
      else setErro('Não foi possível recuperar o rascunho deste aparelho. Você pode registrar o treino normalmente.')
      setRascunhoLido(true)
    })
    return () => {
      vivo = false
      invalidateStudentStorageAccess(readAccess)
    }
  }, [plano.id, scope, access])

  // O pacote guardado no aparelho é exibido primeiro e o do servidor chega
  // depois: se o aluno ainda não escolheu semana nenhuma, o campo passa a
  // acompanhar a sugestão em vez de ficar em "—" com a explicação ao lado.
  // Só age sobre campo vazio e sem rascunho recuperado — escolha dele manda.
  useEffect(() => {
    if (semana != null || dirty || !rascunhoLido || sugestao == null) return
    setSemana(sugestao.week)
  }, [semana, dirty, rascunhoLido, sugestao])

  // Garante uma linha por série prescrita ao trocar de divisão/semana.
  useEffect(() => {
    if (!rascunhoLido) return
    setLinhas((anterior) => {
      const proximo = { ...anterior }
      for (const ex of exerciciosDoDia) {
        const efetiva = effectivePrescription(
          ex as unknown as WorkoutExerciseRow,
          overrideFor(indice, semana, ex.id)
        )
        proximo[ex.id] = reconcileSetRows(proximo[ex.id] ?? [], efetiva.skipped ? 0 : efetiva.sets)
      }
      // O avulso usa as séries prescritas na divisão de origem como ponto de
      // partida; override de semana não se aplica, porque ele não está sendo
      // feito no dia para o qual foi prescrito.
      for (const ex of exerciciosExtras) {
        proximo[ex.id] = reconcileSetRows(proximo[ex.id] ?? [], ex.sets)
      }
      return proximo
    })
  }, [exerciciosDoDia, exerciciosExtras, indice, semana, rascunhoLido, resetEpoch])

  // Autosave do rascunho. Grava exatamente o mesmo objeto do caminho explícito
  // (`draftAtual`): montar o payload à mão aqui já custou os `extras` — quem
  // adicionava um exercício avulso e fechava a aba antes de "Salvar progresso"
  // perdia a escolha na retomada, porque o campo simplesmente não era gravado.
  const draftRef = useRef(draftAtual)
  draftRef.current = draftAtual
  const persistRef = useRef(persistDraft)
  persistRef.current = persistDraft
  useEffect(() => {
    if (!rascunhoLido || !dirty || salvando !== null) return
    const id = setTimeout(() => {
      void persistRef.current(draftRef.current()).then(() => setAparelhoFalhou(false), (error) => {
        if (!isStudentStorageAccessCurrent(access)) return
        reportHandledError('treino:rascunho-gravar', error)
        if (error instanceof StudentStorageError) setAparelhoFalhou(true)
        else setErro(errorMessage(error, 'Não foi possível guardar o rascunho neste aparelho.'))
      })
    }, 500)
    return () => clearTimeout(id)
  }, [scope, clientRef, plano.id, dayId, semana, data, notas, sensacao, linhas, extras, rascunhoLido, dirty, salvando, access])

  // Descarga ao desmontar: o pacote novo que chega do servidor remonta esta
  // tela (a `key` acompanha os ids das divisões), e o debounce de 500 ms acima
  // podia ser cancelado antes de gravar. Sem isto, a reconciliação do rascunho
  // não teria o que reconciliar. `dirty` é o guarda: sessão concluída zera o
  // sinalizador em `reiniciar()`, então nada é ressuscitado.
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    return () => {
      switchGeneration.current += 1
      if (switchAccess.current) invalidateStudentStorageAccess(switchAccess.current)
      if (dirtyRef.current && !saving.current && isStudentStorageAccessCurrent(access)) {
        void persistRef.current(draftRef.current()).catch(() => undefined)
      }
    }
  }, [scope, access])

  // Celular bloqueado ou troca de app no meio da digitação: o debounce do autosave
  // só dispararia na volta, e o sistema pode encerrar a página antes disso.
  useEffect(() => {
    const aoEsconder = () => {
      if (document.visibilityState !== 'hidden') return
      if (!rascunhoLido || !dirtyRef.current || saving.current || !isStudentStorageAccessCurrent(access)) return
      void persistRef.current(draftRef.current()).catch(() => undefined)
    }
    document.addEventListener('visibilitychange', aoEsconder)
    return () => document.removeEventListener('visibilitychange', aoEsconder)
  }, [rascunhoLido, access])

  function setCelula(exId: string, i: number, campo: keyof Linha, valor: string | boolean) {
    setDirty(true)
    setLinhas((anterior) => {
      const rows = (anterior[exId] ?? []).slice()
      rows[i] = updateLogRow(rows[i], campo, valor)
      return { ...anterior, [exId]: rows }
    })
    if (campo !== 'done') return
    // Marcar a série feita é o instante em que o descanso começa; desmarcar a
    // série que está cronometrando cancela.
    if (valor === true) {
      const doDia = exerciciosDoDia.find((ex) => ex.id === exId)
      const avulso = doDia ? undefined : exerciciosExtras.find((ex) => ex.id === exId)
      const alvo = doDia
        ? effectivePrescription(
            doDia as unknown as WorkoutExerciseRow,
            overrideFor(indice, semana, doDia.id)
          ).restSeconds
        : avulso?.rest_seconds ?? null
      setCronometro({
        rowId: exId,
        index: i,
        name: (doDia ?? avulso)?.name ?? 'exercício',
        targetSeconds: alvo,
        startedAt: Date.now(),
      })
    } else {
      setCronometro((atual) => (atual?.rowId === exId && atual.index === i ? null : atual))
    }
  }

  // Grava o tempo medido no descanso da série que o iniciou. Marcar a série
  // seguinte sem passar por aqui só reinicia a contagem: o intervalo entre duas
  // séries feitas inclui a execução da segunda e não é descanso.
  function registrarDescanso() {
    if (!cronometro) return
    const visivel = [...exerciciosDoDia, ...exerciciosExtras].some((ex) => ex.id === cronometro.rowId)
      && (linhas[cronometro.rowId]?.length ?? 0) > cronometro.index
    if (visivel) {
      const segundos = Math.floor((Date.now() - cronometro.startedAt) / 1000)
      setCelula(cronometro.rowId, cronometro.index, 'rest', String(Math.max(0, Math.min(3600, segundos))))
    }
    setCronometro(null)
  }

  function addLinha(exId: string) {
    setDirty(true)
    setLinhas((anterior) => ({
      ...anterior,
      [exId]: [...(anterior[exId] ?? []), { weight: '', reps: '', rir: '', rest: '', failure: false }],
    }))
  }

  function adicionarExtra(exId: string) {
    if (!exId) return
    setDirty(true)
    setExtras((anterior) => (anterior.includes(exId) ? anterior : [...anterior, exId]))
  }

  function removerExtra(exId: string) {
    setDirty(true)
    // o cronômetro de uma série que saiu da sessão não tem onde gravar
    setCronometro((atual) => (atual?.rowId === exId ? null : atual))
    setExtras((anterior) => anterior.filter((id) => id !== exId))
    setLinhas((anterior) => {
      const proximo = { ...anterior }
      delete proximo[exId]
      return proximo
    })
  }

  const dia = dias.find((d) => d.id === dayId)

  // Progresso da sessão. A tela era um formulário longo em que nada
  // distinguia "série feita" de "campo ainda vazio".
  const progresso = useMemo(
    () =>
      tallySession(
        Object.fromEntries(
          [...exerciciosDoDia, ...exerciciosExtras].map((ex) => [ex.id, linhas[ex.id] ?? []])
        )
      ),
    [exerciciosDoDia, exerciciosExtras, linhas]
  )

  function draftAtual(nextRevision = revision.current): DraftSession {
    return {
      clientRef,
      revision: nextRevision,
      planId: plano.id,
      dayId,
      weekNumber: semana,
      performedAt: data,
      notes: notas,
      feel: sensacao,
      rows: linhas,
      extras,
      // rótulo da divisão + exercício do catálogo de cada linha: é o que
      // permite reencontrar esta sessão depois de o plano ser regravado
      identity: identidadeDaSessao(dias, dayId, linhas, pacote.exercises),
    }
  }

  function persistDraft(snapshot: DraftSession, required = false, reserve = false): Promise<number> {
    const key = `${scope}:${snapshot.planId}`
    const operation = (studentDraftOperations.get(key) ?? draftOperations.current).then(async () => {
      const base = revisions.current.get(snapshot.clientRef) ?? snapshot.revision
      const allocated = await (reserve ? reserveDraftRevision : writeDraft)(
        scope, { ...snapshot, revision: base }, required, access
      )
      revisions.current.set(snapshot.clientRef, allocated)
      if (draftRef.current().clientRef === snapshot.clientRef) revision.current = allocated
      return allocated
    })
    draftOperations.current = operation.catch(() => undefined)
    const settled = draftOperations.current
    studentDraftOperations.set(key, settled)
    void settled.then(() => {
      if (studentDraftOperations.get(key) === settled) studentDraftOperations.delete(key)
    })
    return operation
  }

  async function trocarSessao(nextDayId: string, nextDate: string) {
    if (!rascunhoLido || saving.current) return
    if (nextDayId === dayId && nextDate === data) return
    const generation = ++switchGeneration.current
    const readAccess = { ...access, parent: access }
    switchAccess.current = readAccess
    setSwitchingSession(true)
    try {
      if (dirty) await persistDraft(draftAtual(), true)
      else await draftOperations.current
      let reconciled: Awaited<ReturnType<typeof readReconciledDraft>> = null
      try {
        reconciled = await readReconciledDraft(scope, plano.id, draftPlan.current, readAccess, nextDayId, nextDate)
      } catch (error) {
        // Sem o aparelho não há rascunho da outra sessão para trazer, mas
        // trocar de divisão ou de data continua possível: ela começa vazia.
        if (!(error instanceof StudentStorageError)) throw error
        setAparelhoFalhou(true)
      }
      const target = reconciled?.draft
      if (generation !== switchGeneration.current) return
      setDayId(nextDayId)
      setData(nextDate)
      setSemana(target?.weekNumber ?? semanaSugerida)
      setNotas(target?.notes ?? '')
      setSensacao(target?.feel ?? null)
      setLinhas(target?.rows ?? {})
      setExtras(target?.extras ?? [])
      setClientRef(target?.clientRef ?? crypto.randomUUID())
      revision.current = target?.revision ?? 0
      if (target) revisions.current.set(target.clientRef, revision.current)
      setDirty(Boolean(target))
      setCronometro(null)
      setErro(null)
      setOk(null)
      setPlanoMudou(null)
      setResetEpoch((value) => value + 1)
    } catch (error) {
      if (generation === switchGeneration.current) {
        reportHandledError('treino:trocar-sessao', error)
        if (error instanceof StudentStorageError) {
          setAparelhoFalhou(true)
          setErro('Este aparelho não está guardando o rascunho. Conclua este treino antes de trocar de divisão ou de data, ou o que você digitou se perde.')
        } else setErro(errorMessage(error, 'Não foi possível guardar e trocar a sessão.'))
      }
    } finally {
      if (generation === switchGeneration.current) setSwitchingSession(false)
    }
  }

  // A data de uma sessão nova acompanha o dia. Ela ficava presa no dia em que
  // a tela abriu (ou em que o último treino foi concluído): com o app
  // instalado voltando do segundo plano dias depois, o treino de hoje era
  // gravado com a data antiga — e o servidor aceita até 7 dias para trás.
  // Sessão em andamento (rascunho) e data escolhida pelo aluno não mudam.
  const trocarSessaoRef = useRef(trocarSessao)
  trocarSessaoRef.current = trocarSessao
  // Uma tentativa por dia novo: se o aparelho não deixar ler o rascunho, o
  // erro aparece uma vez em vez de o efeito tentar de novo a cada render.
  const virouPara = useRef<string | null>(null)
  useEffect(() => {
    if (!rascunhoLido || dirty || dataEscolhida || switchingSession || salvando !== null) return
    if (data === hojeNoRelogio || virouPara.current === hojeNoRelogio) return
    virouPara.current = hojeNoRelogio
    void trocarSessaoRef.current(dayId, hojeNoRelogio)
  }, [rascunhoLido, dirty, dataEscolhida, switchingSession, salvando, data, dayId, hojeNoRelogio])

  async function salvar(concluir: boolean) {
    if (switchingSession || !rascunhoLido || saving.current) return
    setErro(null)
    setOk(null)
    setResumo(null)
    const erroDescanso = validateLogRows(Object.fromEntries(
      [...exerciciosDoDia, ...exerciciosExtras].map((ex) => [ex.id, linhas[ex.id] ?? []])
    ))
    if (erroDescanso) {
      setErro(erroDescanso)
      return
    }
    const sets = buildSets(linhas, [...exerciciosDoDia, ...exerciciosExtras])
    if (sets.length === 0) {
      setErro('Marque ao menos uma série com carga ou repetições.')
      return
    }

    saving.current = true
    onSavingChange(true)
    setSalvando(concluir ? 'concluir' : 'progresso')
    // A sessão enviada, para o resgate se o servidor responder que o link
    // deixou de valer: com o aparelho sem fila, é a única cópia que sobra.
    let enviada: QueuedSession | null = null
    try {
      // A reserva é uma transação IndexedDB: duas abas nunca recebem a mesma
      // revisão. No progresso ela é obrigatória, pois a mensagem promete que a
      // sessão poderá ser retomada mesmo se a aba fechar logo depois.
      const allocatedRevision = await persistDraft(draftAtual(), !concluir, true)

      const sessao: QueuedSession = {
        clientRef,
        revision: allocatedRevision,
        planId: plano.id,
        dayLabel: dia?.label ?? null,
        weekNumber: semana,
        performedAt: data,
        notes: notas.trim() || null,
        feel: sensacao,
        // "Continuar depois" guarda a sessão no servidor sem contá-la como
        // treino feito; concluir a marca como concluída (0039).
        inProgress: !concluir,
        sets,
        queuedAt: new Date().toISOString(),
      }
      enviada = sessao

      const result = await withStudentSyncLock(scope, async () => {
        let durableOutbox = false
        try {
          await enqueueSession(scope, sessao, access)
          durableOutbox = true
        } catch (storageError) {
          if (!(storageError instanceof StudentStorageError)) throw storageError
          // IndexedDB indisponível não impede o uso online. Se a rede também
          // falhar, o bloco abaixo exige a fila antes de confirmar o salvamento.
        }

        try {
          const enviado = await submitSession({
            token,
            clientRef: sessao.clientRef,
            revision: sessao.revision,
            planId: sessao.planId,
            dayLabel: sessao.dayLabel,
            weekNumber: sessao.weekNumber,
            performedAt: sessao.performedAt,
            notes: sessao.notes,
            feel: sessao.feel,
            inProgress: sessao.inProgress,
            sets,
          })
          if (enviado.stale) {
            throw new Error(enviado.corrected ? CORRECTED_SESSION_MESSAGE
              : 'Este treino tem um envio mais recente. Confira o histórico antes de salvar novamente.')
          }
          if (durableOutbox) await dequeueSession(scope, sessao.clientRef, false, access, sessao.revision)
          return { offline: false }
        } catch (error) {
          if (!isTransientStudentError(error)) {
            // Recusa definitiva sai da fila: ela não vai subir nunca. Link que
            // deixou de valer é outra coisa: a sessão fica para o resgate que
            // vem antes da purga. Tirá-la aqui apagava a única cópia do treino.
            if (durableOutbox && !isInvalidStudentLinkError(error)) {
              await dequeueSession(scope, sessao.clientRef, false, access, sessao.revision)
            }
            throw error
          }
          if (!durableOutbox) {
            await enqueueSession(scope, sessao, access)
            durableOutbox = true
          }
          return { offline: true }
        }
      })

      if (!isStudentStorageAccessCurrent(access)) return
      if (concluir) {
        try {
          await clearDraftSession(scope, plano.id, dayId, data, access, clientRef, allocatedRevision)
        } catch (storageError) {
          // O treino já está no servidor ou na fila. Um rascunho que o aparelho
          // não deixou apagar não pode transformar a conclusão em erro.
          if (!(storageError instanceof StudentStorageError)) throw storageError
        }
      }
      if (result.offline) {
        await onFilaMudou()
        onSemRede()
        setOk(
          concluir
            ? 'Treino concluído e salvo no aparelho. Será sincronizado automaticamente.'
            : 'Progresso salvo no aparelho. Você pode continuar o treino.'
        )
      } else {
        await onFilaMudou()
        setOk(
          concluir
            ? 'Treino concluído! Seu treinador já consegue ver.'
            : 'Progresso salvo. Você pode continuar o treino.'
        )
        if (concluir) onConcluidoOnline()
      }
      if (concluir) {
        // Antes de reiniciar, porque reiniciar() zera as linhas.
        setResumo({
          ...tallySession(
            Object.fromEntries(
              [...exerciciosDoDia, ...exerciciosExtras].map((ex) => [ex.id, linhas[ex.id] ?? []])
            )
          ),
          dayLabel: dia?.label ?? '',
          weekNumber: semana,
        })
        reiniciar()
      }
    } catch (error) {
      if (!isInvalidStudentLinkError(error)) reportHandledError(concluir ? 'treino:concluir' : 'treino:progresso', error)
      if (isInvalidStudentLinkError(error)) await onLinkInvalid(enviada ? [enviada] : [])
      else if (error instanceof StudentStorageError) {
        // O aparelho não guardou e não deu para entregar ao servidor. "Libere
        // o armazenamento" mandava a pessoa mexer no celular quando o que
        // resolve é tentar de novo com sinal, sem fechar a tela.
        setAparelhoFalhou(true)
        setErro(concluir
          ? 'Sem internet e sem conseguir guardar neste aparelho. Mantenha esta tela aberta e toque em Concluir treino de novo quando a conexão voltar.'
          : 'Este aparelho não conseguiu guardar o progresso. Para não perder o que você fez, conclua o treino com internet ou mantenha esta tela aberta.')
      } else setErro(errorMessage(error, 'Não foi possível salvar o treino no servidor nem neste aparelho. Mantenha esta tela aberta e tente novamente.'))
    } finally {
      saving.current = false
      onSavingChange(false)
      setSalvando(null)
    }
  }

  function reiniciar() {
    // A sessão que acabou de ser concluída conta para a próxima — pode ter sido
    // ela que fechou a semana — até o pacote refleti-la. Entra mesmo sem
    // semana anotada: a divisão sugerida também depende dela.
    const concluida: ConclusaoLocal = { performed_at: data, week_number: semana, client_ref: clientRef, plan_id: plano.id }
    const proximosLogs = [concluida, ...logsLocais.filter((log) => log.client_ref !== clientRef)]
    const pendentes = pendentesDe(proximosLogs)
    const nextDayId = suggestedWorkoutDayId(
      plano.weekly_schedule,
      dias,
      pacote.current_plan_sessions + pendentes.length
    )
    setConclusoesLocais((atuais) => [concluida, ...atuais.filter((log) => log.client_ref !== clientRef)])
    setDayId(nextDayId)
    setData(hoje())
    setDataEscolhida(false)
    setSemana(sugerirSemana(pendentes)?.week ?? semanaSugerida)
    setClientRef(crypto.randomUUID())
    revision.current = 0
    setNotas('')
    setSensacao(null)
    setLinhas({})
    setExtras([])
    setDirty(false)
    setCronometro(null)
    setPlanoMudou(null)
    setResetEpoch((value) => value + 1)
  }

  if (dias.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Este treino ainda não tem divisões.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {!rascunhoLido ? <p role="status" className="text-sm text-muted-foreground">Recuperando seu rascunho...</p> : null}
      <fieldset disabled={!rascunhoLido || switchingSession || salvando !== null} className="min-w-0 space-y-4">
      {planoMudou ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border bg-muted/50 p-2.5 text-xs"
        >
          <RefreshCw className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="flex-1">{planoMudou}</p>
          <button
            type="button"
            onClick={() => setPlanoMudou(null)}
            className="text-muted-foreground"
            aria-label="Fechar aviso de treino atualizado"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div>
        <p className="mb-1 text-sm font-medium">{plano.name}</p>
        <div className="flex flex-wrap gap-1.5">
          {dias.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => void trocarSessao(d.id, data)}
              disabled={switchingSession || salvando !== null}
              aria-pressed={dayId === d.id}
              className={`min-h-11 rounded-md border px-4 text-sm ${
                dayId === d.id
                  ? 'border-primary-solid bg-primary-solid text-primary-foreground'
                  : 'bg-background'
              }`}
            >
              {d.label}
              {d.name ? <span className="ml-1 opacity-80">{d.name}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="aluno-data" className="text-xs">
            Data
          </Label>
          <Input
            id="aluno-data"
            type="date"
            value={data}
            disabled={switchingSession || salvando !== null}
            onChange={(e) => {
              setDataEscolhida(true)
              void trocarSessao(dayId, e.target.value)
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="aluno-semana" className="text-xs">
            Semana
          </Label>
          <select
            id="aluno-semana"
            className={controlClass}
            value={semana ?? ''}
            disabled={switchingSession || salvando !== null}
            onChange={(e) => {
              setDirty(true)
              setSemana(e.target.value ? Number(e.target.value) : null)
            }}
          >
            <option value="">—</option>
            {Array.from({ length: plano.weeks + 1 }, (_, i) => i).map((n) => (
              <option key={n} value={n}>
                Semana {n}
                {pacote.weeks.find((w) => w.week_number === n)?.is_deload ? ' (deload)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* A semana escolhida aqui é a que traz a prescrição da semana (o que
          muda em séries, carga e descanso) e a que fica gravada no histórico.
          Derivar do calendário errava sempre que a vida real saía do papel —
          e errava calado. Agora o número se explica, e trocar é um clique. */}
      {sugestao ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{dicaSemanaAluno(sugestao)}</span>
          {semana !== sugestao.week ? (
            <button
              type="button"
              disabled={switchingSession || salvando !== null}
              className="rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              onClick={() => {
                setDirty(true)
                setSemana(sugestao.week)
              }}
            >
              Usar a semana {sugestao.week}
            </button>
          ) : sugestao.basis === 'advance' && sugestao.lastLoggedWeek != null ? (
            <button
              type="button"
              disabled={switchingSession || salvando !== null}
              className="rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              onClick={() => {
                setDirty(true)
                setSemana(sugestao.lastLoggedWeek)
              }}
            >
              Repetir a semana {sugestao.lastLoggedWeek}
            </button>
          ) : null}
        </p>
      ) : null}

      <PlanNotes
        planNotes={plano.notes}
        weekNumber={semana}
        weekLabel={pacote.weeks.find((w) => w.week_number === semana)?.label}
        weekNotes={pacote.weeks.find((w) => w.week_number === semana)?.notes}
      />

      <details className="rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Como registrar as séries?</summary>
        <p className="mt-2">
          Descanso: ao marcar a série feita, o cronômetro começa. Toque em "Começou a série" para
          anotar o tempo, ou digite os segundos. É opcional; 0 significa sem descanso. Marque Falha
          quando tentou e não conseguiu completar a repetição; RIR 0 sozinho não marca falha.
        </p>
      </details>

      {progresso.total > 0 ? (
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm">
              <span className="num text-2xl font-semibold">{progresso.done}</span>
              <span className="text-muted-foreground"> de {progresso.total} séries feitas</span>
            </span>
            {progresso.done > 0 ? (
              <span className="num text-base font-medium text-muted-foreground">
                {Math.round((progresso.done / progresso.total) * 100)}%
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                toque no número da série quando terminar
              </span>
            )}
          </div>
          <Ruler className="mt-2" value={progresso.done} total={progresso.total} label="Séries feitas no treino de hoje" />
        </div>
      ) : null}

      <div className="space-y-3">
        {/* Quem executa o treino é esta tela: se ela listar os exercícios de uma
            super-série soltos, a super-série não acontece. */}
        <GlossarioDoDia exercicios={exerciciosDoDia} indice={indice} semana={semana} />

        {toRowBlocks(exerciciosDoDia).map((block) => {
          const cartoes = block.items.map((ex) => {
          const override = overrideFor(indice, semana, ex.id)
          const efetiva = effectivePrescription(ex as unknown as WorkoutExerciseRow, override)
          const ultima = ultimaPorExercicio.get(ex.exercise_id)
          const tecnica = techniqueLabel(ex.technique)
          return (
            <div key={ex.id} className="rounded-md border bg-muted/20 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium">
                  {ex.name}
                  {tecnica ? (
                    <span className="ml-1.5 rounded bg-secondary px-1.5 py-0.5 text-xs font-medium text-secondary-foreground">
                      {tecnica}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatSetsReps(efetiva.sets, efetiva.reps)}
                  {efetiva.rir != null ? ` · RIR ${efetiva.rir}` : ''}
                </span>
              </div>
              {efetiva.restSeconds != null || ex.tempo ? (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {efetiva.restSeconds != null ? `descanso ${efetiva.restSeconds}s` : ''}
                  {efetiva.restSeconds != null && ex.tempo ? ' · ' : ''}
                  {ex.tempo ? `cadência ${ex.tempo}` : ''}
                </p>
              ) : null}
              {efetiva.notes ? (
                <p className="mt-1 text-xs text-muted-foreground">{efetiva.notes}</p>
              ) : null}
              <ExerciseDemoLink
                name={ex.name}
                video={videoOrSearch(ex.video_url, ex.name)}
              />

              {efetiva.skipped ? (
                <p className="mt-2 rounded bg-muted px-2 py-1 text-xs text-muted-foreground">
                  Nesta semana, não executar.
                </p>
              ) : (
                <>
                  <LastLoadLine last={ultima} repRange={parseRepRange(efetiva.reps)} targetRir={efetiva.rir} />

                  <div className="mt-2 max-w-md space-y-1">
                    <div className="grid grid-cols-[2.5rem_repeat(4,minmax(0,1fr))] items-center gap-1.5 text-center text-xs text-muted-foreground sm:gap-2">
                      <span />
                      <span>carga (kg)</span>
                      <span>reps</span>
                      <span>RIR</span>
                      <span>desc. (s)</span>
                    </div>
                    {(linhas[ex.id] ?? []).map((row, i) => (
                    <SetRowFields key={i} name={ex.name} index={i} row={row}
                      repsPlaceholder={efetiva.reps ?? '—'}
                      rirPlaceholder={efetiva.rir != null ? String(efetiva.rir) : '—'}
                      previous={previousSetAt(ultima, i)}
                      disabled={switchingSession || salvando !== null}
                      onChange={(field, value) => setCelula(ex.id, i, field, value)} />
                  ))}
                    <button
                      type="button"
                      className="flex min-h-11 items-center gap-1 rounded-md px-2 text-xs text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => addLinha(ex.id)}
                    >
                      + série
                    </button>
                  </div>
                </>
              )}
            </div>
          )
          })
          return block.kind == null ? (
            cartoes
          ) : (
            <GroupBlock key={block.key} kind={block.kind} size={block.items.length}>
              {cartoes}
            </GroupBlock>
          )
        })}

        {exerciciosExtras.map((ex) => {
          const ultima = ultimaPorExercicio.get(ex.exercise_id)
          const origem = dias.find((d) => d.id === ex.day_id)
          return (
            <div key={ex.id} className="rounded-md border border-dashed bg-muted/20 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium">
                  {ex.name}
                  <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold text-muted-foreground">
                    fora do treino de hoje{origem ? ` · do treino ${origem.label}` : ''}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => removerExtra(ex.id)}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Tirar ${ex.name} deste treino`}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <LastLoadLine last={ultima} suggest={false} />
              <div className="mt-2 max-w-md space-y-1">
                <div className="grid grid-cols-[2.5rem_repeat(4,minmax(0,1fr))] items-center gap-1.5 text-center text-xs text-muted-foreground sm:gap-2">
                  <span />
                  <span>carga (kg)</span>
                  <span>reps</span>
                  <span>RIR</span>
                  <span>desc. (s)</span>
                </div>
                {(linhas[ex.id] ?? []).map((row, i) => (
                    <SetRowFields key={i} name={ex.name} index={i} row={row}
                      repsPlaceholder={ex.reps ?? '—'}
                      rirPlaceholder={ex.rir != null ? String(ex.rir) : '—'}
                      previous={previousSetAt(ultima, i)}
                      disabled={switchingSession || salvando !== null}
                      onChange={(field, value) => setCelula(ex.id, i, field, value)} />
                  ))}
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-1 rounded-md px-2 text-xs text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => addLinha(ex.id)}
                >
                  + série
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Trocar de exercício na hora é rotina de academia: aparelho ocupado,
          dor no dia, fila. Sem esta saída, o que foi feito de verdade ficava
          fora do registro — ou pior, digitado na linha do exercício errado. */}
      {opcoesExtras.length > 0 ? (
        <StudentExtraPicker
          options={opcoesExtras}
          disabled={switchingSession || salvando !== null}
          onPick={adicionarExtra}
        />
      ) : null}

      {/* Um toque no lugar de digitar. O texto livre quase nunca era
          preenchido no meio da academia, e é justamente esse sinal — treino
          pesado demais, semana após semana — que antecede lesão e abandono. */}
      <div className="space-y-1.5">
        <span className="text-xs font-medium" id="aluno-sensacao-titulo">
          Como você se sentiu? (opcional)
        </span>
        <div className="flex gap-2" role="group" aria-labelledby="aluno-sensacao-titulo">
          {FEEL_OPTIONS.map((opcao) => {
            const ativa = sensacao === opcao.value
            const Icone = opcao.icon
            return (
              <button
                key={opcao.value}
                type="button"
                aria-pressed={ativa}
                aria-label={opcao.label}
                disabled={switchingSession || salvando !== null}
                onClick={() => {
                  setDirty(true)
                  setSensacao(ativa ? null : opcao.value)
                }}
                className={`flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-md border text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                  ativa ? 'border-primary-solid bg-primary-solid text-primary-foreground' : 'text-muted-foreground'
                }`}
              >
                <Icone className="size-5" aria-hidden="true" />
                {opcao.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="aluno-notas" className="text-xs">
          Quer contar alguma coisa? (opcional)
        </Label>
        <textarea
          id="aluno-notas"
          className={`${controlClass} min-h-16`}
          maxLength={600}
          value={notas}
          onChange={(e) => {
            setDirty(true)
            setNotas(e.target.value)
          }}
          placeholder="Dor, cansaço, algo que mudou..."
        />
      </div>

      {erro ? (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      ) : null}

      {resumo ? (
        <div className="rounded-md border border-success/30 bg-success/[0.07] p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Treino {resumo.dayLabel} concluído
              {resumo.weekNumber != null ? ` · semana ${resumo.weekNumber}` : ''}
            </p>
            <button
              type="button"
              onClick={() => setResumo(null)}
              aria-label="Fechar o resumo do treino"
              className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 text-sm tabular-nums">
            {resumo.logged} {resumo.logged === 1 ? 'série' : 'séries'} · {resumo.exercises}{' '}
            {resumo.exercises === 1 ? 'exercício' : 'exercícios'}
            {resumo.volumeKg > 0
              ? ` · ${resumo.volumeKg.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} kg levantados`
              : ''}
          </p>
          {/* Marcar a série como feita não basta para registrá-la: sem carga
              nem repetição não há o que guardar. Dizer isso aqui é melhor do
              que descartar em silêncio. */}
          {resumo.doneWithoutNumbers > 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {resumo.doneWithoutNumbers}{' '}
              {resumo.doneWithoutNumbers === 1
                ? 'série marcada ficou sem carga e repetições, então não entrou'
                : 'séries marcadas ficaram sem carga e repetições, então não entraram'}{' '}
              no registro.
            </p>
          ) : null}
          {ok ? <p className="mt-1 text-xs text-muted-foreground">{ok}</p> : null}
        </div>
      ) : ok ? (
        <p className="flex items-center gap-1.5 text-sm text-success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          {ok}
        </p>
      ) : null}

      <div className="space-y-2">
        <Button
          className="h-12 w-full text-base"
          onClick={() => void salvar(true)}
          disabled={salvando !== null || switchingSession}
        >
          {salvando === 'concluir' ? 'Concluindo...' : 'Concluir treino'}
        </Button>
        {/* O rascunho já é gravado sozinho a cada digitação. Este botão existe
            para quem quer a confirmação de que pode fechar a tela — e o texto
            abaixo diz o que ele faz, em vez de deixar o aluno na dúvida sobre
            perder o que digitou. */}
        <Button
          variant="ghost"
          className="h-10 w-full text-sm font-normal text-muted-foreground"
          onClick={() => void salvar(false)}
          disabled={salvando !== null || switchingSession}
        >
          {salvando === 'progresso' ? 'Salvando...' : 'Parar por aqui e continuar depois'}
        </Button>
        {aparelhoFalhou ? (
          <p role="status" className="rounded-md border border-amber-300/60 bg-amber-50 p-2 text-center text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
            Este aparelho não está guardando o que você digita. Conclua o treino com internet antes de fechar esta tela.
          </p>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            O que você digita já fica guardado neste aparelho, mesmo sem internet.
          </p>
        )}
      </div>
      </fieldset>

      {/* Fora do fieldset: o descanso continua correndo enquanto a sessão é
          enviada. O espaço reservado evita que a faixa fixa cubra os botões do
          fim da página. */}
      {cronometro ? (
        <>
          <div className="h-20" aria-hidden="true" />
          <RestTimerBar
            key={cronometro.startedAt}
            timer={cronometro}
            onRegister={registrarDescanso}
            onDiscard={() => setCronometro(null)}
          />
        </>
      ) : null}
    </div>
  )
}

function Historico({
  token,
  scope,
  access,
  onLinkInvalid,
  onEdited,
  planId,
  planWeeks,
  exerciseOptions,
}: {
  token: string
  scope: string
  access: StudentStorageAccess
  onLinkInvalid: () => Promise<void>
  onEdited: () => Promise<void>
  planId: string | null
  // Total do mesociclo por plano, para a correção limitar a semana.
  planWeeks: Record<string, number>
  exerciseOptions: { id: string; name: string; aliases?: string[] | null }[]
}) {
  const [sessoes, setSessoes] = useState<StudentHistorySession[] | null>(null)
  const [cursor, setCursor] = useState<StudentHistoryCursor | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [carregandoMais, setCarregandoMais] = useState(false)
  const [refreshing, setRefreshing] = useState(true)
  const [offline, setOffline] = useState(false)
  const [erroMais, setErroMais] = useState<string | null>(null)
  const [editing, setEditing] = useState<StudentHistorySession | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)
  const [openingEdit, setOpeningEdit] = useState<string | null>(null)
  const [editingOptions, setEditingOptions] = useState<{ id: string; name: string; aliases?: string[] | null }[]>([])
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    let vivo = true
    setRefreshing(true)
    void (async () => {
      const cache = await readCachedHistory(scope)
      if (vivo && cache) {
        setSessoes(cache.sessions)
        setCursor(cache.nextCursor)
        setCarregando(false)
      }
      try {
        const fresco = await getHistoryPageForLink(token, { limit: 30 })
        if (!vivo) return
        if (!fresco) {
          await onLinkInvalid()
          return
        }
        setSessoes(fresco.items)
        setCursor(fresco.next_cursor)
        await writeCachedHistory(scope, fresco.items, fresco.next_cursor, access)
        setOffline(false)
      } catch (error) {
        if (!vivo) return
        if (isInvalidStudentLinkError(error)) await onLinkInvalid()
        else setOffline(true)
      } finally {
        if (vivo) {
          setCarregando(false)
          setRefreshing(false)
        }
      }
    })()
    return () => {
      vivo = false
    }
  }, [token, scope, onLinkInvalid, refreshKey, access])

  async function abrirEdicao(session: StudentHistorySession) {
    if (openingEdit || !session.updated_at || session.source !== 'student') return
    setOpeningEdit(session.id)
    setErroMais(null)
    let options = session.plan_id === planId || !session.plan_id ? exerciseOptions : []
    try {
      if (session.plan_id && session.plan_id !== planId) {
        const cached = await readCachedPlan(scope, session.plan_id)
        options = [
          ...(cached?.exercises.map((ex) => ({ id: ex.exercise_id, name: ex.name })) ?? []),
          ...exerciseOptions,
        ]
        try {
          const original = await getPlanForLink(token, session.plan_id)
          if (original) {
            options = [
              ...original.exercises.map((ex) => ({ id: ex.exercise_id, name: ex.name })),
              ...exerciseOptions,
            ]
          }
        } catch (error) {
          if (isInvalidStudentLinkError(error)) throw error
          // Sem rede ainda é possível corrigir as séries já carregadas.
        }
      }
      if (!mounted.current) return
      setEditingOptions(options)
      setEditing(session)
      setSavedMessage(null)
    } catch (error) {
      if (isInvalidStudentLinkError(error)) await onLinkInvalid()
      else setErroMais(errorMessage(error, 'Não foi possível abrir a edição do treino.'))
    } finally {
      setOpeningEdit(null)
    }
  }

  async function salvarCorrecao(value: SessionEditValues) {
    if (!editing?.updated_at) throw new Error('Atualize o histórico antes de editar este treino.')
    try {
      const updated = await updateSessionForLink({
        token,
        logId: editing.id,
        expectedUpdatedAt: editing.updated_at,
        performedAt: value.performedAt,
        weekNumber: value.weekNumber,
        notes: value.notes,
        sets: value.sets.map((s) => ({ exercise_id: s.exerciseId, set_number: s.setNumber,
          weight_kg: s.weightKg, reps: s.reps, rir: s.rir,
          rest_seconds: s.restSeconds ?? null, reached_failure: s.reachedFailure ?? null })),
      })
      // Sair do aparelho ou revogar o link pode desmontar o histórico durante
      // a requisição. Sua resposta não pode repovoar o cache já apagado. O
      // acesso é conferido também: outra aba trocar o link o invalida na hora,
      // e a desmontagem pode chegar só depois da resposta (o CI pegou isso).
      if (!mounted.current || !isStudentStorageAccessCurrent(access)) return
      const next = (sessoes ?? []).map((session) => session.id === updated.id ? updated : session)
      setSessoes(next)
      setEditing(null)
      setSavedMessage('Correções salvas no treino.')
      await writeCachedHistory(scope, next, cursor, access)
      // A data participa da paginação: recarregar a primeira página evita
      // manter um cursor antigo depois de mover uma sessão para outra data.
      setRefreshKey((key) => key + 1)
      await onEdited()
    } catch (error) {
      if (isInvalidStudentLinkError(error)) await onLinkInvalid()
      throw error
    }
  }

  async function carregarMais() {
    if (!cursor || carregandoMais || refreshing || !sessoes) return
    setCarregandoMais(true)
    setErroMais(null)
    try {
      const pagina = await getHistoryPageForLink(token, { limit: 30, cursor })
      if (!mounted.current || !isStudentStorageAccessCurrent(access)) return
      if (!pagina) {
        await onLinkInvalid()
        return
      }
      const ids = new Set(sessoes.map((sessao) => sessao.id))
      const merged = [...sessoes, ...pagina.items.filter((sessao) => !ids.has(sessao.id))]
      setSessoes(merged)
      setCursor(pagina.next_cursor)
      setOffline(false)
      await writeCachedHistory(scope, merged, pagina.next_cursor, access)
    } catch (error) {
      if (isInvalidStudentLinkError(error)) await onLinkInvalid()
      else {
        setOffline(true)
        setErroMais(errorMessage(error, 'Não foi possível carregar sessões mais antigas.'))
      }
    } finally {
      setCarregandoMais(false)
    }
  }

  if (carregando) return <ListSkeleton label="Carregando o histórico" avatar={false} />

  if (!sessoes || sessoes.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          {offline
            ? 'Sem internet e sem histórico salvo neste aparelho.'
            : 'Nenhum treino registrado ainda. O primeiro aparece aqui.'}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-3">
      {savedMessage ? <p role="status" className="text-sm text-primary">{savedMessage}</p> : null}
      {editing ? (
        <SessionEditForm performedAt={editing.performed_at} notes={editing.notes}
          weekNumber={editing.week_number}
          planWeeks={editing.plan_id ? planWeeks[editing.plan_id] ?? null : null}
          exerciseOptions={editingOptions}
          sets={editing.sets.map((s) => ({ exerciseId: s.exercise_id, exerciseName: s.exercise_name,
            setNumber: s.set_number, weightKg: s.weight_kg, reps: s.reps, rir: s.rir,
            restSeconds: s.rest_seconds, reachedFailure: s.reached_failure }))}
          onSave={salvarCorrecao} onCancel={() => setEditing(null)} />
      ) : null}
      {offline ? (
        <p className="text-xs text-muted-foreground">
          Sem internet: mostrando o que estava salvo no aparelho.
        </p>
      ) : null}
      {erroMais ? (
        <p role="alert" className="text-xs text-destructive">
          {erroMais}
        </p>
      ) : null}
      {sessoes.map((s) => (
        <div key={s.id} className="rounded-md border p-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium">
              {s.day_label ? `Treino ${s.day_label}` : 'Treino'} · {dataBr(s.performed_at)}
            </span>
            <span className="text-xs text-muted-foreground">
              {s.source === 'trainer'
                ? 'registrado pelo treinador'
                : s.in_progress === true
                  ? 'não concluído'
                  : null}
            </span>
          </div>
          <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
            <span>
              {s.plan_name}
              {s.week_number != null ? ` · semana ${s.week_number}` : ''}
            </span>
            {s.feel != null ? (
              <>
                <span aria-hidden="true">·</span>
                <SessionFeel feel={s.feel} />
              </>
            ) : null}
          </p>
          <div className="mt-1.5">
            <SessionSets
              sets={s.sets.map((x) => ({
                exerciseName: x.exercise_name,
                setNumber: x.set_number,
                weightKg: x.weight_kg,
                reps: x.reps,
                rir: x.rir,
                restSeconds: x.rest_seconds,
                reachedFailure: x.reached_failure,
              }))}
            />
          </div>
          {s.notes ? <p className="mt-1 text-xs italic text-muted-foreground">{s.notes}</p> : null}
          {s.source === 'student' ? (
            <div className="mt-2">
              <Button type="button" size="sm" variant="outline" disabled={!s.updated_at || refreshing || openingEdit !== null}
                onClick={() => void abrirEdicao(s)}>
                {openingEdit === s.id ? 'Abrindo...' : 'Editar treino'}
              </Button>
              {!s.updated_at ? <p className="mt-1 text-xs text-muted-foreground">Conecte-se à internet para atualizar e editar este registro.</p> : null}
            </div>
          ) : null}
        </div>
      ))}
      {cursor && !refreshing ? (
        <Button
          className="w-full"
          variant="outline"
          disabled={carregandoMais}
          onClick={() => void carregarMais()}
        >
          {carregandoMais ? 'Carregando...' : 'Carregar sessões anteriores'}
        </Button>
      ) : null}
    </div>
  )
}

function Anteriores({
  token,
  scope,
  access,
  pacote,
  onLinkInvalid,
}: {
  token: string
  scope: string
  access: StudentStorageAccess
  pacote: StudentWorkout
  onLinkInvalid: () => Promise<void>
}) {
  const [aberto, setAberto] = useState<string | null>(null)
  const [detalhe, setDetalhe] = useState<StudentPlanDetail | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const pedidoAtual = useRef(0)
  useEffect(() => () => { pedidoAtual.current += 1 }, [])

  async function abrir(planId: string) {
    if (aberto === planId) {
      pedidoAtual.current += 1
      setAberto(null)
      return
    }
    const pedido = ++pedidoAtual.current
    setAberto(planId)
    setDetalhe(null)
    setErro(null)
    setCarregando(true)
    const cache = await readCachedPlan(scope, planId)
    if (pedido !== pedidoAtual.current || !isStudentStorageAccessCurrent(access)) return
    if (cache) setDetalhe(cache)
    let planUnavailable = false
    try {
      const fresco = await getPlanForLink(token, planId)
      if (pedido !== pedidoAtual.current || !isStudentStorageAccessCurrent(access)) return
      if (fresco) {
        setDetalhe(fresco)
        await writeCachedPlan(scope, planId, fresco, access)
      } else {
        planUnavailable = true
        setDetalhe(null)
        await removeCachedPlan(scope, planId, access)
        const acesso = await getWorkoutForLink(token)
        if (pedido !== pedidoAtual.current || !isStudentStorageAccessCurrent(access)) return
        if (!acesso || isStudentLinkExpired(acesso.link_expires_at)) {
          await onLinkInvalid()
          return
        }
        setErro('Este treino anterior não está mais disponível.')
      }
    } catch (error) {
      if (isInvalidStudentLinkError(error)) await onLinkInvalid()
      else if (pedido === pedidoAtual.current && (planUnavailable || !cache)) {
        setErro(
          planUnavailable
            ? 'Este treino deixou de estar disponível; tente novamente quando houver internet.'
            : 'Sem internet para abrir este treino agora.'
        )
      }
    } finally {
      if (pedido === pedidoAtual.current) setCarregando(false)
    }
  }

  if (pacote.history_plans.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          Você ainda não tem treinos anteriores.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-2">
      {pacote.history_plans.map((p) => (
        <div key={p.id} className="rounded-md border">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 p-2.5 text-left"
            onClick={() => void abrir(p.id)}
            aria-expanded={aberto === p.id}
          >
            <span>
              <span className="block text-sm font-medium">{p.name}</span>
              <span className="block text-xs text-muted-foreground">
                {p.starts_on ? `início ${dataBr(p.starts_on)} · ` : ''}
                {p.weeks} {p.weeks === 1 ? 'semana' : 'semanas'} · {p.sessions}{' '}
                {p.sessions === 1 ? 'treino registrado' : 'treinos registrados'}
              </span>
            </span>
            <span className="text-xs text-muted-foreground">{aberto === p.id ? '−' : '+'}</span>
          </button>

          {aberto === p.id ? (
            <div className="border-t p-2.5">
              {carregando && !detalhe ? (
                <p className="text-xs text-muted-foreground">Carregando...</p>
              ) : erro ? (
                <p className="text-xs text-muted-foreground">{erro}</p>
              ) : detalhe ? (
                <PlanoResumo detalhe={detalhe} />
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function PlanoResumo({ detalhe }: { detalhe: StudentPlanDetail }) {
  const dias = detalhe.days.slice().sort((a, b) => a.position - b.position)
  return (
    <div className="space-y-2.5">
      {dias.map((d) => {
        const blocos = toRowBlocks(
          detalhe.exercises
            .filter((e) => e.day_id === d.id)
            .sort((a, b) => a.position - b.position)
        )
        return (
          <div key={d.id}>
            <p className="text-xs font-medium">
              Treino {d.label}
              {d.name ? ` · ${d.name}` : ''}
            </p>
            <ul className="mt-0.5 space-y-0.5">
              {blocos.map((bloco) => (
                <li key={bloco.items[0].id} className="text-xs text-muted-foreground">
                  {/* Resumo de plano antigo: o rótulo do bloco entra uma vez, na
                      frente dos membros, em vez de repetir por linha. */}
                  {bloco.kind ? (
                    <span className="font-medium text-primary">
                      {groupLabel(bloco.kind, bloco.items.length)}:{' '}
                    </span>
                  ) : null}
                  {bloco.items
                    .map(
                      (e) =>
                        `${e.name}: ${formatSetsReps(e.sets, e.reps)}${
                          e.rir != null ? ` · RIR ${e.rir}` : ''
                        }`
                    )
                    .join(' + ')}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
