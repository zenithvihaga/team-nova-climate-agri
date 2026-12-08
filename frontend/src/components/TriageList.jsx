import { useT } from '../i18n/index.js';

const PRIORITY_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2, UNTRIAGED: 3 };
const PRIORITY_STYLE = {
  HIGH: 'border-red-300 bg-red-100 text-red-900 dark:border-red-500/50 dark:bg-red-500/20 dark:text-red-200',
  MEDIUM: 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-400/50 dark:bg-amber-500/20 dark:text-amber-200',
  LOW: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-500/45 dark:bg-slate-500/20 dark:text-slate-200',
  UNTRIAGED: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-white/20 dark:bg-white/10 dark:text-slate-300',
};

function normalizePriority(raw) {
  if (!raw || raw === 'pending_review') return 'UNTRIAGED';
  const upper = String(raw).toUpperCase();
  return PRIORITY_RANK[upper] !== undefined ? upper : 'UNTRIAGED';
}

export default function TriageList({ reports = [] }) {
  const t = useT();
  const sorted = [...reports].sort((a, b) => {
    const scoreA = typeof a.priority_score === 'number' ? a.priority_score : null;
    const scoreB = typeof b.priority_score === 'number' ? b.priority_score : null;
    if (scoreA !== null && scoreB !== null && scoreA !== scoreB) {
      return scoreB - scoreA;
    }
    const pA = normalizePriority(a.triage_priority ?? a.ai_triage_priority);
    const pB = normalizePriority(b.triage_priority ?? b.ai_triage_priority);
    return (PRIORITY_RANK[pA] ?? 9) - (PRIORITY_RANK[pB] ?? 9);
  });

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('officer.triage_title')}</h2>
        <span className="rounded-full border border-amber-300/60 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-200">
          Estimated / Unverified Triage
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {sorted.map((r) => {
          const priority = normalizePriority(r.triage_priority ?? r.ai_triage_priority);
          const priorityScore = typeof r.priority_score === 'number' ? r.priority_score : null;
          const triageReason = r.triage_reason ?? r.ai_triage_reason ?? null;
          const hasGps = typeof r.lat === 'number' && typeof r.lon === 'number';
          const mapsUrl = hasGps ? `https://maps.google.com/?q=${r.lat},${r.lon}` : null;

          return (
            <article key={r.report_id ?? r.id} className="agri-subcard flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#DCE6DC] bg-white text-xs font-bold text-[#14532d] dark:border-[#23382A] dark:bg-[#132118] dark:text-[#34D399]">
                {r.photo_path && (r.photo_path.startsWith('blob:') || r.photo_path.startsWith('data:')) ? (
                  <img src={r.photo_path} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span>#{r.report_id ?? r.reference_number ?? '—'}</span>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold break-words">
                    {r.farmer_name} · {t(`ds.${r.ds_id}`)} ({r.gn_name})
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                        PRIORITY_STYLE[priority] ?? PRIORITY_STYLE.UNTRIAGED
                      }`}
                    >
                      {priority === 'UNTRIAGED' ? 'UNTRIAGED (Unverified)' : `${priority} (Est.)`}
                    </span>
                    <span className="rounded-full border border-[#DCE6DC] bg-white/70 px-2.5 py-0.5 font-mono text-xs font-semibold text-gray-700 dark:border-white/15 dark:bg-white/10 dark:text-gray-200">
                      {priorityScore !== null ? `Score: ${priorityScore}` : 'Score: — (unverified)'}
                    </span>
                  </div>
                </div>

                <p className="text-xs font-semibold text-[#16a34a] dark:text-[#34D399]">
                  {t(`crops.${r.crop_id}`)} · {r.acres_affected} {t('common.acres')}
                </p>

                <p className="text-sm text-gray-700 dark:text-gray-300 break-words">
                  {triageReason || r.description || 'Triage reason unavailable (pending officer verification).'}
                </p>

                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-12 items-center text-xs font-bold text-[#14532d] underline underline-offset-4 dark:text-[#34D399]"
                  >
                    📍 {t('officer.open_maps')} →
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
