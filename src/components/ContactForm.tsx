import { useState, type FormEvent } from 'react'
import { Bug, CheckCircle2, Lightbulb, Loader2, MessageCircleQuestion, Send } from 'lucide-react'
import { FORMSPREE_FORM_ID } from '../data/site'

/*
 * The contact form. It sends through Formspree, which emails the message on, so no address is
 * shown on the site and there's no server of our own. Only what the visitor types is sent.
 */

const TOPICS = [
  { id: 'error', label: 'Report an error', icon: Bug },
  { id: 'question', label: 'Ask a question', icon: MessageCircleQuestion },
  { id: 'idea', label: 'Suggest a sign or idea', icon: Lightbulb },
] as const
type Topic = (typeof TOPICS)[number]['id']

const field =
  'w-full rounded-2xl border border-line-strong bg-bg px-4 py-3 text-[16px] text-ink placeholder:text-ink-soft/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30'
const label = 'flex flex-col gap-1.5 text-[15px] font-bold'

export function ContactForm() {
  const [topic, setTopic] = useState<Topic>('error')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const ready = Boolean(FORMSPREE_FORM_ID)

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready || state === 'sending') return
    const form = e.currentTarget
    const data = new FormData(form)
    data.set('topic', TOPICS.find((t) => t.id === topic)!.label)
    data.set('_subject', `Haath · ${TOPICS.find((t) => t.id === topic)!.label}: ${String(data.get('subject')).trim()}`)
    setState('sending')
    try {
      const res = await fetch(`https://formspree.io/f/${FORMSPREE_FORM_ID}`, {
        method: 'POST',
        body: data,
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) throw new Error(String(res.status))
      form.reset()
      setState('sent')
    } catch {
      setState('failed')
    }
  }

  if (state === 'sent') {
    return (
      <div className="flex flex-col items-center gap-3 rounded-[28px] border border-line bg-surface p-10 text-center" role="status">
        <CheckCircle2 size={40} className="text-primary" aria-hidden />
        <h3 className="font-serif text-2xl font-bold">Thank you! Your message was sent</h3>
        <p className="max-w-md text-[16px] text-ink-soft">I’ll reply to your email as soon as I can.</p>
        <button type="button" onClick={() => setState('idle')} className="mt-2 font-bold text-ink underline underline-offset-4">
          Send another message
        </button>
      </div>
    )
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-5 rounded-[28px] border border-line bg-surface p-6 sm:p-8">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-bold">What’s it about?</legend>
        <div className="flex flex-wrap gap-2">
          {TOPICS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={topic === t.id}
              onClick={() => setTopic(t.id)}
              className={`flex min-h-11 items-center gap-2 rounded-full border px-4 text-[15px] font-bold ${
                topic === t.id ? 'border-ink bg-ink text-bg' : 'border-line-strong text-ink hover:bg-surface-2'
              }`}
            >
              <t.icon size={17} aria-hidden />
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className={label}>
          Your email
          <input name="email" type="email" required autoComplete="email" className={field} placeholder="you@example.com" />
        </label>
        <label className={label}>
          Subject
          <input
            name="subject"
            required
            maxLength={120}
            className={field}
            placeholder={
              topic === 'error' ? 'e.g. Letter A isn’t detected' : topic === 'question' ? 'e.g. How do I sign “water”?' : 'e.g. Add family signs'
            }
          />
        </label>
      </div>

      {topic === 'error' && (
        <div className="grid gap-5 sm:grid-cols-2">
          <label className={label}>
            Which page?
            <select name="page" className={field} defaultValue="Translate">
              <option>Translate</option>
              <option>Learn</option>
              <option>Home page</option>
              <option>Other</option>
            </select>
          </label>
          <label className={label}>
            <span>
            Which sign? <span className="font-medium text-ink-soft">(optional)</span>
          </span>
            <input name="sign" className={field} placeholder="e.g. A, Good night" />
          </label>
        </div>
      )}

      <label className={label}>
        Message
        <textarea
          name="message"
          required
          rows={5}
          className={`${field} resize-y`}
          placeholder={
            topic === 'error'
              ? 'What happened, and what did you expect? Your device and browser help too.'
              : topic === 'question'
                ? 'Ask anything about Haath or Indian Sign Language.'
                : 'Which sign or feature would you like to see?'
          }
        />
      </label>

      {/* Spam trap: people never see or fill this; bots do */}
      <input type="text" name="_gotcha" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={!ready || state === 'sending'}
          className="flex min-h-13 items-center gap-2 rounded-full bg-accent px-7 text-[17px] font-bold text-on-accent disabled:opacity-50"
        >
          {state === 'sending' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
          {state === 'sending' ? 'Sending…' : 'Send message'}
        </button>
        {!ready && <span className="text-[15px] font-bold text-ink-soft">The contact form is coming soon</span>}
        {state === 'failed' && (
          <span className="text-[15px] font-bold text-heading-accent" role="alert">
            Couldn’t send. Check your internet and try again.
          </span>
        )}
      </div>
      <p className="text-[13px] text-ink-soft">
        Messages are delivered by Formspree. Your email is only used to reply to you and is never shared.
      </p>
    </form>
  )
}
