import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EventsPage } from './EventsPage';
import { Event } from '@/features/events/domain/entities/Event';

const mockSetParams = vi.fn();
const mockParams = new URLSearchParams();

vi.mock('@/shared/hooks/useQueryParams', () => ({
  useQueryParams: () => ({
    params: mockParams,
    setParams: mockSetParams,
    clearParams: vi.fn(),
  }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function buildEvent(index: number): Event {
  return {
    id: `event-${index}`,
    title: `Evento ${index}`,
    description: 'Descripción',
    date: new Date('2025-12-01T20:00:00'),
    city: 'Buenos Aires',
    country: 'Argentina',
    category: 'Concierto',
    currency: 'ARS',
    source: 'allaccess',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('EventsPage pagination', () => {
  const fetchMock = vi.fn();
  const scrollToMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('scrollTo', scrollToMock);
    fetchMock.mockReset();
    scrollToMock.mockReset();
    mockSetParams.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should jump to the final page and disable next and last buttons there', async () => {
    const total = 120;
    const limit = 50;

    fetchMock.mockImplementation(async (url: string) => {
      const parsed = new URL(url, 'http://localhost');
      const offset = Number(parsed.searchParams.get('offset') || '0');
      const count = Math.max(0, Math.min(limit, total - offset));
      return {
        ok: true,
        json: async () => ({
          events: Array.from({ length: count }, (_, i) => buildEvent(offset + i + 1)),
          total,
          hasMore: offset + limit < total,
        }),
      };
    });

    render(<EventsPage initialCities={['Buenos Aires']} initialCategories={['Concierto']} />);

    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();

    const lastButton = screen.getByRole('button', { name: /ir a la página final/i });
    const nextButton = screen.getByRole('button', { name: /siguiente/i });
    expect(lastButton).toBeEnabled();
    expect(nextButton).toBeEnabled();

    fireEvent.click(lastButton);

    await waitFor(() => {
      expect(screen.getByText('Página 3 de 3')).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining('offset=100'));
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(screen.getByRole('button', { name: /ir a la página final/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /siguiente/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /anterior/i })).toBeEnabled();
  });

  it('should hide pagination controls when total fits on a single page', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        events: [buildEvent(1)],
        total: 50,
        hasMore: false,
      }),
    });

    render(<EventsPage initialCities={['Buenos Aires']} initialCategories={['Concierto']} />);

    expect(await screen.findByText('Evento 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ir a la página final/i })).not.toBeInTheDocument();
  });
});
