import { getParticipants, type Participant } from '@/lib/participants';
import { rub } from '@/lib/registration';
import { plural } from '@/lib/plural';
import { spectatorsMessage } from '@/lib/telegram-message';
import Contacts from '../contacts';
import CopyButton from '../copy-button';
import AdminPage, { AdminEmpty, AdminError } from '../admin-page';
import { ADMIN_NAV } from '../nav';
import PaidToggle from '../paid-toggle';
import EditRequest from '../edit-request';
import RemovableRow from '../removable-row';
import { LiveCount, RemovalProvider } from '../removal';
import PaidFilter, { paidToBool, parsePaid } from '../paid-filter';

const { title, hint } = ADMIN_NAV[2];

type Props = { searchParams: Promise<{ paid?: string | string[] }> };

export default async function Page({ searchParams }: Props) {
  const paid = parsePaid((await searchParams).paid);
  const filter = (
    <>
      <PaidFilter path="/admin/spectators" current={paid} />
      <EditRequest role="spectator" filter={paid} />
    </>
  );
  let spectators: Participant[];
  // В сообщение — только оплатившие, независимо от фильтра таблицы
  let paidSpectators: Participant[];
  try {
    [spectators, paidSpectators] = await Promise.all([
      getParticipants('spectator', paidToBool(paid)),
      getParticipants('spectator', true),
    ]);
  } catch (e) {
    console.error('[admin/spectators]', e);
    return <AdminPage title={title} hint={hint} filters={filter}><AdminError text="Не удалось загрузить зрителей из Directual" /></AdminPage>;
  }

  return (
    <RemovalProvider>
      <AdminPage
        title={title}
        hint={hint}
        count={<LiveCount total={spectators.length} />}
        filters={filter}
        actions={paidSpectators.length > 0 && (
          <CopyButton
            text={spectatorsMessage(paidSpectators)}
            label={`Копировать список · ${paidSpectators.length} ${plural(paidSpectators.length, 'оплатил', 'оплатили', 'оплатили')}`}
          />
        )}
      >
        {spectators.length === 0 ? <AdminEmpty text={paid === 'all' ? 'Пока никто не зарегистрировался' : 'По этому фильтру никого'} /> : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>Зритель</th>
                  <th>Контакты</th>
                  <th>Оплата</th>
                  <th className="r">Взнос</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {spectators.map((s, i) => {
                  const cells = (
                    <>
                      <td className="num">{i + 1}</td>
                      <td><b>{s.fullName}</b></td>
                      <td><Contacts p={s} /></td>
                      <td><PaidToggle id={s.id} name={s.fullName} paid={s.isPaid} /></td>
                      <td className="r">
                        <b>{rub(s.sum)}</b>
                        {s.orderNum && <small>№ {s.orderNum}</small>}
                      </td>
                    </>
                  );
                  return s.isPaid
                    ? <tr key={s.id} className="is-paid">{cells}<td className="r"><EditRequest p={s} /></td></tr>
                    : <RemovableRow key={s.id} id={s.id} className="is-unpaid" extra={<EditRequest p={s} />}>{cells}</RemovableRow>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </AdminPage>
    </RemovalProvider>
  );
}
