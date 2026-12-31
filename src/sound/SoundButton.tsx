import { useSound } from './engine'

export function SoundButton({ className }: { className: string }) {
  const [on, toggle] = useSound()
  return (
    <button
      type="button"
      data-sound
      aria-label="Sound"
      aria-pressed={on}
      title={on ? 'Turn sound off' : 'Turn sound on'}
      onClick={toggle}
      className={`grid size-11 cursor-pointer place-items-center rounded-full active:scale-90 ${className}`}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 9v6h4l5 4V5L8 9z" />
        <path d={on ? 'M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11' : 'm17 9.5 5 5m0-5-5 5'} />
      </svg>
    </button>
  )
}
