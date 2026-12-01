const STYLE = {
  PENDING: ['Waiting for confirmation', 'bg-amber-100 text-amber-900'],
  CONFIRMED: ['Confirmed', 'bg-green-100 text-green-800'],
  READY: ['Ready', 'bg-sky-100 text-sky-900'],
  DELIVERED: ['Delivered', 'bg-ink/10 text-ink'],
  CANCELLED: ['Cancelled', 'bg-red-100 text-red-800'],
  REBOOKED: ['Rebooked', 'bg-violet-100 text-violet-900'],
};
export const statusText = (s) => STYLE[s]?.[0] ?? s;

export function StatusBadge({ status }) {
  const [text, cls] = STYLE[status] ?? [status, 'bg-ink/10'];
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${cls}`}>{text}</span>;
}
