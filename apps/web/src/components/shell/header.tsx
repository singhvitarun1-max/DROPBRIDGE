'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { History, Settings } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from './theme-toggle';
import { Logo } from './logo';

const NAV = [
  { href: '/history', label: 'History', Icon: History },
  { href: '/settings', label: 'Settings', Icon: Settings },
] as const;

export function Header() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 w-full">
      <div className="glass-subtle border-x-0 border-t-0">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg transition-opacity hover:opacity-80"
            aria-label="DropBridge home"
          >
            <Logo className="size-8" />
            <span className="text-base font-semibold tracking-tight">DropBridge</span>
          </Link>

          <nav className="flex items-center gap-1" aria-label="Main">
            {NAV.map(({ href, label, Icon }) => {
              const active = pathname === href;
              return (
                <Button
                  key={href}
                  asChild
                  variant="ghost"
                  size="sm"
                  className={cn('gap-2', active && 'bg-accent text-accent-foreground')}
                >
                  <Link href={href} aria-current={active ? 'page' : undefined}>
                    <Icon aria-hidden="true" />
                    <span className="hidden sm:inline">{label}</span>
                    <span className="sr-only sm:hidden">{label}</span>
                  </Link>
                </Button>
              );
            })}
            <ThemeToggle className="ml-1" />
          </nav>
        </div>
      </div>
    </header>
  );
}
