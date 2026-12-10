import { useT } from '../i18n/index.js';

export default function SupplyDemandPanel({ data }) {
  const t = useT();
  if (!data) return null;

  const districts = data.districts ?? ['Kalutara', 'Anuradhapura', 'Nuwara Eliya'];
  const matrix = data.matrix ?? [];
  const alerts = data.salvage_alerts ?? [];

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('officer.supply_title')}</h2>
        {data.demo_data && (
          <span className="rounded-full bg-[#d97706]/15 px-3 py-1 text-xs font-bold text-[#b45309] dark:text-amber-300">
            {t('common.demo_data')}
          </span>
        )}
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] text-left text-sm">
          <thead>
            <tr className="border-b border-[#DCE6DC] text-xs uppercase text-gray-500 dark:border-[#23382A] dark:text-gray-400">
              <th className="py-2 pr-3">{t('plots.crop_label')}</th>
              {districts.map((d) => (
                <th key={d} className="px-2 py-2">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#DCE6DC] dark:divide-[#23382A]">
            {matrix.map((row) => (
              <tr key={row.crop_id}>
                <td className="py-2.5 pr-3 font-semibold">{t(`crops.${row.crop_id}`)}</td>
                {districts.map((dist) => {
                  const val = Number(row[dist] ?? 0);
                  const positive = val >= 0;
                  return (
                    <td key={dist} className="px-2 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-16 overflow-hidden rounded-full bg-gray-200 dark:bg-[#23382A]">
                          <div
                            className={`h-full rounded-full ${positive ? 'bg-[#16a34a] dark:bg-[#34D399]' : 'bg-red-500'}`}
                            style={{ width: `${Math.min(100, Math.abs(val) * 2)}%` }}
                          />
                        </div>
                        <span className={`text-xs font-bold ${positive ? 'text-[#14532d] dark:text-[#34D399]' : 'text-red-600 dark:text-red-300'}`}>
                          {positive ? `+${val}%` : `${val}%`}
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {alerts.length > 0 && (
        <div className="mt-5 space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            {t('officer.salvage_title')}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-400/40 dark:bg-amber-950/35 dark:text-amber-100"
              >
                <p className="font-bold">
                  {t(`crops.${a.crop_id}`)} · {a.tons}t
                </p>
                <p className="mt-0.5 text-xs opacity-85">
                  {t(`ds.${a.from_ds}`)} → {a.to_district} ({a.urgency})
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
