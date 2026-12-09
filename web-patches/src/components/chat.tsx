import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { Camera, Image as ImageIcon, MessageCircle, Send } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

// Photos are shrunk in the browser so they upload fast on a mobile connection.
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/jpeg', 0.8),
  )
}

type Props = { requestId: Id<'requests'>; workerId: Id<'users'> }

export function Chat({ requestId, workerId }: Props) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const list = useQuery(api.app.messages, open ? { requestId, workerId } : 'skip')
  const send = useMutation(api.app.sendMessage)
  const upload = useMutation(api.app.generateUploadUrl)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [list?.length])

  async function submit(photo?: File) {
    const body = text.trim()
    if (!body && !photo) return
    setBusy(true)
    setError('')
    try {
      let storageId: Id<'_storage'> | undefined
      if (photo) {
        const blob = await shrink(photo)
        const res = await fetch(await upload(), { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob })
        if (!res.ok) throw new Error('upload')
        storageId = ((await res.json()) as { storageId: Id<'_storage'> }).storageId
      }
      const r = await send({ requestId, workerId, text: body || undefined, photo: storageId })
      if (r.ok) setText('')
      else setError(r.message)
    } catch {
      setError('Could not send, check your connection')
    }
    setBusy(false)
  }

  if (!open)
    return (
      <button type="button" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-2 font-semibold" onClick={() => setOpen(true)}>
        <MessageCircle className="size-5" aria-hidden /> Chat and photos
      </button>
    )

  return (
    <div className="space-y-2 rounded-2xl border border-border bg-background p-3">
      <div className="flex items-center justify-between">
        <p className="font-bold">Chat</p>
        <button type="button" className="text-sm underline" onClick={() => setOpen(false)}>Close</button>
      </div>
      <div className="max-h-72 space-y-2 overflow-y-auto" role="log" aria-live="polite">
        {list && !list.length && <p className="text-sm text-muted-foreground">No messages yet. Describe the problem or send a photo.</p>}
        {list?.map((m) => (
          <div key={m._id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] space-y-1 rounded-2xl px-3 py-2 ${m.mine ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}>
              {m.photoUrl && (
                <a href={m.photoUrl} target="_blank" rel="noreferrer">
                  <img src={m.photoUrl} alt="Photo" className="max-h-52 rounded-xl" loading="lazy" />
                </a>
              )}
              {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-border bg-card" aria-label="Take a photo">
          <Camera className="size-5" aria-hidden />
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void submit(f) }} />
        </label>
        <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-border bg-card" aria-label="Choose a photo">
          <ImageIcon className="size-5" aria-hidden />
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void submit(f) }} />
        </label>
        <input
          className="min-w-0 flex-1 rounded-2xl border border-input bg-card px-3 py-2.5 outline-none focus:ring-2 focus:ring-primary"
          placeholder="Message"
          maxLength={500}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void submit() }}
        />
        <button type="button" className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground disabled:opacity-50" disabled={busy || !text.trim()} onClick={() => void submit()} aria-label="Send">
          <Send className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  )
}
