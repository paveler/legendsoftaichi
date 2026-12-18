import { getAdmin } from '@/lib/admin-session';
import { loadRoster, readSchedule, scheduleVersion } from '@/lib/festival-schedule';
import AdminPage, { AdminError } from '../admin-page';
import { ADMIN_NAV } from '../nav';
import Editor from './editor';

export default async function Page() {
  const { title, hint } = ADMIN_NAV[4];
  try {
    if (!(await getAdmin())) return <AdminError text="Нет доступа" />;
    const [schedule, roster] = await Promise.all([readSchedule(), loadRoster()]);
    return (
      <AdminPage title={title} hint={hint}>
        <Editor version={scheduleVersion(schedule)} initial={schedule} {...roster} />
      </AdminPage>
    );
  } catch (e) {
    console.error('[admin/schedule]', e);
    return <AdminPage title={title}><AdminError text="Не удалось загрузить расписание или заявки из Directual." /></AdminPage>;
  }
}
