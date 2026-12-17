import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { readSchedule } from '@/lib/festival-schedule';
import { SITE_NAME, VENUE } from '@/lib/site';
import left from '@/assets/brand/peonies-left.png';
import right from '@/assets/brand/peonies-right.png';
import BrandText from '../brand-text';
import Program from './program';
import './schedule.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: `Расписание выступлений — ${SITE_NAME}`,
  description: 'Расписание выступлений по коврам на фестивале «Легенды Тайцзи II» 19 декабря в Москве.',
  alternates: { canonical: '/schedule' },
};

async function Content() {
  try {
    const { plan } = await readSchedule('public');
    if (!plan?.slots.length) return (
      <div className="program-notice">
        <strong>Расписание скоро появится</strong>
        <p>Здесь можно будет найти своё выступление и узнать номер ковра.</p>
        <Link href="/#venue" className="cta cta-ghost">Как добраться</Link>
      </div>
    );
    const slots = plan.slots.map(({ id, form, ...performance }) => performance);
    return <Program slots={slots} breaks={plan.settings.breaks} mats={plan.settings.mats} />;
  } catch (e) {
    console.error('[schedule/public]', e);
    return <div className="program-notice" role="alert">
      <strong>Не удалось загрузить расписание</strong>
      <p><a href="/schedule">Попробовать ещё раз</a></p>
    </div>;
  }
}

export default function SchedulePage() {
  return (
    <main className="program">
      <header>
        <Image src={left} alt="" sizes="30vw" priority />
        <Image src={right} alt="" sizes="30vw" priority />
        <Link href="/">← {SITE_NAME}</Link>
        <h1><BrandText text="Расписание" /></h1>
        <p>19 декабря 2026 · Москва</p>
        <a href={VENUE.mapUrl} target="_blank" rel="noopener">{VENUE.name}, {VENUE.street} ↗</a>
      </header>
      <Content />
    </main>
  );
}
