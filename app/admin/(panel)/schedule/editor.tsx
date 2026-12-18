'use client';

import { useRef, useState } from 'react';
import { distribute, settingsError, applyScheduleEdit, type ScheduleEdit, type Entry, type Plan, type Schedule, type Settings } from '@/lib/schedule';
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

export default function Editor({ initial, entries, roster, version }: {
  initial: Schedule; entries: Entry[]; roster: string; version: string;
}) {
  const [settings, setSettings] = useState(initial.settings);
  const [preview, setPreview] = useState<Plan>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [history, setHistory] = useState<{ plan: Plan; change: ScheduleEdit; notice?: string }[]>([]);
  const [selectedCell, setSelectedCell] = useState<number | null>(null);
  const [editError, setEditError] = useState('');
  const plan = history.at(-1)?.plan ?? preview ?? initial.plan;
  const publishing = !!preview || history.length > 0;

  function resetChanges() {
    if (history.length && !window.confirm('Отменить несохранённые изменения расписания?')) return false;
    setHistory([]);
    setSelectedCell(null);
    setEditError('');
    return true;
  }

  const last = history.at(-1);

  function exchange(a: number, b: number) {
    if (a === b) return setSelectedCell(null);
    apply({ kind: 'swap', cells: [a, b] });
  }

  function apply(change: ScheduleEdit) {
    if (!plan || saving) return;
    setSelectedCell(null);
    setEditError('');
    const result = applyScheduleEdit(plan, entries, change);
    if (typeof result === 'string') return setEditError(result);
    let notice;
    if (change.kind === 'insert') {
      const slot = result.slots.find(s => s.id === change.id && s.form === change.form)!;
      const window = entries.find(p => p.id === change.id)?.preferredTime;
      notice = `Добавлено · Ковёр № ${slot.mat} · ${slot.from}–${slot.to}`;
      if (slot.to > plan.settings.to) notice += ' · Позже окончания фестиваля';
      if (window && (slot.from < window.from || slot.to > window.to)) notice += ' · Вне желаемого времени';
    }
    setHistory([...history, { plan: result, change, notice }]);
    setSaved(false);
    setError('');
  }

  const changed = !sameSettings(settings, initial.settings);
  const selected = entries.filter(p => settings.includeUnpaid || p.isPaid);
  const groups = selected.filter(p => p.role === 'group');
  const members = groups.reduce((n, g) => n + g.members.length, 0);
  const total = selected.reduce((n,p) => n + (p.forms?.length ?? 0), 0);

  function update(patch: Partial<Settings>) {
    if (!resetChanges()) return;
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
    if (!message && resetChanges()) setPreview({ settings, roster, slots: distribute(entries, settings) });
  }

  async function save() {
    const message = settingsError(settings);
    if (message) return setError(message);
    setSaving(true);
    const result = await saveSchedule(settings, publishing ? {
      roster, version, generate: !!preview, changes: history.map(item => item.change),
    } : undefined).catch(() => ({ error: 'Не удалось сохранить. Повторите попытку.' }));
    setSaving(false);
    setError(result.error);
    if (!result.error) {
      setPreview(undefined);
      setHistory([]);
      setSelectedCell(null);
      setEditError('');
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
          <button className="adm-send" onClick={save} disabled={!publishing && !changed && !!initial.plan}>
            {saving ? 'Сохраняем…' : publishing ? 'Сохранить и опубликовать' : 'Сохранить настройки'}
          </button>
          {error ? <span className="adm-fail" role="alert">{error}</span>
            : saved ? <span className="adm-ok" role="status">Сохранено ✓</span>
            : publishing || changed ? <span role="status">Изменения не сохранены</span> : null}
        </div>
      </fieldset>
      <a className="sch-public" href="/schedule" target="_blank" rel="noopener">Открыть публичное расписание ↗</a>
      {!plan ? <p>Нажмите «Распределить», чтобы увидеть расписание перед сохранением.</p> : (
        <>
          {(!sameSettings(settings, plan.settings) || plan.roster !== roster) && (
            <p className="adm-fail" role="alert">Настройки или заявки изменились. Можно добавить отдельное выступление без пересчёта остальных.</p>
          )}
          <div className="sch-swap-tools">
            <span role="status" className={editError || error ? 'adm-fail' : undefined}>
              {editError || error || (selectedCell !== null
                ? `Ковёр ${plan.slots[selectedCell].mat}, ${plan.slots[selectedCell].from} · Выберите второе выступление`
                : last?.notice ?? 'Перетащите выступление на другое или нажмите на две ячейки по очереди.')}
            </span>
            {selectedCell !== null && <button className="adm-send" onClick={() => setSelectedCell(null)}>Снять выбор</button>}
            {history.length > 0 && <>
              <button className="adm-send" disabled={saving} onClick={() => {
                setHistory(history.slice(0, -1));
                setSelectedCell(null);
                setEditError('');
                setError('');
              }}>{last?.change.kind === 'insert' ? 'Отменить добавление' : 'Отменить обмен'}</button>
              <button className="adm-btn" disabled={saving} onClick={save}>{saving ? 'Сохраняем…' : 'Сохранить и опубликовать'}</button>
            </>}
          </div>
          <Board insert={(id, form) => apply({ kind: 'insert', id, form })} entries={entries} plan={plan} disabled={saving} selected={selectedCell}
            select={i => {
              setEditError('');
              if (selectedCell === null) setSelectedCell(i);
              else exchange(selectedCell, i);
            }} exchange={exchange} />
        </>
      )}
    </>
  );
}

function Board({ entries, plan, disabled, selected, select, exchange, insert }: {
  insert: (id: string, form: number) => void;
  entries: Entry[]; plan: Plan; disabled: boolean; selected: number | null;
  select: (i: number) => void; exchange: (a: number, b: number) => void;
}) {
  const dragging = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const { settings, slots } = plan;
  const byId = new Map(entries.map(p => [p.id, p]));
  const placed = new Set(slots.map(slot => slot.id + ':' + slot.form));
  const missing = entries.filter(p => settings.includeUnpaid || p.isPaid).flatMap(p => {
    if (!p.forms?.length) return [<li key={p.id}>{title(p)} — нет форм в заявке</li>];
    return p.forms.flatMap((f, i) => {
      if (placed.has(p.id + ':' + i)) return [];
      const time = p.preferredTime;
      return [
        <li key={p.id + ':' + i}>
          <span>{title(p)} · {f.description}{time && ` · Желаемое время ${time.from}–${time.to}`}</span>
          <button type="button" className="adm-send" disabled={disabled} onClick={() => insert(p.id, i)}>
            Засунуть в расписание
          </button>
        </li>,
      ];
    });
  });
  const times = [...new Set([...slots.map(s => s.from), ...settings.breaks.map(b => b.from)])].sort();
  const mats = Array.from({ length: settings.mats }, (_,i) => i + 1);
  const cells = new Map(slots.map((s, i) => [s.from + ':' + s.mat, i]));
  return (
    <section className="sch-board">
      <h2>Выступления · {slots.length}</h2>
      {missing.length > 0 && (
        <details open className="sch-warning">
          <summary>Не распределено · {missing.length}</summary>
          <ul>{missing}</ul>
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
                  const i = cells.get(time + ':' + n);
                  if (i === undefined) return <td key={n} />;
                  const slot = slots[i];
                  const p = byId.get(slot.id);
                  const form = p?.forms?.[slot.form];
                  if (!p || !form) return <td key={n} className="adm-fail">Заявка или форма удалена</td>;
                  return <td key={n} className="sch-cell">
                    <button type="button" disabled={disabled} draggable={!disabled}
                      className={over === i ? 'sch-slot over' : 'sch-slot'}
                      aria-pressed={selected === i}
                      onClick={() => select(i)}
                      onDragStart={e => {
                        dragging.current = i;
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', slot.from);
                      }}
                      onDragOver={e => {
                        if (dragging.current === null || disabled) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        setOver(i);
                      }}
                      onDragLeave={e => {
                        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setOver(null);
                      }}
                      onDragEnd={() => { dragging.current = null; setOver(null); }}
                      onDrop={e => {
                        e.preventDefault();
                        if (dragging.current !== null) exchange(dragging.current, i);
                        dragging.current = null;
                        setOver(null);
                      }}>
                      <span aria-hidden="true" className="sch-grip">⠿</span>
                      <b className="adm-time">{slot.from}–{slot.to}</b>
                      <b>{slot.groupSize ? slot.school + ' · ' + slot.groupSize + ' чел.' : slot.name}</b>
                      <small>{slot.groupSize ? 'Рук. ' + slot.name : slot.school}</small>
                      <span className="sch-form"><span className={'adm-tag ' + (slot.weapon ? 'weapon' : 'empty')}>{slot.weapon ? 'с оружием' : 'без оружия'}</span> {slot.description}</span>
                      {p.preferredTime && <small>Заявлено {p.preferredTime.from}–{p.preferredTime.to}</small>}
                    </button>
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
