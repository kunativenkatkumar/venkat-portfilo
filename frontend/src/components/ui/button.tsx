import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-all duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100',
  {
    variants: {
      variant: {
        default:
          'bg-[#172554] text-white hover:bg-[#1E3A8A] shadow-[0_1px_2px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.12)]',
        accent:
          'bg-[#4F46E5] text-white hover:bg-[#4338CA] shadow-[0_1px_2px_rgba(79,70,229,0.28),inset_0_1px_0_rgba(255,255,255,0.16)]',
        outline:
          'border border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F8FAFC] hover:border-[#CBD5E1] shadow-[0_1px_2px_rgba(15,23,42,0.03)]',
        ghost: 'text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]',
        destructive: 'bg-[#DC2626] text-white hover:bg-[#B91C1C] shadow-subtle',
        secondary: 'bg-[#F1F5F9] text-[#0F172A] hover:bg-[#E2E8F0]',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 px-3 text-xs rounded-[10px]',
        lg: 'h-11 px-6 text-sm rounded-[12px]',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = 'Button'
