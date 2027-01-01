import { useState } from 'react'
import { listedStadiums as STADIUMS } from '../stadiums/catalog'
import { CountryFlag } from './Flags'

/** Grounds with a page of their own; vite.config.ts writes the file that serves it. */
const OWN_PATH = ['allianz-arena-munich']
const FONT = { fontFamily: "'DM Serif Display', serif" }

/** A real link, so keyboard, middle-click and focus work. The page reloads so only this stadium's code loads. */
const href = (slug: string) => {
  const q = new URLSearchParams(location.search)
  const own = OWN_PATH.includes(slug)
  if (!own) q.set('stadium', slug)
  q.set('view', 'afternoon')
  return `${import.meta.env.BASE_URL}${own ? slug : ''}?${q}`
}

/** Landing page: the grounds split the screen edge to edge, the hovered one widens. Stacked on upright screens. */
export default function Landing() {
  const [hot, setHot] = useState<string | null>(null)
  return (
    <div className="relative h-svh overflow-hidden bg-[#05070f] text-white [--slant:4vw]">
      <ul className="flex size-full flex-col gap-1 landscape:flex-row landscape:gap-0">
        {STADIUMS.map((s, i) => {
          const first = i === 0
          const last = i === STADIUMS.length - 1
          // the seam between two grounds is slanted: top right to bottom left
          const clip = `polygon(${first ? '0' : 'var(--slant)'} 0, 100% 0, ${last ? '100%' : 'calc(100% - var(--slant))'} 100%, 0 100%)`
          const on = () => setHot(s.slug)
          const off = () => setHot(null)
          return (
            <li
              key={s.slug}
              className={`materialize relative min-h-0 min-w-0 basis-0 transition-[flex-grow] duration-700 ease-[cubic-bezier(.32,.72,0,1)] motion-reduce:transition-none landscape:[clip-path:var(--clip)] ${first ? '' : 'landscape:ml-[calc(4px-var(--slant))]'}`}
              style={{ flexGrow: hot === s.slug ? 1.3 : 1, '--clip': clip } as React.CSSProperties}
              onPointerEnter={on}
              onPointerLeave={off}
              onFocus={on}
              onBlur={off}
            >
              <a
                href={href(s.slug)}
                className="group relative block size-full overflow-hidden outline-none"
              >
                <img
                  src={`${import.meta.env.BASE_URL}previews/${s.slug}.webp`}
                  alt={`${s.name} in 3D from above`}
                  width={1324}
                  height={1000}
                  className={`absolute inset-0 size-full object-cover object-center transition duration-700 group-hover:scale-105 motion-reduce:transition-none ${hot === null ? 'brightness-110' : hot === s.slug ? 'brightness-125' : 'brightness-[0.4]'}`}
                />
                <div className="absolute inset-0 bg-[linear-gradient(rgb(5_7_15/0.8),transparent_28%,transparent_52%,rgb(5_7_15/0.94))]" />
                <div
                  className={`absolute bottom-4 right-4 left-5 md:bottom-12 md:left-14 short:bottom-3 transition-opacity duration-700 ${hot && hot !== s.slug ? 'opacity-40' : ''} ${first ? '' : 'landscape:left-[calc(var(--slant)*0.35+0.75rem)]'} ${last ? '' : 'landscape:right-[calc(var(--slant)+0.25rem)]'}`}
                >
                  {/* shortcut: sized in vw so the longest name fits its narrowed third of three grounds, between the slanted
                      edges (the right one cuts in by nearly --slant down here), revisit for a fourth */}
                  <h2
                    className="whitespace-nowrap text-[calc(min(7vw,2.5rem)+2px)] leading-tight landscape:text-[min(2.4vw,calc(2.2vw+2px),calc(2.75rem+2px))]"
                    style={FONT}
                  >
                    {s.name}
                  </h2>
                  <p className="mt-2 flex items-center gap-3 text-sm md:mt-3 short:mt-1">
                    <CountryFlag code={s.flag} className="h-6 w-auto shrink-0" />
                    {s.city} · {s.stands.length} stands
                  </p>
                  <span className="mt-3 inline-block rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#05070f] group-focus-visible:ring-4 group-focus-visible:ring-[#ffb066] md:mt-5 short:mt-2 short:py-1.5">
                    Let’s go <span aria-hidden>→</span>
                  </span>
                </div>
              </a>
            </li>
          )
        })}
      </ul>
      <header className="pointer-events-none absolute inset-x-0 top-0 px-4 pt-4 text-center [text-shadow:0_2px_12px_rgb(0_0_0/0.8)] md:pt-8 short:pt-2">
        <h1 className="text-3xl leading-none md:text-4xl short:text-2xl" style={FONT}>
          Seat<span className="text-[#ffb066]">Insight</span>
        </h1>
        <p className="mt-2 text-sm opacity-85 short:hidden">
          See the view from your seat before you book
        </p>
      </header>
    </div>
  )
}
