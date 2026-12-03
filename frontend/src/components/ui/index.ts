/**
 * FraudShield UI kit — import everything from "@/components/ui".
 * Docs & usage: docs/design-system.md
 */
export { cn } from './cn'
export {
  RISK_LEVELS,
  RISK_META,
  PREDICTION_META,
  SOURCE_META,
  TONE_CLASSES,
  getRiskLevel,
  type Tone,
  type RiskLevel,
  type Prediction,
  type DataSource,
  type RiskMeta,
  type PredictionMeta,
  type SourceMeta,
} from './semantic'

export { Logo, LogoMark, BRAND_NAME, BRAND_TAGLINE, type LogoProps, type LogoMarkProps } from './Logo'
export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  type CardProps,
  type CardHeaderProps,
  type CardTitleProps,
} from './Card'
export { StatCard, type StatCardProps, type StatDelta } from './StatCard'
export {
  Badge,
  RiskBadge,
  PredictionBadge,
  type BadgeProps,
  type RiskBadgeProps,
  type PredictionBadgeProps,
} from './Badge'
export { SourceTag, type SourceTagProps } from './SourceTag'
export { StatusPill, type StatusPillProps } from './StatusPill'
export { Button, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button'
export {
  Input,
  Textarea,
  Select,
  type InputProps,
  type TextareaProps,
  type SelectProps,
  type SelectOption,
} from './Input'
export { Label, Field, type LabelProps, type FieldProps } from './Field'
export {
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  type TableProps,
  type TRProps,
  type THProps,
  type TDProps,
  type SortDirection,
} from './Table'
export { Pagination, type PaginationProps } from './Pagination'
export { Tabs, TabList, Tab, TabPanel, type TabsProps, type TabListProps, type TabProps, type TabPanelProps } from './Tabs'
export { ProgressBar, ProbabilityMeter, type ProgressBarProps, type ProbabilityMeterProps } from './ProgressBar'
export {
  Skeleton,
  SkeletonText,
  EmptyState,
  ErrorState,
  Alert,
  Callout,
  type SkeletonProps,
  type EmptyStateProps,
  type ErrorStateProps,
  type AlertProps,
  type AlertTone,
} from './Feedback'
export { Tooltip, InfoTip, type TooltipProps } from './Tooltip'
export { SectionHeader, type SectionHeaderProps } from './SectionHeader'
export { ChartCard, type ChartCardProps } from './ChartCard'
export { ChartTooltip, type ChartTooltipProps } from './ChartTooltip'
export * from './chartTheme'
