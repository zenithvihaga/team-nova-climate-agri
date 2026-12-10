import { useState } from 'react';
import { useT } from '../i18n/index.js';

export default function TodoList({ todos = [], onComplete }) {
  const t = useT();
  const [busyId, setBusyId] = useState(null);
  const doneCount = todos.filter((x) => x.completed).length;

  async function handleDone(todo) {
    if (todo.completed || busyId) return;
    setBusyId(todo.id);
    try {
      await onComplete(todo);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="agri-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold sm:text-lg">{t('farmer.todo_title')}</h2>
        <span className="rounded-full bg-[#14532d]/10 px-3 py-1 text-xs font-bold text-[#14532d] dark:bg-[#34D399]/15 dark:text-[#34D399]">
          {doneCount} / {todos.length}
        </span>
      </div>

      <ul className="mt-3 space-y-2.5">
        {todos.map((todo) => {
          const isBusy = busyId === todo.id;
          return (
            <li
              key={todo.id}
              className={`flex flex-col gap-3 rounded-xl border p-3.5 transition-all sm:flex-row sm:items-center sm:justify-between ${
                todo.completed
                  ? 'border-[#16a34a]/40 bg-[#16a34a]/10 dark:border-[#34D399]/40 dark:bg-[#34D399]/10'
                  : 'border-[#DCE6DC] bg-[#F6F9F6] dark:border-[#23382A] dark:bg-[#0B140E]/75'
              }`}
            >
              <div className="min-w-0 flex-1">
                <p
                  className={`text-sm font-medium leading-snug break-words ${
                    todo.completed ? 'text-[#14532d] line-through dark:text-[#34D399]' : ''
                  }`}
                >
                  {todo.title_key ? t(todo.title_key) : todo.action}
                </p>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {todo.acres} {t('common.acres')}
                </p>
              </div>

              <button
                type="button"
                disabled={todo.completed || isBusy}
                onClick={() => handleDone(todo)}
                className={`min-h-12 min-w-[104px] shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition-all ${
                  todo.completed
                    ? 'border border-[#16a34a]/40 bg-white text-[#14532d] dark:border-[#34D399]/40 dark:bg-[#132118] dark:text-[#34D399]'
                    : 'bg-[#14532d] text-white hover:bg-[#166534] dark:bg-[#34D399] dark:text-[#0B140E] dark:hover:bg-[#6ee7b7]'
                }`}
              >
                {todo.completed ? `✓ ${t('common.completed')}` : isBusy ? '...' : t('common.done')}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
