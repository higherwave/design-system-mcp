// Shaped like shadcn/ui's components/ui/button.tsx (MIT): a test fixture for the folder inventory.
import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

const buttonVariants = cva("inline-flex items-center", { variants: { variant: { default: "bg-primary" } } })

function Button({ className, variant, asChild = false, ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button"
  return <Comp data-slot="button" className={className} {...props} />
}

export { Button, buttonVariants }
