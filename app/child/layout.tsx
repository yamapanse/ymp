import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import BottomNav from '@/components/child/bottom-nav';
import ChildHeader from '@/components/child/child-header';

export default async function ChildLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  if (!profile) redirect('/login');
  if (profile.role !== 'child') redirect('/parent');

  return (
    <div className="flex flex-1 flex-col">
      <ChildHeader />
      <main className="relative flex-1 overflow-y-auto pb-20">{children}</main>
      <BottomNav />
    </div>
  );
}
