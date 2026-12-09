import type { Metadata } from 'next';
import { StoreShell } from './store-shell';
import { DemoSessionProvider } from './demo-session';
import { CartProvider } from './cart/cart-session';
import { assistantConfigured } from '../backend/assistant-bridge';
import './styles.css';

export const metadata: Metadata = {
  title: { default: 'ShopCompass — Shop overseas in one parcel', template: '%s | ShopCompass' },
  description: 'Discover products from overseas marketplaces. ShopCompass brings your finds together in one international parcel.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><DemoSessionProvider><CartProvider><StoreShell assistantEnabled={assistantConfigured()}>{children}</StoreShell></CartProvider></DemoSessionProvider></body></html>;
}
