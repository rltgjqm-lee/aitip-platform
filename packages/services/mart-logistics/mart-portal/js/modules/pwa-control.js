/**
 * AITIP Mart Portal - 6. PWA 6대 블록 디스플레이 제어 & 공동판매/공동구매 모듈 (ESM)
 * 모던 커머스 어드민 UI: 좌측 설정 카드 + 우측 고정 실시간 모바일/디바이스 미리보기
 */

import { martApi } from '../api.js';
import { escapeHtml, showToast } from '../utils/html.js';
import {
  LAYOUT_LABEL,
  TARGET_TAB_LABEL,
  formatScheduleSummary,
  getBlockScheduleStatus,
  buildPromoFieldBadges
} from '/core/shared/mart-promo-display.js';
import {
  renderShelfPickerDrawerHtml,
  renderPromoBuilderDrawerHtml,
  renderGroupBuyDrawerHtml
} from './pwa-control-modals.js';

let previewDevice = 'MOBILE'; // 'MOBILE' (375px) | 'TABLET' (768px) | 'PC' (1200px)
let previewTab = 'SHOP'; // 'SHOP' | 'FLYER'
let editingBlockId = '';
let promoBuilderOpen = false;
let editingCustomBlockId = '';
let gbDrawerOpen = false;
let shelfSearchQuery = '';
let draftFeaturedIds = []; // ordered array of product IDs
let draftShelfOverrides = {}; // { [pid]: { shelf_price } }
const SHELF_BLOCK_IDS = new Set(['PROMO_SHELF', 'CURATED_SHELF']);

export async function renderMartPwaControlView(container, opts = {}) {
  if (!container) return;
  const [pwaData, martsRes, gbRes, catRes] = await Promise.all([
    martApi.getPwaConfig(),
    martApi.getMarts(),
    martApi.getGroupBuys(),
    martApi.getCatalog()
  ]);

  const cfg = pwaData.config || {};
  const blocks = (cfg.blocks || []).slice().sort((a, b) => Number(a.order) - Number(b.order));
  const marts = martsRes.marts || [];
  const groupBuys = gbRes.group_buys || [];
  const allProducts = (catRes.products || []).filter(p => p.online_publish_status !== 'SUSPENDED');
  const promotions = catRes.promotions || [];
  const promoMap = new Map(promotions.map(pr => [pr.id, pr]));
  const editingBlock = editingBlockId ? blocks.find(b => b.id === editingBlockId) : null;
  const editingCustomBlock = editingCustomBlockId ? blocks.find(b => b.id === editingCustomBlockId) : null;
  const today = new Date().toISOString().slice(0, 10);
  const sq = shelfSearchQuery.trim().toLowerCase();
  const filteredProducts = allProducts.filter(p => !sq || `${p.name} ${p.barcode} ${p.spec}`.toLowerCase().includes(sq));
  const isSidePreview = previewDevice === 'MOBILE';

  container.innerHTML = `
    <div style="display: flex; flex-direction: column; gap: 16px;">
      <div class="mc-page-header">
        <div class="mc-title-wrap">
          <h1>PWA · 태블릿 · PC 진열</h1>
          <span class="mc-count-pill">${cfg.store_status || 'OPEN'}</span>
        </div>
        <div class="mc-header-actions">
          <a href="/mart/pwa/" target="_blank" class="mc-btn-secondary" style="display: inline-flex; align-items: center; text-decoration: none;">새 창으로 열기</a>
          <button type="button" class="mc-btn-primary" id="btn-save-pwa-ctrl">저장 및 즉시 반영</button>
        </div>
      </div>

      <div id="pwa-layout-grid" style="display: grid; grid-template-columns: ${isSidePreview ? 'minmax(0, 1fr) 415px' : '1fr'}; gap: 18px; align-items: start;">
        <!-- 좌측: 제어 카드 스택 -->
        <div style="display: flex; flex-direction: column; gap: 16px;">
          <div class="mc-surface" style="padding: 18px;">
            <div style="font-size: 14px; font-weight: 800; color: #0f172a; margin-bottom: 14px;">1. 영업 · 마감 · 결제망 분리 정책</div>
            <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px;">
              <div>
                <label class="erp-field-label">매장 영업 상태</label>
                <select id="pwa-store-status" class="erp-input">
                  <option value="OPEN" ${cfg.store_status === 'OPEN' ? 'selected' : ''}>OPEN (정상 접수)</option>
                  <option value="PREP_BREAK" ${cfg.store_status === 'PREP_BREAK' ? 'selected' : ''}>PREP_BREAK (예약만)</option>
                  <option value="CLOSED" ${cfg.store_status === 'CLOSED' ? 'selected' : ''}>CLOSED (영업 종료)</option>
                </select>
              </div>
              <div>
                <label class="erp-field-label">당일 배송 마감</label>
                <input type="time" id="pwa-cutoff-time" value="${escapeHtml(cfg.cutoff_time || '14:00')}" class="erp-input" />
              </div>
              <div>
                <label class="erp-field-label">POS_ONLY 노출</label>
                <select id="pwa-pos-policy" class="erp-input">
                  <option value="BADGE_ONLY" ${cfg.pos_only_policy === 'BADGE_ONLY' ? 'selected' : ''}>현장가 배지 (담기 차단)</option>
                  <option value="HIDE" ${cfg.pos_only_policy === 'HIDE' ? 'selected' : ''}>온라인 몰 숨김</option>
                </select>
              </div>
            </div>
            <div style="margin-top: 12px;">
              <label class="erp-field-label">상단 긴급/안내 공지 문구</label>
              <input type="text" id="pwa-notice-text" value="${escapeHtml(cfg.notice_text || '')}" class="erp-input" placeholder="예: 오늘 오후 2시 이전 주문 시 당일 직배송됩니다." />
            </div>
          </div>

          <div class="mc-surface">
            <div style="padding: 16px 18px; border-bottom: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
              <div>
                <span style="font-size: 14px; font-weight: 800; color: #0f172a;">2. 홈 · 전단 디스플레이 블록 조립</span>
                <span style="font-size: 12px; color: #64748b; margin-left: 8px;">순서 숫자가 작을수록 상단에 노출 · 행사 매대는 기간·요일 조건으로 자동 노출</span>
              </div>
              <button type="button" class="mc-btn-primary" id="btn-open-promo-builder" style="height: 30px; padding: 0 12px; font-size: 12px;">+ 행사 매대 조립 추가</button>
            </div>
            <div class="mc-table-wrap">
              <table class="mc-table">
                <thead>
                  <tr>
                    <th style="width: 68px;">순서</th>
                    <th style="width: 52px; text-align: center;">노출</th>
                    <th>블록 · 스케줄 · 현장 조건</th>
                    <th>노출 섹션 제목</th>
                    <th style="text-align: right;">관리 · 진열</th>
                  </tr>
                </thead>
                <tbody>
                  ${blocks.map(b => {
                    const fIds = Array.isArray(b.featured_product_ids) ? b.featured_product_ids : [];
                    const isCustom = b.block_type === 'CUSTOM_PROMO_SHELF';
                    const isShelf = SHELF_BLOCK_IDS.has(b.id) || isCustom;
                    const linkedPromo = b.linked_promo_id ? promoMap.get(b.linked_promo_id) : null;
                    const sched = isCustom ? getBlockScheduleStatus(b, linkedPromo) : null;
                    const fieldBadges = isCustom ? buildPromoFieldBadges(linkedPromo) : [];
                    const autoPromoCount = linkedPromo ? allProducts.filter(p => p.applied_promo_id === linkedPromo.id).length : 0;
                    const effectiveProdCount = fIds.length > 0 ? fIds.length : autoPromoCount;
                    return `
                    <tr class="pwa-block-row" data-block-id="${escapeHtml(b.id)}">
                      <td><input type="number" class="blk-order erp-input" value="${b.order}" min="1" max="50" style="width: 58px; height: 32px; text-align: center;" /></td>
                      <td style="text-align: center;"><input type="checkbox" class="blk-enabled" ${b.enabled ? 'checked' : ''} /></td>
                      <td>
                        <div style="display: flex; align-items: center; gap: 5px; flex-wrap: wrap;">
                          <span class="mc-pill ${isCustom ? 'mc-pill-green' : 'mc-pill-gray'}">${isCustom ? (LAYOUT_LABEL[b.layout] || '행사 매대') : escapeHtml(b.id)}</span>
                          ${isCustom && sched ? `<span class="mc-pill ${sched.active ? 'mc-pill-green' : sched.code === 'SCHEDULED' ? 'mc-pill-blue' : 'mc-pill-amber'}">${escapeHtml(sched.label)}</span>` : ''}
                          ${isCustom ? `<span class="mc-pill mc-pill-gray">${escapeHtml(TARGET_TAB_LABEL[b.target_tab] || '장보기 홈')}</span>` : ''}
                          ${isCustom && effectiveProdCount === 0 ? `<span class="mc-pill mc-pill-amber">상품 0개 · 미노출</span>` : ''}
                        </div>
                        ${isCustom ? `
                          <div style="font-size: 11px; color: #475569; margin-top: 4px;">
                            스케줄: <b>${escapeHtml(formatScheduleSummary(b))}</b>${linkedPromo ? ` · 행사: ${escapeHtml(linkedPromo.name)}` : ''}
                          </div>
                          ${fieldBadges.length > 0 ? `
                            <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-top: 3px;">
                              ${fieldBadges.map(fb => `<span class="mc-pill mc-pill-${fb.tone === 'red' ? 'red' : fb.tone === 'amber' ? 'amber' : fb.tone === 'green' ? 'green' : 'gray'}" style="font-size: 10.5px;">${escapeHtml(fb.text)}</span>`).join('')}
                            </div>
                          ` : ''}
                        ` : ''}
                      </td>
                      <td><input type="text" class="blk-title erp-input" value="${escapeHtml(b.title)}" style="height: 32px;" /></td>
                      <td style="text-align: right; white-space: nowrap;">
                        ${isCustom ? `<button type="button" class="mc-row-edit-btn btn-edit-custom-block" data-block-id="${escapeHtml(b.id)}" style="margin-right: 4px;">스케줄·설정</button>` : ''}
                        ${isShelf ? `
                          <button type="button" class="mc-row-edit-btn btn-pick-shelf-prods" data-block-id="${escapeHtml(b.id)}">
                            ${fIds.length > 0 ? `지정 ${fIds.length}개` : (linkedPromo ? `행사상품 자동 (${autoPromoCount}개)` : '진열 상품 선택')}
                          </button>
                        ` : '<span style="font-size: 11.5px; color: #94a3b8;">자동</span>'}
                        ${isCustom ? `<button type="button" class="mc-row-edit-btn btn-del-custom-block" data-block-id="${escapeHtml(b.id)}" style="margin-left: 4px; color: #b91c1c; border-color: #fecaca;">삭제</button>` : ''}
                      </td>
                    </tr>
                  `;}).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div class="mc-surface" style="padding: 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; gap: 8px; flex-wrap: wrap;">
              <div style="font-size: 14px; font-weight: 800; color: #0f172a;">
                3. 참여 마트 연합 (${marts.length}개점) & 공동구매 (${groupBuys.length}건)
              </div>
              <button type="button" class="mc-btn-primary" id="btn-open-gb-drawer" style="height: 30px; padding: 0 12px; font-size: 12px;">+ 공동구매 등록</button>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; font-size: 12.5px;">
              <div style="display: flex; flex-direction: column; gap: 8px;">
                <div style="font-weight: 700; color: #475569;">참여 마트</div>
                ${marts.map(m => `
                  <div style="padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">
                    <span class="mc-pill ${m.mart_type === 'NH_HANARO' ? 'mc-pill-green' : 'mc-pill-blue'}">${m.mart_type === 'NH_HANARO' ? '하나로마트' : '일반마트'}</span>
                    <strong style="margin-left: 6px; color: #0f172a;">${escapeHtml(m.mart_name)}</strong>
                    <div style="color: #64748b; font-size: 11.5px; margin-top: 4px;"><code>${escapeHtml(m.mart_id)}</code> · ${escapeHtml(m.region)}</div>
                  </div>
                `).join('')}
              </div>
              <div style="display: flex; flex-direction: column; gap: 8px;">
                <div style="font-weight: 700; color: #475569;">진행 중 · 승인대기 공동구매 캠페인</div>
                ${groupBuys.map(g => {
                  const pct = Math.min(100, Math.round((g.current_qty / g.target_qty) * 100));
                  const apv = g.approval_status || 'APPROVED';
                  const apvBadge = apv === 'PENDING_ADMIN'
                    ? '<span class="mc-pill mc-pill-gray">슈퍼관리자 승인대기</span>'
                    : apv === 'REJECTED'
                      ? '<span class="mc-pill mc-pill-red">반려</span>'
                      : '<span class="mc-pill mc-pill-green">승인 · 노출중</span>';
                  return `
                    <div style="padding: 10px 12px; border: 1px solid #e5e7eb; border-radius: 8px; background: #f8fafc;">
                      <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 4px;">
                        <span class="mc-pill mc-pill-amber">${g.campaign_type === 'B2B_INSTITUTIONAL' ? '기관 공구' : '주민 공구'}</span>
                        ${apvBadge}
                      </div>
                      <strong style="color: #0f172a;">${escapeHtml(g.title)}</strong>
                      <div style="color: #007749; font-weight: 700; font-size: 12px; margin-top: 4px;">${Number(g.unit_price).toLocaleString()}원 · 달성 ${g.current_qty}/${g.target_qty} (${pct}%)</div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
        </div>

        <!-- 우측(모바일) / 하단(태블릿·PC): 실시간 미리보기 -->
        <div id="pwa-preview-card" class="mc-surface" style="background: #0f172a; border-color: #1e293b; padding: 14px; ${isSidePreview ? 'position: sticky; top: 76px;' : ''}">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 10px; flex-wrap: wrap;">
            <div style="display: flex; gap: 4px;">
              <button type="button" class="btn-device-preview" data-device="MOBILE" style="padding: 5px 9px; border-radius: 6px; border: none; cursor: pointer; font-size: 11.5px; font-weight: 700; background: ${previewDevice === 'MOBILE' ? '#007749' : '#334155'}; color: #fff;">모바일</button>
              <button type="button" class="btn-device-preview" data-device="TABLET" style="padding: 5px 9px; border-radius: 6px; border: none; cursor: pointer; font-size: 11.5px; font-weight: 700; background: ${previewDevice === 'TABLET' ? '#007749' : '#334155'}; color: #fff;">태블릿</button>
              <button type="button" class="btn-device-preview" data-device="PC" style="padding: 5px 9px; border-radius: 6px; border: none; cursor: pointer; font-size: 11.5px; font-weight: 700; background: ${previewDevice === 'PC' ? '#007749' : '#334155'}; color: #fff;">PC 웹</button>
            </div>
            <div style="display: flex; gap: 4px; align-items: center;">
              <button type="button" class="btn-preview-tab" data-tab="SHOP" style="padding: 5px 8px; border-radius: 6px; border: none; cursor: pointer; font-size: 11px; font-weight: 700; background: ${previewTab === 'SHOP' ? '#0284c7' : '#334155'}; color: #fff;">홈</button>
              <button type="button" class="btn-preview-tab" data-tab="FLYER" style="padding: 5px 8px; border-radius: 6px; border: none; cursor: pointer; font-size: 11px; font-weight: 700; background: ${previewTab === 'FLYER' ? '#0284c7' : '#334155'}; color: #fff;">전단</button>
              <button type="button" id="btn-refresh-pwa-preview" style="background: #334155; color: #e2e8f0; border: none; border-radius: 6px; padding: 5px 9px; cursor: pointer; font-size: 11px; font-weight: 600;">새로고침</button>
            </div>
          </div>
          <div style="overflow-x: auto; display: flex; justify-content: center; background: #1e293b; border-radius: 10px; padding: 10px;">
            <iframe id="iframe-pwa-preview" src="/mart/pwa/?tab=${previewTab}" style="width: ${previewDevice === 'MOBILE' ? '375px' : previewDevice === 'TABLET' ? '768px' : '1200px'}; max-width: 100%; height: 640px; border: none; border-radius: 10px; background: #ffffff;"></iframe>
          </div>
        </div>
      </div>

      ${editingBlock ? renderShelfPickerDrawerHtml({ editingBlock, draftFeaturedIds, draftShelfOverrides, allProducts, filteredProducts, shelfSearchQuery }) : ''}
      ${promoBuilderOpen ? renderPromoBuilderDrawerHtml({ editingCustomBlock, promotions, promoMap }) : ''}
      ${gbDrawerOpen ? renderGroupBuyDrawerHtml() : ''}
    </div>
  `;

  container.querySelectorAll('.btn-device-preview').forEach(btn => {
    btn.addEventListener('click', () => {
      previewDevice = btn.dataset.device;
      const side = previewDevice === 'MOBILE';
      const grid = container.querySelector('#pwa-layout-grid');
      const card = container.querySelector('#pwa-preview-card');
      const iframe = container.querySelector('#iframe-pwa-preview');
      if (grid) grid.style.gridTemplateColumns = side ? 'minmax(0, 1fr) 415px' : '1fr';
      if (card) {
        card.style.position = side ? 'sticky' : 'static';
        card.style.top = side ? '76px' : '';
      }
      if (iframe) {
        iframe.style.width = previewDevice === 'MOBILE' ? '375px' : previewDevice === 'TABLET' ? '768px' : '1200px';
      }
      container.querySelectorAll('.btn-device-preview').forEach(b => {
        b.style.background = b.dataset.device === previewDevice ? '#007749' : '#334155';
      });
    });
  });

  container.querySelectorAll('.btn-preview-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      previewTab = btn.dataset.tab || 'SHOP';
      const iframe = container.querySelector('#iframe-pwa-preview');
      if (iframe) iframe.src = `/mart/pwa/?tab=${previewTab}&t=${Date.now()}`;
      container.querySelectorAll('.btn-preview-tab').forEach(b => {
        b.style.background = b.dataset.tab === previewTab ? '#0284c7' : '#334155';
      });
    });
  });

  container.querySelector('#btn-refresh-pwa-preview')?.addEventListener('click', () => {
    const iframe = container.querySelector('#iframe-pwa-preview');
    if (iframe) iframe.src = `/mart/pwa/?tab=${previewTab}&t=${Date.now()}`;
  });

  container.querySelectorAll('.btn-pick-shelf-prods').forEach(btn => {
    btn.addEventListener('click', () => {
      editingBlockId = btn.dataset.blockId;
      const targetBlk = blocks.find(b => b.id === editingBlockId);
      draftFeaturedIds = Array.isArray(targetBlk?.featured_product_ids) ? [...targetBlk.featured_product_ids] : [];
      draftShelfOverrides = { ...(targetBlk?.shelf_overrides || {}) };
      shelfSearchQuery = '';
      renderMartPwaControlView(container);
    });
  });
  container.querySelectorAll('.chk-shelf-prod').forEach(chk => {
    chk.addEventListener('change', () => {
      if (chk.checked && !draftFeaturedIds.includes(chk.value)) draftFeaturedIds.push(chk.value);
      else if (!chk.checked) draftFeaturedIds = draftFeaturedIds.filter(id => id !== chk.value);
      renderMartPwaControlView(container);
    });
  });
  container.querySelectorAll('.btn-shelf-move').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const dir = Number(btn.dataset.dir);
      const target = idx + dir;
      if (target < 0 || target >= draftFeaturedIds.length) return;
      const [moved] = draftFeaturedIds.splice(idx, 1);
      draftFeaturedIds.splice(target, 0, moved);
      renderMartPwaControlView(container);
    });
  });
  container.querySelectorAll('.btn-shelf-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      draftFeaturedIds = draftFeaturedIds.filter(id => id !== btn.dataset.pid);
      renderMartPwaControlView(container);
    });
  });
  container.querySelectorAll('.inp-shelf-price').forEach(inp => {
    inp.addEventListener('input', () => {
      const pid = inp.dataset.pid;
      const val = Math.max(0, Number(inp.value || 0));
      draftShelfOverrides[pid] = { ...(draftShelfOverrides[pid] || {}), shelf_price: val };
    });
  });
  container.querySelector('#shelf-prod-q')?.addEventListener('input', (e) => {
    shelfSearchQuery = e.target.value;
    renderMartPwaControlView(container, { focusId: 'shelf-prod-q', cursorPos: e.target.selectionStart });
  });
  if (opts.focusId) {
    const focusEl = container.querySelector(`#${opts.focusId}`);
    if (focusEl) {
      focusEl.focus();
      if (typeof opts.cursorPos === 'number' && typeof focusEl.setSelectionRange === 'function') {
        focusEl.setSelectionRange(opts.cursorPos, opts.cursorPos);
      }
    }
  }
  const closeShelfDrawer = () => {
    editingBlockId = '';
    draftFeaturedIds = [];
    draftShelfOverrides = {};
    renderMartPwaControlView(container);
  };
  container.querySelector('#btn-close-shelf-drawer')?.addEventListener('click', closeShelfDrawer);
  container.querySelector('#btn-cancel-shelf-drawer')?.addEventListener('click', closeShelfDrawer);
  container.querySelector('#mc-shelf-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'mc-shelf-backdrop') closeShelfDrawer();
  });
  container.querySelector('#btn-save-shelf-drawer')?.addEventListener('click', async () => {
    const selected = [...draftFeaturedIds];
    const cleanOverrides = {};
    selected.forEach(pid => {
      const sp = Number(draftShelfOverrides[pid]?.shelf_price || 0);
      if (sp > 0) cleanOverrides[pid] = { shelf_price: sp };
    });
    const updatedBlocks = blocks.map(b => b.id === editingBlockId ? { ...b, featured_product_ids: selected, shelf_overrides: cleanOverrides } : b);
    await martApi.updatePwaControl({ blocks: updatedBlocks });
    editingBlockId = '';
    draftFeaturedIds = [];
    draftShelfOverrides = {};
    await renderMartPwaControlView(container);
  });

  container.querySelector('#btn-save-pwa-ctrl')?.addEventListener('click', async () => {
    const prevMap = new Map(blocks.map(b => [b.id, b]));
    const blocksPayload = Array.from(container.querySelectorAll('.pwa-block-row')).map(row => {
      const id = row.dataset.blockId;
      const prev = prevMap.get(id) || {};
      return {
        ...prev,
        id,
        order: Number(row.querySelector('.blk-order')?.value || 1),
        enabled: Boolean(row.querySelector('.blk-enabled')?.checked),
        title: row.querySelector('.blk-title')?.value?.trim() || id
      };
    });
    await martApi.updatePwaControl({
      store_status: container.querySelector('#pwa-store-status')?.value,
      cutoff_time: container.querySelector('#pwa-cutoff-time')?.value,
      pos_only_policy: container.querySelector('#pwa-pos-policy')?.value,
      notice_text: container.querySelector('#pwa-notice-text')?.value,
      blocks: blocksPayload
    });
    const iframe = container.querySelector('#iframe-pwa-preview');
    if (iframe) iframe.src = `/mart/pwa/?tab=${previewTab}&t=${Date.now()}`;
  });

  container.querySelector('#btn-open-promo-builder')?.addEventListener('click', () => {
    editingCustomBlockId = '';
    promoBuilderOpen = true;
    renderMartPwaControlView(container);
  });
  container.querySelectorAll('.btn-edit-custom-block').forEach(btn => {
    btn.addEventListener('click', () => {
      editingCustomBlockId = btn.dataset.blockId || '';
      promoBuilderOpen = true;
      renderMartPwaControlView(container);
    });
  });
  container.querySelectorAll('.btn-del-custom-block').forEach(btn => {
    btn.addEventListener('click', async () => {
      const targetId = btn.dataset.blockId;
      const nextBlocks = blocks.filter(b => b.id !== targetId);
      await martApi.updatePwaControl({ blocks: nextBlocks });
      showToast('행사 매대가 삭제되었습니다.', 'success');
      await renderMartPwaControlView(container);
    });
  });
  const closePromoBuilder = () => {
    promoBuilderOpen = false;
    editingCustomBlockId = '';
    renderMartPwaControlView(container);
  };
  container.querySelector('#btn-close-promo-builder')?.addEventListener('click', closePromoBuilder);
  container.querySelector('#btn-cancel-promo-builder')?.addEventListener('click', closePromoBuilder);
  container.querySelector('#mc-promo-builder-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'mc-promo-builder-backdrop') closePromoBuilder();
  });
  container.querySelector('#pb-promo-id')?.addEventListener('change', (e) => {
    const pr = promoMap.get(e.target.value);
    const badgeHost = container.querySelector('#pb-promo-badges');
    if (badgeHost) {
      const fbs = buildPromoFieldBadges(pr);
      badgeHost.innerHTML = fbs.map(fb => `<span class="mc-pill mc-pill-${fb.tone === 'red' ? 'red' : fb.tone === 'amber' ? 'amber' : fb.tone === 'green' ? 'green' : 'gray'}" style="font-size: 11px;">${escapeHtml(fb.text)}</span>`).join('');
    }
    if (!pr) return;
    const titleEl = container.querySelector('#pb-title');
    if (titleEl && !titleEl.value.trim()) titleEl.value = pr.name || '';
    const sdEl = container.querySelector('#pb-start-date');
    const edEl = container.querySelector('#pb-end-date');
    if (sdEl && (pr.start_date || pr.start_at)) sdEl.value = String(pr.start_date || pr.start_at).slice(0, 10);
    if (edEl && (pr.end_date || pr.end_at)) edEl.value = String(pr.end_date || pr.end_at).slice(0, 10);
    const prDays = Array.isArray(pr.days_of_week) ? pr.days_of_week : [];
    container.querySelectorAll('.pb-day-chk').forEach(c => { c.checked = prDays.includes(c.value); });
  });
  let openPickerAfterSave = false;
  container.querySelector('#btn-pb-save-and-pick')?.addEventListener('click', () => {
    openPickerAfterSave = true;
    container.querySelector('#form-promo-builder')?.requestSubmit();
  });
  container.querySelectorAll('.btn-pb-sched-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      const code = btn.dataset.preset;
      const now = new Date();
      const addDays = (n) => new Date(now.getTime() + n * 86400000).toISOString().slice(0, 10);
      const sdEl = container.querySelector('#pb-start-date');
      const edEl = container.querySelector('#pb-end-date');
      const setDays = (arr = []) => {
        container.querySelectorAll('.pb-day-chk').forEach(c => { c.checked = arr.includes(c.value); });
      };
      if (code === 'TODAY') {
        if (sdEl) sdEl.value = today;
        if (edEl) edEl.value = today;
        setDays([]);
      } else if (code === 'WEEKEND') {
        const daysToSun = (7 - now.getDay()) % 7;
        if (sdEl) sdEl.value = today;
        if (edEl) edEl.value = addDays(daysToSun || 3);
        setDays(['FRI', 'SAT', 'SUN']);
      } else if (code === 'WEEK7') {
        if (sdEl) sdEl.value = today;
        if (edEl) edEl.value = addDays(6);
        setDays([]);
      } else if (code === 'ALWAYS') {
        if (sdEl) sdEl.value = '';
        if (edEl) edEl.value = '';
        setDays([]);
      }
    });
  });
  container.querySelector('#form-promo-builder')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const startDate = container.querySelector('#pb-start-date')?.value || '';
    const endDate = container.querySelector('#pb-end-date')?.value || '';
    if (startDate && endDate && startDate > endDate) {
      openPickerAfterSave = false;
      showToast('노출 시작일이 종료일보다 늦습니다. 기간을 확인해 주세요.', 'warn');
      return;
    }
    const days = Array.from(container.querySelectorAll('.pb-day-chk:checked')).map(c => c.value);
    const savedId = editingCustomBlockId || `PROMO_BLK_${Date.now()}`;
    const targetTab = container.querySelector('#pb-target-tab')?.value || 'SHOP';
    const payloadBlock = {
      id: savedId,
      block_type: 'CUSTOM_PROMO_SHELF',
      enabled: editingCustomBlock ? Boolean(editingCustomBlock.enabled) : true,
      order: editingCustomBlock ? Number(editingCustomBlock.order || 2) : 2,
      title: container.querySelector('#pb-title')?.value?.trim() || '기획 행사 매대',
      subtitle: container.querySelector('#pb-subtitle')?.value?.trim() || '',
      linked_promo_id: container.querySelector('#pb-promo-id')?.value || '',
      start_date: startDate,
      end_date: endDate,
      start_time: '',
      end_time: '',
      days_of_week: days,
      layout: container.querySelector('#pb-layout')?.value || 'GRID',
      target_tab: targetTab,
      featured_product_ids: editingCustomBlock?.featured_product_ids || [],
      shelf_overrides: editingCustomBlock?.shelf_overrides || {}
    };
    const nextBlocks = editingCustomBlockId
      ? blocks.map(b => b.id === editingCustomBlockId ? payloadBlock : b)
      : [...blocks, payloadBlock];
    await martApi.updatePwaControl({ blocks: nextBlocks });
    promoBuilderOpen = false;
    editingCustomBlockId = '';
    if (targetTab === 'FLYER') previewTab = 'FLYER';
    const shouldPick = openPickerAfterSave;
    openPickerAfterSave = false;
    if (shouldPick) {
      editingBlockId = savedId;
      draftFeaturedIds = [...payloadBlock.featured_product_ids];
      draftShelfOverrides = { ...payloadBlock.shelf_overrides };
      shelfSearchQuery = '';
      showToast('매대가 저장되었습니다. 진열할 상품을 선택해 주세요.', 'success');
    } else {
      showToast('행사 매대 조립 설정이 저장되었습니다.', 'success');
    }
    await renderMartPwaControlView(container);
  });

  container.querySelector('#btn-open-gb-drawer')?.addEventListener('click', () => {
    gbDrawerOpen = true;
    renderMartPwaControlView(container);
  });
  const closeGbDrawer = () => {
    gbDrawerOpen = false;
    renderMartPwaControlView(container);
  };
  container.querySelector('#btn-close-gb-drawer')?.addEventListener('click', closeGbDrawer);
  container.querySelector('#btn-cancel-gb-drawer')?.addEventListener('click', closeGbDrawer);
  container.querySelector('#mc-gb-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'mc-gb-backdrop') closeGbDrawer();
  });
  container.querySelector('#form-gb-add')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await martApi.createGroupBuy({
      title: container.querySelector('#gb-title')?.value?.trim(),
      campaign_type: container.querySelector('#gb-type')?.value,
      deadline_at: container.querySelector('#gb-deadline')?.value,
      unit_price: Number(container.querySelector('#gb-unit-price')?.value || 0),
      regular_price: Number(container.querySelector('#gb-reg-price')?.value || 0),
      target_qty: Number(container.querySelector('#gb-target-qty')?.value || 50)
    });
    gbDrawerOpen = false;
    await renderMartPwaControlView(container);
  });
}
