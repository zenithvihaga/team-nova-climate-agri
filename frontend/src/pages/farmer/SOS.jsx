import { useState } from 'react';
import { api, errorKey } from '../../api/client.js';
import PortalShell from '../../components/PortalShell.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../i18n/index.js';
import { compressImage } from '../../utils/image.js';

const RESCUE_TABS = [
  { id: '0_6', labelKey: 'sos.tab_0_6', planKey: 'sos.plan_0_6' },
  { id: '6_24', labelKey: 'sos.tab_6_24', planKey: 'sos.plan_6_24' },
  { id: '24_72', labelKey: 'sos.tab_24_72', planKey: 'sos.plan_24_72' },
];
const CROPS = ['paddy', 'chilli', 'tomato', 'carrot', 'potato'];

export default function SOS() {
  const { ds_id } = useAuth();
  const t = useT();

  const [tab, setTab] = useState('0_6');
  const [photo, setPhoto] = useState(null);
  const [coords, setCoords] = useState(null);
  const [gpsDenied, setGpsDenied] = useState(false);
  const [gnName, setGnName] = useState('');
  const [cropId, setCropId] = useState('paddy');
  const [acres, setAcres] = useState('1.5');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [errKey, setErrKey] = useState(null);

  const activeTab = RESCUE_TABS.find((x) => x.id === tab) ?? RESCUE_TABS[0];
  const planSteps = t(activeTab.planKey);
  const stepList = Array.isArray(planSteps) ? planSteps : [];

  async function onPhotoChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPhoto(compressed);
    } catch {
      setErrKey('errors.BAD_REQUEST');
    }
  }

  function requestGps() {
    if (!navigator.geolocation) {
      setCoords({ lat: 6.6525, lon: 80.1776 });
      setGpsDenied(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: Number(pos.coords.latitude.toFixed(4)), lon: Number(pos.coords.longitude.toFixed(4)) });
        setGpsDenied(false);
      },
      () => setGpsDenied(true),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrKey(null);
    try {
      const res = await api('/api/damage-report', {
        method: 'POST',
        body: {
          crop_id: cropId,
          acres_affected: Number(acres) || 1,
          gn_name: gnName.trim() || 'Delmella',
          description: description.trim(),
          lat: coords?.lat ?? null,
          lon: coords?.lon ?? null,
          photo_preview: photo?.previewUrl ?? '',
        },
      });
      setConfirmation(res);
    } catch (err) {
      setErrKey(errorKey(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PortalShell titleKey="sos.title">
      <div className="space-y-5">
        {/* 72-Hour Rescue Plan Tabs */}
        <section className="no-print agri-card p-4 sm:p-5">
          <h2 className="text-lg font-bold">{t('sos.rescue_title')}</h2>

          <div
            role="tablist"
            className="mt-3 grid grid-cols-3 gap-1.5 rounded-2xl border border-[#DCE6DC] bg-[#F6F9F6] p-1 dark:border-[#23382A] dark:bg-[#0B140E]"
          >
            {RESCUE_TABS.map((item) => {
              const active = item.id === tab;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={`min-h-12 rounded-xl px-2 py-2 text-sm font-semibold transition-all ${
                    active
                      ? 'bg-[#14532d] text-white shadow-sm dark:bg-[#34D399] dark:text-[#0B140E]'
                      : 'text-gray-600 hover:text-[#0F1F14] dark:text-gray-400 dark:hover:text-white'
                  }`}
                >
                  {t(item.labelKey)}
                </button>
              );
            })}
          </div>

          <ul className="mt-4 space-y-2">
            {stepList.map((step, i) => (
              <li key={i} className="agri-subcard px-4 py-3 text-sm">
                {i + 1}. {step}
              </li>
            ))}
          </ul>
        </section>

        {/* Large Red SOS Damage Report Form */}
        <section className="no-print rounded-2xl border border-red-300 bg-red-50 p-4 dark:border-red-500/45 dark:bg-red-950/35 sm:p-5">
          <h2 className="text-lg font-bold text-red-900 dark:text-red-100">{t('sos.form_title')}</h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label htmlFor="sos-photo" className="mb-1.5 block text-sm font-semibold">
                {t('sos.photo_label')}
              </label>
              <input
                id="sos-photo"
                type="file"
                accept="image/*"
                capture="environment"
                onChange={onPhotoChange}
                className="agri-input py-2.5 file:mr-3 file:rounded-lg file:border-0 file:bg-red-600 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
              />
            </div>

            {photo?.previewUrl && (
              <img src={photo.previewUrl} alt="" className="max-h-44 rounded-xl border border-[#DCE6DC] object-contain dark:border-[#23382A]" />
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={requestGps} className="agri-pill">
                📍 {t('sos.gps_btn')}
              </button>
              {coords && (
                <span className="text-xs font-bold text-[#14532d] dark:text-[#34D399]">
                  {t('sos.gps_ready')}: {coords.lat}, {coords.lon}
                </span>
              )}
              {gpsDenied && <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">{t('sos.gps_denied')}</span>}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="sos-gn" className="mb-1.5 block text-sm font-semibold">
                  {t('sos.gn_label')}
                </label>
                <input
                  id="sos-gn"
                  type="text"
                  value={gnName}
                  onChange={(e) => setGnName(e.target.value)}
                  placeholder={ds_id ? t(`ds.${ds_id}`) : 'Delmella'}
                  className="agri-input"
                />
              </div>
              <div>
                <label htmlFor="sos-crop" className="mb-1.5 block text-sm font-semibold">
                  {t('sos.crop_label')}
                </label>
                <select
                  id="sos-crop"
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
                <label htmlFor="sos-acres" className="mb-1.5 block text-sm font-semibold">
                  {t('sos.acres_label')}
                </label>
                <input
                  id="sos-acres"
                  type="number"
                  step="0.25"
                  min="0.1"
                  required
                  value={acres}
                  onChange={(e) => setAcres(e.target.value)}
                  className="agri-input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sos-desc" className="mb-1.5 block text-sm font-semibold">
                {t('sos.desc_label')}
              </label>
              <textarea
                id="sos-desc"
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="agri-input min-h-[88px] py-3"
              />
            </div>

            {errKey && (
              <p role="alert" className="rounded-xl border border-red-400 bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950/70 dark:text-red-200">
                {t(errKey)}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-12 w-full items-center justify-center rounded-xl bg-red-600 px-4 py-3 text-base font-bold text-white shadow-md transition-colors hover:bg-red-700 disabled:opacity-60"
            >
              {submitting ? t('sos.submitting') : t('sos.submit_btn')}
            </button>
          </form>
        </section>

        {/* Printable Disaster Claim Slip Confirmation */}
        {confirmation && (
          <section className="agri-card space-y-3 border-[#16a34a] p-5">
            <h3 className="text-lg font-bold text-[#14532d] dark:text-[#34D399]">{t('sos.confirm_title')}</h3>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              <p>
                <span className="text-gray-500 dark:text-gray-400">{t('sos.report_id')}: </span>
                <strong>#{confirmation.report_id}</strong>
              </p>
              <p>
                <span className="text-gray-500 dark:text-gray-400">{t('sos.urgency')}: </span>
                <strong className="text-red-600 dark:text-amber-300">{confirmation.triage_priority || 'HIGH'}</strong>
              </p>
              <p>
                <span className="text-gray-500 dark:text-gray-400">{t('sos.crop_label')}: </span>
                <strong>{t(`crops.${confirmation.crop_id}`)}</strong>
              </p>
              <p>
                <span className="text-gray-500 dark:text-gray-400">{t('sos.acres_label')}: </span>
                <strong>{confirmation.acres_affected} {t('common.acres')}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print agri-btn-secondary w-auto px-5"
            >
              🖨 {t('common.print_slip')}
            </button>
          </section>
        )}
      </div>
    </PortalShell>
  );
}
