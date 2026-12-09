import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { AssistantPreview } from './assistant-panel';

export const metadata = { title: 'Shopping assistant' };

export default function AssistantPage() {
  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><Link href="/design-system">Design System</Link><ChevronRight size={15} /><span aria-current="page">Shopping assistant</span></nav>
    <div className="page-intro"><h1>Shopping assistant</h1></div>
    <AssistantPreview />
  </div>;
}
