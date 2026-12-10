import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { STUDIO_PATTERN_CHOICES } from '@my-app/shared';
import type { StudioUniformDesign } from '@my-app/shared';
import UniformPreview from '../components/UniformPreview';
import client from '../lib/hc';
import './UniformCatalogPage.css';

type CatalogEntry = {
  id: string;
  name: string;
  description: string;
  category: string;
  design: StudioUniformDesign;
};

export default function UniformCatalogPage() {
  const [entries, setEntries] = useState<CatalogEntry[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void client.api.uniforms.catalog.$get({}, { init: { signal: request.signal } })
      .then(async response => {
        if (!response.ok) throw new Error('Catalog request failed');
        const { templates } = await response.json();
        if (!request.signal.aborted) setEntries(templates);
      })
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, []);

  return (
    <main className="uniform-catalog">
      <header>
        <div>
          <h1>foope ユニフォームコレクション</h1>
          {entries && <p>{entries.length}着の完成品 · {new Set(entries.map(entry => entry.design.front_pattern)).size}種類の柄</p>}
        </div>
        <Link to="/dashboard">foope を開く</Link>
      </header>
      {failed ? <p role="alert">コレクションを読み込めませんでした。ページを再読み込みしてください。</p>
        : !entries ? <p role="status">コレクションを読み込み中…</p>
        : entries.length === 0 ? <p>現在公開中のデザインはありません。</p>
        : <div className="uniform-catalog-grid">
          {entries.map(({ id, name, description, category, design }) => (
            <article key={id}>
              <div className="uniform-catalog-art">
                <div><UniformPreview design={design} label={name + ' 正面'} /><span>正面</span></div>
                <div><UniformPreview design={design} view="back" label={name + ' 背面'} /><span>背面</span></div>
              </div>
              <div className="uniform-catalog-caption">
                <p>{category} · {STUDIO_PATTERN_CHOICES.find(([key]) => key === design.front_pattern)?.[1]}</p>
                <h2>{name}</h2>
                <p>{description}</p>
              </div>
            </article>
          ))}
        </div>}
    </main>
  );
}
