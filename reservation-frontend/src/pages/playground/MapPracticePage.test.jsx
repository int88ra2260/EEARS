import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import MapPracticePage from './MapPracticePage';
import MAP_PRACTICE_BUILDINGS from './mapPracticeBuildings';
import { buildingLook } from './mapPracticeBuildingLooks';
import { buildForm } from './mapPracticeLandmarks';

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
    expect(screen.getByRole('button', { name: '預約活動 · 圖資大樓' })).toBeInTheDocument();
    expect(screen.getByText('在圖資大樓')).toBeInTheDocument();
    expect(screen.getByText('在圖資大樓選時段、看活動介紹。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '前往圖資大樓' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '本學期問卷' }));
    expect(screen.getByRole('link', { name: '前往本學期問卷' })).toHaveAttribute('href', '/survey/choice');
    expect(screen.getByText('在草坪看板')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '我的紀錄' }));
    expect(screen.getByRole('link', { name: '前往我的紀錄' })).toHaveAttribute('href', '/student/progress');
    expect(screen.getByText('在天上的雲')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '公告 · 學生活動中心' }));

    expect(screen.getByRole('link', { name: '前往公告' })).toHaveAttribute('href', '/announcements');
    expect(screen.getByText('最新公告、活動異動與中心消息。')).toBeInTheDocument();
  });

  test('gives every building its own form on the real footprint', () => {
    expect(MAP_PRACTICE_BUILDINGS).toHaveLength(60);
    expect(MAP_PRACTICE_BUILDINGS.some((building) => building.model)).toBe(false);
    const library = MAP_PRACTICE_BUILDINGS.find((building) => building.place === '圖資大樓');
    const libraryLook = buildingLook(library);
    const libraryModel = buildForm(library, libraryLook);
    const windows = libraryModel.parts.find((item) => item.color === libraryLook.glass);
    expect(windows.geometry.getAttribute('position').count).toBeGreaterThan(400);
    libraryModel.parts.forEach((item) => item.geometry.dispose());
    const admin = MAP_PRACTICE_BUILDINGS.find((building) => building.place === '行政大樓');
    const adminLook = buildingLook(admin);
    const adminModel = buildForm(admin, adminLook);
    const adminWindows = adminModel.parts.find((item) => item.color === adminLook.glass);
    const adminColumns = adminModel.parts.find((item) => item.color === adminLook.frame);
    expect(adminWindows.geometry.getAttribute('position').count).toBeGreaterThan(80);
    expect(adminColumns.geometry.getAttribute('position').count).toBeGreaterThan(40);
    expect(adminModel.crown).toBeGreaterThanOrEqual(adminLook.height - 0.001);
    adminModel.parts.forEach((item) => item.geometry.dispose());
    const teaching = [
      '圖資大樓', '行政大樓', '逸仙館', '電資大樓', '海工館 & 通識中心', '藝術大樓',
      '材料大樓', '國際研究大樓', '社會科學與管理學院', '理工學院', '海洋資源館',
      '海洋科學學院', '理工大樓', '化學館', '物理館', '生科館',
    ];
    teaching.forEach((place) => {
      const building = MAP_PRACTICE_BUILDINGS.find((item) => item.place === place);
      const look = buildingLook(building);
      const model = buildForm(building, look);
      expect(model.parts.length).toBeGreaterThan(2);
      expect(model.crown).toBeGreaterThanOrEqual(look.height - 0.001);
      model.parts.forEach((item) => item.geometry.dispose());
    });
    MAP_PRACTICE_BUILDINGS.forEach((building) => {
      const look = buildingLook(building);
      const model = buildForm(building, look);
      expect(model.parts.length).toBeGreaterThan(1);
      expect(model.crown).toBeGreaterThanOrEqual(look.height - 0.001);
      model.parts.forEach((item) => {
        expect(item.geometry.getAttribute('position').count).toBeGreaterThan(0);
        item.geometry.dispose();
      });
    });
  });
});
