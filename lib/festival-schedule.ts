import 'server-only';
import { createHash } from 'node:crypto';
import { getData, postData } from './directual-api';
import { getParticipants } from './participants';
import { defaults, settingsError, type Entry, type Schedule } from './schedule';

export async function loadRoster() {
  const [athletes, groups] = await Promise.all([getParticipants('athlete'), getParticipants('group')]);
  const entries: Entry[] = [...athletes, ...groups].map(p => ({
    id: p.id, role: p.role, fullName: p.fullName, school: p.school, isPaid: p.isPaid,
    forms: p.forms, preferredTime: p.preferredTime, members: (p.members ?? []).map(m => m.fullName),
  })).sort((a,b) => a.id.localeCompare(b.id));
  const roster = createHash('sha256').update(JSON.stringify(entries)).digest('hex');
  return { entries, roster };
}

type Row = { id: string; data?: Schedule | string };

function withGroupDefaults(settings: Schedule['settings']) {
  return Object.assign({ groupsFirst: defaults.groupsFirst, groupStart: defaults.groupStart }, settings);
}

export async function readSchedule(endpoint: 'edit' | 'public' = 'edit'): Promise<Schedule> {
  const { payload } = await getData<Row>('festival_schedule', endpoint, {}, endpoint === 'public' ? 'public' : 'admin');
  const row = payload.find(r => r.id === '1');
  if (!row) throw new Error('Расписание не найдено');
  const data = typeof row.data === 'string' ? JSON.parse(row.data || '{}') : row.data;
  if (!data || !Object.keys(data).length) return { settings: defaults };
  // В уже опубликованных расписаниях ещё нет настроек групп. Сами слоты не меняем.
  data.settings = withGroupDefaults(data.settings);
  if (data.plan) data.plan.settings = withGroupDefaults(data.plan.settings);
  if (settingsError(data.settings) || (data.plan && (settingsError(data.plan.settings) || !Array.isArray(data.plan.slots)))) {
    throw new Error('Неизвестный формат расписания');
  }
  return data;
}

export async function writeSchedule(data: Schedule) {
  const result = await postData<{ result?: Row[] }>('festival_schedule', 'edit', { id: '1', data });
  if (result.result?.[0]?.id !== '1') throw new Error('Нет подтверждения записи расписания');
}
