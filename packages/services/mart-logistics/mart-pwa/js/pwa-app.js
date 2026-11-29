/**
 * AITIP Mart Dedicated PWA Controller (ESM)
 * DOC-19 기준: 일반 소비자 기본 몰 + 큰글씨 옵션 + 기관(FAC-*) 전환 + 관리자 6대 블록 동적 렌더링
 */

import { martPwaApi } from './pwa-api.js';
import { evaluateCartPromotions } from './pwa-promo-engine.js';
import { getL1List, getL2List, inferCategoryFromProduct } from '../../js/utils/mart-categories.js';
import { initPortalAuthGate } from '/core/shared/portal-auth-gate.js';
import {
  getBlockScheduleStatus,
  formatScheduleSummary,
  getDeadlineBadgeText,
  buildPromoFieldBadges
} from '/core/shared/mart-promo-display.js';
import {
  renderProductCardHtml,
  renderProductGrid,
  renderCartDrawer,
  renderProductDetailModal,
  renderOrdersView
} from './pwa-views.js';

const initParams = new URLSearchParams(location.search);
const initTabParam = String(initParams.get('tab') || '').toUpperCase();
let persona = initParams.get('mode') === 'facility' ? 'B2B_FACILITY' : 'B2C_CONSUMER'; // 'B2C_CONSUMER' | 'B2B_FACILITY'
let largeText = false;
let pwaTab = ['SHOP', 'FLYER', 'GROUP_BUY', 'ORDERS'].includes(initTabParam) ? initTabParam : 'SHOP';
let detailProductId = '';
let detailShelfPrice = 0;
let selectedCat = 'ALL'; // 'ALL' | '01'..'06' | 'PROMO_ONLY' | 'PREP_PROCESSED'
let selectedSubCat = 'ALL'; // 'ALL' | L2 code
let searchQuery = '';
let cartOpen = false;
let deliveryMode = 'LOCAL_DELIVERY'; // 'LOCAL_DELIVERY' | 'STORE_PICKUP'
let stockoutPolicy = 'PARTIAL_REFUND';
let paymentMethod = 'CARD';
let selectedCard = 'ALL';
const cart = new Map(); // product_id -> { product, qty }

function esc(v = '') {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getCartTotals() {
  return evaluateCartPromotions(Array.from(cart.values()), { selectedCard });
}

async function render() {
  const root = document.getElementById('mart-pwa-root');
  if (!root) return;
  root.className = `pwa-shell${largeText ? ' large-text' : ''}`;

  const [cfgRes, catRes, martsRes, gbRes, ordersRes] = await Promise.all([
    martPwaApi.getPwaConfig(),
    martPwaApi.getCatalog(),
    martPwaApi.getMarts(),
    martPwaApi.getGroupBuys(),
    martPwaApi.getOrders().catch(() => ({ orders: [] }))
  ]);

  const cfg = cfgRes.config || {};
  const mart = catRes.mart || {};
  const products = catRes.products || [];
  const promotions = catRes.promotions || [];
  const promoMap = new Map(promotions.map(pr => [pr.id, pr]));
  const marts = martsRes.marts || [];
  const groupBuys = gbRes.group_buys || [];
  const orders = ordersRes.orders || [];
  const rawDetailProduct = detailProductId ? products.find(p => p.id === detailProductId) : null;
  const detailProduct = rawDetailProduct && detailShelfPrice > 0
    ? { ...rawDetailProduct, sale_price: detailShelfPrice, _shelf_price: detailShelfPrice }
    : rawDetailProduct;
  const blocks = (cfg.blocks || []).filter(b => b.enabled).sort((a, b) => Number(a.order) - Number(b.order));

  const q = searchQuery.trim().toLowerCase();
  const baseProducts = products.filter(p => {
    if (p.online_publish_status === 'SUSPENDED') return false;
    if (p.payment_scope === 'POS_ONLY' && cfg.pos_only_policy === 'HIDE') return false;
    if (!q && p.online_publish_status === 'SEARCH_ONLY') return false;
    if (persona === 'B2C_CONSUMER' && (p.category_type === 'PREP_PROCESSED' || p.sales_target === 'B2B_ONLY')) return false;
    if (persona === 'B2B_FACILITY' && p.sales_target === 'B2C_ONLY') return false;
    if (q && !`${p.name} ${p.spec} ${p.barcode}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const visibleProducts = baseProducts.filter(p => {
    if (selectedCat === 'PROMO_ONLY') {
      if (!p.applied_promo_id && !(Number(p.sale_price || 0) < Number(p.regular_price || 0))) return false;
    } else if (selectedCat === 'PREP_PROCESSED') {
      if (p.category_type !== 'PREP_PROCESSED') return false;
    } else if (selectedCat !== 'ALL') {
      const cat = inferCategoryFromProduct(p);
      if (cat.l1 !== selectedCat) return false;
      if (selectedSubCat !== 'ALL' && cat.l2 !== selectedSubCat) return false;
    }
    return true;
  });

  const totals = getCartTotals();

  const approvedGroupBuys = groupBuys.filter(g => {
    if ((g.approval_status || 'APPROVED') !== 'APPROVED') return false;
    if (persona === 'B2C_CONSUMER' && g.campaign_type === 'B2B_INSTITUTIONAL') return false;
    return true;
  });

  const renderGroupBuySection = () => `
    <div class="section-block">
      <div class="section-title">
        <span>${persona === 'B2B_FACILITY' ? '우리동네 · 기관 공동구매' : '우리동네 공동구매'}</span>
        <span style="font-size:11.5px;color:#64748b;">진행 중 ${approvedGroupBuys.length}건</span>
      </div>
      ${approvedGroupBuys.length === 0 ? `
        <div style="text-align:center;padding:36px 12px;color:#64748b;font-size:13px;">현재 진행 중인 공동구매가 없습니다.</div>
      ` : approvedGroupBuys.map(g => {
        const pct = Math.min(100, Math.round((g.current_qty / g.target_qty) * 100));
        return `
          <div style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; margin-bottom: 8px;">
            <span class="badge badge-cosell">${g.campaign_type === 'B2B_INSTITUTIONAL' ? '기관 공구' : '주민 공구'}</span>
            <div style="font-weight: 800; font-size: 13px; margin-top: 4px;">${esc(g.title)}</div>
            <div style="font-size: 12px; margin-top: 4px;">
              <b style="color:#065f46;">${Number(g.unit_price).toLocaleString()}원</b>
              <span style="text-decoration:line-through;color:#94a3b8;margin-left:6px;">${Number(g.regular_price).toLocaleString()}원</span>
            </div>
            <div style="background:#e2e8f0; height:6px; border-radius:999px; margin:6px 0;">
              <div style="background:#065f46; height:100%; width:${pct}%; border-radius:999px;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:11.5px;">
              <span>달성률 ${pct}% (${g.current_qty}/${g.target_qty})</span>
              <button type="button" class="pill-btn btn-join-gb" data-cid="${esc(g.campaign_id)}" style="background:#065f46;color:#fff;border:none;">공구 1개 참여</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  const blockHtmlMap = {
    STATUS_BANNER: () => {
      const cls = cfg.store_status === 'PREP_BREAK' ? 'break' : cfg.store_status === 'CLOSED' ? 'closed' : '';
      const statusTxt = cfg.store_status === 'OPEN'
        ? `정상 영업 중 · 당일 배송 마감 ${esc(cfg.cutoff_time || '14:00')}`
        : cfg.store_status === 'PREP_BREAK'
          ? '전처리·피킹 집중 시간으로 예약 주문만 접수 중'
          : '금일 영업 종료 (익일 배송 예약 가능)';
      return `
        <div class="status-banner ${cls}">
          <strong>${statusTxt}</strong>
          ${cfg.notice_text ? `<div style="margin-top: 3px;">${esc(cfg.notice_text)}</div>` : ''}
        </div>
      `;
    },
    FLYER_CAROUSEL: () => {
      const banners = Array.isArray(cfg.flyer_banners) ? cfg.flyer_banners : [];
      const activePromos = promotions.filter(pr => getBlockScheduleStatus({ enabled: true }, pr).active);
      return `
      <div class="section-block">
        <div class="section-title"><span>금주의 전단 · 반짝 특가</span><span style="font-size:11.5px;color:#065f46;">${activePromos.length}건 진행중</span></div>
        ${banners.length > 0 ? `
          <div style="display:flex; gap:8px; overflow-x:auto; padding-bottom:8px; margin-bottom:6px;">
            ${banners.map(b => `
              <a href="${esc(b.image_url)}" target="_blank" style="min-width:160px; max-width:200px; border:1px solid #e2e8f0; border-radius:8px; overflow:hidden; display:block; background:#fff;">
                <img src="${esc(b.image_url)}" alt="${esc(b.title || '전단 이미지')}" style="width:100%; height:110px; object-fit:cover; display:block;" />
              </a>
            `).join('')}
          </div>
        ` : ''}
        <div style="display:flex; gap:8px; overflow-x:auto; padding-bottom:4px;">
          ${activePromos.map(pr => {
            const fbs = buildPromoFieldBadges(pr);
            return `
            <div style="min-width: 210px; border: 1px solid #fde68a; background: #fffbeb; border-radius: 8px; padding: 10px;">
              <div style="display:flex; gap:4px; flex-wrap:wrap;">
                ${fbs.length > 0
                  ? fbs.slice(0, 2).map(fb => `<span class="badge ${fb.tone === 'green' ? 'badge-fresh' : fb.tone === 'red' ? 'badge-pos' : 'badge-promo'}">${esc(fb.text)}</span>`).join('')
                  : `<span class="badge badge-promo">기획 특가</span>`
                }
              </div>
              <div style="font-weight: 800; font-size: 13px; margin-top: 4px;">${esc(pr.name)}</div>
              <div style="font-size: 11px; color: #92400e; margin-top: 3px;">${esc(pr.start_date || '상시')} ~ ${esc(pr.end_date || '상시')}</div>
            </div>
          `;
          }).join('')}
        </div>
      </div>
    `;
    },
    CATEGORY_GRID: () => {
      const l1List = getL1List();
      const cats = [
        ['ALL', '전체상품'],
        ...l1List.map(c => [c.code, c.name === '냉장·냉동·유제품' ? '냉장·냉동' : c.name]),
        ['PROMO_ONLY', '금주 특가']
      ];
      if (persona === 'B2B_FACILITY') cats.push(['PREP_PROCESSED', '기관 전처리']);
      const l2List = /^[0-9]{2}$/.test(selectedCat) ? getL2List(selectedCat) : [];
      return `
        <div class="section-block">
          <div class="quick-grid">
            ${cats.map(([k, lbl]) => `
              <button type="button" class="quick-chip ${selectedCat === k ? 'active' : ''}" data-cat="${k}">${esc(lbl)}</button>
            `).join('')}
          </div>
          ${l2List.length > 0 ? `
            <div class="sub-cat-row">
              <button type="button" class="sub-chip ${selectedSubCat === 'ALL' ? 'active' : ''}" data-sub="ALL">전체</button>
              ${l2List.map(sub => `
                <button type="button" class="sub-chip ${selectedSubCat === sub.code ? 'active' : ''}" data-sub="${sub.code}">${esc(sub.name)}</button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    },
    PROMO_SHELF: (blk) => {
      const srcList = pwaTab === 'FLYER' ? baseProducts : visibleProducts;
      const fids = Array.isArray(blk?.featured_product_ids) ? blk.featured_product_ids : [];
      const ov = blk?.shelf_overrides || {};
      const applyOv = (p) => (ov[p.id]?.shelf_price > 0 ? { ...p, sale_price: Number(ov[p.id].shelf_price), _shelf_price: Number(ov[p.id].shelf_price) } : p);
      const list = (!q && fids.length > 0)
        ? fids.map(id => srcList.find(p => p.id === id)).filter(Boolean).map(applyOv)
        : srcList.filter(p => p.applied_promo_id || Number(p.sale_price || 0) < Number(p.regular_price || 0)).slice(0, 4);
      const finalList = list.length > 0 ? list : srcList.slice(0, 4);
      return renderProductGrid(blk?.title || '1+1 · 골라담기 · 행사 상품', finalList, cfg, promoMap);
    },
    CURATED_SHELF: (blk) => {
      const fids = Array.isArray(blk?.featured_product_ids) ? blk.featured_product_ids : [];
      const ov = blk?.shelf_overrides || {};
      const applyOv = (p) => (ov[p.id]?.shelf_price > 0 ? { ...p, sale_price: Number(ov[p.id].shelf_price), _shelf_price: Number(ov[p.id].shelf_price) } : p);
      const list = (!q && fids.length > 0)
        ? fids.map(id => visibleProducts.find(p => p.id === id)).filter(Boolean).map(applyOv)
        : visibleProducts;
      return renderProductGrid(q ? `검색 결과 (${visibleProducts.length}건)` : (blk?.title || '우리동네 추천 진열대'), list, cfg, promoMap);
    },
    CO_SELL_AND_GROUP_BUY: () => ''
  };

  const renderCustomPromoShelf = (blk) => {
    const linkedPromo = blk.linked_promo_id ? promoMap.get(blk.linked_promo_id) : null;
    const sched = getBlockScheduleStatus(blk, linkedPromo);
    if (!sched.active) return '';

    const srcList = pwaTab === 'FLYER' ? baseProducts : visibleProducts;
    const fids = Array.isArray(blk.featured_product_ids) ? blk.featured_product_ids : [];
    const ov = blk.shelf_overrides || {};
    const applyOv = (p) => (ov[p.id]?.shelf_price > 0 ? { ...p, sale_price: Number(ov[p.id].shelf_price), _shelf_price: Number(ov[p.id].shelf_price) } : p);
    let list = [];
    if (fids.length > 0) {
      list = fids.map(id => srcList.find(p => p.id === id)).filter(Boolean).map(applyOv);
    } else if (blk.linked_promo_id) {
      list = srcList.filter(p => p.applied_promo_id === blk.linked_promo_id).map(applyOv);
    }
    if (list.length === 0) return '';

    const fieldBadges = buildPromoFieldBadges(linkedPromo);
    const schedText = formatScheduleSummary(blk);
    const deadlineText = getDeadlineBadgeText(blk, linkedPromo);
    const layout = blk.layout || 'GRID';
    const isHero = layout === 'HERO';
    const isCountdown = layout === 'COUNTDOWN';
    const isHoriz = layout === 'HORIZONTAL';
    const totalLimit = Number(linkedPromo?.total_limit_qty || 0);
    const usedQty = Number(linkedPromo?.used_qty || 0);
    const remainQty = totalLimit > 0 ? Math.max(0, totalLimit - usedQty) : 0;
    const remainPct = totalLimit > 0 ? Math.min(100, Math.round((remainQty / totalLimit) * 100)) : 0;

    return `
      <div class="section-block" style="${isHero ? 'border: 1.5px solid #007749; background: #f8fafc;' : isCountdown ? 'border: 1.5px solid #fecaca; background: #fffafb;' : ''}">
        <div style="${isHero ? 'background: #0f172a; color: #fff; padding: 12px 14px; border-radius: 8px; margin-bottom: 10px;' : 'margin-bottom: 10px;'}">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
            <strong style="font-size: 14.5px; ${isHero ? 'color: #fff;' : 'color: #0f172a;'}">${esc(blk.title || linkedPromo?.name || '기획 특가')}</strong>
            <div style="display: flex; align-items: center; gap: 6px;">
              ${isCountdown && deadlineText ? `<span class="badge badge-pos">${esc(deadlineText)}</span>` : ''}
              <span style="font-size: 11px; ${isHero ? 'color: #cbd5e1;' : 'color: #64748b;'}">${esc(schedText)}</span>
            </div>
          </div>
          ${blk.subtitle ? `<div style="font-size: 12px; margin-top: 3px; ${isHero ? 'color: #e2e8f0;' : 'color: #475569;'}">${esc(blk.subtitle)}</div>` : ''}
          ${fieldBadges.length > 0 ? `
            <div style="display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px;">
              ${fieldBadges.map(fb => `<span class="badge ${fb.tone === 'green' ? 'badge-fresh' : fb.tone === 'red' ? 'badge-pos' : 'badge-promo'}">${esc(fb.text)}</span>`).join('')}
            </div>
          ` : ''}
          ${isCountdown && totalLimit > 0 ? `
            <div style="margin-top: 8px;">
              <div style="display: flex; justify-content: space-between; font-size: 11px; font-weight: 700; color: #b91c1c; margin-bottom: 3px;">
                <span>선착순 한정수량 잔여</span>
                <span>${remainQty} / ${totalLimit}개 남음</span>
              </div>
              <div style="background: #fee2e2; height: 6px; border-radius: 999px; overflow: hidden;">
                <div style="background: #dc2626; height: 100%; width: ${remainPct}%;"></div>
              </div>
            </div>
          ` : ''}
        </div>
        <div class="prod-grid" style="${isHoriz ? 'display: flex; overflow-x: auto; gap: 10px; padding-bottom: 4px;' : ''}">
          ${list.map(p => renderProductCardHtml(p, cfg, promoMap, isHoriz)).join('')}
        </div>
      </div>
    `;
  };

  root.innerHTML = `
    <header class="pwa-header">
      <div class="pwa-header-top">
        <select class="pwa-mart-select" aria-label="단골 마트 선택">
          ${marts.map(m => `<option value="${esc(m.mart_id)}">${esc(m.mart_name)}</option>`).join('')}
        </select>
        <div style="display:flex; gap:5px; align-items:center; flex-shrink:0;">
          <button type="button" id="btn-header-orders" class="pill-btn ${pwaTab === 'ORDERS' ? 'active' : ''}" data-pwa-tab="ORDERS">
            내 주문 (${orders.length})
          </button>
        </div>
      </div>
      <div class="search-bar">
        <input id="pwa-search-input" type="text" value="${esc(searchQuery)}" placeholder="전단 특가 · 매장 상품 검색..." />
      </div>
    </header>

    ${persona === 'B2B_FACILITY' ? `
      <div class="facility-bar">
        <strong>기관 발주 모드: 서초 양재1동 경로당 (FAC-11-650-01-87391-0001)</strong>
        <div>보조금 잔액 450,000원 · 월말 후불 여신 가능 · 전처리 품목 노출됨</div>
      </div>
    ` : ''}

    <div class="pwa-nav-tabs">
      <button type="button" class="pwa-nav-tab ${pwaTab === 'SHOP' ? 'active' : ''}" data-pwa-tab="SHOP">장보기</button>
      <button type="button" class="pwa-nav-tab ${pwaTab === 'FLYER' ? 'active' : ''}" data-pwa-tab="FLYER">전단</button>
      <button type="button" class="pwa-nav-tab ${pwaTab === 'GROUP_BUY' ? 'active' : ''}" data-pwa-tab="GROUP_BUY">공동구매 (${approvedGroupBuys.length})</button>
    </div>

    <main>
      ${pwaTab === 'ORDERS'
        ? renderOrdersView(orders)
        : pwaTab === 'GROUP_BUY'
          ? renderGroupBuySection()
          : pwaTab === 'FLYER'
            ? (
                ['FLYER_CAROUSEL', 'PROMO_SHELF'].map(id => {
                  const blk = blocks.find(b => b.id === id) || { id };
                  return blockHtmlMap[id] ? blockHtmlMap[id](blk) : '';
                }).join('') +
                blocks
                  .filter(b => b.block_type === 'CUSTOM_PROMO_SHELF' && (b.target_tab === 'FLYER' || b.target_tab === 'BOTH'))
                  .map(b => renderCustomPromoShelf(b))
                  .join('')
              )
            : blocks
                .filter(b => !['FLYER_CAROUSEL', 'PROMO_SHELF'].includes(b.id))
                .filter(b => b.block_type !== 'CUSTOM_PROMO_SHELF' || b.target_tab !== 'FLYER')
                .map(b => b.block_type === 'CUSTOM_PROMO_SHELF'
                  ? renderCustomPromoShelf(b)
                  : (blockHtmlMap[b.id] ? blockHtmlMap[b.id](b) : ''))
                .join('')
      }
      <footer style="padding: 18px 16px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11.5px; color: #64748b; line-height: 1.7;">
        <div style="font-weight: 800; color: #334155; margin-bottom: 4px;">${esc(mart.mart_name || '하나로마트')}</div>
        <div>위탁운영: ${esc(mart.operator_name || '-')} ${mart.manager?.name ? `· 점장: ${esc(mart.manager.name)}` : ''}</div>
        <div>사업자등록번호: ${esc(mart.biz_number || '-')} · 영업시간: ${esc(mart.open_hours || '09:00 ~ 22:00')}</div>
        <div>주소: ${esc(mart.address || '-')}</div>
        <div>고객센터: <a href="tel:${esc(mart.phone || '')}" style="color: #065f46; font-weight: 700; text-decoration: none;">${esc(mart.phone || '-')}</a></div>
      </footer>
    </main>

    ${totals.totalQty > 0 ? `
      <div class="cart-bar">
        <div>
          <div style="font-size: 11.5px; color: #cbd5e1;">총 ${totals.totalQty}개 담김</div>
          <div style="font-size: 15px; font-weight: 800;">${totals.grandTotal.toLocaleString()}원</div>
        </div>
        <button type="button" id="btn-open-cart" style="background:#10b981;color:#fff;border:none;border-radius:8px;padding:9px 16px;font-weight:800;cursor:pointer;">장바구니 · 주문</button>
      </div>
    ` : ''}

    ${detailProduct ? renderProductDetailModal(detailProduct, cfg) : ''}
    ${cartOpen ? renderCartDrawer({ totals, deliveryMode, stockoutPolicy, paymentMethod, persona, selectedCard }) : ''}
  `;

  bindEvents(root, { products, orders });
}

function bindEvents(root, { products = [], orders = [] } = {}) {
  root.querySelectorAll('[data-pwa-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      pwaTab = btn.dataset.pwaTab || 'SHOP';
      render();
    });
  });
  root.querySelectorAll('.prod-clickable').forEach(el => {
    el.addEventListener('click', () => {
      detailProductId = el.dataset.detailPid || '';
      detailShelfPrice = Number(el.dataset.shelfPrice || 0);
      render();
    });
  });
  root.querySelector('#btn-close-detail')?.addEventListener('click', () => {
    detailProductId = '';
    detailShelfPrice = 0;
    render();
  });
  root.querySelector('#detail-modal-bg')?.addEventListener('click', (e) => {
    if (e.target.id === 'detail-modal-bg') { detailProductId = ''; detailShelfPrice = 0; render(); }
  });
  root.querySelectorAll('.btn-reorder-items').forEach(btn => {
    btn.addEventListener('click', () => {
      const ord = orders.find(x => x.order_id === btn.dataset.oid);
      if (!ord) return;
      for (const it of ord.items || []) {
        const prod = products.find(p => p.id === it.product_id);
        if (!prod) continue;
        const cur = cart.get(prod.id) || { product: prod, qty: 0 };
        cur.qty += Number(it.actual_qty ?? it.qty ?? 1);
        cart.set(prod.id, cur);
      }
      pwaTab = 'SHOP';
      cartOpen = true;
      render();
    });
  });
  root.querySelector('#btn-toggle-large')?.addEventListener('click', () => {
    largeText = !largeText;
    render();
  });
  root.querySelector('#btn-toggle-persona')?.addEventListener('click', () => {
    persona = persona === 'B2C_CONSUMER' ? 'B2B_FACILITY' : 'B2C_CONSUMER';
    render();
  });
  root.querySelector('#pwa-search-input')?.addEventListener('input', async (e) => {
    searchQuery = e.target.value;
    const pos = e.target.selectionStart;
    await render();
    const el = document.getElementById('pwa-search-input');
    if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  });
  root.querySelectorAll('.quick-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedCat = btn.dataset.cat;
      selectedSubCat = 'ALL';
      render();
    });
  });
  root.querySelectorAll('.sub-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedSubCat = btn.dataset.sub;
      render();
    });
  });
  root.querySelectorAll('.btn-add[data-pid]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cat = await martPwaApi.getCatalog();
      const rawProd = (cat.products || []).find(x => x.id === btn.dataset.pid);
      if (!rawProd) return;
      const shelfPrice = Number(btn.dataset.shelfPrice || 0);
      const prod = shelfPrice > 0 ? { ...rawProd, sale_price: shelfPrice, _shelf_price: shelfPrice } : rawProd;
      const cur = cart.get(prod.id) || { product: prod, qty: 0 };
      if (shelfPrice > 0) cur.product = prod;
      const limit = Number(prod.promo_limit_per_person || prod.limit_per_person || 0);
      if (limit > 0 && cur.qty + 1 > limit) {
        showPwaToast(`1인 ${limit}개 한정 상품입니다.`, 'warn');
        return;
      }
      cur.qty += 1;
      cart.set(prod.id, cur);
      render();
    });
  });
  root.querySelectorAll('.btn-join-gb').forEach(btn => {
    btn.addEventListener('click', async () => {
      await martPwaApi.joinGroupBuy({ campaign_id: btn.dataset.cid, qty: 1 });
      render();
    });
  });
  root.querySelector('#btn-open-cart')?.addEventListener('click', () => { cartOpen = true; render(); });
  root.querySelector('#btn-close-cart')?.addEventListener('click', () => { cartOpen = false; render(); });
  root.querySelector('#sel-delivery-mode')?.addEventListener('change', e => { deliveryMode = e.target.value; });
  root.querySelector('#sel-stockout-policy')?.addEventListener('change', e => { stockoutPolicy = e.target.value; });
  root.querySelector('#sel-pay-method')?.addEventListener('change', e => { paymentMethod = e.target.value; render(); });
  root.querySelector('#sel-card-brand')?.addEventListener('change', e => { selectedCard = e.target.value; render(); });
  root.querySelectorAll('.btn-cart-dec').forEach(btn => {
    btn.addEventListener('click', () => {
      const cur = cart.get(btn.dataset.pid);
      if (!cur) return;
      if (cur.qty <= 1) cart.delete(btn.dataset.pid);
      else cur.qty -= 1;
      render();
    });
  });
  root.querySelectorAll('.btn-cart-inc').forEach(btn => {
    btn.addEventListener('click', () => {
      const cur = cart.get(btn.dataset.pid);
      if (!cur) return;
      const limit = Number(cur.product.promo_limit_per_person || cur.product.limit_per_person || 0);
      if (limit > 0 && cur.qty + 1 > limit) {
        showPwaToast(`1인 ${limit}개 한정 상품입니다.`, 'warn');
        return;
      }
      cur.qty += 1;
      render();
    });
  });
  root.querySelector('#btn-submit-pwa-order')?.addEventListener('click', async () => {
    const totals = getCartTotals();
    const items = (totals.lines || []).map(line => ({
      product_id: line.product.id,
      barcode: line.product.barcode || '',
      tax_type: line.product.tax_type || 'TAXABLE',
      name: line.product.name,
      qty: line.qty,
      uom: line.product.uom,
      unit_price: line.qty > 0 ? Math.round(line.lineTotal / line.qty) : line.unitPrice,
      promo_discount: line.lineDiscount,
      storage_temp: line.product.storage_temp || 'AMBIENT'
    }));
    await martPwaApi.createOrder({
      order_channel: 'ONLINE',
      customer_type: persona === 'B2B_FACILITY' ? 'SENIOR_CENTER' : 'INDIVIDUAL',
      facility_id: persona === 'B2B_FACILITY' ? 'FAC-11-650-01-87391-0001' : 'B2C-PWA-USER',
      buyer_name: persona === 'B2B_FACILITY' ? '서초 양재1동 경로당' : '일반 고객',
      delivery_mode: deliveryMode,
      stockout_policy: stockoutPolicy,
      payment_method: paymentMethod,
      card_brand: paymentMethod === 'CARD' ? selectedCard : '',
      promo_discount_total: totals.totalDiscount,
      items
    });
    cart.clear();
    cartOpen = false;
    pwaTab = 'ORDERS';
    showPwaToast('주문이 정상 접수되었습니다. 내 주문내역에서 진행 상태를 확인하세요.', 'success');
    render();
  });
}

function showPwaToast(message, tone = 'info') {
  const prev = document.getElementById('mart-pwa-toast');
  if (prev) prev.remove();
  const colors = {
    success: { bg: '#065f46', border: '#10b981' },
    warn:    { bg: '#92400e', border: '#fbbf24' },
    info:    { bg: '#0f172a', border: '#38bdf8' }
  };
  const c = colors[tone] || colors.info;
  const el = document.createElement('div');
  el.id = 'mart-pwa-toast';
  el.style.cssText = `position:fixed;top:16px;right:16px;z-index:2000;background:${c.bg};color:#fff;padding:11px 16px;border-radius:10px;border-left:4px solid ${c.border};box-shadow:0 10px 25px rgba(15,23,42,0.25);font-size:13px;font-weight:600;max-width:340px;line-height:1.45;`;
  el.textContent = String(message || '');
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function connectMartPwaRealtime() {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) return;
  let pingTimer = null;
  let opened = false;
  try {
    const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${wsProto}//${location.host}/ws/realtime`);
    ws.addEventListener('open', () => {
      opened = true;
      ws.send(JSON.stringify({ type: 'subscribe', topic: 'aitip/marts/+/pwa-config' }));
      ws.send(JSON.stringify({ type: 'subscribe', topic: 'aitip/marts/+/catalog' }));
      ws.send(JSON.stringify({ type: 'subscribe', topic: 'aitip/marts/+/orders' }));
      pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'PING' }));
        }
      }, 30000);
    });
    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.topic && document.activeElement?.id !== 'pwa-search-input') {
          render();
        }
      } catch (_) {}
    });
    ws.addEventListener('close', () => {
      if (pingTimer) clearInterval(pingTimer);
      if (opened) setTimeout(connectMartPwaRealtime, 5000);
    });
  } catch (_) {}
}

document.addEventListener('DOMContentLoaded', () => {
  initPortalAuthGate({
    title: '하나로마트 몰 (PWA) 로그인',
    badgeText: 'NH',
    badgeColor: '#007749',
    allowedRoles: ['MART_ADMIN', 'MART_PICKER', 'SUPER_ADMIN'],
    headerSelector: null,
    placeholderEmail: '이메일 입력',
    onAuthenticated: () => {
      render();
      connectMartPwaRealtime();
    }
  });
});
