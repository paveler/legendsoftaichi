'use client';

import { useState, useTransition } from 'react';
import { setRequestPaid } from './actions';

export default function PaidToggle({ id, paid, name }: { id: string; paid: boolean; name: string }) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function toggle() {
    setFailed(false);
    startTransition(async () => {
      const result = await setRequestPaid(id, !paid).catch(() => ({ ok: false }));
      setFailed(!result.ok);
    });
  }

  return (
    <>
      <label className={`adm-paid ${paid ? 'yes' : 'no'}`}>
        <input type="checkbox" checked={paid} disabled={pending} onChange={toggle} aria-label={`Оплачено, ${name}`} />
        {pending ? 'Сохраняем…' : paid ? 'Оплачено' : 'Не оплачено'}
      </label>
      {failed && <small className="adm-fail" role="alert">Не удалось изменить оплату</small>}
    </>
  );
}
