'use client';

import { useState } from 'react';
import { distribute, settingsError, type Entry, type Plan, type Schedule, type Settings } from '@/lib/schedule';
import { saveSchedule } from './actions';

function sameSettings(a: Settings, b: Settings) {
  return a.from === b.from && a.to === b.to && a.mats === b.mats && a.gap === b.gap &&
    a.groupsTogether === b.groupsTogether && a.groupStart === b.groupStart && a.groupMat === b.groupMat &&
    a.duration === b.duration && a.includeUnpaid === b.includeUnpaid && a.breaks.length === b.breaks.length &&
    a.breaks.every((item, i) => item.from === b.breaks[i].from && item.to === b.breaks[i].to);
}

function title(p: Entry) {
  return p.role === 'group' ? (p.school || 'Группа') + ' · ' + p.members.length + ' чел.' : p.fullName;
}

export default function Editor({ initial, entries, roster }: {
  initial: Schedule; entries: Entry[]; roster: string;
}) {
  const [settings, setSettings] = useState(initial.settings);
  const [preview, setPreview] = useState<Plan>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const plan = preview ?? initial.plan;
  const changed = !sameSettings(settings, initial.settings);
  const selected = entries.filter(p => settings.includeUnpaid || p.isPaid);
  const groups = selected.filter(p => p.role === 'group');
  const members = groups.reduce((n, g) => n + g.members.length, 0);
  const total = selected.reduce((n,p) => n + (p.forms?.length ?? 0), 0);

  function update(patch: Partial<Settings>) {
    const next = { ...settings, ...patch };
    if (Number.isInteger(next.mats) && next.mats > 0) next.groupMat = Math.min(next.groupMat, next.mats);
    setSettings(next);
    setPreview(undefined);
    setError('');
    setSaved(false);
  }

  function generate() {
    const message = settingsError(settings);
    setError(message);
    setSaved(false);
    if (!message) setPreview({ settings, roster, slots: distribute(entries, settings) });
  }

  async function save() {
    const message = settingsError(settings);
    if (message) return setError(message);
    setSaving(true);
    const result = await saveSchedule(settings, preview?.roster).catch(() => ({ error: 'Не удалось сохранить. Повторите попытку.' }));
    setSaving(false);
    setError(result.error);
    if (!result.error) {
      setPreview(undefined);
      setSaved(true);
    }
  }

  function numberField(field: 'mats' | 'duration' | 'gap', label: string) {
    return <label>{label}
      <input type="number" min={field === 'gap' ? 0 : 1} step="1"
        value={Number.isNaN(settings[field]) ? '' : settings[field]}
        onChange={e => update({ [field]: e.target.valueAsNumber })} />
    </label>;
  }

  return (
    <>
      <fieldset className="sch-settings" disabled={saving}>
        <div className="sch-fields">
          {numberField('mats', 'Ковры')}
          <label>Начало<input type="time" value={settings.from} onChange={e => update({ from: e.target.value })} /></label>
          <label>Окончание<input type="time" value={settings.to} onChange={e => update({ to: e.target.value })} /></label>
          {numberField('duration', 'Выступление, мин')}
          {numberField('gap', 'Интервал, мин')}
        </div>
        <div className="sch-line">
          <label><input type="checkbox" checked={settings.groupsTogether}
            onChange={e => update({ groupsTogether: e.target.checked })} />Группы вместе</label>
          {settings.groupsTogether && (
            <>
              <label>Ковёр для групп
                <select value={settings.groupMat} onChange={e => update({ groupMat: Number(e.target.value) })}>
                  {Array.from({ length: Math.min(50, settings.mats) }, (_, i) => (
                    <option key={i} value={i + 1}>Ковёр № {i + 1}</option>
                  ))}
                </select>
              </label>
              <label>Начало групп
                <input type="time" value={settings.groupStart} max={settings.to}
                  onChange={e => update({ groupStart: e.target.value })} />
              </label>
              {settings.groupStart && (
                <button className="adm-cancel" onClick={() => update({ groupStart: '' })}>Очистить</button>
              )}
            </>
          )}
          <span>{settings.groupsTogether
            ? settings.groupStart && settings.groupStart < settings.from
              ? `Группы выступают с ${settings.groupStart} на ковре № ${settings.groupMat}. Личные выступления начнутся после групп, не раньше ${settings.from}.`
              : `Группы выступают одним блоком на ковре № ${settings.groupMat} с ${settings.groupStart || settings.from}.`
            : 'Группы и участники распределяются по всем коврам.'}</span>
          {settings.groupsTogether && <span>Группы с желаемым временем выступают отдельно от блока на любом свободном ковре в своём интервале.</span>}
        </div>
        <div className="sch-line">
          <b>Перерывы на всех коврах</b>
          <button className="adm-send" onClick={() => update({ breaks: [...settings.breaks, { from: '', to: '' }] })}>+ Добавить перерыв</button>
        </div>
        {settings.breaks.map((b, i) => (
          <div key={i} className="sch-line">
            {(['from', 'to'] as const).map(k => (
              <label key={k}>{k === 'from' ? 'С' : 'До'}
                <input type="time" value={b[k]} onChange={e => update({
                  breaks: settings.breaks.map((item,j) => j === i ? { ...item, [k]: e.target.value } : item),
                })} />
              </label>
            ))}
            <button className="adm-cancel" onClick={() => update({ breaks: settings.breaks.filter((_,j) => j !== i) })}>Убрать</button>
          </div>
        ))}
        <div className="sch-line">
          <label><input type="checkbox" checked={settings.includeUnpaid}
            onChange={e => update({ includeUnpaid: e.target.checked })} />Включать неоплаченные заявки</label>
          <div className="adm-stats">
            <span>Участники · {selected.length - groups.length}</span>
            <span>Группы · {groups.length}</span>
            <span>Людей в группах · {members}</span>
            <span>Выступления · {total}</span>
          </div>
        </div>
        <div className="sch-line sch-actions">
          <button className="adm-btn" onClick={generate}>Распределить</button>
          <button className="adm-send" onClick={save} disabled={!preview && !changed && !!initial.plan}>
            {saving ? 'Сохраняем…' : preview ? 'Сохранить и опубликовать' : 'Сохранить настройки'}
          </button>
          {error ? <span className="adm-fail" role="alert">{error}</span>
            : saved ? <span className="adm-ok" role="status">Сохранено ✓</span>
            : preview || changed ? <span role="status">Изменения не сохранены</span> : null}
        </div>
      </fieldset>
      <a className="sch-public" href="/schedule" target="_blank" rel="noopener">Открыть публичное расписание ↗</a>
      {!plan ? <p>Нажмите «Распределить», чтобы увидеть расписание перед сохранением.</p> : (
        <>
          {(!sameSettings(settings, plan.settings) || plan.roster !== roster) && (
            <p className="adm-fail" role="alert">Настройки или заявки изменились. Ниже сохранённое расписание. Распределите заново, чтобы его обновить.</p>
          )}
          <Board entries={entries} plan={plan} />
        </>
      )}
    </>
  );
}

function Board({ entries, plan }: { entries: Entry[]; plan: Plan }) {
  const { settings, slots } = plan;
  const byId = new Map(entries.map(p => [p.id, p]));
  const placed = new Set(slots.map(slot => slot.id + ':' + slot.form));
  const missing = entries.filter(p => settings.includeUnpaid || p.isPaid).flatMap(p => {
    if (!p.forms?.length) return [title(p) + ' — нет форм в заявке'];
    return p.forms.flatMap((f, i) => {
      if (placed.has(p.id + ':' + i)) return [];
      const time = p.preferredTime;
      return [title(p) + ' · ' + f.description + (time
        ? ' — нет места в интервале ' + time.from + '–' + time.to : ' — нет свободного времени')];
    });
  });
  const times = [...new Set([...slots.map(s => s.from), ...settings.breaks.map(b => b.from)])].sort();
  const mats = Array.from({ length: settings.mats }, (_,i) => i + 1);
  const cells = new Map(slots.map(s => [s.from + ':' + s.mat, s]));
  return (
    <section className="sch-board">
      <h2>Выступления · {slots.length}</h2>
      {missing.length > 0 && (
        <details open className="sch-warning">
          <summary>Не распределено · {missing.length}</summary>
          <ul>{missing.map((text,i) => <li key={i}>{text}</li>)}</ul>
        </details>
      )}
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead><tr><th>Время, МСК</th>{mats.map(n => <th key={n}>Ковёр {n}</th>)}</tr></thead>
          <tbody>{times.map(time => {
            const pause = settings.breaks.find(b => b.from === time);
            if (pause) return <tr key={time} className="sch-break"><td>{time}–{pause.to}</td><td colSpan={mats.length}>Перерыв</td></tr>;
            return (
              <tr key={time}>
                <td>{time}</td>
                {mats.map(n => {
                  const slot = cells.get(time + ':' + n);
                  if (!slot) return <td key={n} />;
                  const p = byId.get(slot.id);
                  const form = p?.forms?.[slot.form];
                  if (!p || !form) return <td key={n} className="adm-fail">Заявка или форма удалена</td>;
                  return <td key={n}>
                    <b className="adm-time">{slot.from}–{slot.to}</b>
                    <b>{slot.groupSize ? slot.school + ' · ' + slot.groupSize + ' чел.' : slot.name}</b>
                    <small>{slot.groupSize ? 'Рук. ' + slot.name : slot.school}</small>
                    <div><span className={'adm-tag ' + (slot.weapon ? 'weapon' : 'empty')}>{slot.weapon ? 'с оружием' : 'без оружия'}</span> {slot.description}</div>
                    {p.preferredTime && <small>Заявлено {p.preferredTime.from}–{p.preferredTime.to}</small>}
                  </td>;
                })}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </section>
  );
}
