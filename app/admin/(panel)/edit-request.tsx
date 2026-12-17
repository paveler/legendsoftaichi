'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { parsePreferredTime, validDuration } from '@/lib/preferred-time';
import type { Participant } from '@/lib/participants';
import { feeOf, MAX_FORMS, MAX_MEMBERS, MAX_PER_TYPE, rub, type FormType, type Role } from '@/lib/registration';
import type { PaidParam } from './paid-filter';
import { createRequest, updateRequest } from './actions';

type Props = { p: Participant } | { role: Role; filter: PaidParam };

const addLabels = { athlete: 'Добавить участника', group: 'Добавить группу', spectator: 'Добавить зрителя' };

type Draft = {
  fullName: string; email: string; phone: string; age: string; school: string; experience: string;
  forms: { type: FormType; description: string }[];
  members: { fullName: string; age: string }[];
};

const toDraft = (p: Participant): Draft => ({
  fullName: p.fullName === '—' ? '' : p.fullName,
  email: p.email ?? '',
  phone: p.phone ?? '',
  age: p.age ? String(p.age) : '',
  school: p.school ?? '',
  experience: p.experience ?? '',
  forms: (p.forms ?? []).map((f) => ({ type: f.type, description: f.description ?? '' })),
  members: (p.members ?? []).map((m) => ({ fullName: m.fullName ?? '', age: m.age ? String(m.age) : '' })),
});

function newDraft(role: Role): Draft {
  return {
    fullName: '', email: '', phone: '', age: '', school: '', experience: '',
    forms: role === 'spectator' ? [] : [{ type: 'empty', description: '' }],
    members: role === 'group' ? [{ fullName: '', age: '' }] : [],
  };
}

const emptyTime = { from: '', to: '' };

const ERRORS: Record<string, string> = {
  forms: `Укажите от 1 до ${MAX_FORMS} форм, не больше ${MAX_PER_TYPE} каждого типа`,
  'forms.weapon': 'С оружием — не больше 3 форм',
  'forms.empty': 'Без оружия — не больше 3 форм',
};

export default function EditRequest(props: Props) {
  const p = 'p' in props ? props.p : undefined;
  const role = 'role' in props ? props.role : props.p.role;
  const initialDraft = () => p ? toDraft(p) : newDraft(role);
  const [duration, setDuration] = useState(String(p?.duration ?? ''));
  const [time, setTime] = useState(p?.preferredTime ?? emptyTime);
  const [isPaid, setIsPaid] = useState(false);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const [saved, setSaved] = useState(false);

  const cls = (key: string) => (invalid.has(key) ? 'invalid' : undefined);

  function open() {
    setDraft(initialDraft());
    setIsPaid(false);
    setDuration(String(p?.duration ?? ''));
    setTime(p?.preferredTime ?? emptyTime);
    setInvalid(new Set());
    setState('idle');
    setSaved(false);
    dialog.current?.showModal();
  }

  const set = (key: keyof Omit<Draft, 'forms' | 'members'>) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));
  const setForm = (i: number, patch: Partial<Draft['forms'][number]>) =>
    setDraft((d) => ({ ...d, forms: d.forms.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const setMember = (i: number, patch: Partial<Draft['members'][number]>) =>
    setDraft((d) => ({ ...d, members: d.members.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));

  function changeTime(next: typeof emptyTime) {
    setTime(next);
    if (invalid.has('preferredTime')) {
      setInvalid(new Set());
      setState('idle');
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state === 'saving') return;
    const interval = parsePreferredTime(time);
    if ((time.from || time.to) && !interval) {
      setInvalid(new Set(['preferredTime']));
      setState('failed');
      dialog.current?.querySelector<HTMLInputElement>('input[type=time]')?.focus();
      return;
    }
    const minutes = duration === '' ? undefined : Number(duration);
    if (minutes !== undefined && !validDuration(minutes)) {
      setInvalid(new Set(['duration']));
      setState('failed');
      dialog.current?.querySelector<HTMLInputElement>('input[name=duration]')?.focus();
      return;
    }
    const original = p?.preferredTime ?? emptyTime;
    const changed = time.from !== original.from || time.to !== original.to;
    setState('saving');
    const request = p
      ? updateRequest(p.id, p.raw, draft, changed ? interval : undefined,
          minutes === p.duration ? undefined : minutes ?? null)
      : createRequest({ ...draft, role }, isPaid, interval ?? undefined, minutes);
    const res = await request.catch(() => ({ ok: false as const, errors: [] }));
    if (res.ok) {
      setSaved(true);
      dialog.current?.close();
      setState('idle');
      if ('filter' in props && props.filter !== 'all' && (props.filter === 'yes') !== isPaid) {
        router.replace(isPaid ? window.location.pathname : '?paid=no', { scroll: false });
      }
      return;
    }
    setInvalid(new Set(res.errors ?? []));
    setState('failed');
  }

  const typeErrors = [...invalid].filter((k) => ERRORS[k]).map((k) => ERRORS[k]);

  return (
    <>
      <button type="button" className={p ? 'adm-send' : 'adm-btn'} onClick={open} disabled={state === 'saving'}>
        {p ? (saved ? 'Сохранено ✓' : 'Изменить') : addLabels[role]}
      </button>
      {!p && saved && <span className="adm-ok" role="status">Заявка создана ✓</span>}
      <dialog ref={dialog} className="adm-modal" onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <form onSubmit={onSubmit} noValidate>
          <header>
            <h2>{role === 'group' ? 'Группа' : role === 'athlete' ? 'Участник' : 'Зритель'}{p?.orderNum && <small>№ {p.orderNum}</small>}</h2>
            <button type="button" className="adm-cancel" onClick={() => dialog.current?.close()} aria-label="Закрыть">✕</button>
          </header>

          <div className="adm-fields">
            <label className="wide">
              <span>{role === 'group' ? 'Руководитель' : 'Имя и фамилия'}</span>
              <input value={draft.fullName} onChange={set('fullName')} className={cls('fullName')} />
            </label>
            {role === 'athlete' && (
              <label>
                <span>Возраст</span>
                <input type="number" inputMode="numeric" value={draft.age} onChange={set('age')} className={cls('age')} />
              </label>
            )}
            {(role === 'athlete' || role === 'group') && (
              <label className={role === 'group' ? 'wide' : undefined}>
                <span>Школа{role === 'athlete' && ' (необязательно)'}</span>
                <input value={draft.school} onChange={set('school')} className={cls('school')} />
              </label>
            )}
            {role === 'athlete' && (
              <label className="wide">
                <span>Стаж</span>
                <input value={draft.experience} onChange={set('experience')} className={cls('experience')} />
              </label>
            )}
            <label>
              <span>Почта</span>
              <input type="email" value={draft.email} onChange={set('email')} className={cls('email')} />
            </label>
            <label>
              <span>Телефон</span>
              <input type="tel" value={draft.phone} onChange={set('phone')} />
            </label>
          </div>

          {role !== 'spectator' && (
            <fieldset>
              <legend>Время выступления · МСК</legend>
              <div className="adm-time-fields">
                <label>С
                  <input type="time" value={time.from} className={cls('preferredTime')}
                    onChange={(e) => changeTime({ ...time, from: e.target.value })} />
                </label>
                <label>До
                  <input type="time" value={time.to} className={cls('preferredTime')}
                    onChange={(e) => changeTime({ ...time, to: e.target.value })} />
                </label>
                {(time.from || time.to) && (
                  <button type="button" className="adm-cancel" onClick={() => changeTime(emptyTime)}>Очистить</button>
                )}
              </div>
              {invalid.has('preferredTime') && (
                <p className="adm-fail" role="alert">Укажите начало и конец выступления. Конец должен быть позже начала.</p>
              )}
              <div className="adm-fields">
                <label className="wide">
                  <span>Длительность каждой формы, мин (необязательно)</span>
                  <input name="duration" type="number" min="1" max="1439" step="1" inputMode="numeric"
                    placeholder="По настройкам расписания" value={duration} className={cls('duration')}
                    onChange={e => setDuration(e.target.value)} />
                </label>
              </div>
              {invalid.has('duration') && (
                <p className="adm-fail" role="alert">Укажите целое число минут от 1 до 1439 или оставьте поле пустым.</p>
              )}
            </fieldset>
          )}

          {role !== 'spectator' && (
            <fieldset>
              <legend>Выступления · {draft.forms.length}</legend>
              {p && <small>Изменение выступлений не меняет взнос и статус оплаты.</small>}
              {draft.forms.map((f, i) => (
                <div key={i} className="adm-form-row">
                  <div className="adm-seg" role="group" aria-label={`Тип формы ${i + 1}`}>
                    {(['empty', 'weapon'] as const).map((t) => (
                      <button key={t} type="button" className={f.type === t ? 'active' : undefined} onClick={() => setForm(i, { type: t })}>
                        {t === 'weapon' ? 'с оружием' : 'без оружия'}
                      </button>
                    ))}
                  </div>
                  <input value={f.description} onChange={(e) => setForm(i, { description: e.target.value })} className={cls(`forms.${i}`)} placeholder="Название формы" />
                  {draft.forms.length > 1 && (
                    <button type="button" className="adm-cancel" aria-label={`Убрать форму ${i + 1}`}
                      onClick={() => setDraft({ ...draft, forms: draft.forms.filter((_, j) => j !== i) })}>✕</button>
                  )}
                </div>
              ))}
              {draft.forms.length < MAX_FORMS && (
                <button type="button" className="adm-send" onClick={() => {
                  const type = draft.forms.filter((f) => f.type === 'empty').length < MAX_PER_TYPE ? 'empty' : 'weapon';
                  setDraft({ ...draft, forms: [...draft.forms, { type, description: '' }] });
                }}>+ Добавить форму</button>
              )}
              {typeErrors.map((t) => <p key={t} className="adm-fail">{t}</p>)}
            </fieldset>
          )}

          {role === 'group' && (
            <fieldset>
              <legend>Участники группы · {draft.members.length}</legend>
              {p && <small>Изменение состава не меняет взнос и статус оплаты.</small>}
              {invalid.has('members') && <span className="adm-fail">В группе должно быть от 1 до {MAX_MEMBERS} участников.</span>}
              {draft.members.map((m, i) => (
                <div key={i} className="adm-member-row">
                  <span className="muted">{i + 1}</span>
                  <input value={m.fullName} onChange={(e) => setMember(i, { fullName: e.target.value })} className={cls(`members.${i}.fullName`)} placeholder="Имя и фамилия" />
                  <input type="number" inputMode="numeric" value={m.age} onChange={(e) => setMember(i, { age: e.target.value })} className={cls(`members.${i}.age`)} placeholder="Возраст" />
                  {draft.members.length > 1 && (
                    <button type="button" className="adm-cancel" aria-label={`Убрать участника ${i + 1}`}
                      onClick={() => setDraft({ ...draft, members: draft.members.filter((_, j) => j !== i) })}>✕</button>
                  )}
                </div>
              ))}
              {draft.members.length < MAX_MEMBERS && (
                <button type="button" className="adm-send" onClick={() =>
                  setDraft({ ...draft, members: [...draft.members, { fullName: '', age: '' }] })
                }>+ Добавить участника</button>
              )}
            </fieldset>
          )}

          {!p && (
            <div className="adm-payment">
              <label>
                <input type="checkbox" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} />
                Оплачено
              </label>
              <b>Взнос {rub(feeOf(role, draft.forms.length, draft.members.length))}</b>
            </div>
          )}

          <footer>
            {state === 'failed' && <span className="adm-fail">{invalid.size ? 'Проверьте подсвеченные поля' : 'Не сохранилось, попробуйте ещё раз'}</span>}
            <button type="button" className="adm-cancel" onClick={() => dialog.current?.close()}>Отмена</button>
            <button type="submit" className="adm-btn" disabled={state === 'saving'}>{state === 'saving' ? 'Сохраняем…' : p ? 'Сохранить' : 'Зарегистрировать'}</button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
