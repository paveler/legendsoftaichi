import { parsePreferredTime, type PreferredTime } from './preferred-time';
import type { Participant } from './participants';

export type Settings = {
  mats: number;
  from: string;
  to: string;
  duration: number;
  gap: number;
  breaks: PreferredTime[];
  includeUnpaid: boolean;
  groupsTogether: boolean;
  groupStart: string;
  groupMat: number;
};

export const defaults: Settings = {
  mats: 2, from: '10:00', to: '18:00', duration: 5, gap: 1, breaks: [], includeUnpaid: true,
  groupsTogether: false, groupStart: '', groupMat: 1,
};

export function settingsError(s: Settings): string {
  if (!s || !parsePreferredTime(s)) return 'Проверьте время начала и окончания фестиваля.';
  if (typeof s.groupsTogether !== 'boolean' || typeof s.groupStart !== 'string') return 'Проверьте настройки групп.';
  if (s.groupsTogether && s.groupStart && !parsePreferredTime({ from: s.groupStart, to: s.to }))
    return 'Начало групп должно быть раньше окончания фестиваля.';
  const firstStart = s.groupsTogether && s.groupStart && s.groupStart < s.from ? s.groupStart : s.from;
  if (!Number.isInteger(s.mats) || s.mats < 1 || s.mats > 50) return 'Укажите от 1 до 50 ковров.';
  if (!Number.isInteger(s.groupMat) || s.groupMat < 1 || s.groupMat > s.mats)
    return 'Выберите существующий ковёр для групп.';
  if (!Number.isInteger(s.duration) || s.duration < 1 || s.duration > minutes(s.to) - minutes(s.from))
    return 'Укажите длительность в целых минутах в пределах фестиваля.';
  if (!Number.isInteger(s.gap) || s.gap < 0 || s.gap > 1440) return 'Интервал должен быть целым числом минут от 0 до 1440.';
  if (!Array.isArray(s.breaks) || typeof s.includeUnpaid !== 'boolean') return 'Проверьте настройки.';
  if (s.breaks.some(b => !parsePreferredTime(b) || b.from < firstStart || b.to > s.to))
    return 'Укажите начало и конец каждого перерыва в пределах фестиваля.';
  const sorted = [...s.breaks].sort((a, b) => a.from.localeCompare(b.from));
  if (sorted.some((b, i) => i && sorted[i - 1].to > b.from)) return 'Перерывы пересекаются.';
  return '';
}

export type Entry = Pick<Participant, 'id' | 'fullName' | 'school' | 'role' | 'forms' | 'duration' | 'preferredTime' | 'isPaid'> & {
  members: string[];
};
// Снимок для публичного расписания. Контакты, состав группы и данные об оплате не публикуем.
export type Performance = PreferredTime & {
  mat: number; name: string; school: string; groupSize: number; description: string; weapon: boolean;
};
export type Slot = Performance & { id: string; form: number };
export type Plan = { slots: Slot[]; settings: Settings; roster: string };
export type Schedule = { settings: Settings; plan?: Plan };

function minutes(t: string) {
  return Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
}

function clock(t: number) {
  return [Math.floor(t / 60), t % 60].map(n => String(n).padStart(2, '0')).join(':');
}

// В личной и групповой заявках имя и фамилия могут быть записаны в разном порядке.
function person(name: string) {
  return (name.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]+/gu) ?? [])
    .sort().join(' ');
}

// Группа со своим окном участвует в общем распределении, включая обмен слотами.
function inGroupBlock(p: Entry, s: Settings) {
  return s.groupsTogether && p.role === 'group' && !p.preferredTime;
}

function performers(p: Entry) {
  const names = p.role === 'group' ? p.members : [p.fullName];
  const keys = new Set(names.map(person).filter(Boolean));
  if (!keys.size) keys.add('id:' + p.id);
  return keys;
}

type Interval = { start: number; end: number };

// Ближайшее свободное место с учётом перерывов, ковра и всех исполнителей.
function earliest(start: number, limit: number, duration: number, calendars: Interval[][]) {
  let time = start;
  while (time + duration <= limit) {
    const before = time;
    for (const intervals of calendars) {
      for (const busy of intervals) {
        if (time + duration <= busy.start) break;
        if (time < busy.end) time = busy.end;
      }
    }
    if (time === before) return time;
  }
  return Infinity;
}

export function distribute(entries: Entry[], s: Settings): Slot[] {
  const error = settingsError(s);
  if (error) throw new Error(error);
  const selected = entries.filter(p => s.includeUnpaid || p.isPaid);
  const names = new Map(selected.map(p => [p.id, performers(p)]));
  const base = place(selected, s, names, 0);

  // Хотим дать человеку отдых хотя бы на одну обычную форму между выходами.
  // Сравниваем готовые сетки, чтобы из-за отдыха не потерять выступления в узких окнах.
  const rest = s.duration + s.gap;
  function consecutive(slots: Slot[]) {
    const lastEnd = new Map<string, number>();
    let count = 0;
    for (const slot of slots) {
      for (const name of names.get(slot.id)!) {
        const previous = lastEnd.get(name);
        if (previous !== undefined && minutes(slot.from) - previous < s.gap + rest) count++;
        lastEnd.set(name, minutes(slot.to));
      }
    }
    return count;
  }

  if (!consecutive(base)) return base;
  separateNeighbors(base, selected, names, s, rest);
  const repeats = consecutive(base);
  if (!repeats) return base;
  const spaced = place(selected, s, names, rest);
  const placed = new Set(spaced.map(slot => slot.id + ':' + slot.form));
  if (base.some(slot => !placed.has(slot.id + ':' + slot.form))) return base;
  return consecutive(spaced) < repeats ? spaced : base;
}

// Сначала пробуем обменять равные по длине выступления без изменения сетки.
function separateNeighbors(slots: Slot[], entries: Entry[], names: Map<string, Set<string>>, s: Settings, rest: number) {
  const byId = new Map(entries.map(p => [p.id, p]));
  // В календарях хранятся ссылки на слоты, поэтому обмен временем виден всем участникам.
  const busy = new Map<string, Slot[]>();
  for (const slot of slots) {
    for (const key of names.get(slot.id)!) {
      if (!busy.has(key)) busy.set(key, []);
      busy.get(key)!.push(slot);
    }
  }

  function fits(who: Slot, when: Slot) {
    const window = byId.get(who.id)!.preferredTime;
    if (window && (when.from < window.from || when.to > window.to)) return false;
    const start = minutes(when.from) - s.gap - rest;
    const end = minutes(when.to) + s.gap + rest;
    for (const key of names.get(who.id)!) {
      for (const other of busy.get(key)!) {
        if (other !== who && minutes(other.from) < end && minutes(other.to) > start) return false;
      }
    }
    return true;
  }

  for (const a of slots) {
    if (fits(a, a)) continue;
    const length = minutes(a.to) - minutes(a.from);
    const b = slots.find(candidate =>
      candidate.from !== a.from && minutes(candidate.to) - minutes(candidate.from) === length &&
      inGroupBlock(byId.get(a.id)!, s) === inGroupBlock(byId.get(candidate.id)!, s) &&
      fits(a, candidate) && fits(candidate, a));
    if (!b) continue;
    const { from, to, mat } = a;
    Object.assign(a, { from: b.from, to: b.to, mat: b.mat });
    Object.assign(b, { from, to, mat });
  }
  slots.sort((a, b) => a.from.localeCompare(b.from) || a.mat - b.mat);
}

function place(entries: Entry[], s: Settings, names: Map<string, Set<string>>, rest: number): Slot[] {
  const breaks = s.breaks.map(b => ({ start: minutes(b.from), end: minutes(b.to) })).sort((a,b) => a.start-b.start);
  const mats = Array.from({ length: s.mats }, () => [] as Interval[]);
  const people = new Map<string, Interval[]>();
  const groupStart = minutes(s.groupsTogether && s.groupStart ? s.groupStart : s.from);
  const tasks = entries.flatMap(p => {
    const dedicated = inGroupBlock(p, s);
    const calendars = [...names.get(p.id)!].map(key => {
      if (!people.has(key)) people.set(key, []);
      return people.get(key)!;
    });
    const start = dedicated ? groupStart : minutes(s.from);
    const end = minutes(p.preferredTime?.to ?? s.to);
    return (p.forms ?? []).map((f, form) => ({
      name: p.fullName, school: p.school ?? '', groupSize: p.role === 'group' ? p.members.length : 0,
      description: f.description, weapon: f.type === 'weapon',
      id: p.id, form, duration: p.duration ?? s.duration, dedicated, calendars, constrained: !!p.preferredTime,
      start: p.preferredTime ? Math.max(start, minutes(p.preferredTime.from)) : start,
      end: Math.min(minutes(s.to), end),
    }));
  });

  // Если для групп выделен ковёр, заполняем его первым. В общем режиме приоритет только у узких окон.
  tasks.sort((a, b) => Number(b.dedicated) - Number(a.dedicated) || Number(b.constrained) - Number(a.constrained)
    || (a.end - a.start) - (b.end - b.start) || a.form - b.form || a.end - b.end);
  const slots: Slot[] = [];
  let nextMat = 0;
  let groupBlockOpen = false;
  let soloStart = minutes(s.from);
  for (const task of tasks) {
    // Промежутки внутри группового блока оставляем свободными.
    // До первого и после последнего выступления ковёр доступен всем.
    if (groupBlockOpen && !task.dedicated) {
      const calendar = mats[s.groupMat - 1];
      const end = calendar[calendar.length - 1].end;
      mats[s.groupMat - 1] = [{ start: calendar[0].start, end }];
      // При раннем старте все ковры ждут завершения групп. В end уже включён интервал.
      if (groupStart < minutes(s.from)) soloStart = Math.max(soloStart, end);
      groupBlockOpen = false;
    }
    const start = task.dedicated ? task.start : Math.max(task.start, soloStart);
    let best = Infinity;
    let mat = nextMat;
    // Дополнительный отдых ограничивает только исполнителей. Свободный ковёр
    // можно занять другим выступлением. При нехватке времени снимаем только отдых.
    const rested = rest ? task.calendars.map(calendar =>
      calendar.map(b => ({ start: b.start - rest, end: b.end + rest }))
    ) : null;
    for (const calendars of rested ? [rested, task.calendars] : [task.calendars]) {
      for (let i = 0; i < (task.dedicated ? 1 : mats.length); i++) {
        const index = task.dedicated ? s.groupMat - 1 : (nextMat + i) % mats.length;
        const time = earliest(start, task.end, task.duration, [breaks, mats[index], ...calendars]);
        if (time < best) { best = time; mat = index; }
        if (best === start) break;
      }
      if (Number.isFinite(best)) break;
    }
    if (!Number.isFinite(best)) continue;
    const end = best + task.duration;
    if (task.dedicated) groupBlockOpen = true;
    const { id, form, name, school, groupSize, description, weapon } = task;
    slots.push({ id, form, name, school, groupSize, description, weapon, mat: mat + 1, from: clock(best), to: clock(end) });
    // Запас с обеих сторон нужен и для вставки в свободные окна перед поздними выступлениями.
    for (const calendar of [mats[mat], ...task.calendars]) {
      const busy = { start: best - s.gap, end: end + s.gap };
      const i = calendar.findIndex(b => b.start > busy.start);
      if (i < 0) calendar.push(busy);
      else calendar.splice(i, 0, busy);
    }
    nextMat = (mat + 1) % mats.length;
  }
  return slots.sort((a,b) => a.from.localeCompare(b.from) || a.mat - b.mat);
}

// Номер позиции задаёт время и ковёр. При обмене длительность следует за выступлением.
export type Swap = [number, number];

export function swapSlots(plan: Plan, entries: Entry[], [a, b]: Swap): Plan | string {
  const { slots, settings: s } = plan;
  if (!Number.isInteger(a) || !Number.isInteger(b) || !slots[a] || !slots[b] || a === b)
    return 'Выберите два разных выступления.';
  const byId = new Map(entries.map(p => [p.id, p]));
  const first = byId.get(slots[a].id);
  const second = byId.get(slots[b].id);
  if (!first || !second) return 'Заявка удалена. Обновите расписание.';
  if (inGroupBlock(first, s) !== inGroupBlock(second, s))
    return 'Выступления из отдельного блока групп можно менять только внутри блока.';

  const next = slots.slice();
  for (const [from, dest] of [[a, b], [b, a]]) {
    const item = slots[from];
    const target = slots[dest];
    const end = minutes(target.from) + minutes(item.to) - minutes(item.from);
    if (end > minutes(s.to) && end > minutes(target.to)) return 'Выступление выходит за время окончания фестиваля.';
    const to = clock(end);
    const window = byId.get(item.id)!.preferredTime;
    if (window && (target.from < window.from || to > window.to))
      return `Выступление не попадает в заявленное время ${window.from}–${window.to}.`;
    if (s.breaks.some(p => target.from < p.to && to > p.from))
      return 'Выступление попадает на перерыв.';
    next[dest] = { ...item, mat: target.mat, from: target.from, to };
  }

  for (const i of [a, b]) {
    const item = next[i];
    const people = performers(byId.get(item.id)!);
    for (const other of next) {
      if (item === other || minutes(other.to) + s.gap <= minutes(item.from) ||
          minutes(item.to) + s.gap <= minutes(other.from)) continue;
      if (item.mat === other.mat) return `На ковре № ${item.mat} не хватает времени до следующего выступления.`;
      const entry = byId.get(other.id);
      if (entry && [...performers(entry)].some(name => people.has(name)))
        return `Участник уже занят на ковре № ${other.mat} в ${other.from}–${other.to}.`;
    }
  }
  return { ...plan, slots: next };
}

export type ScheduleEdit =
  | { kind: 'swap'; cells: Swap }
  | { kind: 'insert'; id: string; form: number };

export function applyScheduleEdit(plan: Plan, entries: Entry[], edit: ScheduleEdit): Plan | string {
  if (edit.kind === 'swap') return swapSlots(plan, entries, edit.cells);
  const { settings: s, slots } = plan;
  const byId = new Map(entries.map(p => [p.id, p]));
  const p = byId.get(edit.id);
  const form = p?.forms?.[edit.form];
  if (!p || !Number.isInteger(edit.form) || !form || (!s.includeUnpaid && !p.isPaid))
    return 'Выступление недоступно. Обновите страницу.';
  if (slots.some(slot => slot.id === p.id && slot.form === edit.form))
    return 'Выступление уже в расписании.';

  const duration = p.duration ?? s.duration;
  const names = performers(p);
  const mats = Array.from({ length: s.mats }, () => [] as Interval[]);
  const breaks = s.breaks.map(b => ({ start: minutes(b.from), end: minutes(b.to) }));
  const people: Interval[] = [];
  const dedicated = inGroupBlock(p, s);
  let start = minutes(dedicated && s.groupStart ? s.groupStart : s.from);
  for (const slot of slots) {
    const busy = { start: minutes(slot.from) - s.gap, end: minutes(slot.to) + s.gap };
    mats[slot.mat - 1].push(busy);
    const other = byId.get(slot.id);
    if (p.id === slot.id || (other && [...performers(other)].some(name => names.has(name)))) people.push(busy);
    if (!dedicated && s.groupStart && s.groupStart < s.from && other && inGroupBlock(other, s))
      start = Math.max(start, busy.end);
  }
  const sort = (a: Interval, b: Interval) => a.start - b.start;
  breaks.sort(sort);
  people.sort(sort);
  mats.forEach(calendar => calendar.sort(sort));

  // Ручная вставка не сдвигает соседей. Сначала ищем в желаемом окне,
  // затем разрешаем любой свободный ковёр и продление программы до конца дня.
  const find = (from: number, to: number): Slot | undefined => {
    let best = Infinity;
    let mat = 0;
    for (const [index, calendar] of mats.entries()) {
      const time = earliest(from, to, duration, [breaks, calendar, people]);
      if (time < best || (time === best && dedicated && index + 1 === s.groupMat)) {
        best = time;
        mat = index + 1;
      }
    }
    if (!Number.isFinite(best)) return;
    return {
      id: p.id, form: edit.form, mat, from: clock(best), to: clock(best + duration),
      name: p.fullName, school: p.school ?? '', groupSize: p.role === 'group' ? p.members.length : 0,
      description: form.description, weapon: form.type === 'weapon',
    };
  };
  const window = p.preferredTime;
  const preferred = window && find(Math.max(start, minutes(window.from)), minutes(window.to));
  const slot = preferred || find(start, 1439);
  if (!slot) return 'До конца дня нет места для этого выступления.';
  return { ...plan, slots: [...slots, slot].sort((a,b) => a.from.localeCompare(b.from) || a.mat - b.mat) };
}
