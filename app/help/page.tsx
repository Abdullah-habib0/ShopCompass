import Link from 'next/link';
import { ChevronRight, Compass, Search } from 'lucide-react';
import { policies } from '../../lib/policies';
import { AskAssistantButton } from '../ui-controls';

export const metadata = { title: 'Help center and policies' };

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const search = typeof q === 'string' ? q.trim().slice(0, 100) : '';
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = policies.filter((article) => words.every((word) => `${article.topic} ${article.title} ${article.body}`.toLowerCase().includes(word)));
  const topics = [...new Set(visible.map((article) => article.topic))];

  return <div className="wrap content-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Help center</span></nav>
    <div className="page-intro"><h1>Help center</h1><p>Find ShopCompass policies for your product, warehouse item, or parcel.</p></div>
    <form className="help-search" action="/help" role="search" aria-label="Search help articles">
      <input type="search" name="q" defaultValue={search} placeholder="Search fees, storage, shipping and more" aria-label="Search help" /><button className="button secondary"><Search size={18} /> Search</button>
    </form>
    {search && <p className="help-result">{visible.length} matching {visible.length === 1 ? 'section' : 'sections'} for “{search}” <Link className="text-link" href="/help">Clear search</Link></p>}
    <div className="help-layout">
      {topics.length > 0 && <nav className="content-card help-contents" aria-label="Help topics"><h2>Topics</h2>{topics.map((topic) => <a key={topic} href={`#${visible.find((article) => article.topic === topic)?.id}`}>{topic}</a>)}</nav>}
      <div>
        {visible.length ? <div className="content-card policy-articles">{visible.map((article) => <article key={article.id} id={article.id}>
          <p className="policy-section"><code>{article.number}</code> {article.topic}</p><h2>{article.title}</h2><p>{article.body}</p>
        </article>)}</div> : <section className="empty-state"><Search size={28} /><h2>No matching help articles</h2><p>Try a shorter search or browse all topics.</p><Link href="/help" className="button secondary">Browse all topics</Link></section>}
        <section className="service-strip help-assistant"><Compass size={27} /><div><h2>Ask the assistant</h2><p>Get a short answer with a link to the relevant policy section.</p></div><AskAssistantButton /></section>
      </div>
    </div>
  </div>;
}
