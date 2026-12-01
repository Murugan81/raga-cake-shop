const STYLE = {
  PENDING: ['Waiting for confirmation', 'bg-amber-100 text-amber-900'],
  CONFIRMED: ['Confirmed', 'bg-green-100 text-green-800'],
  READY: ['Ready', 'bg-sky-100 text-sky-900'],
  DELIVERED: ['Delivered', 'bg-ink/10 text-ink'],
  CANCELLED: ['Cancelled', 'bg-red-100 text-red-800'],
  REBOOKED: ['Rebooked', 'bg-violet-100 text-violet-900'],
};
export const statusText = (s) => STYLE[s]?.[0] ?? s;

// Did the customer get the receipt? (server: receiptState in orders/admin-actions.js)
const RECEIPT = {
  NOT_SENT: ['Receipt not sent', 'bg-ink/10 text-ink/70'],
  SENT: ['Receipt sent', 'bg-amber-100 text-amber-900'],
  OPENED: ['✓ Customer opened receipt', 'bg-green-100 text-green-800 ring-1 ring-green-600/40'],
  RECEIVED: ['✓✓ Customer received', 'bg-green-600 text-white'],
};
export const receiptText = (s) => RECEIPT[s]?.[0] ?? s;

export function ReceiptBadge({ state, small = false }) {
  const [text, cls] = RECEIPT[state] ?? [state, 'bg-ink/10'];
  return <span className={`inline-block rounded-full font-bold ${small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm'} ${cls}`}>{text}</span>;
}

export function StatusBadge({ status }) {
  const [text, cls] = STYLE[status] ?? [status, 'bg-ink/10'];
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-semibold ${cls}`}>{text}</span>;
}
