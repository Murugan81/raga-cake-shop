import { useShopData } from '../context/ShopData.jsx';
import { Icon, WhatsAppIcon } from '../components/Icon.jsx';
import { telHref, whatsappHref } from '../components/ChatButtons.jsx';
import { hoursText, openDaysText } from '../lib/format.js';
import { ShareShop } from '../components/ShareShop.jsx';

export default function Contact() {
  const { shop } = useShopData();
  const row = 'flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-ink/10';
  return (
    <div className="space-y-3 p-4">
      <h1 className="text-2xl font-bold">Contact</h1>
      <p className="text-lg font-semibold">{shop.name}</p>
      {shop.owner && <p className="text-ink/70">Owner: {shop.owner}</p>}
      <a className={row} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(shop.address)}`} target="_blank" rel="noopener noreferrer">
        <Icon name="pin" /> <span><span className="block font-semibold">Address</span>{shop.address}</span>
      </a>
      <div className={row}>
        <Icon name="clock" /> <span><span className="block font-semibold">Opening hours</span>{openDaysText(shop.hours.open_days)} · {hoursText(shop.hours)}</span>
      </div>
      <a className={row} href={telHref(shop.phone)}>
        <Icon name="phone" /> <span><span className="block font-semibold">Call</span>{shop.phone}</span>
      </a>
      <a className={`${row} bg-whatsapp text-white ring-0`} href={whatsappHref(shop.whatsapp, 'Hello! ')} target="_blank" rel="noopener noreferrer">
        <WhatsAppIcon /> <span><span className="block font-semibold">WhatsApp</span>Chat with us</span>
      </a>
      {shop.email && <a className={row} href={`mailto:${shop.email}`}><Icon name="info" /> {shop.email}</a>}
      <div className="pt-3"><ShareShop name={shop.name} /></div>
    </div>
  );
}
