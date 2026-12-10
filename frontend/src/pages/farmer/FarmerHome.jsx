import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorKey } from '../../api/client.js';
import AlertBanner from '../../components/AlertBanner.jsx';
import ImpactCounter from '../../components/ImpactCounter.jsx';
import PortalShell from '../../components/PortalShell.jsx';
import TodoList from '../../components/TodoList.jsx';
import WeatherCard from '../../components/WeatherCard.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../i18n/index.js';

const QUICK_GRID = [
  {
    to: '/farmer/doctor',
    key: 'nav.doctor',
    icon: '✚',
    cls: 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-[#22C55E]/30 dark:bg-[#1B1E24] dark:text-[#F4F6F8]',
  },
  {
    to: '/farmer/soil',
    key: 'nav.soil',
    icon: '◈',
    cls: 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-400/30 dark:bg-[#1B1E24] dark:text-[#F4F6F8]',
  },
  {
    to: '/farmer/explorer',
    key: 'nav.explorer',
    icon: '◎',
    cls: 'border-[#DCE6DC] bg-white text-[#0F1F14] dark:border-white/[0.08] dark:bg-[#1B1E24] dark:text-[#F4F6F8]',
  },
  {
    to: '/farmer/sos',
    key: 'nav.sos',
    icon: '⚠',
    cls: 'border-red-300 bg-red-50 text-red-950 dark:border-red-500/35 dark:bg-red-950/35 dark:text-red-100',
  },
];

export default function FarmerHome() {
  const { ds_id } = useAuth();
  const t = useT();

  const [weather, setWeather] = useState(null);
  const [plots, setPlots] = useState([]);
  const [todos, setTodos] = useState([]);
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errKey, setErrKey] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrKey(null);
      try {
        const [wData, pData] = await Promise.all([
          api(`/api/weather/${ds_id || 'KAL-BUL'}`),
          api('/api/plots'),
        ]);
        if (cancelled) return;
        const plotList = pData?.plots ?? [];
        const firstPlotId = plotList[0]?.id ?? plotList[0]?.plot_id ?? null;
        let tData = null;
        if (plotList.length > 0 && firstPlotId !== null && firstPlotId !== undefined) {
          tData = await api(`/api/todos/${firstPlotId}`);
          if (cancelled) return;
        }
        setWeather(wData);
        setPlots(plotList);
        setImpact(pData?.impact ?? tData?.impact ?? null);
        setTodos(tData?.todos ?? []);
      } catch (err) {
        if (!cancelled) setErrKey(errorKey(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [ds_id]);

  async function handleTodoComplete(todo) {
    const taskId = todo.task_id ?? todo.id;
    const res = await api('/api/todo-complete', {
      method: 'POST',
      body: { task_id: taskId },
    });
    setTodos((prev) => prev.map((item) => ((item.task_id ?? item.id) === taskId ? { ...item, completed: true } : item)));
    if (res.impact) setImpact(res.impact);
  }

  return (
    <PortalShell titleKey="farmer.home_title">
      <div className="space-y-5">
        {loading && (
          <div role="status" className="agri-card flex items-center gap-3 p-5 text-sm">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#15803D] border-t-transparent dark:border-[#22C55E]" />
            <span>{t('common.loading')}</span>
          </div>
        )}

        {errKey && (
          <div role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
            {t(errKey)}
          </div>
        )}

        {!loading && weather && (
          <>
            {/* Balanced Desktop Grid: AlertBanner + WeatherCard */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-7">
                <AlertBanner weather={weather} />
              </div>
              <div className="xl:col-span-5">
                <WeatherCard weather={weather} />
              </div>
            </div>

            {/* Balanced Desktop Grid: TodoList + Quick Action Grid */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="xl:col-span-7">
                {plots.length === 0 ? (
                  <section className="agri-card flex flex-col items-start justify-between gap-3 p-4 sm:p-5">
                    <div>
                      <h2 className="text-base font-bold sm:text-lg">{t('todos.title')}</h2>
                      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                        {t('plots.empty_hint')}
                      </p>
                    </div>
                    <Link to="/farmer/plots" className="agri-btn-primary inline-flex min-h-12 items-center px-4">
                      ◫ {t('nav.plots')}
                    </Link>
                  </section>
                ) : (
                  <TodoList todos={todos} onComplete={handleTodoComplete} />
                )}
              </div>
              <section className="agri-card p-4 sm:p-5 xl:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold sm:text-lg">{t('farmer.quick_actions')}</h2>
                  <Link to="/farmer/plots" className="glass-btn px-4">
                    ◫ {t('nav.plots')}
                  </Link>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {QUICK_GRID.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`flex min-h-[88px] flex-col items-start justify-center rounded-2xl border p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${item.cls}`}
                    >
                      <span aria-hidden="true" className="text-lg text-[#15803D] dark:text-[#22C55E]">
                        {item.icon}
                      </span>
                      <span className="mt-1 text-sm font-bold break-words">{t(item.key)}</span>
                    </Link>
                  ))}
                </div>
              </section>
            </div>

            {/* Full-Width Impact Counter */}
            <ImpactCounter impact={impact} />
          </>
        )}
      </div>
    </PortalShell>
  );
}
