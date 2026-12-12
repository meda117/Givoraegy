'use client';
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from './theme-provider';
import { cn } from '@/lib/utils';

interface ThemeSwitcherProps {
  className?: string;
  showLabels?: boolean;
}

export function ThemeSwitcher({ className, showLabels = false }: ThemeSwitcherProps) {
  const [mounted, setMounted] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();
  const pathname = usePathname() || '';
  const isAr = !pathname.startsWith('/en');

  useEffect(() => {
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  if (!mounted) {
    return (
      <button
        type="button"
        disabled
        className={cn(
          'inline-flex items-center gap-1.5 p-2 rounded-sm text-xs font-medium opacity-0 pointer-events-none',
          className
        )}
        aria-hidden="true"
      >
        <span className="h-4 w-4 block" />
      </button>
    );
  }

  return (
    <button
      onClick={toggleTheme}
      type="button"
      className={cn(
        'inline-flex items-center gap-1.5 p-2 rounded-sm text-xs font-medium cursor-pointer',
        'text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white',
        'hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors',
        className
      )}
      title={
        resolvedTheme === 'dark'
          ? isAr ? 'التبديل للوضع الفاتح' : 'Switch to light mode'
          : isAr ? 'التبديل للوضع الداكن' : 'Switch to dark mode'
      }
      aria-label={isAr ? 'تبديل المظهر' : 'Toggle theme'}
    >
      {resolvedTheme === 'dark' ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
      {showLabels && (
        <span className="capitalize hidden sm:inline">
          {resolvedTheme === 'dark'
            ? isAr ? 'فاتح' : 'Light'
            : isAr ? 'داكن' : 'Dark'}
        </span>
      )}
    </button>
  );
}

