import type { ComponentProps } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { cn } from './cn'

/** Shared field chrome for Input / Select / Textarea. */
const FIELD_BASE =
  'w-full rounded-lg border bg-surface-2 text-sm text-fg placeholder:text-fg-subtle transition-[border-color,box-shadow] duration-150 ' +
  'hover:border-primary-400/40 focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-400/30 ' +
  'disabled:cursor-not-allowed disabled:opacity-50'

function fieldState(invalid?: boolean) {
  return invalid
    ? 'border-danger-400/70 focus:border-danger-400 focus:ring-danger-400/30'
    : 'border-line-strong'
}

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'> {
  /** Red border + aria-invalid. `Field` sets this automatically when it has an `error`. */
  invalid?: boolean
  leftIcon?: LucideIcon
  /** Right-aligned unit/suffix text, e.g. "s" (no currency: the dataset does not state one). */
  suffix?: string
  inputSize?: 'sm' | 'md'
  /** Monospace + tabular numerals — use for amounts, feature values, IDs. */
  numeric?: boolean
}

export function Input({
  invalid,
  leftIcon: LeftIcon,
  suffix,
  inputSize = 'md',
  numeric = false,
  className,
  ...props
}: InputProps) {
  return (
    <div className="relative">
      {LeftIcon ? (
        <LeftIcon
          size={16}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-subtle"
        />
      ) : null}
      <input
        aria-invalid={invalid || props['aria-invalid'] || undefined}
        className={cn(
          FIELD_BASE,
          fieldState(invalid),
          inputSize === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-10 px-3',
          LeftIcon && 'pl-9',
          suffix && 'pr-12',
          numeric && 'num font-mono',
          className,
        )}
        {...props}
      />
      {suffix ? (
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-xs text-fg-subtle">
          {suffix}
        </span>
      ) : null}
    </div>
  )
}

export interface TextareaProps extends ComponentProps<'textarea'> {
  invalid?: boolean
}

export function Textarea({ invalid, className, rows = 3, ...props }: TextareaProps) {
  return (
    <textarea
      rows={rows}
      aria-invalid={invalid || props['aria-invalid'] || undefined}
      className={cn(FIELD_BASE, fieldState(invalid), 'min-h-20 resize-y px-3 py-2', className)}
      {...props}
    />
  )
}

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps extends Omit<ComponentProps<'select'>, 'size'> {
  invalid?: boolean
  /** Convenience: render these options (children are rendered after them). */
  options?: readonly SelectOption[]
  /** Adds a first option with value "" (e.g. "All risk levels"). */
  placeholder?: string
  selectSize?: 'sm' | 'md'
}

/** Native <select> (best keyboard + screen-reader support) with FraudShield styling. */
export function Select({
  invalid,
  options,
  placeholder,
  selectSize = 'md',
  className,
  children,
  ...props
}: SelectProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || props['aria-invalid'] || undefined}
        className={cn(
          FIELD_BASE,
          fieldState(invalid),
          'appearance-none pr-9',
          selectSize === 'sm' ? 'h-8 pl-2.5 text-xs' : 'h-10 pl-3',
          className,
        )}
        {...props}
      >
        {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
        {options?.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown
        size={16}
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-fg-subtle"
      />
    </div>
  )
}
