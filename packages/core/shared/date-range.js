/**
 * AITIP Shared - 3-Mode Date Range Helper (ESM, SSOT)
 * 전사 표준: [오늘] · [월별(type="month")] · [기간별(최대 3개월=92일)] + [초기화]
 * orders.js, settlement.js, picking.js, boxing.js 및 향후 /admin/, /food/ 공용
 */

export const MAX_RANGE_DAYS = 92;

export function getTodayKst(now = new Date()) {
  const kst = new Date(now.getTime() + (9 * 60 + now.getTimezoneOffset()) * 60000);
  const y = kst.getFullYear();
  const m = String(kst.getMonth() + 1).padStart(2, '0');
  const d = String(kst.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKst(now = new Date()) {
  return getTodayKst(now).slice(0, 7);
}

export function getMonthBounds(ym = '') {
  const safeYm = /^\d{4}-\d{2}$/.test(String(ym || '')) ? String(ym) : getCurrentMonthKst();
  const [yStr, mStr] = safeYm.split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    ym: safeYm,
    start: `${yStr}-${mStr}-01`,
    end: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`
  };
}

export function validateMax3Months(startDate = '', endDate = '', maxDays = MAX_RANGE_DAYS) {
  const s = String(startDate || '').trim();
  const e = String(endDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) {
    return '시작일과 종료일을 모두 선택해 주세요.';
  }
  if (s > e) {
    return '시작일이 종료일보다 늦을 수 없습니다.';
  }
  const diffDays = Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86400000);
  if (diffDays > maxDays) {
    return `조회 기간은 최대 3개월(${maxDays}일)까지만 가능합니다.`;
  }
  return '';
}

export function createDateRangeState(defaultMode = 'MONTH') {
  const today = getTodayKst();
  const ym = getCurrentMonthKst();
  const bounds = getMonthBounds(ym);
  if (defaultMode === 'TODAY') {
    return { mode: 'TODAY', selectedMonth: ym, startDate: today, endDate: today };
  }
  return { mode: 'MONTH', selectedMonth: ym, startDate: bounds.start, endDate: bounds.end };
}
