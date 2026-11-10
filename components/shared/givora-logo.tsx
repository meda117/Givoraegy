import { cn } from '@/lib/utils';

interface GivoraLogoProps {
  className?: string;
  variant?: 'full' | 'icon';
}

export function GivoraLogo({ className, variant = 'full' }: GivoraLogoProps) {
  if (variant === 'icon') {
    return (
      <div className={cn('inline-flex items-center justify-center', className)}>
        <span
          className="font-extrabold tracking-wider text-xl text-neutral-950 dark:text-white transition-colors duration-150"
          style={{ fontFamily: "var(--font-sans), sans-serif" }}
        >
          G
        </span>
      </div>
    );
  }

  return (
    <div className={cn('inline-flex items-center', className)}>
      <span
        style={{
          fontFamily: "var(--font-sans), sans-serif",
          letterSpacing: '0.24em',
        }}
        className="font-black text-lg md:text-xl tracking-[0.24em] text-neutral-950 dark:text-white transition-colors duration-150 select-none uppercase"
      >
        GIVORA
      </span>
    </div>
  );
}
