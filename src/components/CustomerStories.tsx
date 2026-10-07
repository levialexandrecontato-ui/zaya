import Image from "next/image";

export type CustomerStory = { id: string; customer: string; quote: string; photo?: { src: string; alt: string } };

// Supply only published, consented customer content. Empty data produces no section.
export function CustomerStories({ stories }: { stories: CustomerStory[] }) {
  if (!stories.length) return null;
  return <section className="customer-stories container" aria-labelledby="customer-stories-title">
    <h2 id="customer-stories-title">Momentos com Zaya</h2>
    {stories.map(story => <figure key={story.id}>
      {story.photo && <Image src={story.photo.src} alt={story.photo.alt} width={480} height={320} />}
      <blockquote>{story.quote}</blockquote><figcaption>{story.customer}</figcaption>
    </figure>)}
  </section>;
}
