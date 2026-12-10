// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/hooks/useAuth.tsx', () => ({
  useAuth: () => ({
    user: {
      uid: 'user_test_1',
      displayName: 'Test User',
      email: 'test@example.com',
      emailVerified: true,
    },
    profile: null,
    authReady: true,
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    sendPasswordReset: vi.fn(),
    resendVerification: vi.fn(),
    refreshUser: vi.fn(),
    signOutUser: vi.fn(),
    reloadProfile: vi.fn(),
  }),
}));

vi.mock('../src/services/api.ts', () => ({
  fetchPublicStats: vi.fn().mockResolvedValue({
    totalReports: 12,
    lostReports: 7,
    foundReports: 5,
    recoveredItems: 3,
    activeCities: 4,
  }),
  uploadItemImage: vi.fn(),
  analyzeImageWithVisionAgent: vi.fn(),
  analyzeMatchesForReport: vi.fn().mockResolvedValue([]),
}));

vi.mock('../src/services/firestoreService.ts', () => ({
  listUserReports: vi.fn().mockResolvedValue([
    {
      reportId: 'rep_1',
      userId: 'user_test_1',
      reportType: 'lost',
      itemName: 'Graphite Laptop Sleeve',
      category: 'Electronics',
      description: 'Dark charcoal sleeve lost near library',
      color: 'Charcoal',
      city: 'Chicago',
      approximateLocation: 'Main Library',
      eventTimestamp: '2026-12-09T11:00',
      status: 'open',
      createdAt: '2026-12-09T12:00:00Z',
      updatedAt: '2026-12-09T12:00:00Z',
    },
  ]),
  listUserMatches: vi.fn().mockResolvedValue([
    {
      matchId: 'match_1',
      lostReportId: 'rep_1',
      foundReportId: 'rep_2',
      lostUserId: 'user_test_1',
      foundUserId: 'user_other',
      lostItemName: 'Graphite Laptop Sleeve',
      foundItemName: 'Charcoal Laptop Case',
      score: 84,
      confidenceLabel: 'Strong match',
      explanation: 'Matching charcoal nylon sleeve reported in Chicago.',
      matchedAttributes: ['Color: Charcoal', 'Category: Electronics'],
      locationCompatibility: 'Same city (Chicago)',
      timeCompatibility: 'Within 12 hours of reported event',
      status: 'pending',
      createdAt: '2026-12-09T13:00:00Z',
      updatedAt: '2026-12-09T13:00:00Z',
    },
  ]),
  listUserRecoveries: vi.fn().mockResolvedValue([]),
  subscribeUserNotifications: vi.fn(() => () => {}),
  createReport: vi.fn(),
  getReportById: vi.fn(),
  saveDiscoveredMatch: vi.fn(),
}));

import LandingPage from '../src/pages/LandingPage.tsx';
import AuthPage from '../src/pages/AuthPage.tsx';
import DashboardPage from '../src/pages/DashboardPage.tsx';
import ReportFormPage from '../src/pages/ReportFormPage.tsx';
import MatchesPage from '../src/pages/MatchesPage.tsx';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('TRACE Frontend Pages & Workflows', () => {
  it('renders LandingPage with tagline, real DB stats, and interactive walkthrough switch', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Lost something\? Let intelligence find it\./i })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('12')).toBeInTheDocument();
      expect(screen.getByText('3 / 4')).toBeInTheDocument();
    });

    const walletTab = screen.getByRole('button', { name: 'Wallet & Titanium Key' });
    fireEvent.click(walletTab);
    expect(await screen.findByText(/Dark Leather Cardholder & Titanium Key Fob/i)).toBeInTheDocument();
  });

  it('validates AuthPage email & password inputs and switches to recovery mode', async () => {
    render(
      <MemoryRouter>
        <AuthPage />
      </MemoryRouter>
    );

    fireEvent.submit(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText(/Enter a valid email address/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(
      screen.getByRole('heading', { name: 'Reset your password' })
    ).toBeInTheDocument();
  });

  it('renders DashboardPage metrics and recommended actions from real records', async () => {
    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Graphite Laptop Sleeve').length).toBeGreaterThanOrEqual(1);
      expect(
        screen.getByText(/Run Match Intelligence on "Graphite Laptop Sleeve"/i)
      ).toBeInTheDocument();
    });
  });

  it('enforces client-side validation across multi-step ReportFormPage', async () => {
    render(
      <MemoryRouter>
        <ReportFormPage reportType="lost" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue to Item Details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Verification Clues' }));

    expect(
      await screen.findByText(/Item name must be at least 2 characters/i)
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Please provide at least 10 characters describing the item/i)
    ).toBeInTheDocument();
  });

  it('renders MatchesPage with compatibility score and explanation', async () => {
    render(
      <MemoryRouter>
        <MatchesPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Graphite Laptop Sleeve ↔ Charcoal Laptop Case/i)).toBeInTheDocument();
      expect(screen.getByText('84 / 100')).toBeInTheDocument();
      expect(screen.getByText(/Matching charcoal nylon sleeve reported in Chicago/i)).toBeInTheDocument();
    });
  });
});
