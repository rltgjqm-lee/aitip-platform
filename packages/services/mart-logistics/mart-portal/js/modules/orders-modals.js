/**
 * AITIP Mart Portal - 주문 상세 · 오프라인 주문 입력 · 발주서 일괄 등록 모달 뷰 모듈 (ESM)
 * orders.js에서 순수 모달 HTML 렌더링 책임을 분리 (SRP)
 */

import { esc } from '../utils/html.js';
import { getMartOrderStatusMeta, MART_ORDER_TIMELINE } from '/core/shared/mart-order-status.js';

export function renderOrderDetailDrawerHtml({ selectedOrder, BUYER_LABEL, SOURCE_LABEL }) {
  if (!selectedOrder) return '';
  const selMeta = getMartOrderStatusMeta(selectedOrder.status);
  return `
    <div class="mc-drawer-backdrop" id="mc-ord-backdrop">
      <div class="mc-drawer" style="width: 560px;">
        <div class="mc-drawer-header">
          <div>
            <h2>주문 상세 · 결품/수량 정정</h2>
            <div class="mc-prod-code" style="margin-top: 2px;">${esc(selectedOrder.order_id)}</div>
          </div>
          <button type="button" class="mc-drawer-close" id="btn-close-ord-drawer">×</button>
        </div>
        <div class="mc-drawer-body">
          <!-- 섹션 1: 수요처 & 요약 -->
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">
              <span>수요처 · 배송 정보</span>
              <span class="mc-pill ${selMeta.pill}">${esc(selMeta.label)}</span>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; font-size: 12.5px;">
              <div><span style="color: #64748b;">수요처:</span> <strong>${esc(selectedOrder.buyer_name)}</strong></div>
              <div><span style="color: #64748b;">구분:</span> ${esc(BUYER_LABEL[selectedOrder.customer_type] || selectedOrder.customer_type)}</div>
              <div><span style="color: #64748b;">경로:</span> ${esc(SOURCE_LABEL[selectedOrder.offline_source] || selectedOrder.offline_source || selectedOrder.order_channel)}</div>
              <div><span style="color: #64748b;">배송일:</span> ${esc(selectedOrder.delivery_date || '-')}</div>
              <div style="grid-column: 1 / -1;"><span style="color: #64748b;">요청사항:</span> ${esc(selectedOrder.memo || '없음')}</div>
            </div>
          </div>

          <!-- 섹션 2: 품목별 결품(0개)/수량 가감 정정 -->
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">
              <span>주문 품목 · 확정 수량 정정</span>
              <strong style="color: #007749; font-size: 14px;">합계 ${Number(selectedOrder.total_amount || 0).toLocaleString()}원</strong>
            </div>
            <div style="display: flex; flex-direction: column; gap: 10px;">
              ${(selectedOrder.items || []).map(it => {
                const pid = it.product_id || it.id || it.name || '';
                const effQty = it.actual_qty !== undefined ? Number(it.actual_qty) : Number(it.qty || 0);
                return `
                  <div style="padding: 10px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                      <strong>${esc(it.name)}</strong>
                      <span style="font-weight: 700;">${Number(it.unit_price || 0).toLocaleString()}원 × ${effQty}${esc(it.uom || '개')} = ${(Number(it.unit_price || 0) * effQty).toLocaleString()}원</span>
                    </div>
                    ${pid ? `
                      <div style="display: flex; gap: 6px; align-items: center; margin-top: 8px; flex-wrap: wrap;">
                        <input type="number" min="0" value="${effQty}" class="erp-input adj-qty-input" data-pid="${esc(pid)}" style="width: 72px; height: 30px; font-size: 12px;" />
                        <input type="text" value="${esc(it.adjust_reason || '')}" placeholder="정정 사유 (예: 재고 부족으로 수량 변경)" class="erp-input adj-reason-input" data-pid="${esc(pid)}" style="flex: 1; min-width: 140px; height: 30px; font-size: 12px;" />
                        <button type="button" class="mc-btn-secondary btn-adj-apply" data-oid="${esc(selectedOrder.order_id)}" data-pid="${esc(pid)}" style="height: 30px; padding: 0 10px; font-size: 12px;">정정</button>
                        <button type="button" class="mc-btn-secondary btn-adj-oos" data-oid="${esc(selectedOrder.order_id)}" data-pid="${esc(pid)}" style="height: 30px; padding: 0 10px; font-size: 12px; color: #b91c1c; border-color: #fecaca;">결품(0)</button>
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- 섹션 3: Medusa 스타일 처리 타임라인 -->
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">처리 타임라인</div>
            <div style="display: flex; justify-content: space-between; gap: 6px;">
              ${MART_ORDER_TIMELINE.map(st => {
                const activeIdx = MART_ORDER_TIMELINE.indexOf(selMeta.code);
                const curIdx = MART_ORDER_TIMELINE.indexOf(st);
                const done = curIdx >= 0 && curIdx <= activeIdx;
                return `
                  <div style="flex: 1; text-align: center; padding: 8px 4px; border-radius: 8px; font-size: 11.5px; font-weight: 700; background: ${done ? '#dcfce7' : '#f1f5f9'}; color: ${done ? '#166534' : '#94a3b8'};">
                    ${esc(getMartOrderStatusMeta(st).label)}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
        <div class="mc-drawer-footer" style="justify-content: space-between;">
          <div style="display: flex; gap: 6px;">
            <button type="button" class="mc-btn-secondary btn-print-order" data-id="${esc(selectedOrder.order_id)}">전표 · 명세표 출력</button>
            ${selMeta.code !== 'DELIVERED' && selMeta.code !== 'CANCELLED' ? `
              <button type="button" class="mc-btn-secondary" id="btn-cancel-mart-order" data-id="${esc(selectedOrder.order_id)}" style="color: #b91c1c; border-color: #fecaca;">주문 취소</button>
            ` : ''}
          </div>
          <div style="display: flex; gap: 8px;">
            <button type="button" class="mc-btn-secondary" id="btn-cancel-ord-drawer">닫기</button>
            ${selMeta.next ? `
              <button type="button" class="mc-btn-primary btn-mart-order-next" data-id="${esc(selectedOrder.order_id)}" data-next="${esc(selMeta.next)}">
                ${esc(selMeta.nextLabel)}
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderOfflineOrderDrawerHtml({ products, draftItems, draftTotal }) {
  return `
    <div class="mc-drawer-backdrop" id="mc-ord-backdrop">
      <div class="mc-drawer mc-drawer--wide">
        <div class="mc-drawer-header">
          <h2>오프라인 다품목 주문 입력</h2>
          <button type="button" class="mc-drawer-close" id="btn-close-ord-drawer">×</button>
        </div>
        <div class="mc-drawer-body mc-drawer-grid-2">
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">수요처 · 결제 · 배송</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label class="erp-field-label">수주 경로</label>
                <select id="mo-source" class="erp-input">
                  <option value="PHONE">전화 주문</option>
                  <option value="KAKAO_FAX">카톡 · 팩스</option>
                  <option value="WALK_IN">매장 방문 수기</option>
                  <option value="FACILITY_REGULAR">기관 정기발주</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">수요처 구분</label>
                <select id="mo-buyer-type" class="erp-input">
                  <option value="SENIOR_CENTER">경로당</option>
                  <option value="INSTITUTION_B2B">복지·공공기관(B2B)</option>
                  <option value="ELDERLY_CARE">독거노인(돌봄)</option>
                  <option value="INDIVIDUAL">일반 소비자</option>
                </select>
              </div>
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">수요처명 / 성명 *</label>
                <input id="mo-buyer-name" class="erp-input" type="text" placeholder="예: 서초3동 경로당" />
              </div>
              <div>
                <label class="erp-field-label">결제 수단</label>
                <select id="mo-pay-method" class="erp-input">
                  <option value="FACILITY_POSTPAY">기관 월말 후불</option>
                  <option value="MUNICIPAL_VOUCHER">지자체 보조금 · 바우처</option>
                  <option value="CASH_POS">현장 현금 · 카드 결제</option>
                  <option value="BANK_TRANSFER">무통장 입금</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">배송일</label>
                <input id="mo-date" class="erp-input" type="date" value="${new Date().toISOString().slice(0, 10)}" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">비고 / 요청사항</label>
                <input id="mo-memo" class="erp-input" type="text" placeholder="예: 오후 2시 전 도착 요청" />
              </div>
            </div>
          </div>

          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">품목 담기</div>
            <div style="display: grid; grid-template-columns: 1fr 72px 96px auto; gap: 8px; align-items: end;">
              <div>
                <label class="erp-field-label">품목 선택</label>
                <select id="mo-product" class="erp-input">
                  ${products.map(p => `<option value="${esc(p.id)}" data-name="${esc(p.name)}" data-uom="${esc(p.uom)}" data-price="${p.sale_price ?? p.regular_price ?? 0}" data-temp="${p.storage_temp || 'AMBIENT'}">${esc(p.name)} (${Number(p.sale_price ?? p.regular_price ?? 0).toLocaleString()}원/${esc(p.uom)})</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="erp-field-label">수량</label>
                <input id="mo-qty" class="erp-input" type="number" min="1" value="1" />
              </div>
              <div>
                <label class="erp-field-label">단가</label>
                <input id="mo-price" class="erp-input" type="number" min="0" value="${Number(products[0]?.sale_price ?? products[0]?.regular_price ?? 0)}" />
              </div>
              <button type="button" id="btn-add-draft-item" class="mc-btn-secondary" style="height: 36px;">+ 담기</button>
            </div>

            <div id="mo-draft-list" style="margin-top: 12px; display: flex; flex-direction: column; gap: 6px; max-height: 280px; overflow-y: auto;">
              ${draftItems.map((it, idx) => `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 12.5px;">
                  <span><strong>${esc(it.name)}</strong> × ${it.qty}${esc(it.uom)} (@${Number(it.unit_price).toLocaleString()}원)</span>
                  <div style="display: flex; gap: 8px; align-items: center;">
                    <b>${(it.qty * it.unit_price).toLocaleString()}원</b>
                    <button type="button" class="mc-btn-secondary btn-remove-draft" data-idx="${idx}" style="height: 24px; padding: 0 8px; font-size: 11px;">삭제</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
        <div class="mc-drawer-footer">
          <button type="button" class="mc-btn-secondary" id="btn-cancel-ord-drawer">취소</button>
          <button type="button" id="btn-submit-offline-order" class="mc-btn-primary" ${draftItems.length === 0 ? 'disabled' : ''}>
            오프라인 주문 접수 (${draftTotal.toLocaleString()}원)
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderBulkPoDrawerHtml() {
  return `
    <div class="mc-drawer-backdrop" id="mc-ord-backdrop">
      <div class="mc-drawer" style="width: 580px;">
        <div class="mc-drawer-header">
          <h2>수요처 발주서 일괄 등록</h2>
          <button type="button" class="mc-drawer-close" id="btn-close-ord-drawer">×</button>
        </div>
        <div class="mc-drawer-body">
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">발주 기본 설정</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;">
              <div>
                <label class="erp-field-label">수주 경로</label>
                <select id="bpo-source" class="erp-input">
                  <option value="FACILITY_REGULAR">기관 정기발주</option>
                  <option value="KAKAO_FAX">카톡 · 팩스</option>
                  <option value="PHONE">전화 주문</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">수요처 구분</label>
                <select id="bpo-buyer-type" class="erp-input">
                  <option value="SENIOR_CENTER">경로당</option>
                  <option value="INSTITUTION_B2B">복지·공공기관(B2B)</option>
                  <option value="ELDERLY_CARE">독거노인(돌봄)</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">결제 수단</label>
                <select id="bpo-pay" class="erp-input">
                  <option value="FACILITY_POSTPAY">기관 월말 후불</option>
                  <option value="MUNICIPAL_VOUCHER">지자체 보조금 · 바우처</option>
                </select>
              </div>
            </div>
          </div>
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">
              <span>발주서 엑셀(CSV) 서식 · 표 입력</span>
              <div style="display: flex; gap: 6px;">
                <button type="button" class="mc-btn-secondary" id="btn-dl-po-template" style="height: 28px; padding: 0 10px; font-size: 12px;">엑셀 서식 다운로드</button>
                <button type="button" class="mc-btn-secondary" id="btn-fill-bulk-po" style="height: 28px; padding: 0 10px; font-size: 12px;">발주서 샘플 채우기</button>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
              <label class="mc-btn-secondary" style="display: inline-flex; align-items: center; cursor: pointer;">
                CSV / TXT 파일 불러오기
                <input id="file-po-csv" type="file" accept=".csv,.tsv,.txt" style="display: none;" />
              </label>
              <span style="font-size: 12px; color: #64748b;">수요처·배송일별로 자동 묶음 접수됩니다.</span>
            </div>
            <textarea id="txt-bulk-po" rows="7" style="width: 100%; padding: 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-family: var(--font-mono); font-size: 12px;" placeholder="수요처명 [탭/콤마] 품목명 [탭/콤마] 수량 [탭/콤마] 단가 [탭/콤마] 배송일(YYYY-MM-DD)"></textarea>
            <div id="bpo-error" style="display: none; margin-top: 8px; font-size: 12px; color: #b91c1c; font-weight: 600;"></div>
          </div>
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">
              <span>파싱 미리보기</span>
              <span id="bpo-preview-count" class="mc-pill mc-pill-gray">0건 인식</span>
            </div>
            <div id="bpo-import-preview" style="max-height: 180px; overflow: auto; font-size: 12px; color: #64748b;">데이터를 입력하거나 파일을 선택하면 미리보기가 표시됩니다.</div>
          </div>
        </div>
        <div class="mc-drawer-footer">
          <button type="button" class="mc-btn-secondary" id="btn-cancel-ord-drawer">취소</button>
          <button type="button" class="mc-btn-primary" id="btn-run-bulk-po">발주서 일괄 접수</button>
        </div>
      </div>
    </div>
  `;
}
