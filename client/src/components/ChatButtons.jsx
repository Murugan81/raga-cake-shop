import { Icon, WhatsAppIcon } from './Icon.jsx';
import { useShopData } from '../context/ShopData.jsx';

export const whatsappHref = (number, text) => `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, '')}`;

/** Floating "Any doubt? Chat with us" WhatsApp button + Call button, on every page. */
export function ChatButtons({ raised = false }) {
  const { shop } = useShopData();
  if (!shop) return null;
  return (
    // raised: sit above the Back / Next bar of the booking steps instead of covering it
    <div className={`pointer-events-none sticky ${raised ? 'bottom-40' : 'bottom-20'} z-20 print:hidden flex justify-end gap-2 px-3`}>
      <a href={telHref(shop.phone)} aria-label={`Call ${shop.name}`}
        className="pointer-events-auto grid h-12 w-12 place-items-center rounded-full bg-surface text-brand shadow-lg ring-1 ring-ink/10">
        <Icon name="phone" />
      </a>
      <a href={whatsappHref(shop.whatsapp, 'Hello! ')} target="_blank" rel="noopener noreferrer"
        className="pointer-events-auto flex h-12 items-center gap-2 rounded-full bg-whatsapp px-4 font-semibold text-white shadow-lg">
        <WhatsAppIcon />
        <span className="text-sm">Any doubt? Chat with us</span>
      </a>
    </div>
  );
}
