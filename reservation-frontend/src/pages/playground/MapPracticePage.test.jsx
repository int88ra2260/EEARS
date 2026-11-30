import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import MapPracticePage from './MapPracticePage';

vi.mock('@react-three/fiber', () => ({
  Canvas: () => <div data-testid="map-canvas" />,
}));

vi.mock('@react-three/drei', () => ({
  OrbitControls: () => null,
  ContactShadows: () => null,
  Html: ({ children }) => <div>{children}</div>,
  useGLTF: () => ({ scene: { clone: () => ({ traverse() {} }) } }),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <MapPracticePage />
    </MemoryRouter>,
  );
}

describe('MapPracticePage', () => {
  test('lists named campus buildings and keeps the entrance links', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByRole('heading', { name: '3D 地圖' })).toBeInTheDocument();
    expect(screen.getByText(/60 棟/)).toBeInTheDocument();
    expect(screen.getByText(/坡度/)).toBeInTheDocument();
    expect(screen.getByText(/mapPracticeBuildings\.js/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '前往預約活動' })).toHaveAttribute('href', '/events');
    expect(screen.getByRole('button', { name: '圖資大樓' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '圖資大樓' }));

    expect(screen.getByText('OpenStreetMap 建物輪廓。樓高地圖上大多沒有，這裡用示意高度。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '前往圖資大樓' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '學生活動中心' }));

    expect(screen.getByRole('link', { name: '前往公告' })).toHaveAttribute('href', '/announcements');
    expect(screen.getByText('最新公告、活動異動與中心消息。')).toBeInTheDocument();
  });
});
