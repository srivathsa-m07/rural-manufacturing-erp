import { expect, test } from '@playwright/test';

const testEmail = process.env.E2E_USER_EMAIL ?? '';
const testPassword = process.env.E2E_USER_PASSWORD ?? '';

test.describe('Kottravai Rural Manufacturing ERP — Browser E2E', () => {
  test('renders login page and validates required credentials', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Kottravai Rural ERP' })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
  });

  test('authenticates and navigates across permitted ERP modules', async ({ page }) => {
    test.skip(!testEmail || !testPassword, 'E2E_USER_EMAIL and E2E_USER_PASSWORD must be set.');

    await page.goto('/');
    await page.getByLabel('Email').fill(testEmail);
    await page.getByLabel('Password').fill(testPassword);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('navigation', { name: 'Primary Navigation' })).toBeVisible();
    await page.getByRole('button', { name: 'Orders & Customers' }).click();
    await expect(page.getByRole('button', { name: 'Sales Orders' })).toBeVisible();
    await page.getByRole('button', { name: 'Procurement & Stock' }).click();
    await expect(page.getByRole('button', { name: 'Derived Stock Overview' })).toBeVisible();
    await page.getByRole('button', { name: 'Production' }).click();
    await expect(page.getByRole('button', { name: 'Production Plans' })).toBeVisible();
    await page.getByRole('button', { name: 'Quality Control' }).click();
    await expect(page.getByRole('heading', { name: 'Quality Inspections' })).toBeVisible();
    await page.getByRole('button', { name: 'Artisans & Payments' }).click();
    await expect(page.getByRole('heading', { name: 'Artisans & Cluster Roster' })).toBeVisible();
  });
});
