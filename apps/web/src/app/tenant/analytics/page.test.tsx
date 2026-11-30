import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTenantMembers, listOrganizationPrograms } from '@/lib/api';
import { resetPageControlsForTests, resetPageListsForTests } from '@/lib/page-controls';
import TenantAnalyticsPage from './page';

vi.mock('@/lib/api', () => ({
  getTenantMembers: vi.fn(), listOrganizationPrograms: vi.fn().mockResolvedValue([]),
  getOrgCohorts: vi.fn().mockResolvedValue({ cohorts: [] }),
  listEvents: vi.fn().mockResolvedValue({ events: [] }),
  getProgramParticipants: vi.fn(), getOrgCohortDetail: vi.fn(),
}));
vi.mock('@/components/providers/TenantContext', () => ({ useTenant: () => ({ activeTenant: { id: 'tenant-1' } }) }));
vi.mock('@/hooks/useCurrentOrg', () => ({ useCurrentOrg: () => ({ slug: 'harbor', membership: { organizationId: 'org-1' } }) }));
vi.mock('@/components/layout/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/common/BilingualText', () => ({ BilingualText: ({ en }: { en: string }) => <>{en}</> }));
vi.mock('@/lib/i18n/LanguagePreferenceContext', () => ({ useBilingualString: () => (en: string) => en }));
vi.mock('@/lib/i18n/useDateFormat', () => ({ useDateFormat: () => (value: number) => String(value) }));
vi.mock('@/components/dashboard/MetricTile', () => ({ MetricTile: ({ label, value, caption }: { label: string; value: string | number; caption?: string }) => <div>{label}: {value} {caption}</div> }));

const clients: QueryClient[] = [];
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return render(<QueryClientProvider client={client}><TenantAnalyticsPage /></QueryClientProvider>);
}
function panel(title: string) {
  return screen.getByText(title).closest('[data-card]') as HTMLElement;
}
beforeEach(() => {
  vi.mocked(getTenantMembers).mockResolvedValue([]);
  vi.mocked(listOrganizationPrograms).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  resetPageControlsForTests();
  resetPageListsForTests();
});

describe('workspace analytics read clarity', () => {
  it('does not present an unread member list as an empty workspace and retries the read', async () => {
    vi.mocked(getTenantMembers).mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
    mount();
    await screen.findAllByText('Workspace members could not be read just now.');
    expect(screen.queryByText('Invite members to see how the workspace is made up.')).toBeNull();
    expect(within(panel('Member distribution')).queryByText('Founders')).toBeNull();
    expect(within(panel('Member growth')).queryByText('0')).toBeNull();
    fireEvent.click(within(panel('Member distribution')).getByRole('button', { name: 'Try again' }));
    await screen.findByText('Invite members to see how the workspace is made up.');
    expect(getTenantMembers).toHaveBeenCalledTimes(2);
  });

  it('distinguishes a failed program read from having no published programs', async () => {
    vi.mocked(listOrganizationPrograms).mockRejectedValueOnce(new Error('offline'));
    mount();
    await screen.findByText('Programs could not be read just now.');
    expect(screen.queryByText('Programs appear here once one is published.')).toBeNull();
    expect(within(panel('Engagement')).getByText('Applications waiting').parentElement?.textContent).toContain('—');
  });

  it('shows the invitation guidance only after an empty member read succeeds', async () => {
    mount();
    await screen.findByText('Invite members to see how the workspace is made up.');
    expect(within(panel('Member distribution')).queryByText('Founders')).toBeNull();
    expect(screen.queryByText('Workspace members could not be read just now.')).toBeNull();
  });

  it('keeps distribution and growth figures hidden while members are loading', () => {
    vi.mocked(getTenantMembers).mockReturnValue(new Promise(() => {}));
    mount();
    expect(within(panel('Member distribution')).queryByText('Founders')).toBeNull();
    expect(within(panel('Member growth')).queryByText('0')).toBeNull();
    expect(screen.queryByText('Invite members to see how the workspace is made up.')).toBeNull();
  });
});
