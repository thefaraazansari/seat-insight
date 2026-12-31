import { SEATS, STANDS, stadium } from '../stadiums/current'
import { useStadium } from '../store/useStadium'
import { Collapse } from './Collapse'
import { PanelToggle } from './PanelToggle'
import { PRIMARY } from './styles'

const n = (x: number) => x.toLocaleString(stadium.numberLocale)
const total = (i: number) => SEATS[i].total.reduce((a, b) => a + b, 0)

/** Stand order in the list: stadiums.json `listOrder` by name, any stand it leaves out last. */
const ORDER = [
  ...stadium.listOrder.map((nm) => STANDS.findIndex((s) => s.name === nm)).filter((i) => i >= 0),
  ...STANDS.map((s) => s.id).filter((i) => !stadium.listOrder.includes(STANDS[i].name)),
]

function Overview() {
  const hovered = useStadium((s) => s.hoveredStand)
  const { hoverStand, focusStand } = useStadium.getState()
  const cap = STANDS.reduce((a, s) => a + total(s.id), 0)
  return (
    <>
      <p className="px-1.5 text-sm leading-relaxed text-mute">
        <b className="text-ink">{n(cap)}</b> seats across {STANDS.length} stands. Hover a stand to
        preview, click to open it.
      </p>
      {/* one swipeable row on phones, a grid on wider screens */}
      <ul className="flex gap-1.5 overflow-x-auto md:grid md:grid-cols-4">
        {ORDER.map((id) => STANDS[id]).map((s) => (
          <li key={s.id} className="shrink-0">
            <button
              onMouseEnter={() => hoverStand(s.id)}
              onMouseLeave={() => hoverStand(null)}
              onClick={() => focusStand(s.id)}
              className={`w-full cursor-pointer rounded-2xl border bg-ink/5 px-3 py-3 text-left text-ink transition active:scale-[.97] ${hovered === s.id ? 'border-accent' : 'border-transparent hover:border-accent'}`}
            >
              {/* four across: the seat count sits under the name until there is room beside it */}
              <div className="flex items-center justify-between gap-2 whitespace-nowrap text-sm font-medium md:flex-col md:items-start md:gap-0.5 md:text-xs lg:text-sm min-[74rem]:flex-row min-[74rem]:items-center min-[74rem]:justify-between">
                <span className="flex items-center gap-2">
                  <i className="size-2.5 rounded-full" style={{ background: s.color }} />
                  {s.name}
                </span>
                <span className="text-xs text-mute md:pl-4.5 min-[74rem]:pl-0">
                  {n(total(s.id))} seats
                </span>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** The card sits along the bottom of the screen in every view; App places it. */
const CARD = 'glass materialize pointer-events-auto mx-auto w-full min-w-0 rounded-[28px] p-3'

function StandCard({ stand }: { stand: number }) {
  const block = useStadium((st) => st.activeBlock)
  const { backToStadium, backToStand } = useStadium.getState()
  return (
    <aside
      key={stand}
      className={`${CARD} flex max-w-3xl flex-col gap-3 md:flex-row md:items-center md:justify-between`}
    >
      <div className="px-1.5">
        <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <i className="size-3 rounded-full" style={{ background: STANDS[stand].color }} />
          {STANDS[stand].name}
          <span className="ml-auto text-xs font-medium text-mute md:ml-2">
            {n(total(stand))} seats
          </span>
        </h2>
        <h1 className="text-xs font-semibold tracking-wide text-accent uppercase">
          {stadium.shortName ?? stadium.name} · {stadium.city}
        </h1>
      </div>
      <div className="md:w-64">
        <button onClick={block ? backToStand : backToStadium} className={PRIMARY}>
          {block ? 'Choose different block' : 'Choose different stand'}
        </button>
      </div>
    </aside>
  )
}

export function SidePanel() {
  const mode = useStadium((s) => s.mode)
  const active = useStadium((s) => s.activeStand)
  const open = useStadium((s) => s.panelOpen)
  if (mode === 'seat') return null
  if (mode === 'stand' && active !== null) return <StandCard stand={active} />
  return (
    <aside className={`${CARD} flex max-h-[40vh] max-w-6xl flex-col overflow-y-auto`}>
      <Collapse
        open={open}
        draggable
        header={
          <div className="flex items-center justify-between gap-3 px-1.5">
            <h1 className="text-accent">
              <span
                className="text-xl tracking-[-0.01em] md:text-2xl"
                style={{ fontFamily: "'DM Serif Display', serif" }}
              >
                {stadium.shortName ?? stadium.name}
              </span>
              <span className="ml-2 text-xs font-semibold tracking-wide uppercase">
                {stadium.city}
              </span>
            </h1>
            <PanelToggle flip />
          </div>
        }
      >
        <div className="flex flex-col gap-3 pt-3">
          <Overview />
        </div>
      </Collapse>
    </aside>
  )
}
