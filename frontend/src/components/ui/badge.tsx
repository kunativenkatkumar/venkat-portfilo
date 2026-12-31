import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]',
        navy: 'border-[#172554]/20 bg-[#172554]/5 text-[#172554]',
        accent: 'border-[#4F46E5]/20 bg-[#4F46E5]/10 text-[#4F46E5]',
        success: 'border-[#16A34A]/20 bg-[#16A34A]/10 text-[#16A34A]',
        warning: 'border-[#D97706]/25 bg-[#D97706]/10 text-[#D97706]',
        danger: 'border-[#DC2626]/25 bg-[#DC2626]/10 text-[#DC2626]',
        muted: 'border-[#E2E8F0] bg-[#F1F5F9] text-[#64748B]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
