import { Check } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DecimalInput } from '@/components/DecimalInput'
import type { LogRow } from './logRows'
import { previousSetParts, type PreviousSet } from './lastLoad'

// Uma série da sessão em execução. É o componente que a mão suada usa no meio
// da academia, então os alvos são de 44 px e o número da série é, ele mesmo, o
// botão de "feita": marcar não custa um campo a mais na linha, e a linha
// inteira muda de cor para dizer o que já passou.
export function SetRowFields({
  name, index, row, onChange, repsPlaceholder = '—', rirPlaceholder = '—',
  restPlaceholder = '—', disabled = false, markable = true, previous = null,
}: {
  name: string
  index: number
  row: LogRow
  onChange: (field: keyof LogRow, value: string | boolean) => void
  repsPlaceholder?: string
  rirPlaceholder?: string
  restPlaceholder?: string
  disabled?: boolean
  /**
   * Marcar "feita" só faz sentido enquanto a sessão está acontecendo. Na
   * correção de uma sessão já enviada o número volta a ser só o número.
   */
  markable?: boolean
  /**
   * A série de mesmo número da última sessão (0048), com o descanso (0054).
   * Fica na linha de baixo, nas três colunas à esquerda do "Falha", que já
   * existia: com duas colunas o descanso quebrava em três linhas no celular.
   */
  previous?: PreviousSet | null
}) {
  const number = index + 1
  const done = row.done === true
  const anterior = previous ? previousSetParts(previous) : null
  return (
    <div
      className={`grid grid-cols-[2.75rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.85fr)] items-center gap-x-1.5 gap-y-0.5 rounded-lg py-0.5 transition-colors sm:gap-x-2 ${
        done ? 'bg-mark/[0.07]' : ''
      }`}
    >
      {markable ? (
      <button
        type="button"
        aria-label={`Série ${number} de ${name} feita`}
        aria-pressed={done}
        disabled={disabled}
        onClick={() => onChange('done', !done)}
        className={`num grid h-12 w-11 place-items-center justify-self-center rounded-lg border text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
          done
            ? 'border-mark bg-mark text-white'
            : 'border-input text-muted-foreground hover:border-foreground/40 hover:text-foreground'
        }`}
      >
        {done ? <Check className="size-5" aria-hidden="true" /> : number}
      </button>
      ) : (
        <span className="num text-center text-sm text-muted-foreground">{number}</span>
      )}
      <DecimalInput aria-label={`Carga da série ${number} de ${name}`} className="num h-12 w-full min-w-0 px-1 text-center text-xl font-semibold md:text-xl placeholder:text-base placeholder:font-normal"
        placeholder="kg" value={row.weight} disabled={disabled} onValueChange={(value) => onChange('weight', value)} />
      <Input aria-label={`Repetições da série ${number} de ${name}`} className="num h-12 w-full min-w-0 px-1 text-center text-xl font-semibold md:text-xl placeholder:text-base placeholder:font-normal"
        type="number" inputMode="numeric" min={0} max={100} step={1} placeholder={repsPlaceholder}
        value={row.reps} disabled={disabled} onChange={(e) => onChange('reps', e.target.value)} />
      <DecimalInput aria-label={`RIR da série ${number} de ${name}`} className="num h-12 w-full min-w-0 px-1 text-center text-base md:text-base"
        placeholder={rirPlaceholder} value={row.rir} disabled={disabled || row.failure === true}
        onValueChange={(value) => onChange('rir', value)} />
      <Input aria-label={`Descanso da série ${number} de ${name}`} className="num h-12 w-full min-w-0 px-1 text-center text-base md:text-base"
        type="number" inputMode="numeric" min={0} max={3600} step={1} placeholder={restPlaceholder}
        value={row.rest ?? ''} disabled={disabled} onChange={(e) => onChange('rest', e.target.value)} />
      {anterior ? (
        <span className="col-span-3 col-start-2 row-start-2 pl-1 text-xs leading-tight text-muted-foreground [font-variant-numeric:tabular-nums]">
          última: {anterior.serie}
          {anterior.descanso ? (
            <>
              {' '}
              <span className="whitespace-nowrap">· {anterior.descanso}</span>
            </>
          ) : null}
        </span>
      ) : null}
      <label className="col-start-5 row-start-2 flex min-h-11 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
        <input type="checkbox" className="size-5 accent-mark" checked={row.failure === true}
          aria-label={`Falha na série ${number} de ${name}`} disabled={disabled}
          onChange={(e) => onChange('failure', e.target.checked)} />
        Falha
      </label>
    </div>
  )
}
