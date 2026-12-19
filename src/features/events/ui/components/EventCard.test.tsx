import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EventCard } from './EventCard';
import { Event } from '@/features/events/domain/entities/Event';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('EventCard', () => {
  const mockEvent: Event = {
    id: 'event-1',
    title: 'Concierto de Rock',
    description: 'Gran concierto de rock en vivo',
    date: new Date('2025-12-01T20:00:00'),
    city: 'Buenos Aires',
    country: 'Argentina',
    category: 'Concierto',
    genre: 'Rock',
    imageUrl: 'https://example.com/image.jpg',
    ticketUrl: 'https://example.com/tickets',
    price: 5000,
    currency: 'ARS',
    venueName: 'Estadio Obras',
    source: 'allaccess',
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('should render full image with contain inside a 2:1 frame over a blurred backdrop', () => {
    const { container } = render(<EventCard event={mockEvent} />);
    const frame = container.querySelector('.aspect-\\[2\\/1\\]');
    expect(frame).toBeInTheDocument();
    expect(frame).toHaveClass('overflow-hidden');

    const backdrop = container.querySelector('img[aria-hidden="true"]');
    expect(backdrop).toBeInTheDocument();
    expect(backdrop).toHaveClass('object-cover', 'blur-xl', 'brightness-50');

    const image = screen.getByAltText('Concierto de Rock');
    expect(image).toHaveClass('object-contain');
    expect(image).not.toHaveClass('object-cover');
    expect(image).not.toHaveClass('object-top');
  });
});
