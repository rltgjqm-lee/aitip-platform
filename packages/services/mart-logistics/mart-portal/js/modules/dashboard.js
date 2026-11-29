/**
 * AITIP Mart Portal - 0. 오늘의 운영 현황 (홈 대시보드) 모듈 (ESM)
 * 출근 즉시 오늘 처리할 주문·피킹·배송·재고 부족·마감 임박 행사·승인 대기 현황을 한눈에 파악하고
 * 각 카드 클릭 시 해당 업무 화면으로 즉시 이동(mart:navigate)한다.
 */

import { martApi } from '../api.js';
import { esc } from '../utils/html.js';
import { formatShortOrderNo } from '../utils/order-format.js';
import { getMartOrderStatusMeta } from '/core/shared/mart-order-status.js';
import { getTodayKst, getCurrentMonthKst, getMonthBounds } from '/core/shared/date-range.js';

function navigate(view, detail = {}) {
  document.dispatchEvent(new CustomEvent('mart:navigate', { detail: { view, ...detail } }));
}

export async function renderMartDashboardView(container) {
  if (!container) return;
  const today = getTodayKst();
  const monthBounds = getMonthBounds(getCurrentMonthKst());

  const [todayOrdRes, monthOrdRes, catRes, profRes, facRes] = await Promise.all([
    martApi.getOrders({ start_date: today, end_date: today }).catch(() => ({ orders: [] })),
    martApi.getOrders({ start_date: monthBounds.start, end_date: monthBounds.end }).catch(() => ({ orders: [] })),
    martApi.getCatalog().catch(() => ({ products: [], promotions: [] })),
    martApi.getProfile().catch(() => ({ mart: {} })),
    martApi.getFacilities().catch(() => ({ facilities: [] }))
  ]);

  const todayOrders = todayOrdRes.orders || [];
  const monthOrders = (monthOrdRes.orders || []).filter(o => o.status !== 'CANCELLED');
  const products = catRes.products || [];
  const promotions = catRes.promotions || [];
  const mart = profRes.mart || {};
  const facilities = facRes.facilities || [];

  const activeOrders = monthOrders.filter(o => o.status !== 'DELIVERED');
  const newCount = activeOrders.filter(o => o.status === 'REQUESTED').length;
  const pickingCount = activeOrders.filter(o => o.status === 'REQUESTED' || o.status === 'PICKING').length;
  const deliveryCount = activeOrders.filter(o => o.status === 'PACKED' || o.status === 'DISPATCHED').length;

  const lowStockProducts = products.filter(p =>
    p.online_publish_status !== 'SUSPENDED' && Number(p.stock_qty ?? 50) <= Number(p.safety_stock ?? 5)
  );
  const endingPromos = promotions.filter(pr =>
    String(pr.status || 'ACTIVE').toUpperCase() === 'ACTIVE' && String(pr.end_date || '') === today
  );
  const pendingFacilities = facilities.filter(f =>
    String(f.approval_status || f.status || '').toUpperCase().includes('PENDING')
  );
  const pendingCoSell = products.filter(p => p.approval_status === 'PENDING_MART');
  const monthSales = monthOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

  const recentWorkOrders = (todayOrders.length > 0 ? todayOrders : activeOrders).slice(0, 6);

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div class="mc-page-header">
        <div class="mc-title-wrap">
          <h1>오늘의 운영 현황</h1>
          <span class="mc-count-pill">${esc(today)} · ${esc(mart.mart_name || '하나로마트')}</span>
        </div>
        <div class="mc-header-actions">
          <button type="button" class="mc-btn-secondary btn-dash-nav" data-view="daily-price">당일 시세 · 변동</button>
          <button type="button" class="mc-btn-primary btn-dash-nav" data-view="orders-online">온라인 주문내역</button>
        </div>
      </div>

      <!-- 핵심 6대 업무 KPI 카드 (클릭 시 해당 화면 즉시 이동) -->
      <div style="display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px;">
        ${[
          { view: 'orders-online', label: '미처리 신규 접수', val: `${newCount}건`, sub: `오늘 주문 ${todayOrders.length}건`, tone: newCount > 0 ? '#b45309' : '#0f172a', bg: newCount > 0 ? '#fffbeb' : '#ffffff', bd: newCount > 0 ? '#fde68a' : '#e5e7eb' },
          { view: 'picking', label: '피킹 대기 · 진행', val: `${pickingCount}건`, sub: '매장 피킹 · 결품 정정', tone: pickingCount > 0 ? '#0369a1' : '#0f172a', bg: '#ffffff', bd: '#e5e7eb' },
          { view: 'boxing', label: '포장 · 배송 진행', val: `${deliveryCount}건`, sub: '온도대 박싱 · 출고', tone: deliveryCount > 0 ? '#007749' : '#0f172a', bg: '#ffffff', bd: '#e5e7eb' },
          { view: 'catalog', stockFilter: 'LOW_OR_OUT', label: '안전재고 미달 · 품절', val: `${lowStockProducts.length}종`, sub: `전체 등록 ${products.length}종`, tone: lowStockProducts.length > 0 ? '#b91c1c' : '#0f172a', bg: lowStockProducts.length > 0 ? '#fef2f2' : '#ffffff', bd: lowStockProducts.length > 0 ? '#fecaca' : '#e5e7eb' },
          { view: 'flyer', label: '오늘 마감 행사', val: `${endingPromos.length}건`, sub: `진행 행사 ${promotions.filter(p => (p.status || 'ACTIVE') === 'ACTIVE').length}건`, tone: endingPromos.length > 0 ? '#92400e' : '#0f172a', bg: '#ffffff', bd: '#e5e7eb' },
          { view: 'settle', label: '이번 달 누적 매출', val: `${monthSales.toLocaleString()}원`, sub: `이번 달 ${monthOrders.length}건`, tone: '#007749', bg: '#f0fdf4', bd: '#bbf7d0' }
        ].map(k => `
          <button type="button" class="btn-dash-nav" data-view="${k.view}" ${k.stockFilter ? `data-stock-filter="${k.stockFilter}"` : ''} style="text-align: left; padding: 14px; border-radius: 10px; cursor: pointer; background: ${k.bg}; border: 1.5px solid ${k.bd}; transition: transform 0.12s;">
            <div style="font-size: 12px; font-weight: 700; color: #64748b;">${k.label}</div>
            <div style="font-size: 20px; font-weight: 800; color: ${k.tone}; margin-top: 4px; font-variant-numeric: tabular-nums;">${k.val}</div>
            <div style="font-size: 11px; color: #64748b; margin-top: 4px;">${k.sub}</div>
          </button>
        `).join('')}
      </div>

      <!-- 2열 실무 액션 패널 -->
      <div style="display: grid; grid-template-columns: 1.35fr 1fr; gap: 16px; align-items: start;">
        <!-- 좌측: 오늘 / 미완료 처리 주문 -->
        <div class="mc-surface">
          <div style="padding: 14px 18px; border-bottom: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center;">
            <strong style="font-size: 14px; color: #0f172a;">오늘 · 미완료 주문 (${recentWorkOrders.length}건)</strong>
            <button type="button" class="mc-row-edit-btn btn-dash-nav" data-view="orders-online">주문 전체 보기 →</button>
          </div>
          <div class="mc-table-wrap">
            <table class="mc-table">
              <thead>
                <tr>
                  <th>주문번호</th>
                  <th>수요처</th>
                  <th>배송일</th>
                  <th style="text-align: right;">금액</th>
                  <th style="text-align: center;">배송 상태</th>
                </tr>
              </thead>
              <tbody>
                ${recentWorkOrders.length === 0 ? `
                  <tr><td colspan="5" style="text-align: center; padding: 36px 12px; color: #64748b;">현재 처리 대기 중인 주문이 없습니다.</td></tr>
                ` : recentWorkOrders.map(o => {
                  const sm = getMartOrderStatusMeta(o.status);
                  return `
                    <tr>
                      <td><span class="mc-prod-code">${esc(formatShortOrderNo(o.order_id))}</span></td>
                      <td><strong>${esc(o.buyer_name || '-')}</strong></td>
                      <td style="white-space: nowrap;">${esc(o.delivery_date || '-')}</td>
                      <td class="mc-num"><strong>${Number(o.total_amount || 0).toLocaleString()}원</strong></td>
                      <td style="text-align: center;">
                        <button type="button" class="mc-pill ${sm.pill} btn-dash-order-box" data-id="${esc(o.order_id)}" data-date="${esc(o.delivery_date || '')}" style="border: 1px solid rgba(15,23,42,0.12); cursor: pointer;">
                          ${esc(sm.label)} →
                        </button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- 우측: 주의·확인 필요 항목 -->
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <div class="mc-surface" style="padding: 16px 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <strong style="font-size: 14px; color: #0f172a;">안전재고 미달 · 품절 상품 (${lowStockProducts.length}종)</strong>
              <button type="button" class="mc-row-edit-btn btn-dash-nav" data-view="catalog" data-stock-filter="LOW_OR_OUT">미달 상품 보기 →</button>
            </div>
            ${lowStockProducts.length === 0 ? `
              <div style="font-size: 12.5px; color: #64748b; padding: 12px; background: #f8fafc; border-radius: 8px;">안전재고 미만 상품이 없습니다.</div>
            ` : `
              <div style="display: flex; flex-direction: column; gap: 6px;">
                ${lowStockProducts.slice(0, 5).map(p => `
                  <button type="button" class="btn-dash-edit-prod" data-product-id="${esc(p.id)}" style="width: 100%; text-align: left; cursor: pointer; display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border: 1px solid #fecaca; background: #fef2f2; border-radius: 8px; font-size: 12.5px;">
                    <div>
                      <strong style="color: #0f172a;">${esc(p.name)}</strong>
                      <div style="font-size: 11px; color: #64748b;">${esc(p.spec || '-')} · 안전재고 ${Number(p.safety_stock ?? 5)} (클릭하여 재고 수정)</div>
                    </div>
                    <span class="mc-pill mc-pill-red">재고 ${Number(p.stock_qty ?? 0)}</span>
                  </button>
                `).join('')}
              </div>
            `}
          </div>

          <div class="mc-surface" style="padding: 16px 18px;">
            <div style="font-size: 14px; font-weight: 800; color: #0f172a; margin-bottom: 10px;">오늘 마감 · 승인 대기 알림</div>
            <div style="display: flex; flex-direction: column; gap: 8px; font-size: 12.5px;">
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc;">
                <span>오늘 종료되는 행사 룰</span>
                <button type="button" class="mc-row-edit-btn btn-dash-nav" data-view="flyer">${endingPromos.length}건 확인</button>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc;">
                <span>본부 공동판매 취급 승인대기</span>
                <button type="button" class="mc-row-edit-btn btn-dash-nav" data-view="catalog" data-promo-filter="PENDING_MART">${pendingCoSell.length}건 확인</button>
              </div>
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 9px 12px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc;">
                <span>기관 회원(B2B) 가입 승인대기</span>
                <button type="button" class="mc-row-edit-btn btn-dash-nav" data-view="mart-info">${pendingFacilities.length}건 확인</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('.btn-dash-nav').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.view;
      if (!targetView) return;
      const extra = {};
      if (btn.dataset.stockFilter) extra.stockFilter = btn.dataset.stockFilter;
      if (btn.dataset.promoFilter) extra.promoFilter = btn.dataset.promoFilter;
      navigate(targetView, extra);
    });
  });

  container.querySelectorAll('.btn-dash-edit-prod').forEach(btn => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.productId || '';
      if (!pid) return;
      navigate('catalog', { stockFilter: 'LOW_OR_OUT', editProductId: pid });
    });
  });

  container.querySelectorAll('.btn-dash-order-box').forEach(btn => {
    btn.addEventListener('click', () => {
      navigate('boxing', {
        orderId: btn.dataset.id || '',
        deliveryDate: btn.dataset.date || ''
      });
    });
  });
}
