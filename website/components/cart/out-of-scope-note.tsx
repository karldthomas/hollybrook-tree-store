/** Communicates that payment, tax, shipping, and delivery are outside this prototype. */
import { Info } from 'lucide-react'

export function OutOfScopeNote() {
  return (
    <p className="flex gap-2 rounded-lg bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
      <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>
        <span className="font-medium text-foreground">Taxes, shipping, and payment are out of scope.</span> Totals shown
        are merchandise only. Trees are paid for and picked up at the lot.
      </span>
    </p>
  )
}
