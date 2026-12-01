// Cake photo, or a soft placeholder until real photos are added (media step / admin upload).
export function CakeImage({ src, name, className = '' }) {
  if (src) return <img src={src} alt={name} loading="lazy" className={`aspect-square w-full object-cover ${className}`} />;
  return (
    <div role="img" aria-label={name}
      className={`grid aspect-square w-full place-items-center bg-gradient-to-br from-brand/15 to-brand/35 ${className}`}>
      <span className="text-4xl font-bold text-brand/70" aria-hidden="true">{name.slice(0, 1)}</span>
    </div>
  );
}
