/** @jsxImportSource ../../i18n/auto */
import React, { useState } from 'react';
import { apiRequest } from '../../lib/apiClient';
import type { SmsRecipient } from '../../demo/store';
import { LiquidGlassCard } from '../LiquidGlassCard';

const inputClass = 'nova-input min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white';

/** The fictional recipient list used by the SMS dry run. Only 070 000 0xxx numbers are accepted. */
export const SmsRecipients: React.FC<{
  recipients: SmsRecipient[];
  selectedGn: string;
  onChanged: () => void;
}> = ({ recipients, selectedGn, onChanged }) => {
  const [draft, setDraft] = useState<SmsRecipient | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    try {
      await apiRequest(`/api/officer/sms-recipients/${draft!.id}`, { method: 'PATCH', body: JSON.stringify(draft) });
      setDraft(null);
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <LiquidGlassCard className="p-5" interactive={false}>
      <h3 className="font-display text-lg font-semibold">Fictional demonstration recipients</h3>
      <p className="mt-1 text-xs opacity-70">Configurable test records. They are not real people or phone numbers.</p>
      {error && <p role="alert" className="mt-2 text-xs text-rose-400">{error}</p>}
      {recipients.length === 0 && <p className="mt-3 text-sm">No demonstration recipients in this jurisdiction.</p>}
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {recipients.map((r) => {
          const targeted = selectedGn === 'all' || r.gn_division_id === selectedGn;
          return (
            <li key={r.id} className={`rounded-xl border p-3 text-xs ${targeted ? 'border-[#83B85C]/70 bg-[#168B61]/15' : 'border-white/12 bg-white/5 opacity-60'}`}>
              {draft?.id === r.id ? (
                <div className="space-y-2">
                  <input aria-label="Recipient name" className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                  <input aria-label="Recipient phone" className={inputClass} type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
                  <div className="flex gap-2">
                    <button type="button" onClick={save} className="min-h-11 rounded-xl bg-[#168B61] px-4 font-semibold text-white">Save</button>
                    <button type="button" onClick={() => setDraft(null)} className="min-h-11 rounded-xl border border-white/20 px-3">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{r.name}</p>
                    <p className="font-mono-tabular opacity-75">{r.phone} · {r.gn_division_id} · {r.language.toUpperCase()}</p>
                    <p className="mt-0.5 font-semibold">{targeted ? 'Included' : 'Outside selected GN'}</p>
                  </div>
                  <button type="button" onClick={() => setDraft({ ...r })} className="min-h-11 rounded-xl border border-white/20 px-3">Edit</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </LiquidGlassCard>
  );
};
