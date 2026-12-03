import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge taught about FraudShield's custom utilities (see src/index.css) so they are not
 * mistaken for colour classes and silently dropped.
 */
const twMerge = extendTailwindMerge<'bg-pattern' | 'num' | 'text-gradient' | 'edge'>({
  extend: {
    theme: {
      shadow: ['card', 'pop', 'glow', 'glow-danger'],
    },
    classGroups: {
      'bg-pattern': ['bg-grid'],
      num: ['num'],
      'text-gradient': ['text-gradient-brand'],
      edge: ['edge-highlight'],
    },
  },
})

/**
 * Compose class names. `clsx` handles conditionals; `tailwind-merge` resolves conflicts so a
 * caller's `className="p-0"` reliably overrides a component's default `p-5`.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
