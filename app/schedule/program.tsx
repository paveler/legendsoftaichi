'use client';

import { useState } from 'react';
import type { Performance } from '@/lib/schedule';
import type { PreferredTime } from '@/lib/preferred-time';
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
        <span role="status">{count} {plural(count, 'выступление', 'выступления', 'выступлений')}</span>
        <span>Московское время</span>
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
    </section>
  );
}
