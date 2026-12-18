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

  const columns = mat ? [mat] : Array.from({ length: mats }, (_, i) => i + 1);
  // На соседних коврах старт может отличаться на несколько минут.
  // Совмещаем пересекающиеся выступления в одной строке, сохраняя их точное время.
  const occupied = new Set<number>();
  let line = 1;
  let until = '';
  const lines = times.map(time => {
    const items = rows.get(time);
    if (!items || time >= until || items.some(item => occupied.has(item.mat))) {
      line++;
      occupied.clear();
      until = '';
    }
    if (items) {
      for (const item of items) {
        occupied.add(item.mat);
        if (!until || item.to < until) until = item.to;
      }
    }
    return line;
  });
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
      ) : (
        <div className="program-columns">
          {columns.map(n => (
            <section className="program-column" style={{ gridRow: `1 / span ${line}` }} key={n} aria-label={`Ковёр ${n}`}>
              <h2>Ковёр {n}</h2>
              {times.map((time, order) => {
                const s = rows.get(time)?.find(item => item.mat === n);
                const pause = pauses.get(time);
                if (!s && !pause) return null;
                return (
                  <div key={time} style={{ order, gridRow: lines[order] }} className={'program-row' + (pause ? ' pause' : '')}>
                    <div className="program-hour"><time>{time}</time><span>до {s?.to ?? pause}</span></div>
                    {s ? (
                      <article>
                        <span className="program-mat">Ковёр {s.mat}</span>
                        <h3>{s.groupSize ? s.school || 'Группа' : s.name}</h3>
                        {s.groupSize ? <p>Группа · {s.groupSize} чел. · Рук. {s.name}</p> : s.school && <p>{s.school}</p>}
                        <div>{s.description} <span>{s.weapon ? 'с оружием' : 'без оружия'}</span></div>
                      </article>
                    ) : <strong>Перерыв</strong>}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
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
