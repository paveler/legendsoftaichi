'use client';

import { useState } from 'react';
import type { Performance } from '@/lib/schedule';
import type { PreferredTime } from '@/lib/preferred-time';
import { SITE_NAME, VENUE } from '@/lib/site';
import { plural } from '@/lib/plural';

const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

export default function Program({ slots, breaks, mats }: {
  slots: Performance[]; breaks: PreferredTime[]; mats: number;
}) {
  const [query, setQuery] = useState('');
  const [mat, setMat] = useState(0);
  const words = normalize(query.trim()).split(/\s+/);
  const rows = new Map<string, Performance[]>();
  let count = 0;
  for (const s of slots) {
    if (mat && mat !== s.mat) continue;
    const text = normalize([s.name, s.school, s.description].join(' '));
    if (!words.every(word => text.includes(word))) continue;
    if (!rows.has(s.from)) rows.set(s.from, []);
    rows.get(s.from)!.push(s);
    count++;
  }
  const pauses = new Map((query.trim() ? [] : breaks).map(b => [b.from, b.to]));
  const times = [...new Set([...rows.keys(), ...pauses.keys()])].sort();

  const summary = `${count} ${plural(count, 'выступление', 'выступления', 'выступлений')}`;

  return (
    <section className="program-body">
      <div className="program-tools">
        <input type="search" aria-label="Поиск по имени, школе или форме" placeholder="Имя, школа или форма"
          value={query} onChange={e => setQuery(e.target.value)} />
        <div role="group" aria-label="Выбор ковра">
          {Array.from({length: mats + 1}, (_, n) => (
            <button key={n} aria-pressed={mat === n} onClick={() => setMat(n)}>{n ? 'Ковёр ' + n : 'Все ковры'}</button>
          ))}
        </div>
      </div>
      <div className="program-total">
        <span role="status">{summary} · МСК</span>
        <button className="program-print" type="button" disabled={!count} onClick={() => window.print()}
          title="Распечатать расписание с текущими фильтрами">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
            <path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1" />
          </svg>
          Печать
        </button>
      </div>
      {!count ? (
        <div className="program-notice">
          <strong>Выступлений не найдено</strong>
          <p><button onClick={() => { setQuery(''); setMat(0); }}>Сбросить фильтры</button></p>
        </div>
      ) : times.map(time => {
        const items = rows.get(time);
        const commonEnd = items ? (items.every(s => s.to === items[0].to) ? items[0].to : null) : pauses.get(time);
        return (
          <div key={time} className={'program-row' + (!items ? ' pause' : '')}>
            <div className="program-hour"><time>{time}</time>{commonEnd && <span>до {commonEnd}</span>}</div>
            {items ? <div className="program-items">
              {items.map(s => (
                <article key={s.mat}>
                  <span className="program-mat">Ковёр {s.mat}{!commonEnd && ` · до ${s.to}`}</span>
                  <h2>{s.groupSize ? s.school || 'Группа' : s.name}</h2>
                  {s.groupSize ? <p>Группа · {s.groupSize} чел. · Рук. {s.name}</p> : s.school && <p>{s.school}</p>}
                  <div>{s.description} <span>{s.weapon ? 'с оружием' : 'без оружия'}</span></div>
                </article>
              ))}
            </div> : <strong>Перерыв</strong>}
          </div>
        );
      })}
      {count > 0 && (
        <table className="program-sheet">
          <colgroup><col /><col /><col /><col /></colgroup>
          <thead>
            <tr><th colSpan={4}>
              <div className="sheet-title"><strong>{SITE_NAME} · Расписание</strong><span>19 декабря 2026</span></div>
              <div className="sheet-meta">{VENUE.city}, {VENUE.name} · {VENUE.street}</div>
              <div className="sheet-meta">
                {mat ? `Ковёр № ${mat}` : 'Все ковры'} · {summary}{query.trim() && ` · Поиск «${query.trim()}»`}
              </div>
            </th></tr>
            <tr><th>Время, МСК</th><th>Ковёр</th><th>Участник или группа</th><th>Выступление</th></tr>
          </thead>
          <tbody>
            {times.map(time => rows.get(time)?.map(s => (
              <tr key={time + '-' + s.mat}>
                <td>{s.from}–{s.to}</td>
                <td>{s.mat}</td>
                <td>
                  <strong>{s.groupSize ? s.school || 'Группа' : s.name}</strong>
                  {s.groupSize ? <small>Группа · {s.groupSize} чел. · Рук. {s.name}</small> : s.school && <small>{s.school}</small>}
                </td>
                <td>{s.description}<small>{s.weapon ? 'С оружием' : 'Без оружия'}</small></td>
              </tr>
            )) ?? (
              <tr key={time} className="sheet-break"><td>{time}–{pauses.get(time)}</td><td colSpan={3}>Перерыв</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
