import { getParticipants, type Participant } from '@/lib/participants';
import { rub } from '@/lib/registration';
import { plural } from '@/lib/plural';
import { athletesMessage } from '@/lib/telegram-message';
import AdminPage, { AdminEmpty, AdminError } from '../admin-page';
import Contacts from '../contacts';
import CopyButton from '../copy-button';
import { ADMIN_NAV } from '../nav';
import PaidToggle from '../paid-toggle';
import EditRequest from '../edit-request';
import RemovableRow from '../removable-row';
import { LiveCount, RemovalProvider } from '../removal';
import PaidFilter, { paidToBool, parsePaid } from '../paid-filter';

const { title, hint } = ADMIN_NAV[0];

type Props = { searchParams: Promise<{ paid?: string | string[] }> };

export default async function Page({ searchParams }: Props) {
  const paid = parsePaid((await searchParams).paid);
  const filter = (
    <>
      <PaidFilter path="/admin/participants" current={paid} />
      <EditRequest role="athlete" filter={paid} />
    </>
  );
  let athletes: Participant[];
  // В сообщение для телеги — только оплатившие, независимо от фильтра таблицы
  let paidAthletes: Participant[];
  let groups: Participant[];
  try {
    [athletes, paidAthletes, groups] = await Promise.all([
      getParticipants('athlete', paidToBool(paid)),
      getParticipants('athlete', true),
      getParticipants('group'),
    ]);
  } catch (e) {
    console.error('[admin/participants]', e);
    return <AdminPage title={title} hint={hint} filters={filter}><AdminError text="Не удалось загрузить участников из Directual" /></AdminPage>;
  }

  const paidGroups = groups.filter(g => g.isPaid);
  const visibleGroups = paid === 'all' ? groups : groups.filter(g => g.isPaid === paidToBool(paid));
  const members = visibleGroups.reduce((n, g) => n + (g.members?.length ?? 0), 0);

  return (
    <RemovalProvider>
      <AdminPage
        title={title}
        hint={hint}
        count={<LiveCount total={athletes.length} />}
        stats={<><span>Группы · {visibleGroups.length}</span><span>Людей в группах · {members}</span></>}
        filters={filter}
        actions={paidAthletes.length + paidGroups.length > 0 && (
          <CopyButton
            text={athletesMessage(paidAthletes, paidGroups)}
            label={`Копировать сообщение · ${paidAthletes.length} оплатили${paidGroups.length ? ` + ${paidGroups.length} ${plural(paidGroups.length, 'группа', 'группы', 'групп')}` : ''}`}
          />
        )}
      >
        {athletes.length === 0 ? <AdminEmpty text={paid === 'all' ? 'Пока никто не зарегистрировался' : 'По этому фильтру никого'} /> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Участник</th>
                  <th>Школа</th>
                  <th>Стаж</th>
                  <th>Выступления</th>
                  <th>Контакты</th>
                  <th>Оплата</th>
                  <th className="r">Взнос</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {athletes.map((a, i) => {
                  const cells = (
                    <>
                      <td className="num">{i + 1}</td>
                      <td>
                        <b>{a.fullName}</b>
                        {a.age ? <small>{a.age} {plural(a.age, 'год', 'года', 'лет')}</small> : null}
                      </td>
                      <td>{a.school || <span className="muted">—</span>}</td>
                      <td>{a.experience || <span className="muted">—</span>}</td>
                      <td>
                        {a.preferredTime && (
                          <b className="adm-time">{a.preferredTime.from}–{a.preferredTime.to}</b>
                        )}
                        {a.duration && <b className="adm-time">{a.duration} мин на форму</b>}
                        <ul className="adm-forms">
                          {a.forms?.map((f, j) => (
                            <li key={j}>
                              <span className={`adm-tag ${f.type}`}>{f.type === 'weapon' ? 'с оружием' : 'без оружия'}</span>
                              {f.description}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td><Contacts p={a} /></td>
                      <td><PaidToggle id={a.id} name={a.fullName} paid={a.isPaid} /></td>
                      <td className="r">
                        <b>{rub(a.sum)}</b>
                        {a.orderNum && <small>№ {a.orderNum}</small>}
                      </td>
                    </>
                  );
                  return a.isPaid
                    ? <tr key={a.id} className="is-paid">{cells}<td className="r"><EditRequest p={a} /></td></tr>
                    : <RemovableRow key={a.id} id={a.id} className="is-unpaid" extra={<EditRequest p={a} />}>{cells}</RemovableRow>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminPage>
    </RemovalProvider>
  );
}
