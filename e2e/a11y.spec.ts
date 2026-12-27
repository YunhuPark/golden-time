import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';
import { test, expect } from './helpers/test';
import { mockEmergencyApis, CT_ONLY_HOSPITAL, GWANGJU_COORDS } from './helpers/egen-mocks';

/**
 * 접근성 자동 검사 (axe-core, WCAG 2.1 A·AA)
 *
 * 응급 상황에서 쓰는 화면이라 글자가 배경에 묻히거나 이름 없는 버튼이 있으면 안 된다.
 * 자동 검사는 전체 접근성 문제의 일부만 찾는다. 통과가 "접근성 문제 없음"을 뜻하지는 않는다.
 */

const ORIGIN = 'http://localhost:3000';
const AXE_PATH = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

async function expectNoViolations(page: Page) {
  // 색이 바뀌는 중간(transition)을 재면 결과가 흔들리므로 끝난 상태에서 검사한다.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  await page.addScriptTag({ path: AXE_PATH });
  const results = await page.evaluate(() =>
    (window as unknown as { axe: { run: (context: Document, options: object) => Promise<AxeResults> } }).axe.run(
      document,
      { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    )
  );
  // 실패하면 어느 요소가 왜 걸렸는지 바로 보이게 한 줄씩 적는다.
  const found = results.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id} | ${node.target.join(' ')} | ${node.any[0]?.message ?? violation.help}`)
  );
  expect(found).toEqual([]);
}

async function openHospitalList(page: Page) {
  await page.context().grantPermissions(['geolocation'], { origin: ORIGIN });
  await page.context().setGeolocation(GWANGJU_COORDS);
  await mockEmergencyApis(page);
  await page.goto('/');
  await expect(page.getByText(CT_ONLY_HOSPITAL.name).first()).toBeVisible({ timeout: 10_000 });
}

test.describe('접근성', () => {
  test('위치 권한이 없는 첫 화면', async ({ page }) => {
    await page.context().grantPermissions([], { origin: ORIGIN });
    await mockEmergencyApis(page, []);
    await page.goto('/');
    await expect(page.getByText('위치 권한이 필요합니다')).toBeVisible({ timeout: 10_000 });
    await expectNoViolations(page);
  });

  for (const colorMode of ['밝은', '어두운'] as const) {
    test(`병원 목록 (${colorMode} 화면)`, async ({ page }) => {
      await openHospitalList(page);
      if (colorMode === '밝은') await page.getByTitle(/라이트 모드로 전환/).click();
      await expectNoViolations(page);
    });
  }

  test('필터 바텀시트', async ({ page }) => {
    await openHospitalList(page);
    await page.getByRole('button', { name: /필터/ }).first().click();
    await expect(page.getByText(/원하는 조건의 병원/)).toBeVisible();
    await expectNoViolations(page);
  });
});
