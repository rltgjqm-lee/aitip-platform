/**
 * AITIP Mart PWA - 상품 카드 · 장바구니 · 상품 상세 · 주문 추적 순수 뷰 렌더러 (ESM)
 * pwa-app.js에서 HTML 뷰 렌더링 책임을 분리 (SRP)
 */

import { inferCategoryFromProduct } from '../../js/utils/mart-categories.js';
import { buildPromoFieldBadges } from '/core/shared/mart-promo-display.js';
import { getMartOrderStatusMeta, MART_ORDER_TIMELINE } from '/core/shared/mart-order-status.js';

function esc(v = '') {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderProductCardHtml(p, cfg, promoMap = null, isHoriz = false) {
  const isPosOnly = p.payment_scope === 'POS_ONLY';
  const isSoldOut = Number(p.stock_qty ?? 50) <= Number(p.safety_stock ?? 5);
  const disabled = isPosOnly || isSoldOut || cfg.store_status === 'CLOSED';
  const linkedPromo = (promoMap && p.applied_promo_id) ? promoMap.get(p.applied_promo_id) : null;
  const fieldBadges = buildPromoFieldBadges(linkedPromo);
  const regPrice = Number(p.regular_price || 0);
  const salePrice = Number(p.sale_price || regPrice || 0);
  const hasDiscount = regPrice > 0 && salePrice < regPrice;

  return `
    <div class="prod-card" style="${isHoriz ? 'min-width: 158px; max-width: 158px; flex-shrink: 0;' : ''}">
      <div>
        <div class="prod-thumb prod-clickable" data-detail-pid="${esc(p.id)}" data-shelf-price="${Number(p._shelf_price || 0)}">
          ${p.image_url
            ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:6px;" />`
            : (p.category_type === 'FRESH' ? '신선농수산' : p.category_type === 'PREP_PROCESSED' ? '전처리규격' : '표준상품')
          }
        </div>
        <div style="margin-top:6px; display:flex; gap:3px; flex-wrap:wrap;">
          ${isPosOnly ? `<span class="badge badge-pos">매장 현장결제 전용</span>` : ''}
          ${isSoldOut ? `<span class="badge badge-pos">일시품절</span>` : ''}
          ${p.category_type === 'FRESH' ? `<span class="badge badge-fresh">오늘 신선</span>` : ''}
          ${fieldBadges.length > 0
            ? fieldBadges.slice(0, 2).map(fb => `<span class="badge ${fb.tone === 'green' ? 'badge-fresh' : fb.tone === 'red' ? 'badge-pos' : 'badge-promo'}">${esc(fb.text)}</span>`).join('')
            : (p.applied_promo_name ? `<span class="badge badge-promo">${esc(p.applied_promo_name)}</span>` : '')
          }
          ${fieldBadges.length === 0 && (p.promo_limit_per_person || p.limit_per_person)
            ? `<span class="badge badge-promo">1인 ${p.promo_limit_per_person || p.limit_per_person}한정</span>`
            : ''
          }
        </div>
        <div class="prod-title prod-clickable" data-detail-pid="${esc(p.id)}" data-shelf-price="${Number(p._shelf_price || 0)}" style="margin-top:4px;">${esc(p.name)}</div>
        <div class="prod-spec">${esc(p.spec)} · ${esc(p.uom)}</div>
      </div>
      <div>
        <div style="display:flex; align-items:baseline; gap:5px; flex-wrap:wrap;">
          <div class="prod-price">${salePrice.toLocaleString()}원</div>
          ${hasDiscount ? `<span style="font-size:11px; color:#94a3b8; text-decoration:line-through;">${regPrice.toLocaleString()}원</span>` : ''}
        </div>
        <button type="button" class="btn-add" data-pid="${esc(p.id)}" data-shelf-price="${Number(p._shelf_price || 0)}" ${disabled ? 'disabled' : ''}>
          ${isPosOnly ? '현장 전용가' : isSoldOut ? '품절' : '담기'}
        </button>
      </div>
    </div>
  `;
}

export function renderProductGrid(title, list, cfg, promoMap = null) {
  return `
    <div class="section-block">
      <div class="section-title"><span>${esc(title)}</span></div>
      <div class="prod-grid">
        ${list.map(p => renderProductCardHtml(p, cfg, promoMap, false)).join('')}
      </div>
    </div>
  `;
}

export function renderCartDrawer({ totals, deliveryMode, stockoutPolicy, paymentMethod, persona, selectedCard }) {
  return `
    <div class="cart-drawer" id="cart-drawer-bg">
      <div class="cart-sheet">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <strong style="font-size:16px;">이원 장바구니 & 주문서</strong>
          <button type="button" id="btn-close-cart" style="border:none;background:none;font-size:16px;cursor:pointer;">닫기</button>
        </div>

        <div style="margin-bottom:10px;">
          <label style="font-size:12px;font-weight:700;">수령 방식</label>
          <select id="sel-delivery-mode" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;margin-top:4px;">
            <option value="LOCAL_DELIVERY" ${deliveryMode === 'LOCAL_DELIVERY' ? 'selected' : ''}>우리동네 마트 당일배송 (온도대 분리 박싱 · 배송비 1회)</option>
            <option value="STORE_PICKUP" ${deliveryMode === 'STORE_PICKUP' ? 'selected' : ''}>매장 픽업 (방문 수령 · 배송비 0원)</option>
          </select>
        </div>

        <div style="margin-bottom:10px;">
          <label style="font-size:12px;font-weight:700;">세일상품 품절 시 처리 옵션</label>
          <select id="sel-stockout-policy" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;margin-top:4px;">
            <option value="PARTIAL_REFUND" ${stockoutPolicy === 'PARTIAL_REFUND' ? 'selected' : ''}>품절 상품만 제외 후 부분환불 (권장)</option>
            <option value="ALLOW_SUBSTITUTE" ${stockoutPolicy === 'ALLOW_SUBSTITUTE' ? 'selected' : ''}>동일 가격대 유사 상품 대체</option>
            <option value="CONTACT_FIRST" ${stockoutPolicy === 'CONTACT_FIRST' ? 'selected' : ''}>0504 안심번호/알림톡 연락 후 결정</option>
          </select>
        </div>

        <div style="margin-bottom:10px;">
          <label style="font-size:12px;font-weight:700;">결제 수단</label>
          <select id="sel-pay-method" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;margin-top:4px;">
            <option value="CARD" ${paymentMethod === 'CARD' ? 'selected' : ''}>온라인 카드 · 간편결제</option>
            ${persona === 'B2B_FACILITY' ? `
              <option value="FACILITY_POSTPAY" ${paymentMethod === 'FACILITY_POSTPAY' ? 'selected' : ''}>기관 월말 후불 정산 (세금계산서)</option>
              <option value="MUNICIPAL_VOUCHER" ${paymentMethod === 'MUNICIPAL_VOUCHER' ? 'selected' : ''}>지자체 보조금 · 바우처 결제</option>
            ` : ''}
          </select>
        </div>

        ${paymentMethod === 'CARD' ? `
          <div style="margin-bottom:12px;">
            <label style="font-size:12px;font-weight:700;">제휴 카드 선택 (카드별 행사 자동 적용)</label>
            <select id="sel-card-brand" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:6px;margin-top:4px;">
              <option value="ALL" ${selectedCard === 'ALL' ? 'selected' : ''}>일반 카드 (카드 전용 할인 미적용)</option>
              <option value="NH" ${selectedCard === 'NH' ? 'selected' : ''}>NH농협카드</option>
              <option value="KB" ${selectedCard === 'KB' ? 'selected' : ''}>KB국민카드</option>
              <option value="SHINHAN" ${selectedCard === 'SHINHAN' ? 'selected' : ''}>신한카드</option>
              <option value="SAMSUNG" ${selectedCard === 'SAMSUNG' ? 'selected' : ''}>삼성카드</option>
            </select>
          </div>
        ` : ''}

        <div style="border-top:1px solid #e2e8f0;padding-top:10px;margin-bottom:12px;font-size:13px;">
          ${(totals.lines || []).map(line => `
            <div style="padding:6px 0;border-bottom:1px dashed #e2e8f0;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span style="font-weight:700;">${esc(line.product.name)}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  <button type="button" class="cart-qty-btn btn-cart-dec" data-pid="${esc(line.product.id)}">-</button>
                  <span style="min-width:20px;text-align:center;font-weight:700;">${line.qty}</span>
                  <button type="button" class="cart-qty-btn btn-cart-inc" data-pid="${esc(line.product.id)}">+</button>
                  <b style="min-width:68px;text-align:right;">${line.lineTotal.toLocaleString()}원</b>
                </div>
              </div>
              ${(line.appliedBadge || line.lineDiscount > 0 || line.promoNote) ? `
                <div style="display:flex;justify-content:space-between;font-size:11.5px;margin-top:3px;">
                  <span style="color:${line.appliedBadge ? '#047857' : '#b45309'};">${esc(line.appliedBadge || line.promoNote)}</span>
                  ${line.lineDiscount > 0 ? `<span style="color:#dc2626;font-weight:700;">-${line.lineDiscount.toLocaleString()}원</span>` : ''}
                </div>
              ` : ''}
            </div>
          `).join('')}
          ${totals.totalDiscount > 0 ? `
            <div style="display:flex;justify-content:space-between;font-size:12.5px;color:#64748b;margin-top:8px;">
              <span>상품 합계</span>
              <span>${totals.subtotalBeforeDiscount.toLocaleString()}원</span>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:12.5px;color:#dc2626;font-weight:700;margin-top:4px;">
              <span>행사 · 묶음 할인</span>
              <span>-${totals.totalDiscount.toLocaleString()}원</span>
            </div>
          ` : ''}
          <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:800;margin-top:8px;color:#065f46;">
            <span>결제 예정 금액</span>
            <span>${totals.grandTotal.toLocaleString()}원</span>
          </div>
        </div>

        <button type="button" id="btn-submit-pwa-order" class="btn-add" style="padding:12px;font-size:14px;">주문 접수하기</button>
      </div>
    </div>
  `;
}

export function renderProductDetailModal(p, cfg) {
  const cat = inferCategoryFromProduct(p);
  const isPosOnly = p.payment_scope === 'POS_ONLY';
  const isSoldOut = Number(p.stock_qty ?? 50) <= Number(p.safety_stock ?? 5);
  const disabled = isPosOnly || isSoldOut || cfg.store_status === 'CLOSED';
  const tempKo = p.storage_temp === 'REFRIGERATED' ? '냉장 (0~5℃)' : p.storage_temp === 'FROZEN' ? '냉동 (-18℃ 이하)' : '상온';
  const taxKo = p.tax_type === 'EXEMPT' ? '면세 (농·축·수산)' : '과세';
  return `
    <div class="cart-drawer" id="detail-modal-bg">
      <div class="cart-sheet" style="max-height:86vh; overflow-y:auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;">상품 상세 정보</strong>
          <button type="button" id="btn-close-detail" style="border:none;background:none;font-size:16px;cursor:pointer;">닫기</button>
        </div>
        <div style="width:100%;height:200px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;display:flex;align-items:center;justify-content:center;overflow:hidden;margin-bottom:12px;">
          ${p.image_url
            ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" style="max-width:100%;max-height:100%;object-fit:contain;" />`
            : `<span style="color:#94a3b8;font-size:13px;">등록된 이미지가 없습니다</span>`
          }
        </div>
        <div style="font-size:11.5px;color:#64748b;margin-bottom:4px;">${esc(cat.path)}</div>
        <div style="font-size:17px;font-weight:800;color:#0f172a;">${esc(p.name)}</div>
        <div style="font-size:12.5px;color:#475569;margin-top:4px;">규격: ${esc(p.spec || '-')} · 단위: ${esc(p.uom || '개')} · 보관: ${tempKo} · ${taxKo}</div>
        ${p.applied_promo_name ? `
          <div style="margin-top:10px;padding:8px 10px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;font-size:12px;color:#92400e;">
            <strong>적용 행사:</strong> ${esc(p.applied_promo_name)}
            ${(p.promo_card_targets || []).length > 0 ? ` · 카드: ${esc(p.promo_card_targets.join(', '))}` : ''}
            ${(p.promo_limit_per_person || p.limit_per_person) ? ` · 1인 ${p.promo_limit_per_person || p.limit_per_person}한정` : ''}
          </div>
        ` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding-top:12px;border-top:1px solid #e2e8f0;">
          <div>
            ${Number(p.regular_price || 0) > Number(p.sale_price || p.regular_price || 0)
              ? `<div style="font-size:12px;color:#94a3b8;text-decoration:line-through;">${Number(p.regular_price).toLocaleString()}원</div>`
              : ''}
            <div style="font-size:19px;font-weight:800;color:#065f46;">${Number(p.sale_price || p.regular_price || 0).toLocaleString()}원</div>
          </div>
          <button type="button" id="btn-detail-add-cart" class="btn-add" data-pid="${esc(p.id)}" data-shelf-price="${Number(p._shelf_price || 0)}" style="width:auto;padding:10px 22px;font-size:14px;" ${disabled ? 'disabled' : ''}>
            ${isPosOnly ? '매장 현장결제 전용' : isSoldOut ? '일시품절' : '장바구니 담기'}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderOrdersView(orders = []) {
  return `
    <div class="section-block">
      <div class="section-title"><span>내 주문내역 · 실시간 배송추적</span><span style="font-size:11.5px;color:#64748b;">총 ${orders.length}건</span></div>
      ${orders.length === 0 ? `
        <div style="text-align:center;padding:36px 12px;color:#64748b;font-size:13px;">접수된 주문이 없습니다.</div>
      ` : orders.map(o => {
        const curMeta = getMartOrderStatusMeta(o.status);
        const curIdx = MART_ORDER_TIMELINE.indexOf(curMeta.code);
        const oidParts = String(o.order_id || '').split('-');
        const shortNo = oidParts.length >= 2 && /^\d{6}$/.test(oidParts[oidParts.length - 2])
          ? `${oidParts[oidParts.length - 2]}-${oidParts[oidParts.length - 1]}`
          : (o.order_id || '-');
        const cleanBuyer = String(o.buyer_name || '주문').replace(/\s*\((?:PWA 주문|PWA 발주)\)\s*/g, '').trim();
        return `
          <div class="order-track-card">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
              <code style="color:#475569;" title="${esc(o.order_id)}">${esc(shortNo)}</code>
              <span style="font-weight:800;color:#065f46;">${Number(o.total_amount || 0).toLocaleString()}원</span>
            </div>
            <div style="font-size:13px;font-weight:700;margin-top:4px;color:#0f172a;">${esc(cleanBuyer || '주문')}</div>
            ${curMeta.code === 'CANCELLED' ? `
              <div style="margin:6px 0;padding:6px 8px;border-radius:6px;background:#fef2f2;color:#b91c1c;font-size:11.5px;font-weight:700;">주문 취소</div>
            ` : `
              <div class="order-steps">
                ${MART_ORDER_TIMELINE.map((st, idx) => `
                  <div class="order-step ${idx < curIdx ? 'done' : idx === curIdx ? 'current' : ''}">${esc(getMartOrderStatusMeta(st).label)}</div>
                `).join('')}
              </div>
            `}
            <div style="font-size:12px;color:#475569;margin-bottom:8px;">
              ${(o.items || []).map(it => `${esc(it.name)} × ${it.actual_qty ?? it.qty}`).join(', ')}
            </div>
            <button type="button" class="sub-chip btn-reorder-items" data-oid="${esc(o.order_id)}" style="width:100%;padding:7px;text-align:center;">이 주문 품목 다시 담기</button>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
