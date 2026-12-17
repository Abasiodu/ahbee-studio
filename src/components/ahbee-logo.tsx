import { cn } from "@/lib/utils";

export function AhbeeLogo({ className, alt = "Ahbee AI logo" }: { className?: string; alt?: string }) {
  return (
    <img
      src="/ahbee%20new%20logo.jpg"
      alt={alt}
      className={cn("block h-12 w-auto max-w-full shrink-0 object-contain", className)}
    />
  );
}
