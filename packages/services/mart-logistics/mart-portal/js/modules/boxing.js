/**
 * AITIP Mart Portal - 4. 온도대별 박싱(합포장 분리) & 순회 배송 출고 모듈 (ESM)
 * 모던 커머스 어드민 UI: .mc-page-header + .mc-surface 온도대별 박스 카드
 */

import { martApi } from '../api.js';
import { formatShortOrderNo } from '../utils/order-format.js';
import { openMartPrintModal } from './mart-receipt.js';
import { escapeHtml, showToast } from '../utils/html.js';
import { fileToWebpDataUrl } from '../utils/media-webp.js';
import { getMartOrderStatusMeta } from '/core/shared/mart-order-status.js';
import { getTodayKst } from '/core/shared/date-range.js';

let selectedDate = '';
let detailOrderId = '';
const selectedBoxOrderIds = new Set();

function openDeliveryRoutePrintWindow({ mart, manifest, orders, staffList, targetDate }) {
  const win = window.open('', '_blank', 'width=940,height=900');
  if (!win) {
    showToast('팝업이 차단되었습니다. 브라우저 팝업 허용 후 다시 시도해 주세요.', 'warn');
    return;
  }
  const staffMap = new Map(staffList.map(s => [s.staff_id, `${s.name}${s.role ? ` (${s.role})` : ''}`]));
  const ordMap = new Map(orders.map(o => [o.order_id, o]));
  const grouped = new Map();
  for (const m of manifest) {
    const sid = m.assigned_staff_id || '';
    const teamLabel = sid
      ? (staffMap.get(sid) || m.assigned_staff_name || sid)
      : (m.assigned_staff_name || '담당자 미배정');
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
  const staffLabelMap = new Map(staffList.map(s => [s.staff_id, `${s.name}${s.role ? ` (${s.role})` : ''}`]));
  const detailOrder = detailOrderId ? orders.find(o => o.order_id === detailOrderId) : null;
  const detailManifest = detailOrderId
    ? (manifest.find(m => m.order_id === detailOrderId) || (detailOrder ? {
        order_id: detailOrder.order_id,
        buyer_name: detailOrder.buyer_name,
        status: detailOrder.status,
        assigned_staff_id: detailOrder.assigned_staff_id || '',
        assigned_staff_name: detailOrder.assigned_staff_name || '',
        pod_media_id: detailOrder.pod_media_id || '',
        pod_image_url: detailOrder.pod_image_url || '',
        delivered_at: detailOrder.delivered_at || null,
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
  const detailPodUrl = detailManifest?.pod_image_url || detailOrder?.pod_image_url || '';
  const detailAssignedName = detailManifest?.assigned_staff_name
    || staffLabelMap.get(detailManifest?.assigned_staff_id || detailOrder?.assigned_staff_id || '')
    || detailOrder?.assigned_staff_name
    || '미배정';
  const detailDeliveredAt = detailManifest?.delivered_at || detailOrder?.delivered_at || null;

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

      ${manifest.length > 0 ? `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 14px; background: ${selectedBoxOrderIds.size > 0 ? '#f0fdf4' : '#f8fafc'}; border: 1px solid ${selectedBoxOrderIds.size > 0 ? '#86efac' : '#e2e8f0'}; border-radius: 10px;">
          <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; color: #0f172a; cursor: pointer;">
            <input type="checkbox" id="chk-box-select-all" ${manifest.length > 0 && manifest.every(m => selectedBoxOrderIds.has(m.order_id)) ? 'checked' : ''} style="width: 17px; height: 17px; cursor: pointer;" />
            <span>전체 선택 (${selectedBoxOrderIds.size}/${manifest.length}건)</span>
          </label>
          ${selectedBoxOrderIds.size > 0 ? `
            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
              <select id="sel-box-bulk-staff" class="erp-input" style="width: 170px; height: 32px; font-size: 12px;">
                <option value="">일괄 배정할 사원 선택</option>
                ${staffList.map(s => `<option value="${escapeHtml(s.staff_id)}" data-name="${escapeHtml(s.name)}">${escapeHtml(s.name)}${s.role ? ` (${escapeHtml(s.role)})` : ''}</option>`).join('')}
              </select>
              <button type="button" class="mc-btn-secondary" id="btn-box-bulk-assign" style="height: 32px; font-size: 12px;">일괄 담당자 배정</button>
              <button type="button" class="mc-btn-primary btn-box-bulk-status" data-status="DISPATCHED" style="height: 32px; font-size: 12px;">선택 일괄 배송 출발</button>
              <button type="button" class="mc-btn-secondary" id="btn-box-bulk-clear" style="height: 32px; font-size: 12px;">선택 해제</button>
            </div>
          ` : `<span style="font-size: 12px; color: #64748b;">여러 주문을 선택해 배송 담당자를 한꺼번에 배정하고 일괄 출발 처리할 수 있습니다.</span>`}
        </div>
      ` : ''}

      ${manifest.length === 0 ? `
        <div class="mc-surface" style="padding: 48px 16px; text-align: center; color: #64748b;">
          포장 또는 출고 대기 중인 주문이 없습니다.
        </div>
      ` : manifest.map(m => {
        const sm = getMartOrderStatusMeta(m.status);
        const assignedStaffId = m.assigned_staff_id || '';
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
                ${staffList.map(s => `<option value="${escapeHtml(s.staff_id)}" data-name="${escapeHtml(s.name)}" ${assignedStaffId === s.staff_id ? 'selected' : ''}>${escapeHtml(s.name)}${s.role ? ` (${escapeHtml(s.role)})` : ''}</option>`).join('')}
              </select>
              <button type="button" class="mc-row-edit-btn btn-box-detail" data-order-id="${escapeHtml(m.order_id)}">상세보기</button>
              ${m.status !== 'PACKED' && m.status !== 'DISPATCHED' && m.status !== 'DELIVERED' ? `<button type="button" class="mc-btn-primary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="PACKED" style="height: 32px; font-size: 12px;">포장 완료</button>` : ''}
              ${m.status === 'PACKED' ? `<button type="button" class="mc-btn-primary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="DISPATCHED" style="height: 32px; font-size: 12px;">배송 출발</button>` : ''}
              ${m.status === 'DISPATCHED' ? `
                <input type="file" accept="image/*" capture="environment" class="inp-pod-photo" data-order-id="${escapeHtml(m.order_id)}" style="display:none;" />
                <button type="button" class="mc-btn-primary btn-box-pod-complete" data-order-id="${escapeHtml(m.order_id)}" style="height: 32px; font-size: 12px;" title="배송 완료 사진을 비공개 저장 후 완료 처리">사진 첨부 완료</button>
                <button type="button" class="mc-btn-secondary btn-box-status" data-order-id="${escapeHtml(m.order_id)}" data-status="DELIVERED" style="height: 32px; font-size: 12px;">배송 완료</button>
              ` : ''}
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
                  <div><span style="color: #64748b;">배송 담당자:</span> <strong>${escapeHtml(detailAssignedName)}</strong></div>
                  <div><span style="color: #64748b;">완료 시각:</span> ${detailDeliveredAt ? escapeHtml(new Date(Number(detailDeliveredAt)).toLocaleString('ko-KR')) : '-'}</div>
                  <div style="grid-column: 1 / -1;"><span style="color: #64748b;">요청사항:</span> ${escapeHtml(detailOrder?.memo || '없음')}</div>
                </div>
              </div>
              <div class="mc-drawer-section">
                <div class="mc-drawer-section-title">
                  <span>배송 완료 증빙 사진 (R2 비공개 WebP)</span>
                  <input type="file" accept="image/*" capture="environment" id="inp-drawer-pod-photo" data-order-id="${escapeHtml(detailManifest.order_id)}" style="display:none;" />
                  <button type="button" class="mc-btn-secondary" id="btn-drawer-pod-upload" style="height: 28px; font-size: 11.5px; padding: 0 10px;">${detailPodUrl ? '사진 교체' : '사진 촬영 · 첨부'}</button>
                </div>
                ${detailPodUrl ? `
                  <div style="border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px; background: #f8fafc; text-align: center;">
                    <img src="${escapeHtml(detailPodUrl)}" alt="배송 완료 증빙 사진" style="max-width: 100%; max-height: 260px; object-fit: contain; border-radius: 6px;" />
                    <div style="font-size: 11px; color: #64748b; margin-top: 6px;">로그인된 해당 마트 계정만 열람 가능한 비공개 WebP 증빙입니다.</div>
                  </div>
                ` : `
                  <div style="padding: 16px; border: 1px dashed #cbd5e1; border-radius: 8px; text-align: center; font-size: 12px; color: #64748b;">
                    등록된 배송 완료 사진이 없습니다. [사진 촬영 · 첨부]를 누르면 자동 WebP 변환 후 R2 비공개 버킷에 저장되며 배송 완료 처리됩니다.
                  </div>
                `}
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
    openDeliveryRoutePrintWindow({ mart, manifest, orders, staffList, targetDate: selectedDate });
  });
  container.querySelector('#chk-box-select-all')?.addEventListener('change', (e) => {
    if (e.target.checked) manifest.forEach(m => selectedBoxOrderIds.add(m.order_id));
    else selectedBoxOrderIds.clear();
    renderMartBoxingView(container);
  });
  container.querySelector('#btn-box-bulk-assign')?.addEventListener('click', async () => {
    const sel = container.querySelector('#sel-box-bulk-staff');
    const staffId = sel?.value || '';
    if (!staffId) {
      showToast('일괄 배정할 배송 담당 사원을 선택해 주세요.', 'warn');
      return;
    }
    const staffName = sel.options[sel.selectedIndex]?.dataset?.name || '';
    const ids = Array.from(selectedBoxOrderIds);
    if (ids.length === 0) return;
    try {
      await Promise.all(ids.map(id => martApi.assignOrderStaff(id, staffId, staffName)));
      showToast(`${ids.length}건에 배송 담당자(${staffName})가 일괄 배정되었습니다.`, 'success');
      await renderMartBoxingView(container);
    } catch (err) {
      showToast(err.message || '일괄 담당자 배정에 실패했습니다.', 'error');
    }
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
    sel.addEventListener('change', async () => {
      const orderId = sel.dataset.orderId;
      const staffId = sel.value;
      const selectedOpt = sel.options[sel.selectedIndex];
      const staffName = staffId ? (selectedOpt?.dataset?.name || selectedOpt?.textContent || '') : '';
      try {
        await martApi.assignOrderStaff(orderId, staffId, staffName);
        showToast(staffId ? `배송 담당자(${staffName})가 DB에 배정되었습니다.` : '배송 담당자 배정이 해제되었습니다.', 'success');
        await renderMartBoxingView(container);
      } catch (err) {
        showToast(err.message || '배송 담당자 배정 저장에 실패했습니다.', 'error');
      }
    });
  });
  const handlePodUploadAndComplete = async (orderId, file) => {
    if (!orderId || !file) return;
    try {
      showToast('배송 완료 사진을 WebP로 변환해 비공개 저장 중입니다...', 'info');
      const webpDataUrl = await fileToWebpDataUrl(file, 960, 0.82);
      const uploaded = await martApi.uploadMedia({
        data_url: webpDataUrl,
        original_name: file.name || 'delivery-pod.webp',
        owner_type: 'DELIVERY',
        owner_id: orderId
      });
      await martApi.updateOrderStatus(orderId, 'DELIVERED', {
        pod_media_id: uploaded.media_id || '',
        pod_image_url: uploaded.image_url || ''
      });
      showToast('배송 완료 사진(WebP)이 R2 비공개 버킷에 저장되었고 배송 완료 처리되었습니다.', 'success');
      await renderMartBoxingView(container);
    } catch (err) {
      showToast(err.message || '배송 완료 사진 저장에 실패했습니다.', 'error');
    }
  };
  container.querySelectorAll('.btn-box-pod-complete').forEach(btn => {
    btn.addEventListener('click', () => {
      const oid = btn.dataset.orderId;
      const inp = container.querySelector(`.inp-pod-photo[data-order-id="${oid}"]`);
      inp?.click();
    });
  });
  container.querySelectorAll('.inp-pod-photo').forEach(inp => {
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0];
      if (!file) return;
      await handlePodUploadAndComplete(inp.dataset.orderId, file);
      inp.value = '';
    });
  });
  container.querySelector('#btn-drawer-pod-upload')?.addEventListener('click', () => {
    container.querySelector('#inp-drawer-pod-photo')?.click();
  });
  container.querySelector('#inp-drawer-pod-photo')?.addEventListener('change', async (e) => {
    const inp = e.target;
    const file = inp.files?.[0];
    if (!file) return;
    await handlePodUploadAndComplete(inp.dataset.orderId, file);
    inp.value = '';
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
