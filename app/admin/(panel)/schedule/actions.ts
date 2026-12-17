'use server';

import { revalidatePath } from 'next/cache';
import { getAdmin } from '@/lib/admin-session';
import { loadRoster, readSchedule, writeSchedule } from '@/lib/festival-schedule';
import { distribute, settingsError, type Settings } from '@/lib/schedule';

export async function saveSchedule(settings: Settings, previewRoster?: string) {
  try {
    if (!(await getAdmin())) return { error: 'Войдите в админку заново.' };
    const error = settingsError(settings);
    if (error) return { error };
    const current = await readSchedule();
    if (previewRoster !== undefined) {
      const { entries, roster } = await loadRoster();
      if (previewRoster !== roster) return { error: 'Заявки изменились. Обновите страницу и распределите заново.' };
      current.plan = { settings, roster, slots: distribute(entries, settings) };
    }
    current.settings = settings;
    await writeSchedule(current);
    revalidatePath('/admin/schedule');
    revalidatePath('/schedule');
    return { error: '' };
  } catch (e) {
    console.error('[admin/schedule]', e);
    return { error: 'Не удалось сохранить расписание. Проверьте соединение и повторите попытку.' };
  }
}
