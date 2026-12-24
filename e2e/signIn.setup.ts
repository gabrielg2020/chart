import { expect, test } from '@playwright/test';
import { OwnerPassword, SignedInState } from './owner.ts';

test('asks for the password, refuses a wrong one and lets the owner in', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveURL(/\/sign-in/);
	await page.getByLabel('Password').fill('not the password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true');
	await page.getByLabel('Password').fill(OwnerPassword);
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/$/);
	await page.context().storageState({ path: SignedInState });
});
