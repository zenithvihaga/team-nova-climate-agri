import { useEffect, useState } from 'react';
import { api, errorKey } from '../../api/client.js';
import PortalShell from '../../components/PortalShell.jsx';
import TodoList from '../../components/TodoList.jsx';
import { useT } from '../../i18n/index.js';

const CROPS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'];

export default function Plots() {
  const t = useT();
  const [plots, setPlots] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [todos, setTodos] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [cropId, setCropId] = useState('paddy');
  const [acres, setAcres] = useState('1');
  const [saving, setSaving] = useState(false);
  const [errKey, setErrKey] = useState(null);

  useEffect(() => {
    api('/api/plots')
      .then((d) => {
        const list = d.plots ?? [];
        setPlots(list);
        if (list[0]) setSelectedId(list[0].plot_id);
      })
      .catch((err) => setErrKey(errorKey(err)));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    api(`/api/todos/${selectedId}`)
      .then((d) => setTodos(d.todos ?? []))
      .catch(() => {});
  }, [selectedId]);

  async function handleAddPlot(e) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await api('/api/plots', {
        method: 'POST',
        body: { name: name.trim(), crop_id: cropId, acres: Number(acres) || 1 },
      });
      if (res.plot) {
        setPlots((prev) => [...prev, res.plot]);
        setSelectedId(res.plot.plot_id);
      }
      setName('');
      setAcres('1');
      setShowAdd(false);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleTodoComplete(todo) {
    await api('/api/todo-complete', {
      method: 'POST',
      body: { action: todo.id, acres: todo.acres ?? 1, plot_id: selectedId },
    });
    setTodos((prev) => prev.map((item) => (item.id === todo.id ? { ...item, completed: true } : item)));
  }

  return (
    <PortalShell titleKey="plots.title">
      <div className="space-y-5">
        <section className="agri-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">{t('plots.title')}</h2>
              <p className="text-sm text-gray-600 dark:text-gray-400 break-words">{t('plots.subtitle')}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAdd((s) => !s)}
              className="agri-btn-primary w-auto px-4"
            >
              {t('plots.add_btn')}
            </button>
          </div>

          {showAdd && (
            <form onSubmit={handleAddPlot} className="agri-subcard mt-4 grid gap-3 p-4 sm:grid-cols-3">
              <div>
                <label htmlFor="plot-name" className="mb-1 block text-xs font-semibold">
                  {t('plots.name_label')}
                </label>
                <input
                  id="plot-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('plots.name_placeholder')}
                  className="agri-input"
                />
              </div>
              <div>
                <label htmlFor="plot-crop" className="mb-1 block text-xs font-semibold">
                  {t('plots.crop_label')}
                </label>
                <select
                  id="plot-crop"
                  value={cropId}
                  onChange={(e) => setCropId(e.target.value)}
                  className="agri-input"
                >
                  {CROPS.map((c) => (
                    <option key={c} value={c}>
                      {t(`crops.${c}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="plot-acres" className="mb-1 block text-xs font-semibold">
                  {t('plots.acres_label')}
                </label>
                <input
                  id="plot-acres"
                  type="number"
                  step="0.25"
                  min="0.1"
                  required
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                  className="agri-input"
                />
              </div>
              <div className="sm:col-span-3">
                <button type="submit" disabled={saving} className="agri-btn-primary">
                  {t('plots.save_btn')}
                </button>
              </div>
            </form>
          )}

          {errKey && (
            <p role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-500/50 dark:bg-red-950/60 dark:text-red-200">
              {t(errKey)}
            </p>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {plots.map((p) => {
              const active = p.plot_id === selectedId;
              return (
                <button
                  key={p.plot_id}
                  type="button"
                  onClick={() => setSelectedId(p.plot_id)}
                  className={`relative flex min-h-12 flex-col items-start rounded-xl border p-4 text-left transition-all ${
                    active
                      ? 'agri-active-nav before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#16a34a] dark:before:bg-[#34D399]'
                      : 'border-[#DCE6DC] bg-[#F6F9F6] hover:bg-white dark:border-[#23382A] dark:bg-[#0B140E]/75'
                  }`}
                >
                  <span className="text-base font-bold break-words">{p.name}</span>
                  <span className="mt-1 text-xs font-semibold text-[#16a34a] dark:text-[#34D399]">
                    {t(`crops.${p.crop_id}`)} · {p.acres} {t('common.acres')}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {selectedId && <TodoList todos={todos} onComplete={handleTodoComplete} />}
      </div>
    </PortalShell>
  );
}
