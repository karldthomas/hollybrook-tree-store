/** Static storefront introduction and navigation into the catalog. */
import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function Hero() {
  return (
    <section className="border-b bg-card">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 md:py-20">
        <div className="flex flex-col items-start gap-6">
          <p className="rounded-full bg-secondary px-3 py-1 text-xs font-medium tracking-wide text-secondary-foreground">
            Family-run since 1987 · Lot open through Dec 23
          </p>
          <h1 className="text-4xl leading-tight font-semibold text-balance sm:text-5xl">
            Fresh-cut Christmas trees, reserved before you arrive.
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-pretty text-muted-foreground">
            Choose your fir online, and it&apos;ll be tagged with your name and waiting at the lot. Pay and pick up in
            person.
          </p>
          <Link href="#trees" className={cn(buttonVariants(), 'h-11 px-5 text-base')}>
            Browse Christmas Trees
            <ArrowDown aria-hidden="true" />
          </Link>
        </div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border">
          <Image
            src="/images/tree-lot-hero.png"
            alt="Rows of fresh-cut fir trees leaning on wooden racks at the Hollybrook lot"
            fill
            priority
            sizes="(min-width: 768px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
      </div>
    </section>
  )
}
