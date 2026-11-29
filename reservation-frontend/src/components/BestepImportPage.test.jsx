import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import BestepImportPage from './BestepImportPage';

vi.mock('./learning-partner/LearningPartnerTeamRankingPanel', () => ({
  default: () => null,
}));

vi.mock('../services/bestepAdminApi', () => ({
  importBestepAttendance: vi.fn(),
  importBestepScores: vi.fn(),
}));

describe('BestepImportPage score example', () => {
  test('成績匯入說明保留加號並提示三部分欄位', () => {
    render(
      <MemoryRouter>
        <BestepImportPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('tab', { name: '成績資料匯入' }));

    expect(screen.getByText(/115-1 之前沒有報名紀錄也可以匯入/)).toBeInTheDocument();
    expect(screen.getByText(/CEFR 保留加號/)).toBeInTheDocument();
    expect(screen.getByText(/三部分分數、達成率/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '下載成績匯入範例' })).toBeEnabled();
  });
});
