interface TricolorStripeProps {
  className?: string;
}

/**
 * Subtle horizontal official tricolor architectural line (Red · White · Black)
 * used as the governing visual motif of CENTRAL TRICOLOR.
 */
export function TricolorStripe({ className = '' }: TricolorStripeProps) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-[3px] w-full overflow-hidden ${className}`}
    >
      <span className="h-full w-1/3 bg-[#E10600]" />
      <span className="h-full w-1/3 bg-[#F4F4F5]" />
      <span className="h-full w-1/3 bg-[#18181B]" />
    </div>
  );
}
