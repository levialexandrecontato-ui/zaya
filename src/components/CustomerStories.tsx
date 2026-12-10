import { Heart, Quote } from "lucide-react";

export type CustomerStory = { id: string; customer: string; quote: string };

// Só avaliações publicadas no admin. Sem avaliações, a seção não aparece.
export function CustomerStories({ stories }: { stories: CustomerStory[] }) {
  if (!stories.length) return null;
  return <section className="customer-stories" aria-labelledby="customer-stories-title">
    <div className="container"><p className="eyebrow">Avaliações</p><h2 id="customer-stories-title">Quem alugou, amou</h2></div>
    <div className="stories-track">{stories.map(story => <figure key={story.id} className="story-card">
      <Quote className="story-mark" size={26} aria-hidden="true" />
      <blockquote>{story.quote}</blockquote>
      <figcaption><Heart size={15} aria-hidden="true" fill="currentColor" />{story.customer}</figcaption>
    </figure>)}</div>
  </section>;
}
