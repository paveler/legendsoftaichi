'use server';

import { revalidatePath } from 'next/cache';
import { getAdmin } from '@/lib/admin-session';
import { loadRoster, readSchedule, scheduleVersion, writeSchedule } from '@/lib/festival-schedule';
import { distribute, settingsError, swapSlots, type Settings, type Swap } from '@/lib/schedule';

export async function saveSchedule(settings: Settings, edit?: {
  roster: string; version: string; generate: boolean; swaps: Swap[];
}) {
  try {
    if (!(await getAdmin())) return { error: 'Войдите в админку заново.' };
    const error = settingsError(settings);
    if (error) return { error };
    const current = await readSchedule();
    if (edit) {
      if (scheduleVersion(current) !== edit.version)
        return { error: 'Расписание изменилось. Обновите страницу перед публикацией.' };
      const { entries, roster } = await loadRoster();
      if (edit.roster !== roster) return { error: 'Заявки изменились. Обновите страницу и распределите заново.' };
      let plan = edit.generate ? { settings, roster, slots: distribute(entries, settings) } : current.plan;
      if (!plan) return { error: 'Сначала распределите выступления.' };
      for (const swap of edit.swaps) {
        const result = swapSlots(plan, entries, swap);
        if (typeof result === 'string') return { error: result };
        plan = result;
      }
      current.plan = plan;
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
