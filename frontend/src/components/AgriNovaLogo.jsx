/** AGRI NOVA mark: sun over a sprouting leaf in Forest Green & Emerald. */
export default function AgriNovaLogo({ className = '' }) {
  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-full border border-[#DCE6DC] bg-white/95 py-1.5 pl-1.5 pr-4 shadow-sm backdrop-blur-md dark:border-[#23382A] dark:bg-[#132118]/95 ${className}`}
    >
      <svg viewBox="0 0 48 48" className="h-9 w-9 shrink-0" aria-hidden="true">
        <circle cx="24" cy="24" r="23" fill="#14532d" stroke="#16a34a" strokeWidth="2" />
        <circle cx="24" cy="17" r="6" fill="#d97706" />
        <path d="M24 38 V22" stroke="#ecfdf5" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M24 30 C16 30 12 25 12 20 C19 20 24 24 24 30Z" fill="#34D399" />
        <path d="M24 27 C31 27 36 23 36 17 C29 17 24 21 24 27Z" fill="#16a34a" />
      </svg>
      <span className="leading-none">
        <span className="block text-sm font-bold tracking-wider text-[#14532d] dark:text-[#ECFDF5]">
          AGRI NOVA
        </span>
        <span className="block text-[10px] font-semibold tracking-widest text-[#16a34a] dark:text-[#34D399]">
          TEAM NOVA
        </span>
      </span>
    </div>
  );
}
