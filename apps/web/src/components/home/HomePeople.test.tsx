import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomePeople } from './HomePeople';
import type { SearchHit } from '@/lib/api';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode }) => <a {...props} href={href}>{children}</a>,
}));
vi.mock('@tanstack/react-query', () => ({
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@/hooks/useConnectionWith', () => ({
  useConnectionActions: () => ({ connectionOf: () => 'none', accept: vi.fn() }),
}));
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/page-controls', () => ({ usePageList: () => {} }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), sendConnectionRequest: vi.fn() }));
vi.mock('@/components/common/BilingualText', () => ({ BilingualText: ({ en }: { en: string }) => <span>{en}</span> }));
vi.mock('@/components/common/PersonHovercard', () => ({ PersonHovercard: ({ children }: { children?: ReactNode }) => <>{children}</> }));

const person = (id: string, name: string): SearchHit => ({
  id,
  userId: id,
  displayName: name,
  headline: 'Builds marketplaces',
  bio: null,
  avatarUrl: null,
  location: 'Athens',
  role: 'founder',
  skillNames: [],
});

afterEach(cleanup);

describe('HomePeople rows (docs §118, §172)', () => {
  it('lists one person per row, the name linking to the profile', () => {
    const { container } = render(<HomePeople matches={[person('u1', 'Marcus Chen'), person('u2', 'Eleni Papadopoulou')]} viewer={null} myId="me" />);
    const rows = container.querySelectorAll('[data-home-person]');
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute('data-home-person')).toBe('u1');
    const named = screen.getByRole('link', { name: 'Marcus Chen' });
    expect(named.getAttribute('href')).toBe('/profiles/u1');
  });

  it('keeps the one action per row, named for the person', () => {
    render(<HomePeople matches={[person('u1', 'Marcus Chen')]} viewer={null} myId="me" />);
    const connect = screen.getByRole('button', { name: /Connect with Marcus Chen/ });
    expect(connect.textContent).toContain('Connect');
  });
});
