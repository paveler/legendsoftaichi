import 'server-only';
import { parsePreferredTime, validDuration, type PreferredTime } from './preferred-time';
import { cache } from 'react';
import { getData, postData } from './directual-api';
import type { Registration, Role } from './registration';

/** Строка структуры applications, как её отдаёт эндпоинт getparticipants */
interface ApplicationRow {
  id: string;
  email?: string;
  /** JSON заявки строкой — то самое, что ушло с формы */
  data?: string;
  order_num?: string;
  preferred_time?: unknown;
  duration?: number | string | null;
  sum?: number;
  isPaid?: boolean | string;
}

export interface Participant extends Omit<Registration, 'amount'> {
  id: string;
  orderNum: string;
  preferredTime: PreferredTime | null;
  duration?: number;
  sum: number;
  isPaid: boolean;
  /** Заявка как есть (распарсенный data) — основа для правки, чтобы не потерять незнакомые поля */
  raw: Record<string, unknown>;
}

function toParticipant(row: ApplicationRow): Participant {
  let reg: Partial<Registration> = {};
  try { reg = JSON.parse(row.data || '{}') ?? {}; } catch { /* битый JSON — покажем то, что есть в строке */ }
  const duration = Number(row.duration);
  return {
    ...reg,
    id: row.id,
    fullName: reg.fullName || '—',
    role: reg.role === 'athlete' || reg.role === 'group' ? reg.role : 'spectator',
    email: reg.email || row.email,
    forms: Array.isArray(reg.forms) ? reg.forms : [],
    members: Array.isArray(reg.members) ? reg.members : [],
    preferredTime: parsePreferredTime(row.preferred_time),
    duration: validDuration(duration) ? duration : undefined,
    orderNum: row.order_num ?? '',
    sum: Number(row.sum ?? reg.amount) || 0,
    isPaid: row.isPaid === true || row.isPaid === 'true',
    raw: reg as Record<string, unknown>,
  };
}

// Старые заявки из админки сохранились без type. Directual отдаёт их по GET без type.
// Загружаем один раз на рендер страницы и определяем роль по data.role.
const getUntypedParticipants = cache(async () => {
  const { payload } = await getData<ApplicationRow>('applications', 'getparticipants', { pageSize: 1000 });
  return payload.map(toParticipant);
});

export async function getParticipants(type: Role, isPaid?: boolean): Promise<Participant[]> {
  const [{ payload }, untyped] = await Promise.all([
    getData<ApplicationRow>('applications', 'getparticipants', {
      type,
      isPaid: isPaid === undefined ? undefined : String(isPaid),
      pageSize: 1000,
    }),
    getUntypedParticipants(),
  ]);
  const rows = new Map(payload.map((row) => [row.id, toParticipant(row)]));
  for (const p of untyped) {
    if (p.raw.role === type && (isPaid === undefined || p.isPaid === isPaid) && !rows.has(p.id)) {
      rows.set(p.id, p);
    }
  }
  return [...rows.values()];
}

/** Обновить данные заявки, сохранив статус оплаты */
export async function saveParticipantData(
  id: string, data: Record<string, unknown>, time?: PreferredTime | null, duration?: number | null,
): Promise<void> {
  await postData('applications', 'getparticipants', {
    id, data: JSON.stringify(data), duration,
    // undefined оставляет поле без изменений, пустой объект снимает назначенное время.
    preferred_time: time === undefined ? undefined : time ?? {},
  });
}

export async function createParticipant(data: Registration, isPaid: boolean, time?: PreferredTime, duration?: number): Promise<void> {
  const response = await postData<{ result?: ApplicationRow[] }>(
    'applications', 'getparticipants', { type: data.role, data: JSON.stringify(data), isPaid, preferred_time: time, duration },
  );
  if (!response.result?.[0]?.id) throw new Error('Directual не вернул ID новой заявки');
}

export async function setParticipantPaid(id: string, isPaid: boolean): Promise<void> {
  await postData('applications', 'getparticipants', { id, isPaid });
}
