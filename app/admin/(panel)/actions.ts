'use server';

import { getAdmin } from '@/lib/admin-session';
import { revalidatePath } from 'next/cache';
import { postData } from '@/lib/directual-api';
import { parseRequestEdit } from '@/lib/participant-edit';
import { parsePreferredTime, validDuration, type PreferredTime } from '@/lib/preferred-time';
import { parseRegistration } from '@/lib/registration';
import { createParticipant, saveParticipantData, setParticipantPaid } from '@/lib/participants';

// POST-эндпоинт структуры actions в Directual: { action, payload } → сценарий на стороне Directual
const ACTIONS_ENDPOINT = 'post';

async function sendAction(action: string, payload: Record<string, unknown>) {
  if (!(await getAdmin())) throw new Error('Нет доступа');
  await postData('actions', ACTIONS_ENDPOINT, { action, payload });
}

/** Удалить заявку (неоплаченную) по id */
export async function deleteRequest(id: string): Promise<{ ok: boolean }> {
  try {
    await sendAction('delete_request', { id });
    return { ok: true };
  } catch (e) {
    console.error('[admin/deleteRequest]', e);
    return { ok: false };
  }
}

/** Выслать участнику ссылку на оплату неоплаченной заявки по id */
export async function sendPaymentLink(id: string): Promise<{ ok: boolean }> {
  try {
    await sendAction('send_payment_link', { id });
    return { ok: true };
  } catch (e) {
    console.error('[admin/sendPaymentLink]', e);
    return { ok: false };
  }
}

/** Поправить данные заявки (имя, контакты, формы, состав группы). raw — заявка как она пришла в админку:
 *  правка накладывается поверх, роль и сумма не меняются */
export async function updateRequest(
  id: string,
  raw: Record<string, unknown>,
  edit: unknown,
  time?: PreferredTime | null,
  duration?: number | null,
): Promise<{ ok: true } | { ok: false; errors?: string[] }> {
  if (!id?.trim() || !(await getAdmin())) return { ok: false };
  const parsed = parseRequestEdit(raw, edit);
  if (!parsed.ok) return parsed;
  const interval = time == null ? time : parsePreferredTime(time);
  if (time != null && !interval) return { ok: false, errors: ['preferredTime'] };
  if (duration != null && !validDuration(duration)) return { ok: false, errors: ['duration'] };
  try {
    const performer = raw.role === 'athlete' || raw.role === 'group';
    await saveParticipantData(id, { ...raw, ...parsed.data },
      performer ? interval : undefined, performer ? duration : undefined);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    console.error('[admin/updateRequest]', e);
    return { ok: false };
  }
}

export async function createRequest(
  input: unknown,
  isPaid: boolean,
  time?: PreferredTime,
  duration?: number,
): Promise<{ ok: true } | { ok: false; errors?: string[] }> {
  try {
    if (typeof isPaid !== 'boolean' || !(await getAdmin())) return { ok: false };
    const parsed = parseRegistration(input);
    if (!parsed.ok) return parsed;
    const interval = parsePreferredTime(time);
    if (time !== undefined && !interval) return { ok: false, errors: ['preferredTime'] };
    if (duration !== undefined && !validDuration(duration)) return { ok: false, errors: ['duration'] };
    const performer = parsed.data.role !== 'spectator';
    await createParticipant(parsed.data, isPaid,
      performer ? interval ?? undefined : undefined, performer ? duration : undefined);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    console.error('[admin/createRequest]', e);
    return { ok: false };
  }
}

export async function setRequestPaid(id: string, isPaid: boolean): Promise<{ ok: boolean }> {
  try {
    if (typeof id !== 'string' || !id.trim() || typeof isPaid !== 'boolean' || !(await getAdmin())) {
      return { ok: false };
    }
    await setParticipantPaid(id, isPaid);
    revalidatePath('/admin', 'layout');
    return { ok: true };
  } catch (e) {
    console.error('[admin/setRequestPaid]', e);
    return { ok: false };
  }
}
