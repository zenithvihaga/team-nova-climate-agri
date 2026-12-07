import paddyFieldBg from '../assets/3580d89b1b18118a566b09af500b6c0b.jpg';

export default function PaddyFieldScene({ className = '', alt = '' }) {
  return (
    <img
      src={paddyFieldBg}
      alt={alt}
      aria-hidden={alt === '' ? 'true' : undefined}
      className={`object-cover object-center select-none ${className}`}
      draggable={false}
    />
  );
}
