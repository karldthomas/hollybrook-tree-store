'use client'

/** Accessible quantity control shared by catalog and cart workflows. */
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface QuantityStepperProps {
  id: string
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
  hideLabel?: boolean
  className?: string
}

export function QuantityStepper({
  id,
  label,
  value,
  min,
  max,
  onChange,
  disabled,
  hideLabel,
  className,
}: QuantityStepperProps) {
  const clamp = (next: number) => Math.max(min, Math.min(max, next))

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className={cn('text-sm font-medium', hideLabel && 'sr-only')}>
        {label}
      </label>
      <div className="flex h-10 items-center rounded-lg border bg-background">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-full rounded-r-none"
          onClick={() => onChange(clamp(value - 1))}
          disabled={disabled || value <= min}
          aria-label={`Decrease ${label.toLowerCase()}`}
        >
          <Minus aria-hidden="true" />
        </Button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const parsed = Number.parseInt(event.target.value, 10)
            if (!Number.isNaN(parsed)) onChange(clamp(parsed))
          }}
          className="h-full w-12 border-x bg-transparent text-center text-sm font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-full rounded-l-none"
          onClick={() => onChange(clamp(value + 1))}
          disabled={disabled || value >= max}
          aria-label={`Increase ${label.toLowerCase()}`}
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
