/** @jsxImportSource ../i18n/auto */
import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../lib/apiClient';
import { AuthUser, CropCatalogItem, District, DSDivision } from '../types/app';
import { LiquidGlassCard } from './LiquidGlassCard';
import { GlassDropdown } from './ui/GlassDropdown';

const L = {
  en: { title: 'My profile', ref: 'Registration ID', name: 'Full name', nic: 'Identification reference (fictional only)', phone: 'Mobile number', district: 'District', ds: 'DS division', gn: 'GN division', officer: 'Assigned officer (optional)', crop: 'Main crop', lang: 'Preferred language', avatar: 'Profile illustration', save: 'Save profile', saving: 'Saving…', saved: 'Profile saved on this device.', locked: 'Jurisdiction is fixed by your registration code.', designation: 'Designation', privacy: 'Demonstration only. Do not enter real personal information.' },
  si: { title: 'මගේ පැතිකඩ', ref: 'ලියාපදිංචි අංකය', name: 'සම්පූර්ණ නම', nic: 'හැඳුනුම් යොමුව (මනඃකල්පිත පමණි)', phone: 'ජංගම දුරකථන අංකය', district: 'දිස්ත්‍රික්කය', ds: 'ප්‍රාදේශීය ලේකම් කොට්ඨාසය', gn: 'ග්‍රාම නිලධාරී වසම', officer: 'පවරා ඇති නිලධාරී (විකල්ප)', crop: 'ප්‍රධාන බෝගය', lang: 'කැමති භාෂාව', avatar: 'පැතිකඩ රූපය', save: 'පැතිකඩ සුරකින්න', saving: 'සුරකිමින්…', saved: 'පැතිකඩ මෙම උපාංගයේ සුරැකිණි.', locked: 'බල ප්‍රදේශය ලියාපදිංචි කේතය මගින් තීරණය වේ.', designation: 'තනතුර', privacy: 'ආදර්ශනයක් පමණි. සැබෑ පුද්ගලික තොරතුරු ඇතුළත් නොකරන්න.' },
  ta: { title: 'எனது சுயவிவரம்', ref: 'பதிவு எண்', name: 'முழுப் பெயர்', nic: 'அடையாளக் குறிப்பு (கற்பனை மட்டும்)', phone: 'கைபேசி எண்', district: 'மாவட்டம்', ds: 'பிரதேச செயலகப் பிரிவு', gn: 'கிராம அலுவலர் பிரிவு', officer: 'ஒதுக்கப்பட்ட அலுவலர் (விருப்பம்)', crop: 'முக்கிய பயிர்', lang: 'விருப்ப மொழி', avatar: 'சுயவிவரப் படம்', save: 'சேமிக்கவும்', saving: 'சேமிக்கிறது…', saved: 'இந்தச் சாதனத்தில் சேமிக்கப்பட்டது.', locked: 'அதிகார எல்லை பதிவுக் குறியீட்டால் நிர்ணயிக்கப்படுகிறது.', designation: 'பதவி', privacy: 'செயல்விளக்கம் மட்டுமே. உண்மையான தனிப்பட்ட தகவலை உள்ளிட வேண்டாம்.' },
};

const AVATARS = ['🌾', '🌶️', '🍅', '🥕', '🥔', '🌴'];

const inputClass =
  'nova-input mt-1 min-h-11 w-full rounded-xl border border-white/15 bg-black/35 px-3 text-sm text-white disabled:opacity-60';

export const ProfileForm: React.FC<{ user: AuthUser; onSaved: (user: AuthUser) => void }> = ({ user, onSaved }) => {
  const { lang, setLang } = useLanguage();
  const t = L[lang];
  const isFarmer = user.role === 'farmer';
  const [districts, setDistricts] = useState<District[]>([]);
  const [divisions, setDivisions] = useState<DSDivision[]>([]);
  const [crops, setCrops] = useState<CropCatalogItem[]>([]);
  const [form, setForm] = useState({
    full_name: user.full_name,
    nic_reference: user.nic_reference ?? '',
    phone: user.phone ?? '',
    district_id: user.district_id,
    ds_division_id: user.ds_division_id,
    gn_division_id: user.gn_division_id ?? '',
    assigned_officer: user.assigned_officer ?? '',
    main_crop: user.main_crop ?? '',
    avatar: user.avatar ?? '🌾',
    preferred_language: user.preferred_language,
  });
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest<{ districts: District[]; ds_divisions: DSDivision[] }>('/api/geography').then((g) => {
      setDistricts(g.districts);
      setDivisions(g.ds_divisions);
    });
    apiRequest<{ crops: CropCatalogItem[] }>('/api/crops').then((r) => setCrops(r.crops));
  }, []);

  const set = (patch: Partial<typeof form>) => {
    setStatus(null);
    setForm((f) => ({ ...f, ...patch }));
  };

  const dsOptions = divisions.filter((d) => d.district_id === form.district_id);
  const gnOptions = divisions.find((d) => d.id === form.ds_division_id)?.gn_divisions ?? [];

  // Cascading selectors: a parent change always resets its children to a valid value.
  const changeDistrict = (district_id: string) => {
    const ds = divisions.find((d) => d.district_id === district_id);
    set({ district_id, ds_division_id: ds?.id ?? '', gn_division_id: ds?.gn_divisions[0]?.id ?? '' });
  };
  const changeDs = (ds_division_id: string) =>
    set({ ds_division_id, gn_division_id: divisions.find((d) => d.id === ds_division_id)?.gn_divisions[0]?.id ?? '' });

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const body: Record<string, unknown> = { ...form };
      if (!isFarmer) {
        delete body.district_id;
        delete body.ds_division_id;
        delete body.gn_division_id;
      }
      const res = await apiRequest<{ user: AuthUser }>('/api/profile', { method: 'PATCH', body: JSON.stringify(body) });
      setLang(res.user.preferred_language);
      onSaved(res.user);
      setStatus({ ok: true, message: L[res.user.preferred_language].saved });
    } catch (err) {
      setStatus({ ok: false, message: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const field = (id: string, label: string, node: React.ReactNode) => (
    <label htmlFor={id} className="block text-xs">
      <span className="opacity-80">{label}</span>
      {node}
    </label>
  );

  return (
    <LiquidGlassCard className="p-5 sm:p-6" interactive={false}>
      <h3 className="font-display text-lg font-semibold">{t.title}</h3>
      <p className="mt-1 text-[11px] text-[#D8B45A]">{t.privacy}</p>
      <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
        {field('pf-ref', t.ref, <input id="pf-ref" className={inputClass} value={user.reference_id} disabled />)}
        {field('pf-name', t.name, <input id="pf-name" className={inputClass} value={form.full_name} onChange={(e) => set({ full_name: e.target.value })} autoComplete="off" />)}
        {field('pf-nic', t.nic, <input id="pf-nic" className={inputClass} value={form.nic_reference} onChange={(e) => set({ nic_reference: e.target.value })} placeholder="DEMO-NIC-0000" autoComplete="off" />)}
        {field('pf-phone', t.phone, <input id="pf-phone" className={inputClass} type="tel" inputMode="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="070 000 0000" />)}
        {isFarmer ? (
          <>
            <GlassDropdown label={t.district} value={form.district_id} onChange={changeDistrict} options={districts.map((d) => ({ value: d.id, label: d.name }))} />
            <GlassDropdown label={t.ds} value={form.ds_division_id} onChange={changeDs} options={dsOptions.map((d) => ({ value: d.id, label: d.name }))} />
            <GlassDropdown label={t.gn} value={form.gn_division_id} onChange={(v) => set({ gn_division_id: v })} options={gnOptions.map((g) => ({ value: g.id, label: g.name }))} />
            {field('pf-officer', t.officer, <input id="pf-officer" className={inputClass} value={form.assigned_officer} onChange={(e) => set({ assigned_officer: e.target.value })} />)}
            <GlassDropdown label={t.crop} value={form.main_crop} onChange={(v) => set({ main_crop: v })} placeholder="—" options={crops.map((c) => ({ value: c.id, label: c.name }))} />
          </>
        ) : (
          <>
            {field('pf-role', t.designation, <input id="pf-role" className={inputClass} disabled value={user.designation === 'grama_niladhari' ? 'Grama Niladhari' : 'Agricultural Officer'} />)}
            {field('pf-area', t.ds, <input id="pf-area" className={inputClass} disabled value={`${divisions.find((d) => d.id === user.ds_division_id)?.name ?? user.ds_division_id}${user.authorized_gn_divisions?.length ? ` · ${user.authorized_gn_divisions.join(', ')}` : ''}`} />)}
            <p className="text-[11px] opacity-70 sm:col-span-2">{t.locked}</p>
          </>
        )}
        <GlassDropdown
          label={t.lang}
          value={form.preferred_language}
          onChange={(v) => set({ preferred_language: v as 'en' | 'si' | 'ta' })}
          options={[{ value: 'en', label: 'English' }, { value: 'si', label: 'සිංහල' }, { value: 'ta', label: 'தமிழ்' }]}
        />
        <fieldset className="sm:col-span-2">
          <legend className="text-xs opacity-80">{t.avatar}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {AVATARS.map((a) => (
              <button key={a} type="button" aria-pressed={form.avatar === a} onClick={() => set({ avatar: a })}
                className={`h-11 w-11 rounded-xl border text-xl transition ${form.avatar === a ? '-translate-y-1 border-[#83B85C] bg-[#168B61]/35' : 'border-white/15 bg-white/5 hover:-translate-y-0.5'}`}>
                {a}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={saving} className="min-h-12 rounded-xl bg-[#168B61] px-6 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? t.saving : t.save}
          </button>
          {status && (
            <p role={status.ok ? 'status' : 'alert'} className={`text-xs ${status.ok ? 'text-[#83B85C]' : 'text-rose-400'}`}>
              {status.message}
            </p>
          )}
        </div>
      </form>
    </LiquidGlassCard>
  );
};
