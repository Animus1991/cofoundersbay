import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The first page after docs §173: the wall's cards say their action instead
 * of framing it, members' words are read at the text's ink, one filled action
 * in the people card, places in the reader's language, the people the hero
 * promises before the wall on a phone, and every block readable by the
 * assistant.
 */
const read = (path: string) => readFileSync(path, 'utf8');

describe('/home (docs §173)', () => {
  const wall = read('src/components/home/HomeFeedSection.tsx');

  it('says a wall card’s action in words with an arrow, not a framed button inside the card link', () => {
    const card = wall.slice(wall.indexOf('function FeedCard'), wall.indexOf('const TABS'));
    expect(card).toMatch(/data-feed-action=""/);
    expect(card).not.toMatch(/<Button variant="outline"/);
  });

  it('reads what members wrote at the text’s own ink', () => {
    expect(wall).toMatch(/item\.kind === 'post' \|\| item\.kind === 'update' \|\| item\.kind === 'need'/);
    expect(wall).toMatch(/authored \? 'text-foreground' : 'text-muted-foreground'/);
  });

  it('keeps one filled action in the people card: the answer someone waits on', () => {
    const people = read('src/components/home/HomePeople.tsx');
    const accept = people.slice(people.indexOf("state === 'received'"), people.indexOf("state === 'sent'"));
    expect(accept).not.toMatch(/variant=/);
    expect(people.match(/variant="outline"/g)?.length).toBe(2);
  });

  it('gives a place a node of its own, so the reader’s language names it', () => {
    expect(read('src/components/home/HomeEventList.tsx')).toMatch(/event\.location \? <> · <span>\{event\.location\}<\/span><\/>/);
    expect(wall).toMatch(/place: e\.location \?\? undefined/);
  });

  it('puts the people who fit before the wall on a phone', () => {
    const page = read('src/app/home/page.tsx');
    expect(page).toMatch(/aria-labelledby="home-people" className="order-5 min-w-0"/);
    expect(page).toMatch(/className="order-6 min-w-0 space-y-6 xl:col-span-1/);
  });

  it('lets the assistant read every block: in progress, waiting, people, around you, events', () => {
    const page = read('src/app/home/page.tsx');
    expect(page).toMatch(/id: 'in_progress'/);
    expect(page).toMatch(/id: 'waiting_on_you'/);
    expect(read('src/components/home/HomePeople.tsx')).toMatch(/id: 'people_who_fit'/);
    expect(wall).toMatch(/id: 'around_you'/);
    expect(read('src/components/home/HomeEventList.tsx')).toMatch(/id: 'events_ahead'/);
  });
});
