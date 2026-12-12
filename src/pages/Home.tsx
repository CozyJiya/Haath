import {
  ArrowRight,
  BookOpen,
  Bug,
  Camera,
  Captions,
  CheckCircle2,
  Clock,
  Hand,
  Lock,
  Mail,
  MessageCircleQuestion,
  Sparkles,
} from 'lucide-react'
import { SiteHeader } from '../components/ui'
import { CONTACT_EMAIL } from '../data/site'
import { href } from '../lib/router'

const STEPS = [
  { icon: Camera, title: 'Turn on your camera', text: 'Haath runs in your browser. Nothing to install, no account, and your video never leaves your device.' },
  { icon: Hand, title: 'Sign in front of it', text: 'It follows 21 points on each hand, so it can read one-handed and two-handed ISL signs.' },
  { icon: Captions, title: 'See it and hear it', text: 'Your signs appear as subtitles in English and Hindi, and Haath can read them out loud.' },
]

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const NUMBERS = '123456789'.split('')
const GREETINGS = [
  'Hello',
  'How are you?',
  'Alright',
  'Good morning',
  'Good afternoon',
  'Good evening',
  'Good night',
  'Thank you',
  'Pleased',
]
const NEXT = ['Family', 'Colours', 'Days of the week', 'Emergency signs']
const LATER = ['Food words', 'Short sentences', 'The number 0', 'Smoother letter animations']

const chip = 'rounded-full border border-line bg-surface px-3 py-1 text-[15px] font-medium'

function Contact() {
  const mail = (subject: string, body: string) =>
    `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const cards = [
    {
      icon: Bug,
      title: 'Found a mistake?',
      text: 'A sign it gets wrong, an animation that looks off, or something that doesn’t work. Tell me and I’ll fix it.',
      cta: 'Report an error',
      link: mail(
        'Haath: error report',
        'Which page (Translate or Learn):\nWhich sign:\nWhat happened:\nWhat you expected:\nDevice and browser:\n',
      ),
    },
    {
      icon: MessageCircleQuestion,
      title: 'Have a question?',
      text: 'About Indian Sign Language, how Haath works, a sign you’d like added, or anything else.',
      cta: 'Ask a question',
      link: mail('Haath: question', ''),
    },
  ]
  return (
    <section id="contact" aria-labelledby="contact-title" className="flex scroll-mt-6 flex-col gap-8">
      <div className="flex flex-col gap-3">
        <h2 id="contact-title" className="font-serif text-[clamp(32px,4vw,48px)] font-bold">
          Get in touch
        </h2>
        <p className="max-w-2xl text-[17px] leading-relaxed text-ink-soft">
          Haath is a student project and gets better with every report. Errors, questions and ideas are all welcome.
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {cards.map((c) => (
          <div key={c.title} className="flex flex-col items-start gap-4 rounded-[28px] border border-line bg-surface p-7">
            <span className="flex size-12 items-center justify-center rounded-full bg-surface-2">
              <c.icon size={22} aria-hidden />
            </span>
            <h3 className="text-[22px] font-bold">{c.title}</h3>
            <p className="text-[16px] leading-relaxed text-ink-soft">{c.text}</p>
            {CONTACT_EMAIL ? (
              <a
                href={c.link}
                className="mt-auto flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 font-bold text-bg no-underline"
              >
                <Mail size={18} aria-hidden />
                {c.cta}
              </a>
            ) : (
              <p className="mt-auto rounded-full bg-surface-2 px-4 py-2 text-[15px] font-bold text-ink-soft">
                Contact details coming soon
              </p>
            )}
          </div>
        ))}
      </div>
      {CONTACT_EMAIL && (
        <p className="text-[15px] text-ink-soft">
          Or write directly to{' '}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-ink">
            {CONTACT_EMAIL}
          </a>
        </p>
      )}
    </section>
  )
}

export default function Home() {
  return (
    <div className="bg-bg p-3 sm:p-5">
      <SiteHeader />

      <main className="mx-auto flex max-w-[1160px] flex-col gap-24 pt-12 pb-16 sm:pt-16">
        {/* Hero */}
        <section className="flex flex-col items-center py-6 text-center sm:py-12">
          <div className="flex max-w-[760px] flex-col items-center gap-6">
            <span className="flex items-center gap-2 rounded-full bg-surface-2 px-3.5 py-1.5 text-sm font-bold text-ink">
              <Sparkles size={15} className="text-heading-accent" aria-hidden />
              Early version · new signs coming soon
            </span>
            <h1 className="font-serif text-[clamp(48px,8vw,96px)] leading-[1.02] font-bold tracking-tight">
              Sign it. See it. <span className="text-heading-accent">Say it.</span>
            </h1>
            <p className="max-w-[580px] text-[20px] leading-relaxed text-ink-soft">
              Haath turns Indian Sign Language into text and speech using just your webcam. And it teaches you to sign,
              one sign at a time.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <a
                href={href('translate')}
                className="flex min-h-14 items-center gap-2 rounded-full bg-accent px-7 text-lg font-bold text-on-accent no-underline"
              >
                Start translating
                <ArrowRight size={20} aria-hidden />
              </a>
              <a
                href={href('learn')}
                className="flex min-h-14 items-center gap-2 rounded-full border-2 border-ink px-7 text-lg font-bold text-ink no-underline hover:bg-surface"
              >
                <BookOpen size={20} aria-hidden />
                Learn ISL
              </a>
            </div>
            <p className="flex items-center gap-2 text-[15px] font-medium text-ink-soft">
              <Lock size={16} aria-hidden />
              Free · No sign-up · Your video stays on your device
            </p>
          </div>
        </section>

        {/* How it works */}
        <section aria-labelledby="how" className="flex flex-col gap-8">
          <h2 id="how" className="font-serif text-[clamp(32px,4vw,48px)] font-bold">
            How it works
          </h2>
          <ol className="grid gap-5 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-col gap-3 rounded-[28px] border border-line bg-surface p-7">
                <span className="flex items-center gap-3">
                  <span className="flex size-12 items-center justify-center rounded-full bg-surface-2">
                    <s.icon size={22} aria-hidden />
                  </span>
                  <span className="font-serif text-lg font-bold text-heading-accent">Step {i + 1}</span>
                </span>
                <h3 className="text-[22px] font-bold">{s.title}</h3>
                <p className="text-[16px] leading-relaxed text-ink-soft">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Two modes */}
        <section aria-labelledby="modes" className="flex flex-col gap-8">
          <h2 id="modes" className="font-serif text-[clamp(32px,4vw,48px)] font-bold">
            Two ways to use Haath
          </h2>
          <div className="grid gap-5 md:grid-cols-2">
            <a
              href={href('translate')}
              className="group flex min-h-[300px] flex-col justify-between gap-8 rounded-[32px] bg-[#3E5F66] p-8 text-[#FBF6EC] no-underline"
            >
              <Captions size={44} strokeWidth={1.6} aria-hidden />
              <div className="flex flex-col gap-3">
                <h3 className="font-serif text-4xl font-bold">Translate</h3>
                <p className="max-w-md text-[17px] leading-relaxed">
                  A full-screen camera with live subtitles. Sign, and your words appear underneath, ready to copy or speak
                  out loud.
                </p>
                <span className="mt-2 flex items-center gap-2 font-bold">
                  Open Translate <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden />
                </span>
              </div>
            </a>
            <a
              href={href('learn')}
              className="group flex min-h-[300px] flex-col justify-between gap-8 rounded-[32px] bg-[#CA7C4C] p-8 text-[#2B160F] no-underline"
            >
              <BookOpen size={44} strokeWidth={1.6} aria-hidden />
              <div className="flex flex-col gap-3">
                <h3 className="font-serif text-4xl font-bold">Learn</h3>
                <p className="max-w-md text-[17px] leading-relaxed">
                  Watch each sign on the right, copy it on your camera on the left, and Haath tells you when you’ve got it
                  right.
                </p>
                <span className="mt-2 flex items-center gap-2 font-bold">
                  Start learning <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden />
                </span>
              </div>
            </a>
          </div>
        </section>

        {/* What it knows, and what's coming */}
        <section aria-labelledby="signs" className="flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <h2 id="signs" className="font-serif text-[clamp(32px,4vw,48px)] font-bold">
              More signs are on the way
            </h2>
            <p className="max-w-2xl text-[17px] leading-relaxed text-ink-soft">
              Haath is an early version. It learns from open Indian Sign Language datasets, and new signs are added as
              they’re trained. Here’s where it is today.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex flex-col gap-5 rounded-[28px] border border-line bg-surface p-7">
              <h3 className="flex items-center gap-2.5 text-[22px] font-bold">
                <CheckCircle2 size={22} className="text-primary" aria-hidden />
                Knows today
              </h3>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-bold tracking-wide text-ink-soft uppercase">Alphabet</span>
                <div className="flex flex-wrap gap-1.5">
                  {LETTERS.map((l) => (
                    <span key={l} className="flex size-9 items-center justify-center rounded-xl bg-surface-2 font-serif font-bold">
                      {l}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-bold tracking-wide text-ink-soft uppercase">Numbers</span>
                <div className="flex flex-wrap gap-1.5">
                  {NUMBERS.map((n) => (
                    <span key={n} className="flex size-9 items-center justify-center rounded-xl bg-surface-2 font-serif font-bold">
                      {n}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[14px] font-bold tracking-wide text-ink-soft uppercase">Greetings</span>
                <div className="flex flex-wrap gap-2">
                  {GREETINGS.map((g) => (
                    <span key={g} className={chip}>
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-3 rounded-[28px] bg-primary p-7 text-on-primary">
                <h3 className="flex items-center gap-2.5 text-[22px] font-bold">
                  <Sparkles size={22} aria-hidden />
                  Coming next
                </h3>
                <p className="text-[15px] leading-relaxed opacity-90">Everyday words, from the next open ISL datasets.</p>
                <div className="flex flex-wrap gap-2">
                  {NEXT.map((g) => (
                    <span key={g} className="rounded-full bg-on-primary/15 px-3 py-1 text-[15px] font-medium">
                      {g}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 rounded-[28px] border border-dashed border-line-strong p-7">
                <h3 className="flex items-center gap-2.5 text-[22px] font-bold">
                  <Clock size={22} className="text-heading-accent" aria-hidden />
                  Later
                </h3>
                <div className="flex flex-wrap gap-2">
                  {LATER.map((g) => (
                    <span key={g} className={chip}>
                      {g}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <Contact />

        {/* Closing call to action */}
        <section className="flex flex-col items-center gap-5 rounded-[32px] bg-[#3E5F66] px-6 py-14 text-center text-[#FBF6EC]">
          <h2 className="max-w-2xl font-serif text-[clamp(30px,3.6vw,44px)] leading-tight font-bold">
            Try your first sign today
          </h2>
          <p className="max-w-xl text-[17px] leading-relaxed opacity-90">
            Start with the alphabet: learn A, then spell your name on the Translate page.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <a
              href={href('learn')}
              className="flex min-h-14 items-center gap-2 rounded-full bg-accent px-7 text-lg font-bold text-on-accent no-underline"
            >
              Learn the alphabet
              <ArrowRight size={20} aria-hidden />
            </a>
            <a
              href={href('translate')}
              className="flex min-h-14 items-center gap-2 rounded-full border-2 border-[#FBF6EC] px-7 text-lg font-bold text-[#FBF6EC] no-underline hover:bg-white/10"
            >
              Start translating
            </a>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-3 border-t border-line py-6 text-[15px] text-ink-soft">
        <span>
          <span className="font-serif font-bold text-ink">Haath</span> · हाथ means “hand”
        </span>
        <span className="flex flex-wrap items-center gap-4">
          <span>Your camera video stays on your device.</span>
          <button
            type="button"
            onClick={() => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })}
            className="font-bold text-ink underline underline-offset-4"
          >
            Contact
          </button>
        </span>
        <p className="w-full text-[13px]">
          Alphabet and number signs learned from{' '}
          <a href="https://www.kaggle.com/datasets/prathumarikeri/indian-sign-language-isl" target="_blank" rel="noreferrer">
            Indian Sign Language (ISL)
          </a>{' '}
          by Prathum Arikeri, licensed{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">
            CC BY-SA 4.0
          </a>
          . The sign pack built from it is shared under the same licence. Greetings learned from{' '}
          <a href="https://zenodo.org/records/4010759" target="_blank" rel="noreferrer">
            INCLUDE
          </a>{' '}
          (Sridhar et al., AI4Bharat), licensed{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
          .
        </p>
      </footer>
    </div>
  )
}
