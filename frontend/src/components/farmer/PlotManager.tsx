/** @jsxImportSource ../../i18n/auto */
import React, { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, IS_LIVE_API } from '../../lib/apiClient';
import { CropCatalogItem, FarmPlot } from '../../types/app';
import { LiquidGlassCard } from '../LiquidGlassCard';
import { GlassDropdown } from '../ui/GlassDropdown';

const L = {
  en: { title: 'Manage plots', edit: 'Edit', remove: 'Delete', confirm: 'Confirm delete', cancel: 'Cancel', save: 'Save plot', name: 'Plot name', area: 'Area', crop: 'Main crop', extra: 'Additional crops', planted: 'Planting date', empty: 'No plots yet. Add one below.' },
  si: { title: 'වගා බිම් කළමනාකරණය', edit: 'සංස්කරණය', remove: 'ඉවත් කරන්න', confirm: 'ඉවත් කිරීම තහවුරු කරන්න', cancel: 'අවලංගු කරන්න', save: 'සුරකින්න', name: 'වගා බිමේ නම', area: 'ප්‍රමාණය', crop: 'ප්‍රධාන බෝගය', extra: 'අමතර බෝග', planted: 'වගා කළ දිනය', empty: 'තවම වගා බිම් නැත. පහතින් එක් කරන්න.' },
  ta: { title: 'நிலங்களை நிர்வகித்தல்', edit: 'திருத்து', remove: 'நீக்கு', confirm: 'நீக்கத்தை உறுதிசெய்', cancel: 'ரத்து', save: 'சேமி', name: 'நிலப் பெயர்', area: 'பரப்பு', crop: 'முக்கிய பயிர்', extra: 'கூடுதல் பயிர்கள்', planted: 'நடவுத் தேதி', empty: 'இன்னும் நிலங்கள் இல்லை.' },
};

const inputClass = 'nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white';

export const PlotManager: React.FC<{
  plots: FarmPlot[];
  crops: CropCatalogItem[];
  onChanged: () => void | Promise<void>;
}> = ({ plots, crops, onChanged }) => {
  const { lang } = useLanguage();
  const t = L[lang];
  const [draft, setDraft] = useState<FarmPlot | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      setDraft(null);
      setDeleting(null);
      await onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const save = () =>
    run(() => apiRequest(`/api/farmer/plots/${draft!.id}`, { method: 'PATCH', body: JSON.stringify(draft) }));
  const remove = (id: string) => run(() => apiRequest(`/api/farmer/plots/${id}`, { method: 'DELETE' }));
  const cropName = (id: string) => crops.find((c) => c.id === id)?.name ?? id;

  return (
    <LiquidGlassCard className="p-5 sm:p-6" interactive={false}>
      <h3 className="font-display text-lg font-semibold">{t.title}</h3>
      {error && <p role="alert" className="mt-2 text-xs text-rose-400">{error}</p>}
      {plots.length === 0 && <p className="mt-3 text-sm opacity-75">{t.empty}</p>}
      {IS_LIVE_API && plots.length > 0 && (
        <p className="mt-2 text-xs opacity-75">Editing and deleting plots is not available on the live server yet.</p>
      )}
      <ul className="mt-3 space-y-3">
        {plots.map((plot) => (
          <li key={plot.id} className="rounded-xl border border-white/12 bg-black/25 p-3">
            {draft?.id === plot.id ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs">{t.name}
                  <input className={inputClass} value={draft.plot_name} onChange={(e) => setDraft({ ...draft, plot_name: e.target.value })} />
                </label>
                <label className="text-xs">{t.area} ({draft.area_unit})
                  <input className={inputClass} type="number" min="0.1" step="0.05" value={draft.area_value} onChange={(e) => setDraft({ ...draft, area_value: Number(e.target.value) })} />
                </label>
                <GlassDropdown label={t.crop} value={draft.crop_id} onChange={(v) => setDraft({ ...draft, crop_id: v, additional_crops: draft.additional_crops.filter((c) => c !== v) })} options={crops.map((c) => ({ value: c.id, label: c.name }))} />
                <label className="text-xs">{t.planted}
                  <input className={inputClass} type="date" value={draft.planting_date} onChange={(e) => setDraft({ ...draft, planting_date: e.target.value })} />
                </label>
                <fieldset className="sm:col-span-2">
                  <legend className="text-xs">{t.extra}</legend>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {crops.filter((c) => c.id !== draft.crop_id).map((c) => {
                      const on = draft.additional_crops.includes(c.id);
                      return (
                        <button key={c.id} type="button" aria-pressed={on}
                          onClick={() => setDraft({ ...draft, additional_crops: on ? draft.additional_crops.filter((x) => x !== c.id) : [...draft.additional_crops, c.id] })}
                          className={`min-h-11 rounded-xl border px-3 text-xs ${on ? 'border-[#83B85C] bg-[#168B61]/35' : 'border-white/15 bg-white/5'}`}>
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <div className="flex gap-2 sm:col-span-2">
                  <button type="button" onClick={save} className="min-h-11 rounded-xl bg-[#168B61] px-5 text-sm font-semibold text-white">{t.save}</button>
                  <button type="button" onClick={() => setDraft(null)} className="min-h-11 rounded-xl border border-white/20 px-4 text-sm">{t.cancel}</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{plot.plot_name}</p>
                  <p className="text-xs opacity-75">
                    {cropName(plot.crop_id)}
                    {plot.additional_crops.length > 0 && ` + ${plot.additional_crops.map(cropName).join(', ')}`} · {plot.area_value} {plot.area_unit}
                  </p>
                </div>
                {IS_LIVE_API ? null : deleting === plot.id ? (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => remove(plot.id)} className="min-h-11 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white">{t.confirm}</button>
                    <button type="button" onClick={() => setDeleting(null)} className="min-h-11 rounded-xl border border-white/20 px-3 text-xs">{t.cancel}</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDraft({ ...plot })} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/20 px-3 text-xs">
                      <Pencil className="h-3.5 w-3.5" />{t.edit}
                    </button>
                    <button type="button" onClick={() => setDeleting(plot.id)} aria-label={`${t.remove} ${plot.plot_name}`} className="inline-flex min-h-11 items-center rounded-xl border border-white/20 px-3">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </LiquidGlassCard>
  );
};
