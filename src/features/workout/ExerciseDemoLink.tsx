import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpRight, Clapperboard, LoaderCircle, Play, Search, WifiOff, X } from 'lucide-react'
import { useReturnFocus } from '@/lib/useReturnFocus'
import { cn } from '@/lib/utils'
import { exerciseDemoUrl, youtubePlayerLinks, type ExerciseVideo } from './demo'

function ExerciseVideoDialog({ name, embed, watch, onClose }: {
  name: string
  embed: string
  watch: string
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [online, setOnline] = useState(() => navigator.onLine)
  const [loaded, setLoaded] = useState(false)
  useReturnFocus(true)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    const reconnect = () => setOnline(true)
    const disconnect = () => {
      setOnline(false)
      setLoaded(false)
    }
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', disconnect)
    return () => {
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', disconnect)
    }
  }, [])

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-x-0 top-auto bottom-0 mx-auto max-h-[96dvh] w-dvw max-w-full overflow-y-auto overscroll-contain rounded-t-2xl border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-xs sm:inset-0 sm:m-auto sm:w-[calc(100%-3rem)] sm:max-w-[clamp(20rem,calc((100dvh-9rem)*16/9),48rem)] sm:rounded-2xl"
    >
      <header className="flex items-center gap-3 px-4 py-3 sm:px-6 sm:py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
          <Clapperboard className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">Demonstração</p>
          <h2 id={titleId} className="text-base leading-tight font-semibold wrap-break-word sm:text-xl">{name}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar vídeo"
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
          <X className="size-5" aria-hidden />
        </button>
      </header>

      <div className="relative grid aspect-video min-h-[200px] w-full place-items-center bg-zinc-950 text-zinc-100">
        {online ? (
          <>
            {!loaded && <span role="status" className="flex items-center gap-2 text-sm">
              <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden /> Carregando vídeo…
            </span>}
            {/* O YouTube exige Referer. Enviar só a origem preserva o caminho privado do treino. */}
            <iframe
              src={embed}
              title={`Demonstração de ${name}`}
              referrerPolicy="strict-origin"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              onLoad={() => setLoaded(true)}
              className={cn('absolute inset-0 size-full border-0', !loaded && 'opacity-0')}
            />
          </>
        ) : (
          <div role="status" className="space-y-1 px-4 text-center">
            <WifiOff className="mx-auto mb-3 size-6 text-zinc-400" aria-hidden />
            <p className="text-sm font-semibold">Você está sem internet</p>
            <p className="text-xs text-zinc-300">O vídeo vai carregar quando a conexão voltar.</p>
          </div>
        )}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-x-3 px-4 pt-1 pb-[max(.25rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-1.5">
        <button type="button" onClick={onClose}
          className="min-h-11 rounded-md text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          Voltar ao exercício
        </button>
        {online && <a href={watch} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring">
          Abrir no YouTube <ArrowUpRight className="size-3.5" aria-hidden />
        </a>}
      </footer>
    </dialog>,
    document.body
  )
}

export function ExerciseDemoLink({ name, video, iconOnly = false }: {
  name: string
  video: ExerciseVideo
  iconOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const links = useMemo(() => video.kind === 'search' ? null : youtubePlayerLinks(video.url), [video.kind, video.url])
  const actionClass = cn(
    'inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-md text-xs font-medium focus-visible:outline-2 focus-visible:outline-ring',
    iconOnly && 'size-11'
  )

  if (!links) {
    const title = `Buscar vídeo no YouTube para “${name}”`
    return (
      <a href={exerciseDemoUrl(name)} target="_blank" rel="noopener noreferrer" title={title} aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className={cn(actionClass, 'px-2 text-muted-foreground hover:bg-accent hover:text-foreground')}>
        <Search className="size-3.5" aria-hidden /> {!iconOnly && 'Buscar vídeo no YouTube'}
      </a>
    )
  }

  const title = `Ver vídeo de “${name}”`
  return (
    <>
      <button type="button" aria-haspopup="dialog" title={title} aria-label={title}
        onClick={(event) => {
          event.stopPropagation()
          setOpen(true)
        }}
        className={cn(actionClass, 'px-1 text-foreground hover:bg-accent', !iconOnly && 'pr-2')}>
        <span className="grid size-6 place-items-center rounded-full bg-primary-solid text-primary-foreground">
          <Play className="ml-px size-3 fill-current" aria-hidden />
        </span>
        {!iconOnly && 'Ver vídeo'}
      </button>
      {open && <ExerciseVideoDialog key={links.embed} name={name} {...links} onClose={() => setOpen(false)} />}
    </>
  )
}
