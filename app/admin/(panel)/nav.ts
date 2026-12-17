// Разделы админки: порядок здесь = порядок в меню
export const ADMIN_NAV = [
  { href: '/admin/participants', title: 'Участники', hint: 'Спортсмены, которые выступают' },
  { href: '/admin/groups', title: 'Группы', hint: 'Школы, которые выступают группой' },
  { href: '/admin/spectators', title: 'Зрители', hint: 'Кто придёт смотреть' },
  { href: '/admin/sponsors', title: 'Спонсоры', hint: 'Партнёры фестиваля' },
  { href: '/admin/schedule', title: 'Расписание', hint: '19 декабря · Московское время' },
] as const;
