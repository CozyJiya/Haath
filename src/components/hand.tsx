export type V = [number, number]

/** Each finger as a chain of landmarks from the knuckle out, with its own colour. */
export const FINGERS = [
  { name: 'Thumb', color: 'var(--finger-thumb)', chain: [1, 2, 3, 4] },
  { name: 'Index', color: 'var(--finger-index)', chain: [5, 6, 7, 8] },
  { name: 'Middle', color: 'var(--finger-middle)', chain: [9, 10, 11, 12] },
  { name: 'Ring', color: 'var(--finger-ring)', chain: [13, 14, 15, 16] },
  { name: 'Little', color: 'var(--finger-little)', chain: [17, 18, 19, 20] },
] as const
const PALM = [0, 1, 5, 9, 13, 17]

const path = (pts: V[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('')

/**
 * One hand (21 points already in SVG space): a soft palm, and each finger in its colour.
 * With `flesh`, a solid hand silhouette (palm and rounded fingers) sits behind the lines,
 * so it reads as a hand rather than a wire skeleton.
 */
export function HandShape({ pts, width, opacity = 1, flesh = false }: { pts: V[]; width: number; opacity?: number; flesh?: boolean }) {
  if (opacity <= 0.01) return null
  const palmPath = path(PALM.map((j) => pts[j])) + 'Z'
  return (
    <g strokeLinecap="round" strokeLinejoin="round" opacity={opacity}>
      {flesh && (
        // Drawn solid inside one translucent group, so overlapping parts don't look blotchy
        <g opacity={0.3} stroke="var(--palm)" fill="var(--palm)">
          <path d={palmPath} strokeWidth={width * 2.6} />
          {FINGERS.map((f) => (
            <path
              key={f.name}
              d={path([pts[f.chain[0] === 1 ? 2 : f.chain[0]], ...f.chain.slice(1).map((j) => pts[j])])}
              strokeWidth={width * (f.name === 'Thumb' ? 3.2 : f.name === 'Little' ? 2.5 : 2.9)}
              fill="none"
            />
          ))}
        </g>
      )}
      <path
        d={palmPath}
        fill={flesh ? 'none' : 'var(--palm)'}
        fillOpacity={0.18}
        stroke="var(--palm)"
        strokeOpacity={0.55}
        strokeWidth={width * 0.55}
      />
      {FINGERS.map((f) => (
        <g key={f.name}>
          <path d={path([pts[f.chain[0] === 1 ? 0 : f.chain[0]], ...f.chain.map((j) => pts[j])])} stroke={f.color} strokeWidth={width} fill="none" />
          <circle cx={pts[f.chain[3]][0]} cy={pts[f.chain[3]][1]} r={width * 0.85} fill={f.color} />
        </g>
      ))}
    </g>
  )
}
