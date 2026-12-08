// Сообщение со списком выступлений для телеграм-канала.
// Вставляется руками в клиент телеги — там работает «клиентский» маркдаун:
// **жирный**, __курсив__ (не MarkdownV2 из Bot API, экранировать ничего не нужно).
// Два списка — с оружием и без: по ним формируют ковры. Человек с несколькими
// формами попадает в список столько раз, сколько форм заявил. Группы — отдельным
// блоком после личных выступлений, тоже по оружию. Про деньги — ни слова.
import { plural } from './plural';

interface AthleteLike {
  fullName: string;
  school?: string;
  forms?: { type: 'empty' | 'weapon'; description?: string }[];
}

interface GroupLike extends AthleteLike {
  members?: { fullName: string }[];
}

const performances = (n: number) => `${n} ${plural(n, 'выступление', 'выступления', 'выступлений')}`;

function rowsOf<T extends AthleteLike>(items: T[], type: 'empty' | 'weapon', who: (x: T) => string): string[] {
  return items.flatMap((x) =>
    (x.forms ?? [])
      .filter((f) => f.type === type)
      .map((f) => `${who(x)} — ${f.description?.trim() || 'форма не указана'}`),
  );
}

function list(title: string, rows: string[]): string[] {
  if (!rows.length) return [];
  return ['', `**${title} · ${rows.length}**`, ...rows.map((r, i) => `${i + 1}. ${r}`)];
}

const athleteName = (a: AthleteLike) => {
  const school = a.school?.trim();
  return `${a.fullName}${school ? ` (${school})` : ''}`;
};

const groupName = (g: GroupLike) => {
  const n = g.members?.length ?? 0;
  const size = n ? `${n} ${plural(n, 'человек', 'человека', 'человек')}, ` : '';
  return `${g.school?.trim() || 'Группа'} (${size}рук. ${g.fullName})`;
};

export function athletesMessage(athletes: AthleteLike[], groups: GroupLike[] = []): string {
  const forms = (xs: AthleteLike[]) => xs.reduce((acc, x) => acc + (x.forms?.length ?? 0), 0);
  const total = forms(athletes) + forms(groups);
  const people = athletes.length;
  const summary = [
    `${people} ${plural(people, 'спортсмен', 'спортсмена', 'спортсменов')}`,
    groups.length ? `${groups.length} ${plural(groups.length, 'группа', 'группы', 'групп')}` : '',
    performances(total),
  ].filter(Boolean).join(', ');
  return [
    `**Легенды Тайцзи II — выступления**`,
    `__19 декабря, Москва · ${summary}__`,
    ...list('С оружием', rowsOf(athletes, 'weapon', athleteName)),
    ...list('Без оружия', rowsOf(athletes, 'empty', athleteName)),
    ...list('Группы, с оружием', rowsOf(groups, 'weapon', groupName)),
    ...list('Группы, без оружия', rowsOf(groups, 'empty', groupName)),
  ].join('\n');
}

// Список зрителей для того же канала: только ФИО, без контактов и денег.
export function spectatorsMessage(spectators: { fullName: string }[]): string {
  const n = spectators.length;
  return [
    `**Легенды Тайцзи II — зрители**`,
    `__19 декабря, Москва · ${n} ${plural(n, 'зритель', 'зрителя', 'зрителей')}__`,
    '',
    ...spectators.map((s, i) => `${i + 1}. ${s.fullName}`),
  ].join('\n');
}
