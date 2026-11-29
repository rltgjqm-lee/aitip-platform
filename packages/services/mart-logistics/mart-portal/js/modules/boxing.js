/**
 * AITIP Mart Portal - 4. 온도대별 박싱(합포장 분리) & 순회 배송 출고 모듈 (ESM)
 * 모던 커머스 어드민 UI: .mc-page-header + .mc-surface 온도대별 박스 카드
 */

import { martApi } from '../api.js';
import { formatShortOrderNo } from '../utils/order-format.js';
import { openMartPrintModal } from './mart-receipt.js';
import { escapeHtml, showToast } from '../utils/html.js';
import { getMartOrderStatusMeta } from '/core/shared/mart-order-status.js';
import { getTodayKst } from '/core/shared/date-range.js';

const ASSIGN_STORAGE_KEY = 'aitip_mart_delivery_assign_v1';
let selectedDate = '';
let detailOrderId = '';
const selectedBoxOrderIds = new Set();

function loadAssignMap() {
  try { return JSON.parse(localStorage.getItem(ASSIGN_STORAGE_KEY) || '{}') || {}; } catch (_) { return {}; }
}

function saveAssignMap(map) {
  try { localStorage.setItem(ASSIGN_STORAGE_KEY, JSON.stringify(map)); } catch (_) {}
}

function openDeliveryRoutePrintWindow({ mart, manifest, orders, staffList, assignMap, targetDate }) {
  const win = window.open('', '_blank', 'width=940,height=900');
  if (!win) {
    showToast('팝업이 차단되었습니다. 브라우저 팝업 허용 후 다시 시도해 주세요.', 'warn');
    return;
  }
  const staffMap = new Map(staffList.map(s => [s.staff_id, `${s.name}${s.role ? ` (${s.role})` : ''}`]));
  const ordMap = new Map(orders.map(o => [o.order_id, o]));
  const grouped = new Map();
  for (const m of manifest) {
    const sid = assignMap[m.order_id] || '';
    const teamLabel = sid ? (staffMap.get(sid) || sid) : '담당자 미배정';
    const arr = grouped.get(teamLabel) || [];
    arr.push(m);
    grouped.set(teamLabel, arr);
  }
  win.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>배송 리스트 (배차표)</title>
    <style>
      body { font-family: 'Malgun Gothic', sans-serif; color: #0f172a; margin: 20px; }
      h1 { font-size: 22px; margin: 0 0 6px; }
      .meta { font-size: 14px; color: #475569; margin-bottom: 16px; }
      h2 { font-size: 17px; margin: 18px 0 8px; padding: 6px 10px; background: #f1f5f9; border-left: 4px solid #007749; }
      table { width: 100%; border-collapse: collapse; font-size: 14.5px; margin-bottom: 12px; }
      th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
      th { background: #f8fafc; font-weight: 800; }
      @media print { .no-print { display: none; } }
    </style></head><body>
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <div>
        <h1>${escapeHtml(mart.mart_name || '하나로마트')} — 순회 배송 리스트 (배차표)</h1>
        <div class="meta">기준일: ${escapeHtml(targetDate || '출고 대상 전체')} · 총 ${manifest.length}건</div>
      </div>
      <button type="button" id="btn-do-print" class="no-print" style="padding:10px 18px;font-size:15px;font-weight:700;cursor:pointer;">인쇄하기</button>
    </div>
    ${Array.from(grouped.entries()).map(([team, list]) => `
      <h2>담당: ${escapeHtml(team)} (${list.length}건)</h2>
      <table>
        <thead><tr><th style="width:96px;">주문번호</th><th>수요처</th><th>온도별 박스</th><th>요청사항</th><th style="width:90px;">인수 서명</th></tr></thead>
        <tbody>
          ${list.map(m => {
            const ord = ordMap.get(m.order_id);
            const boxSummary = (m.boxes || []).map(b => `${b.box_label}(${(b.items || []).length}종)`).join(' · ');
            return `
              <tr>
                <td>${escapeHtml(formatShortOrderNo(m.order_id))}</td>
                <td><b>${escapeHtml(m.buyer_name || '-')}</b></td>
                <td>총 ${m.box_count}박스 (${escapeHtml(boxSummary)})</td>
                <td>${escapeHtml(ord?.memo || '-')}</td>
                <td></td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `).join('')}
  </body></html>`);
  win.document.close();
  win.document.getElementById('btn-do-print')?.addEventListener('click', () => win.print());
}

const TEMP_STYLE = {
  AMBIENT: 'background: #f8fafc; border-color: #e2e8f0; color: #334155;',
  REFRIGERATED: 'background: #f0f9ff; border-color: #bae6fd; color: #075985;',
  FROZEN: 'background: #eef2ff; border-color: #c7d2fe; color: #3730a3;'
};

export async function renderMartBoxingView(container, opts = {}) {
  if (!container) return;
  if (opts.orderId) detailOrderId = opts.orderId;
  if (opts.deliveryDate) selectedDate = opts.deliveryDate;
  const ordParams = selectedDate ? { start_date: selectedDate, end_date: selectedDate } : {};
  const [data, ordRes, profRes, staffRes] = await Promise.all([
    martApi.getBoxing(selectedDate),
    martApi.getOrders(ordParams),
    martApi.getProfile(),
    martApi.getStaff().catch(() => ({ staff: [] }))
  ]);
  const manifest = data.manifest || [];
  const orders = ordRes.orders || [];
  const mart = profRes.mart || {};
  const staffList = staffRes.staff || [];
  const assignMap = loadAssignMap();
  const detailOrder = detailOrderId ? orders.find(o => o.order_id === detailOrderId) : null;
  const detailManifest = detailOrderId
    ? (manifest.find(m => m.order_id === detailOrderId) || (detailOrder ? {
        order_id: detailOrder.order_id,
        buyer_name: detailOrder.buyer_name,
        status: detailOrder.status,
        box_count: 1,
        boxes: [{
          box_id: 'DONE',
          box_label: '주문 품목 내역',
          storage_temp: 'AMBIENT',
          items: (detailOrder.items || []).map(it => ({
            name: it.name,
            qty: it.actual_qty !== undefined ? it.actual_qty : it.qty,
            uom: it.uom || '개'
          }))
        }]
      } : null))
    : null;
  const detailStatusMeta = detailManifest ? getMartOrderStatusMeta(detailManifest.status) : null;

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div class="mc-page-header">
        <div class="mc-title-wrap">
          <h1>포장(상온·냉장·냉동) & 배송</h1>
          <span class="mc-count-pill">출고 대상 ${manifest.length}건</span>
        </div>
        <div class="mc-header-actions">
          <button type="button" class="${selectedDate === getTodayKst() ? 'mc-btn-primary' : 'mc-btn-secondary'}" id="btn-box-today" style="height: 34px; padding: 0 11px; font-size: 12px;">오늘</button>
          <input type="date" id="box-date-filter" class="mc-select" value="${escapeHtml(selectedDate)}" title="배송일 필터" />
          <button type="button" class="mc-btn-secondary" id="btn-box-clear-date">초기화</button>
          <button type="button" class="mc-btn-primary" id="btn-print-delivery-sheet">배송 리스트 인쇄</button>
        </div>
      </div>

      ${selectedBoxOrderIds.size > 0 ? `
        <div class="mc-bulk-bar" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <strong style="font-size: 13px;">${selectedBoxOrderIds.size}건 선택됨</strong>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="mc-btn-primary btn-box-bulk-status" data-status="DISPATCHED" style="height: 32px; font-size: 12px;">선택 일괄 배송 출발</button>
            <button type="button" class="mc-btn-secondary btn-box-bulk-status" data-status="DELIVERED" style="height: 32px; font-size: 12px;">선택 일괄 배송 완료</button>
            <button type="button" class="mc-btn-secondary" id="btn-box-bulk-clear" style="height: 32px; font-size: 12px;">선택 해제</button>
          </div>
        </div>
      ` : ''}

      ${manifest.length === 0 ? `
        <div class="mc-surface" style="padding: 48px 16px; text-align: center; color: #64748b;">
          포장 또는 출고 대기 중인 주문이 없습니다.
        </div>
      ` : manifest.map(m => {
        const sm = getMartOrderStatusMeta(m.status);
        const assignedStaffId = assignMap[m.order_id] || '';
        const checked = selectedBoxOrderIds.has(m.order_id);
        return `
        <div class="mc-surface" style="padding: 18px; ${checked ? 'border-color: #007749; background: #f8fffb;' : ''}">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;">
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <input type="checkbox" class="chk-box-order" data-order-id="${escapeHtml(m.order_id)}" ${checked ? 'checked' : ''} style="width: 17px; height: 17px; cursor: pointer;" />
              <span class="mc-prod-code" style="color: #334155;" title="${escapeHtml(m.order_id)}">${escapeHtml(formatShortOrderNo(m.order_id))}</span>
              <strong style="font-size: 14.5px; color: #0f172a;">${escapeHtml(m.buyer_name)}</strong>
              <span class="mc-pill mc-pill-blue">총 ${m.box_count}박스 분리</span>
              <span class="mc-pill ${sm.pill}">${escapeHtml(sm.label)}</span>
            </div>
            <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
              <select class="erp-input sel-box-staff" data-order-id="${escapeHtml(m.order_id)}" style="width: 155px; height: 32px; font-size: 12px;" title="배송 담당 사원/팀 배정">
                <option value="">배송 담당자 미배정</option>
                ${staffList.map(s => `<option value="${escapeHtml(s.staff_id)}" ${assignedStaffId === s.staff_id ? 'selected' : ''}>${escapeHtml(s.name)}${s.role ? ` (${escapeHtml(s.role)})` : ''}</option>`).join('')}
              </select>
              <button type="button" class="mc-row-edit-btn btn-box-detail" data-order-id="${escapeHtml(m.order_id)}">상세보기</button>
              ${m.status !== 'PACKED' && m.status !== 'DISPATCHED' ? `<button type="button" class="mc-btn-secondary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="PACKED" style="height: 32px; font-size: 12px;">포장 완료</button>` : ''}
              ${m.status !== 'DISPATCHED' ? `<button type="button" class="mc-btn-primary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="DISPATCHED" style="height: 32px; font-size: 12px;">배송 출발</button>` : ''}
              <button type="button" class="mc-btn-secondary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="DELIVERED" style="height: 32px; font-size: 12px;">배송 완료</button>
            </div>
          </div>

          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px;">
            ${(m.boxes || []).map(b => `
              <div style="border: 1px solid; border-radius: 10px; padding: 14px; ${TEMP_STYLE[b.storage_temp] || TEMP_STYLE.AMBIENT}">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                  <strong style="font-size: 13.5px;">${escapeHtml(b.box_label)}</strong>
                  <span class="mc-prod-code">${escapeHtml(b.box_id)}</span>
                </div>
                <ul style="margin: 0; padding-left: 16px; font-size: 12.5px; line-height: 1.65;">
                  ${(b.items || []).map(it => `<li>${escapeHtml(it.name)} — <b>${it.qty} ${escapeHtml(it.uom)}</b></li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      }).join('')}

      ${detailManifest ? `
        <div class="mc-drawer-backdrop" id="mc-box-backdrop">
          <div class="mc-drawer" style="width: 540px;">
            <div class="mc-drawer-header">
              <div>
                <h2>포장 · 배송 상세</h2>
                <div class="mc-prod-code" style="margin-top: 2px;">${escapeHtml(detailManifest.order_id)}</div>
              </div>
              <button type="button" class="mc-drawer-close" id="btn-close-box-drawer">×</button>
            </div>
            <div class="mc-drawer-body">
              <div class="mc-drawer-section">
                <div class="mc-drawer-section-title">
                  <span>수요처 · 출고 정보</span>
                  <span class="mc-pill ${detailStatusMeta.pill}">${escapeHtml(detailStatusMeta.label)}</span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12.5px;">
                  <div><span style="color: #64748b;">수요처:</span> <strong>${escapeHtml(detailManifest.buyer_name)}</strong></div>
                  <div><span style="color: #64748b;">분리 박스:</span> <strong>총 ${detailManifest.box_count}박스</strong></div>
                  <div><span style="color: #64748b;">배송일:</span> ${escapeHtml(detailOrder?.delivery_date || '-')}</div>
                  <div><span style="color: #64748b;">결제금액:</span> <strong style="color: #007749;">${Number(detailOrder?.total_amount || 0).toLocaleString()}원</strong></div>
                  <div style="grid-column: 1 / -1;"><span style="color: #64748b;">요청사항:</span> ${escapeHtml(detailOrder?.memo || '없음')}</div>
                </div>
              </div>
              <div class="mc-drawer-section">
                <div class="mc-drawer-section-title">온도대별 박스 내역</div>
                <div style="display: flex; flex-direction: column; gap: 10px;">
                  ${(detailManifest.boxes || []).map(b => `
                    <div style="border: 1px solid; border-radius: 8px; padding: 12px; ${TEMP_STYLE[b.storage_temp] || TEMP_STYLE.AMBIENT}">
                      <div style="display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 13px;">
                        <strong>${escapeHtml(b.box_label)}</strong>
                        <span class="mc-prod-code">${escapeHtml(b.box_id)}</span>
                      </div>
                      <ul style="margin: 0; padding-left: 16px; font-size: 12.5px; line-height: 1.6;">
                        ${(b.items || []).map(it => `<li>${escapeHtml(it.name)} — <b>${it.qty} ${escapeHtml(it.uom)}</b></li>`).join('')}
                      </ul>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
            <div class="mc-drawer-footer" style="justify-content: space-between;">
              ${detailOrder ? `<button type="button" class="mc-btn-secondary" id="btn-print-box-detail">전표 · 명세표 출력</button>` : '<span></span>'}
              <button type="button" class="mc-btn-secondary" id="btn-cancel-box-drawer">닫기</button>
            </div>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  container.querySelector('#btn-box-today')?.addEventListener('click', () => {
    selectedDate = getTodayKst();
    renderMartBoxingView(container);
  });
  container.querySelector('#box-date-filter')?.addEventListener('change', (e) => {
    selectedDate = e.target.value;
    renderMartBoxingView(container);
  });
  container.querySelector('#btn-box-clear-date')?.addEventListener('click', () => {
    selectedDate = '';
    renderMartBoxingView(container);
  });
  container.querySelector('#btn-print-delivery-sheet')?.addEventListener('click', () => {
    if (manifest.length === 0) {
      showToast('인쇄할 출고·배송 대상이 없습니다.', 'warn');
      return;
    }
    openDeliveryRoutePrintWindow({ mart, manifest, orders, staffList, assignMap, targetDate: selectedDate });
  });
  container.querySelectorAll('.chk-box-order').forEach(chk => {
    chk.addEventListener('change', () => {
      const oid = chk.dataset.orderId;
      if (chk.checked) selectedBoxOrderIds.add(oid);
      else selectedBoxOrderIds.delete(oid);
      renderMartBoxingView(container);
    });
  });
  container.querySelectorAll('.sel-box-staff').forEach(sel => {
    sel.addEventListener('change', () => {
      const next = loadAssignMap();
      if (sel.value) next[sel.dataset.orderId] = sel.value;
      else delete next[sel.dataset.orderId];
      saveAssignMap(next);
      showToast('배송 담당자가 배정되었습니다.', 'success');
    });
  });
  container.querySelector('#btn-box-bulk-clear')?.addEventListener('click', () => {
    selectedBoxOrderIds.clear();
    renderMartBoxingView(container);
  });
  container.querySelectorAll('.btn-box-bulk-status').forEach(btn => {
    btn.addEventListener('click', async () => {
      const nextStatus = btn.dataset.status;
      const ids = Array.from(selectedBoxOrderIds);
      if (ids.length === 0) return;
      await Promise.all(ids.map(id => martApi.updateOrderStatus(id, nextStatus)));
      selectedBoxOrderIds.clear();
      showToast(`${ids.length}건이 일괄 처리되었습니다.`, 'success');
      await renderMartBoxingView(container);
    });
  });
  container.querySelectorAll('.btn-box-status').forEach(btn => {
    btn.addEventListener('click', async () => {
      await martApi.updateOrderStatus(btn.dataset.orderId, btn.dataset.status);
      if (detailOrderId === btn.dataset.orderId && btn.dataset.status === 'DELIVERED') detailOrderId = '';
      await renderMartBoxingView(container);
    });
  });
  container.querySelectorAll('.btn-box-detail').forEach(btn => {
    btn.addEventListener('click', () => {
      detailOrderId = btn.dataset.orderId || '';
      renderMartBoxingView(container);
    });
  });
  const closeBoxDrawer = () => {
    detailOrderId = '';
    renderMartBoxingView(container);
  };
  container.querySelector('#btn-close-box-drawer')?.addEventListener('click', closeBoxDrawer);
  container.querySelector('#btn-cancel-box-drawer')?.addEventListener('click', closeBoxDrawer);
  container.querySelector('#mc-box-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'mc-box-backdrop') closeBoxDrawer();
  });
  container.querySelector('#btn-print-box-detail')?.addEventListener('click', () => {
    if (detailOrder) openMartPrintModal(detailOrder, mart);
  });
}
