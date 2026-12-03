import { Children, cloneElement, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { cn } from './cn'

export interface LabelProps extends ComponentProps<'label'> {
  required?: boolean
}

export function Label({ required, className, children, ...props }: LabelProps) {
  return (
    <label className={cn('text-sm font-medium text-fg-muted', className)} {...props}>
      {children}
      {required ? (
        <span className="ml-0.5 text-danger-400" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  )
}

interface ControlProps {
  id?: string
  invalid?: boolean
  'aria-describedby'?: string
  'aria-required'?: boolean
}

export interface FieldProps {
  label: ReactNode
  /** Explicit control id. Generated automatically when omitted. */
  id?: string
  hint?: ReactNode
  /** Error text — turns the control red and is announced to screen readers. */
  error?: ReactNode
  required?: boolean
  className?: string
  /** Put label and control on one row on ≥sm screens. */
  inline?: boolean
  /** A single Input / Select / Textarea element. */
  children: ReactElement<ControlProps>
}

/**
 * Label + control + hint/error. Wires `id`, `htmlFor`, `aria-describedby`, `aria-required`
 * and `invalid` onto its single child automatically.
 */
export function Field({ label, id, hint, error, required, className, inline, children }: FieldProps) {
  const autoId = useId()
  const child = Children.only(children)
  const controlId = id ?? child.props.id ?? `field-${autoId}`
  const hintId = hint ? `${controlId}-hint` : undefined
  const errorId = error ? `${controlId}-error` : undefined
  const describedBy = [child.props['aria-describedby'], hintId, errorId].filter(Boolean).join(' ') || undefined

  const control = isValidElement(child)
    ? cloneElement(child, {
        id: controlId,
        invalid: Boolean(error) || child.props.invalid,
        'aria-describedby': describedBy,
        'aria-required': required || undefined,
      })
    : child

  return (
    <div className={cn(inline ? 'grid gap-1.5 sm:grid-cols-[minmax(8rem,auto)_1fr] sm:items-center sm:gap-4' : 'flex flex-col gap-1.5', className)}>
      <Label htmlFor={controlId} required={required}>
        {label}
      </Label>
      <div className="flex min-w-0 flex-col gap-1.5">
        {control}
        {hint && !error ? (
          <p id={hintId} className="text-xs text-fg-subtle">
            {hint}
          </p>
        ) : null}
        {hint && error ? (
          <p id={hintId} className="sr-only">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-danger-400">
            <CircleAlert size={13} aria-hidden="true" className="shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
    </div>
  )
}
