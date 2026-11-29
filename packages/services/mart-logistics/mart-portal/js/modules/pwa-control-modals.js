/**
 * AITIP Mart Portal - 진열 상품 선택 · 행사 매대 조립 · 공동구매 등록 모달 뷰 모듈 (ESM)
 * pwa-control.js에서 순수 모달 HTML 렌더링 책임을 분리 (SRP)
 */

import { escapeHtml } from '../utils/html.js';
import { DAY_ITEMS, buildPromoFieldBadges } from '/core/shared/mart-promo-display.js';

export function renderShelfPickerDrawerHtml({ editingBlock, draftFeaturedIds, draftShelfOverrides, allProducts, filteredProducts, shelfSearchQuery }) {
  if (!editingBlock) return '';
  return `
    <div class="mc-drawer-backdrop" id="mc-shelf-backdrop">
      <div class="mc-drawer" style="width: 600px;">
        <div class="mc-drawer-header">
          <div>
            <h2>${escapeHtml(editingBlock.title)} — 진열 순서 · 매대 전용가 설정</h2>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">진열 순서(▲/▼)와 매대 전용가(0=기본 판매가 유지)를 상품별로 섞어 설정할 수 있습니다.</div>
          </div>
          <button type="button" class="mc-drawer-close" id="btn-close-shelf-drawer">×</button>
        </div>
        <div class="mc-drawer-body">
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">
              <span>1. 현재 진열된 상품 순서 · 매대 전용가 (${draftFeaturedIds.length}개)</span>
            </div>
            ${draftFeaturedIds.length === 0 ? `
              <div style="font-size: 12px; color: #64748b; padding: 12px; background: #f8fafc; border-radius: 8px;">선택된 상품이 없습니다. 아래에서 상품을 선택하면 순서와 매대 전용가를 지정할 수 있습니다.</div>
            ` : `
              <div style="display: flex; flex-direction: column; gap: 6px;">
                ${draftFeaturedIds.map((pid, idx) => {
                  const p = allProducts.find(x => x.id === pid);
                  if (!p) return '';
                  const ovPrice = Number(draftShelfOverrides[pid]?.shelf_price || 0);
                  return `
                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 10px; border: 1px solid #007749; background: #f0fdf4; border-radius: 8px;">
                      <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;">
                        <span class="mc-pill mc-pill-green">${idx + 1}</span>
                        <div style="min-width: 0;">
                          <div style="font-size: 12.5px; font-weight: 700; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(p.name)}</div>
                          <div style="font-size: 11px; color: #64748b;">기본 ${Number(p.sale_price ?? p.regular_price ?? 0).toLocaleString()}원${p.applied_promo_name ? ` · ${escapeHtml(p.applied_promo_name)}` : ''}</div>
                        </div>
                      </div>
                      <div style="display: flex; align-items: center; gap: 4px; flex-shrink: 0;">
                        <input type="number" min="0" step="10" class="erp-input inp-shelf-price" data-pid="${escapeHtml(pid)}" value="${ovPrice}" placeholder="매대가(0=기본)" style="width: 92px; height: 28px; font-size: 11.5px; text-align: right;" title="0이면 기본 판매가/행사룰 유지" />
                        <button type="button" class="mc-btn-secondary btn-shelf-move" data-idx="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''} style="height: 28px; padding: 0 7px; font-size: 11px;">▲</button>
                        <button type="button" class="mc-btn-secondary btn-shelf-move" data-idx="${idx}" data-dir="1" ${idx === draftFeaturedIds.length - 1 ? 'disabled' : ''} style="height: 28px; padding: 0 7px; font-size: 11px;">▼</button>
                        <button type="button" class="mc-btn-secondary btn-shelf-remove" data-pid="${escapeHtml(pid)}" style="height: 28px; padding: 0 7px; font-size: 11px; color: #b91c1c;">삭제</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `}
          </div>

          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title"><span>2. 상품 검색 및 진열 추가</span></div>
            <input id="shelf-prod-q" type="text" class="mc-search" value="${escapeHtml(shelfSearchQuery)}" placeholder="상품명 · 바코드 · 규격 검색" style="width: 100%; margin-bottom: 12px;" />
            <div style="max-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px;">
              ${filteredProducts.map(p => {
                const checked = draftFeaturedIds.includes(p.id);
                return `
                  <label style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid ${checked ? '#007749' : '#e5e7eb'}; background: ${checked ? '#f0fdf4' : '#ffffff'}; border-radius: 8px; cursor: pointer;">
                    <div style="display: flex; align-items: center; gap: 10px;">
                      <input type="checkbox" class="chk-shelf-prod" value="${escapeHtml(p.id)}" ${checked ? 'checked' : ''} />
                      <div>
                        <div style="font-size: 13px; font-weight: 700; color: #0f172a;">${escapeHtml(p.name)}</div>
                        <div style="font-size: 11.5px; color: #64748b;">${escapeHtml(p.spec || '-')} · ${escapeHtml(p.barcode)}</div>
                      </div>
                    </div>
                    <strong style="font-size: 13px; white-space: nowrap;">${Number(p.sale_price ?? p.regular_price ?? 0).toLocaleString()}원</strong>
                  </label>
                `;
              }).join('')}
            </div>
          </div>
        </div>
        <div class="mc-drawer-footer">
          <button type="button" class="mc-btn-secondary" id="btn-cancel-shelf-drawer">취소</button>
          <button type="button" class="mc-btn-primary" id="btn-save-shelf-drawer">진열 순서 · 매대가 저장</button>
        </div>
      </div>
    </div>
  `;
}

export function renderPromoBuilderDrawerHtml({ editingCustomBlock, promotions, promoMap }) {
  const cb = editingCustomBlock || {};
  const selPromo = cb.linked_promo_id ? promoMap.get(cb.linked_promo_id) : null;
  const previewBadges = buildPromoFieldBadges(selPromo);
  const selDays = Array.isArray(cb.days_of_week) ? cb.days_of_week : [];
  return `
    <div class="mc-drawer-backdrop" id="mc-promo-builder-backdrop">
      <form class="mc-drawer" id="form-promo-builder" style="width: 560px;">
        <div class="mc-drawer-header">
          <div>
            <h2>${editingCustomBlock ? '행사 매대 스케줄 · 조립 수정' : '새 행사 매대 조립 추가'}</h2>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">기간 · 요일 조건에 맞춰 1+1 · 골라담기 · 한정특가 매대를 자동 노출합니다.</div>
          </div>
          <button type="button" class="mc-drawer-close" id="btn-close-promo-builder">×</button>
        </div>
        <div class="mc-drawer-body">
          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">1. 연결 행사 룰 · 매대 제목</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">연결할 행사 룰 (선택 시 기간·요일·상품·현장배지 자동 연동)</label>
                <select id="pb-promo-id" class="erp-input">
                  <option value="">행사 연결 안함 (수동 상품 지정 매대)</option>
                  ${promotions.map(pr => `<option value="${escapeHtml(pr.id)}" ${cb.linked_promo_id === pr.id ? 'selected' : ''}>${escapeHtml(pr.name)} (${escapeHtml(pr.start_date || '-')} ~ ${escapeHtml(pr.end_date || '-')})</option>`).join('')}
                </select>
                <div id="pb-promo-badges" style="display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px;">
                  ${previewBadges.map(fb => `<span class="mc-pill mc-pill-${fb.tone === 'red' ? 'red' : fb.tone === 'amber' ? 'amber' : fb.tone === 'green' ? 'green' : 'gray'}" style="font-size: 11px;">${escapeHtml(fb.text)}</span>`).join('')}
                </div>
              </div>
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">매대 제목 *</label>
                <input id="pb-title" type="text" required class="erp-input" value="${escapeHtml(cb.title || '')}" placeholder="예: 주말 1+1 · 골라담기 특가 매대" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">한 줄 안내 문구 (선택)</label>
                <input id="pb-subtitle" type="text" class="erp-input" value="${escapeHtml(cb.subtitle || '')}" placeholder="예: 금·토·일 선착순 한정 수량 · 1인 2개 한정" />
              </div>
            </div>
          </div>

          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">2. 자동 노출 스케줄 (기간 · 요일)</div>
            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px;">
              <button type="button" class="mc-btn-secondary btn-pb-sched-preset" data-preset="TODAY" style="height: 27px; padding: 0 9px; font-size: 11.5px;">오늘 하루</button>
              <button type="button" class="mc-btn-secondary btn-pb-sched-preset" data-preset="WEEKEND" style="height: 27px; padding: 0 9px; font-size: 11.5px;">이번 주말 (금·토·일)</button>
              <button type="button" class="mc-btn-secondary btn-pb-sched-preset" data-preset="WEEK7" style="height: 27px; padding: 0 9px; font-size: 11.5px;">7일 전단</button>
              <button type="button" class="mc-btn-secondary btn-pb-sched-preset" data-preset="ALWAYS" style="height: 27px; padding: 0 9px; font-size: 11.5px;">상시 노출</button>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label class="erp-field-label">노출 시작일 (미입력=상시)</label>
                <input id="pb-start-date" type="date" class="erp-input" value="${escapeHtml(cb.start_date || '')}" />
              </div>
              <div>
                <label class="erp-field-label">노출 종료일 (미입력=상시)</label>
                <input id="pb-end-date" type="date" class="erp-input" value="${escapeHtml(cb.end_date || '')}" />
              </div>
              <div style="grid-column: 1 / -1;">
                <label class="erp-field-label">노출 요일 (미선택 시 매일 노출)</label>
                <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                  ${DAY_ITEMS.map(d => `
                    <label style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer; padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 6px; background: #f8fafc;">
                      <input type="checkbox" class="pb-day-chk" value="${d.code}" ${selDays.includes(d.code) ? 'checked' : ''} /> ${d.label}
                    </label>
                  `).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="mc-drawer-section">
            <div class="mc-drawer-section-title">3. 진열 레이아웃 · 노출 탭</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label class="erp-field-label">진열 레이아웃</label>
                <select id="pb-layout" class="erp-input">
                  <option value="GRID" ${(cb.layout || 'GRID') === 'GRID' ? 'selected' : ''}>카드 그리드 (2열 정돈)</option>
                  <option value="HORIZONTAL" ${cb.layout === 'HORIZONTAL' ? 'selected' : ''}>가로 슬라이드 (1+1·골라담기)</option>
                  <option value="HERO" ${cb.layout === 'HERO' ? 'selected' : ''}>대형 배너형 (메인 기획전)</option>
                  <option value="COUNTDOWN" ${cb.layout === 'COUNTDOWN' ? 'selected' : ''}>마감·한정수량 특가</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">노출 탭 위치</label>
                <select id="pb-target-tab" class="erp-input">
                  <option value="SHOP" ${(cb.target_tab || 'SHOP') === 'SHOP' ? 'selected' : ''}>장보기 홈</option>
                  <option value="FLYER" ${cb.target_tab === 'FLYER' ? 'selected' : ''}>전단 탭</option>
                  <option value="BOTH" ${cb.target_tab === 'BOTH' ? 'selected' : ''}>홈 + 전단 모두</option>
                </select>
              </div>
            </div>
          </div>
        </div>
        <div class="mc-drawer-footer">
          <button type="button" class="mc-btn-secondary" id="btn-cancel-promo-builder">취소</button>
          <button type="button" class="mc-btn-secondary" id="btn-pb-save-and-pick" style="border-color: #007749; color: #007749;">저장 후 바로 상품 선택</button>
          <button type="submit" class="mc-btn-primary">${editingCustomBlock ? '매대 설정 저장' : '행사 매대 추가'}</button>
        </div>
      </form>
    </div>
  `;
}

export function renderGroupBuyDrawerHtml() {
  return `
    <div class="mc-drawer-backdrop" id="mc-gb-backdrop">
      <form class="mc-drawer" id="form-gb-add" style="width: 480px;">
        <div class="mc-drawer-header">
          <div>
            <h2>공동구매 캠페인 등록 (슈퍼관리자 승인 요청)</h2>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">등록 후 플랫폼 슈퍼관리자(/admin/)가 승인하면 고객용 PWA에 노출됩니다.</div>
          </div>
          <button type="button" class="mc-drawer-close" id="btn-close-gb-drawer">×</button>
        </div>
        <div class="mc-drawer-body">
          <div class="mc-drawer-section" style="display: flex; flex-direction: column; gap: 10px;">
            <div>
              <label class="erp-field-label">캠페인명 *</label>
              <input id="gb-title" type="text" required class="erp-input" placeholder="예: [우리동네 공구] 해남 절임배추 20kg" />
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label class="erp-field-label">공구 유형</label>
                <select id="gb-type" class="erp-input">
                  <option value="B2C_RESIDENT">주민 공동구매</option>
                  <option value="B2B_INSTITUTIONAL">기관 · 경로당 공구</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">마감일</label>
                <input id="gb-deadline" type="date" class="erp-input" value="2026-11-30" />
              </div>
              <div>
                <label class="erp-field-label">공구 특가 (원) *</label>
                <input id="gb-unit-price" type="number" required min="100" class="erp-input" placeholder="29800" />
              </div>
              <div>
                <label class="erp-field-label">정상가 (원)</label>
                <input id="gb-reg-price" type="number" min="0" class="erp-input" placeholder="39800" />
              </div>
              <div>
                <label class="erp-field-label">목표 수량 *</label>
                <input id="gb-target-qty" type="number" required min="1" class="erp-input" value="50" />
              </div>
            </div>
          </div>
        </div>
        <div class="mc-drawer-footer">
          <button type="button" class="mc-btn-secondary" id="btn-cancel-gb-drawer">취소</button>
          <button type="submit" class="mc-btn-primary">승인 요청 등록</button>
        </div>
      </form>
    </div>
  `;
}
