'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import logo from '@/assets/brand/logo.png';
import { emailError, suggestEmail } from '@/lib/email';
import {
  CLOSURE_MESSAGE, PERFORMER_REGISTRATION_OPEN,
  FORM_FEE, MAX_FORMS, MAX_MEMBERS, MAX_PER_TYPE, SPECTATOR_FEE, feeOf, parseRegistration, rub,
  type FormType, type RegisterResult, type Role,
} from '@/lib/registration';
import { plural } from '@/lib/plural';
import BrandText from './brand-text';

interface Slot { id: number; type: FormType; description: string }

interface Member { id: number; fullName: string; age: string }

let slotSeq = 0;
const newSlot = (type: FormType = 'empty'): Slot => ({ id: ++slotSeq, type, description: '' });
let memberSeq = 0;
const newMember = (): Member => ({ id: ++memberSeq, fullName: '', age: '' });

// форм всегда от 1 до 6
const formsWord = (n: number) => (n === 1 ? 'форма' : n < 5 ? 'формы' : 'форм');
const membersWord = (n: number) => plural(n, 'участник', 'участника', 'участников');

export default function RegistrationForm() {
  const [role, setRole] = useState<Role>('spectator');
  const [fields, setFields] = useState({ fullName: '', age: '', email: '', phone: '', school: '', experience: '' });
  const [slots, setSlots] = useState<Slot[]>(() => [newSlot()]);
  const [members, setMembers] = useState<Member[]>(() => [newMember()]);
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [emailHint, setEmailHint] = useState<string | null>(null);
  // адрес, на котором уже останавливали отправку из-за возможной опечатки: второе нажатие — «адрес верный»
  const warnedEmail = useRef('');
  const formRef = useRef<HTMLFormElement>(null);

  const count = (type: FormType) => slots.filter((s) => s.type === type).length;
  // тип недоступен для слота, если лимит по нему уже выбран другими слотами
  const typeFull = (s: Slot, type: FormType) => s.type !== type && count(type) >= MAX_PER_TYPE;

  const clearInvalid = (key: string) =>
    setInvalid((prev) => { if (!prev.has(key)) return prev; const next = new Set(prev); next.delete(key); return next; });

  const setField = (key: keyof typeof fields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setFields((f) => ({ ...f, [key]: e.target.value }));
    clearInvalid(key);
  };

  const updateSlot = (id: number, patch: Partial<Slot>) =>
    setSlots((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const updateMember = (id: number, patch: Partial<Member>) =>
    setMembers((all) => all.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  const cls = (key: string) => (invalid.has(key) ? 'invalid' : undefined);

  const emailMsg = invalid.has('email') ? emailError(fields.email) : null;

  // проверяем почту, когда из поля ушли; пустое не ругаем, пока не нажали «Перейти к оплате»
  const onEmailBlur = () => {
    if (!fields.email.trim()) return;
    if (emailError(fields.email)) setInvalid((prev) => new Set(prev).add('email'));
    setEmailHint(suggestEmail(fields.email));
  };

  const applyEmailHint = () => {
    setFields((f) => ({ ...f, email: emailHint ?? f.email }));
    setEmailHint(null);
    clearInvalid('email');
    setError('');
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const payload = {
      ...fields,
      role,
      age: fields.age === '' ? undefined : Number(fields.age),
      forms: slots.map(({ type, description }) => ({ type, description })),
      members: role === 'group'
        ? members.map((m) => ({ fullName: m.fullName, age: m.age === '' ? undefined : Number(m.age) }))
        : undefined,
    };
    const parsed = parseRegistration(payload);
    if (!parsed.ok) {
      setInvalid(new Set(parsed.errors));
      setEmailHint(suggestEmail(fields.email));
      setError('Проверьте поля, отмеченные красным.');
      // фокус на первое ошибочное поле — после ре-рендера с классами .invalid
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('.invalid')?.focus());
      return;
    }

    // похоже на опечатку в домене (gmail.con) — один раз останавливаем и показываем подсказку
    const email = fields.email.trim();
    const hint = suggestEmail(email);
    if (hint && warnedEmail.current !== email) {
      warnedEmail.current = email;
      setEmailHint(hint);
      setError('Проверьте почту — похоже, в ней опечатка. Если адрес верный, нажмите ещё раз.');
      requestAnimationFrame(() => document.getElementById('email')?.focus());
      return;
    }

    setSending(true);
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      if (res.status === 410) {
        setError(CLOSURE_MESSAGE);
        setSending(false);
        return;
      }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const r: RegisterResult = await res.json();
      if (r.paymentNeeded) {
        if (!r.paymentURL) throw new Error('no paymentURL');
        window.location.href = r.paymentURL;
        return;
      }
      setDone(true);
      document.getElementById('reg')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      console.error(err);
      setError('Не удалось отправить заявку. Попробуйте ещё раз или напишите организатору.');
      setSending(false);
    }
  }

  const formsBlock = (
    <>
      <div className="field">
        <span className="label">Выступления <span className="req">*</span></span>
        <p className="forms-hint">До {MAX_PER_TYPE} форм без оружия и до {MAX_PER_TYPE} с оружием.</p>
      </div>
      <div className="slots">
        {slots.map((s) => (
          <div className="slot" key={s.id}>
            <div className="slot-top">
              <div className="seg">
                <input type="radio" id={`t-${s.id}-e`} name={`type-${s.id}`} checked={s.type === 'empty'}
                  disabled={typeFull(s, 'empty')}
                  onChange={() => updateSlot(s.id, { type: 'empty' })} />
                <label htmlFor={`t-${s.id}-e`}>Без оружия</label>
                <input type="radio" id={`t-${s.id}-w`} name={`type-${s.id}`} checked={s.type === 'weapon'}
                  disabled={typeFull(s, 'weapon')}
                  onChange={() => updateSlot(s.id, { type: 'weapon' })} />
                <label htmlFor={`t-${s.id}-w`}>С оружием</label>
              </div>
              {slots.length > 1 && (
                <button type="button" className="remove" aria-label="Удалить форму"
                  onClick={() => { setSlots((all) => all.filter((x) => x.id !== s.id)); setInvalid(new Set()); }}>
                  ×
                </button>
              )}
            </div>
            <textarea rows={2} placeholder="Название и описание формы *"
              className={cls(`forms.${slots.indexOf(s)}`)} value={s.description}
              onChange={(e) => { updateSlot(s.id, { description: e.target.value }); clearInvalid(`forms.${slots.indexOf(s)}`); }} />
          </div>
        ))}
      </div>
      {slots.length < MAX_FORMS && (
        <button type="button" className="add" onClick={() => setSlots((all) => [
            ...all,
            newSlot(all.filter((s) => s.type === 'empty').length < MAX_PER_TYPE ? 'empty' : 'weapon'),
          ])}>
          + Добавить форму
        </button>
      )}
    </>
  );

  if (done) {
    return (
      <div className="done">
        <Image className="done-logo" src={logo} alt="" sizes="140px" />
        <h2><BrandText text="До встречи" /></h2>
        <p>Регистрация прошла успешно. Ждём вас 19 декабря.</p>
      </div>
    );
  }

  return (
    <>
      <h2><BrandText text={PERFORMER_REGISTRATION_OPEN ? 'Запись на фестиваль' : 'Запись зрителей'} /></h2>
      <p className="lead">{PERFORMER_REGISTRATION_OPEN ? 'Зрителем, участником или группой — заполните форму ниже.' : CLOSURE_MESSAGE}</p>

      <form ref={formRef} onSubmit={onSubmit} noValidate>
        {PERFORMER_REGISTRATION_OPEN && (
          <div className="field">
            <span className="label">Как участвуете <span className="req">*</span></span>
            <div className="seg seg-3" role="radiogroup">
              <input type="radio" id="r-spectator" name="role" checked={role === 'spectator'}
                onChange={() => setRole('spectator')} />
              <label htmlFor="r-spectator">Зритель</label>
              <input type="radio" id="r-athlete" name="role" checked={role === 'athlete'}
                onChange={() => setRole('athlete')} />
              <label htmlFor="r-athlete">Спортсмен</label>
              <input type="radio" id="r-group" name="role" checked={role === 'group'}
                onChange={() => setRole('group')} />
              <label htmlFor="r-group">Группа</label>
            </div>
            <p className="forms-hint">
              Зритель — {rub(SPECTATOR_FEE)}. Спортсмен — {rub(FORM_FEE)} за каждую форму.
              Группа — {rub(FORM_FEE)} за каждую форму каждого участника, руководитель не платит.
            </p>
          </div>
        )}

        <div className="field">
          <label htmlFor="fullName">{role === 'group' ? 'Имя и фамилия руководителя' : 'Имя и фамилия'} <span className="req">*</span></label>
          <input id="fullName" type="text" autoComplete="name" className={cls('fullName')}
            value={fields.fullName} onChange={setField('fullName')} />
        </div>

        <div className="row">
          <div className="field">
            <label htmlFor="email">Эл. почта <span className="req">*</span></label>
            <input id="email" type="email" autoComplete="email" spellCheck={false} className={cls('email')}
              aria-describedby={emailMsg ? 'email-msg' : undefined}
              value={fields.email} onBlur={onEmailBlur}
              onChange={(e) => { setField('email')(e); setEmailHint(null); }} />
            {emailMsg && <p className="field-msg" id="email-msg">{emailMsg}</p>}
            {emailHint && (
              <p className="field-hint">
                Может быть, <button type="button" onClick={applyEmailHint}>{emailHint}</button>?
              </p>
            )}
          </div>
          <div className="field">
            <label htmlFor="phone">Телефон</label>
            <input id="phone" type="tel" autoComplete="tel" value={fields.phone} onChange={setField('phone')} />
          </div>
        </div>

        {role === 'athlete' && (
          <div className="athlete">
            <div className="row">
              <div className="field">
                <label htmlFor="age">Возраст <span className="req">*</span></label>
                <input id="age" type="number" min={3} max={120} inputMode="numeric" className={cls('age')}
                  value={fields.age} onChange={setField('age')} />
              </div>
              <div className="field">
                <label htmlFor="experience">Стаж занятий <span className="req">*</span></label>
                <input id="experience" type="text" placeholder="например, 5 лет" className={cls('experience')}
                  value={fields.experience} onChange={setField('experience')} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="school">Школа</label>
              <input id="school" type="text" value={fields.school} onChange={setField('school')} />
            </div>

            {formsBlock}
          </div>
        )}

        {role === 'group' && (
          <div className="athlete">
            <div className="field">
              <label htmlFor="school">Школа <span className="req">*</span></label>
              <input id="school" type="text" className={cls('school')}
                value={fields.school} onChange={setField('school')} />
            </div>

            {formsBlock}

            <div className="field">
              <span className="label">Участники группы <span className="req">*</span></span>
              <p className="forms-hint">Все, кто выступает. Руководителя сюда не включайте.</p>
            </div>
            <div className="members">
              {members.map((m, i) => (
                <div className="member" key={m.id}>
                  <span className="member-num">{i + 1}</span>
                  <input type="text" placeholder="Имя и фамилия *" aria-label={`Участник ${i + 1}: имя и фамилия`}
                    className={cls(`members.${i}.fullName`)} value={m.fullName}
                    onChange={(e) => { updateMember(m.id, { fullName: e.target.value }); clearInvalid(`members.${i}.fullName`); }} />
                  <input type="number" min={3} max={120} inputMode="numeric" placeholder="Возраст *"
                    aria-label={`Участник ${i + 1}: возраст`}
                    className={cls(`members.${i}.age`)} value={m.age}
                    onChange={(e) => { updateMember(m.id, { age: e.target.value }); clearInvalid(`members.${i}.age`); }} />
                  {members.length > 1 ? (
                    <button type="button" className="remove" aria-label="Удалить участника"
                      onClick={() => { setMembers((all) => all.filter((x) => x.id !== m.id)); setInvalid(new Set()); }}>
                      ×
                    </button>
                  ) : <span />}
                </div>
              ))}
            </div>
            {members.length < MAX_MEMBERS && (
              <button type="button" className="add" onClick={() => setMembers((all) => [...all, newMember()])}>
                + Добавить участника
              </button>
            )}
          </div>
        )}

        <div className="total" aria-live="polite">
          <span className="label">К оплате</span>
          <span className="total-sum">{rub(feeOf(role, slots.length, members.length))}</span>
          <span className="total-note">
            {role === 'athlete'
              ? `${slots.length} ${formsWord(slots.length)} × ${rub(FORM_FEE)}`
              : role === 'group'
              ? `${slots.length} ${formsWord(slots.length)} × ${members.length} ${membersWord(members.length)} × ${rub(FORM_FEE)}`
              : 'Участие зрителем'}
          </span>
        </div>

        <p className="error-msg" role="alert">{error}</p>
        <button className="submit" type="submit" disabled={sending}>
          {sending ? 'Отправляем…' : 'Перейти к оплате'}
        </button>
      </form>
    </>
  );
}
