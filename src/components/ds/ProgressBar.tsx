import { useId } from 'react'
import { ds } from '@theme/ds'
import { PENDING } from '@/lib/glyphs'
import { Num } from './Num'

// Obligation progress bar (B-3, DS-01, DS-03): one labelled share of a licence
// obligation, for example how much of an export obligation is met. The caller works
// out the percent; this only clamps it to 0..100 and shows whole percents (99.6 is
// 99, so a bar is full only when the obligation is). Grey below 100%, the success
// colour at 100%; teal is for actions only, so it is never used here. With no value
// yet it shows the en dash and an empty track and says it is busy, never "0%".
// Modelled on the UsageMeter track and fill in plan.tsx.

export interface ProgressBarProps {
  /** What the bar measures, shown above it and naming the progressbar. */
  label: string
  /** 0..100, computed by the caller. null or undefined until it has loaded. */
  percent: number | null | undefined
  /** The spoken value when "45%" is not enough. Defaults to "45%". */
  valueText?: string
}

export function ProgressBar({ label, percent, valueText }: ProgressBarProps) {
  const labelId = useId()
  const loaded = typeof percent === 'number' && Number.isFinite(percent)
  const value = loaded ? Math.floor(Math.min(100, Math.max(0, percent))) : 0
  const complete = loaded && value >= 100

  const trackStyle = {
    height: '4px',
    borderRadius: ds.radius.base,
    background: ds.colors.meter.track,
    overflow: 'hidden',
  } as const

  return (
    <div>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          columnGap: ds.spacing.md,
          rowGap: ds.spacing.xs,
          marginBottom: ds.spacing.sm,
          fontFamily: ds.fontFamily.ui,
          color: ds.colors.text,
        }}
      >
        <span id={labelId} style={{ fontSize: ds.fontSize.caption, fontWeight: ds.fontWeight.strong }}>
          {label}
        </span>
        <span data-part="figure" style={{ fontSize: ds.fontSize.body }}>
          <Num>{loaded ? `${value}%` : PENDING}</Num>
        </span>
      </div>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-busy={loaded ? undefined : true}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={loaded ? value : undefined}
        aria-valuetext={loaded ? (valueText ?? `${value}%`) : 'Loading'}
        style={trackStyle}
      >
        <div
          data-part="fill"
          data-tone={loaded ? (complete ? 'success' : 'neutral') : undefined}
          style={{
            width: `${value}%`,
            height: '100%',
            borderRadius: ds.radius.base,
            background: !loaded ? undefined : complete ? ds.colors.status.done.text : ds.colors.meter.normal,
          }}
        />
      </div>
    </div>
  )
}
