'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Clock, History, ListChecks } from 'lucide-react';
import { cn } from '@/lib/utils';

const tabs = [
  { href: '/child/today', label: '今日', icon: Clock },
  { href: '/child/bulk', label: '一括入力', icon: ListChecks },
  { href: '/child/calendar', label: '月別', icon: CalendarDays },
  { href: '/child/history', label: '履歴', icon: History },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-1/2 w-full max-w-app -translate-x-1/2 border-t border-border bg-background">
      <div className="flex">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'relative flex flex-1 flex-col items-center gap-0.5 pb-1 pt-6 text-xs font-medium',
                active ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              {href === '/child/bulk' && (
                <span className="absolute top-1 flex gap-0.5 whitespace-nowrap text-[10px] font-bold leading-4">
                  <span className="rounded-full bg-rose-600 px-1 text-white">new!!</span>
                  <span className="rounded-full bg-indigo-100 px-1 text-indigo-800">Beta</span>
                </span>
              )}
              <Icon className="h-6 w-6" strokeWidth={active ? 2.5 : 1.8} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
