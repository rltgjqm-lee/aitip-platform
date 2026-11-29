/**
 * AITIP Mart API - Commerce, Pricing, Promo, Orders & Fulfillment Handler (ESM)
 */

import { nextMonotonicId, applyDailyPriceBatchToData } from '../mart-price-batch.mjs';
import { buildPickingSummary, buildBoxingManifest, buildSettlementSummary } from '../mart-fulfillment-calc.mjs';
import { recordAuditLog, getClientIp } from '../mart-auth-guard.mjs';
import { parseMartFlyerText, parseMartPosCsv, parseMartPrepSheet } from '../../../../core/merchant-meta/mart-catalog-parser.mjs';
import { buildPrivateEvidenceKey } from '../../../../core/shared/r2-key-builder.js';

export async function handleMartCommerceRoutes({
  request,
  env,
  method,
  subPath,
  body,
  d1,
  martData,
  tenantMartId,
  authCtx,
  jsonRes
}) {
  const audit = (action, targetType, targetId, detail = null) =>
    recordAuditLog(env?.DB, {
      userId: authCtx?.user?.id || null,
      martId: tenantMartId,
      action,
      targetType,
      targetId: targetId ? String(targetId) : null,
      detail,
      ipAddress: getClientIp(request)
    });
  if (subPath === 'profile') {
    if (method === 'GET') {
      if (d1) {
        const cat = await d1.getCatalog();
        return jsonRes({ success: true, mart: { ...martData.mart, ...cat.mart } });
      }
      return jsonRes({ success: true, mart: martData.mart });
    }
    if (method === 'PATCH') return jsonRes({ success: true, mart: { ...martData.mart, ...body } });
  }

  if (subPath === 'staff') {
    if (d1) {
      if (method === 'GET') {
        const staff = await d1.getStaff(martData.staff || []);
        return jsonRes({ success: true, staff });
      }
      if (method === 'DELETE') {
        const res = await d1.deleteStaff(body?.staff_id);
        await audit('STAFF_DELETE', 'STAFF', body?.staff_id || '', {});
        return jsonRes({ success: true, ...res });
      }
      const saved = await d1.saveStaff(body || {});
      await audit(body?.staff_id ? 'STAFF_UPDATE' : 'STAFF_CREATE', 'STAFF', saved.staff_id, { name: saved.name, role: saved.role });
      return jsonRes({ success: true, staff: saved }, body?.staff_id ? 200 : 201);
    }
    if (method === 'GET') return jsonRes({ success: true, staff: martData.staff || [] });
    return jsonRes({ success: true, staff: body });
  }

  if (subPath === 'catalog') {
    if (d1) {
      const cat = await d1.getCatalog();
      return jsonRes({
        success: true,
        mart: { ...martData.mart, ...cat.mart },
        products: cat.products.length ? cat.products.map(p => ({ ...p, barcode: p.barcode_sku || p.barcode })) : (martData.products || []),
        promotions: cat.promotions.length ? cat.promotions : (martData.promotions || []),
        promo_types: cat.promo_types.length ? cat.promo_types : (martData.promo_types || [])
      });
    }
    return jsonRes({
      success: true,
      mart: martData.mart,
      products: martData.products || [],
      promotions: martData.promotions || [],
      promo_types: martData.promo_types || []
    });
  }

  if (subPath === 'products' || subPath === 'products/approve') {
    const item = { ...body, id: body?.id || (body?.name ? nextMonotonicId('mrt_sku') : undefined) };
    if (d1 && item.id) {
      await d1.upsertProduct(item);
      await audit('PRODUCT_UPSERT', 'PRODUCT', item.id, {
        name: item.name,
        cost_price: item.cost_price,
        regular_price: item.regular_price,
        sale_price: item.sale_price
      });
    }
    return jsonRes({ success: true, item }, method === 'POST' ? 201 : 200);
  }

  if (subPath === 'products/bulk-grid') {
    const updates = Array.isArray(body?.updates) ? body.updates : [];
    let updatedCount = 0;
    if (d1) {
      for (const u of updates) {
        if (!u || !u.id) continue;
        await d1.upsertProduct(u);
        updatedCount += 1;
      }
      await audit('PRODUCT_BULK_GRID', 'PRODUCT', tenantMartId, { updated_count: updatedCount });
    } else {
      updatedCount = updates.length;
    }
    return jsonRes({ success: true, updated_count: updatedCount });
  }

  if (subPath === 'import/preview' || subPath === 'import') {
    const mode = String(body?.mode || 'FLYER').toUpperCase();
    const rawText = String(body?.raw_text || '');
    const parsed = mode === 'POS_CSV'
      ? parseMartPosCsv(rawText)
      : mode === 'PREP_SHEET'
        ? parseMartPrepSheet(rawText)
        : parseMartFlyerText(rawText);
    const cat = d1 ? await d1.getCatalog() : { products: martData.products || [] };
    const existingList = (cat.products || []).map(p => ({ ...p, barcode: p.barcode || p.barcode_sku || '' }));
    const norm = (s = '') => String(s || '').replace(/\s+/g, '').toLowerCase();
    const isPromoGroupPhrase = (p = {}) => {
      const name = String(p.name || '').trim();
      const barcode = String(p.barcode || '').trim();
      if (/(\d+\s*종|전품목|전\s*상품|구매\s*시|골라담기|모음전|균일가\s*모음|묶음\s*할인)/.test(name)) {
        return true;
      }
      if (String(p.applied_promo_type || '').toUpperCase() === 'MIX_AND_MATCH' && (!/^\d{8,14}$/.test(barcode) || barcode.startsWith('2001'))) {
        return true;
      }
      return false;
    };
    const findMatch = (p) => existingList.find(x =>
      (p.barcode && x.barcode && x.barcode === p.barcode)
      || (p.name && norm(x.name) === norm(p.name))
    );

    if (subPath === 'import/preview') {
      const previewItems = (parsed.items || []).map((p, idx) => {
        const hit = findMatch(p);
        const promoPhrase = !hit && isPromoGroupPhrase(p);
        return {
          ...p,
          preview_index: idx,
          match_status: hit ? 'MATCHED_EXISTING' : promoPhrase ? 'PROMO_GROUP_TEXT' : 'NEW_PRODUCT',
          matched_product_id: hit ? hit.id : '',
          matched_product_name: hit ? hit.name : '',
          matched_barcode: hit ? (hit.barcode || hit.barcode_sku || '') : ''
        };
      });
      return jsonRes({
        success: true,
        promo_start: parsed.promo_start,
        promo_end: parsed.promo_end,
        items: previewItems,
        promotions: parsed.promotions || []
      });
    }

    const approvedNewSet = new Set(
      Array.isArray(body?.approved_new_indexes) ? body.approved_new_indexes.map(Number) : []
    );
    const allowAllNew = mode !== 'FLYER' || body?.allow_new_products === true;
    const addedProducts = [];
    let updatedProducts = 0;
    let createdProducts = 0;
    let skippedPromoPhrases = 0;
    let skippedUnapprovedNew = 0;

    for (let idx = 0; idx < (parsed.items || []).length; idx++) {
      const p = parsed.items[idx];
      const hit = findMatch(p);
      if (hit) {
        const record = { ...hit, ...p, id: hit.id, status: 'ACTIVE' };
        if (d1) await d1.upsertProduct(record);
        addedProducts.push(record);
        updatedProducts += 1;
        continue;
      }
      if (mode === 'FLYER' && isPromoGroupPhrase(p)) {
        skippedPromoPhrases += 1;
        continue;
      }
      if (!allowAllNew && !approvedNewSet.has(idx)) {
        skippedUnapprovedNew += 1;
        continue;
      }
      const record = { ...p, id: p.id || nextMonotonicId('mrt_sku'), status: 'ACTIVE' };
      if (d1) await d1.upsertProduct(record);
      addedProducts.push(record);
      createdProducts += 1;
    }
    const addedPromos = [];
    for (const pr of (parsed.promotions || [])) {
      const promoRec = { ...pr, id: pr.id || nextMonotonicId('mpr') };
      if (d1) await d1.createPromotion(promoRec);
      addedPromos.push(promoRec);
    }
    return jsonRes({
      success: true,
      mode,
      imported_products: addedProducts.length,
      updated_products: updatedProducts,
      created_products: createdProducts,
      skipped_promo_phrases: skippedPromoPhrases,
      skipped_unapproved_new: skippedUnapprovedNew,
      imported_promotions: addedPromos.length,
      products: addedProducts,
      promotions: addedPromos
    }, 201);
  }

  if (subPath === 'promotions') {
    if (d1) {
      if (method === 'POST') {
        const pr = { id: body.id || nextMonotonicId('mpr'), ...body };
        await d1.createPromotion(pr);
        await audit('PROMO_CREATE', 'PROMOTION', pr.id, { name: pr.name, promo_type: pr.promo_type });
        return jsonRes({ success: true, promotion: pr }, 201);
      }
      if (method === 'PATCH') {
        await d1.updatePromotion(body);
        await audit('PROMO_UPDATE', 'PROMOTION', body.id, { name: body.name, status: body.status });
        return jsonRes({ success: true, promotion: body });
      }
      if (method === 'DELETE') {
        await d1.deletePromotion(body.id);
        await audit('PROMO_DELETE', 'PROMOTION', body.id);
        return jsonRes({ success: true, deleted_id: body.id });
      }
    }
    return jsonRes({ success: true, promotion: { id: body.id || nextMonotonicId('mpr'), ...body } }, method === 'POST' ? 201 : 200);
  }

  if (subPath === 'promo-types') {
    if (d1 && method === 'POST') await d1.savePromoType(body);
    return jsonRes({ success: true, promo_types: martData.promo_types || [] });
  }

  const resolveDateRange = (url) => {
    const s = String(url.searchParams.get('start_date') || '').trim();
    const e = String(url.searchParams.get('end_date') || '').trim();
    if (!s && !e) return { hasRange: false, start_date: '', end_date: '', error: '' };
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRe.test(s) || !dateRe.test(e)) {
      return { hasRange: true, start_date: s, end_date: e, error: '시작일과 종료일을 YYYY-MM-DD 형식으로 모두 입력해 주세요.' };
    }
    if (s > e) {
      return { hasRange: true, start_date: s, end_date: e, error: '시작일이 종료일보다 늦을 수 없습니다.' };
    }
    const diffDays = Math.round((Date.parse(`${e}T00:00:00Z`) - Date.parse(`${s}T00:00:00Z`)) / 86400000);
    if (diffDays > 92) {
      return { hasRange: true, start_date: s, end_date: e, error: '조회 기간은 최대 3개월(92일)까지만 가능합니다.' };
    }
    return { hasRange: true, start_date: s, end_date: e, error: '' };
  };

  if (subPath === 'orders') {
    if (method === 'GET') {
      const url = new URL(request.url);
      const range = resolveDateRange(url);
      if (range.error) return jsonRes({ success: false, error: range.error }, 400);
      if (d1) {
        const rows = await d1.getOrders({ start_date: range.start_date, end_date: range.end_date });
        if (range.hasRange) {
          return jsonRes({ success: true, start_date: range.start_date, end_date: range.end_date, orders: rows });
        }
        return jsonRes({ success: true, orders: rows.length ? rows : (martData.orders || []) });
      }
      const fallback = (martData.orders || []).filter(o => {
        if (!range.hasRange) return true;
        const dd = String(o.delivery_date || '');
        return dd >= range.start_date && dd <= range.end_date;
      });
      return jsonRes({ success: true, orders: fallback });
    }
    if (d1) {
      const created = await d1.createOrder(body);
      return jsonRes({ success: true, order: created }, 201);
    }
    const d = String(body.delivery_date || new Date().toISOString().slice(0, 10)).replace(/-/g, '').slice(2, 8);
    return jsonRes({ success: true, order: { order_id: `ORD-11-650-01-47121-0001-${d}-${String(Date.now()).slice(-4)}`, ...body, status: 'REQUESTED' } }, 201);
  }

  if (subPath === 'orders/assign') {
    if (d1 && body?.order_id) {
      const assigned = await d1.assignOrderStaff(body.order_id, body);
      await audit('ORDER_STAFF_ASSIGN', 'ORDER', body.order_id, {
        assigned_staff_id: assigned.assigned_staff_id,
        assigned_staff_name: assigned.assigned_staff_name
      });
      return jsonRes({ success: true, ...assigned });
    }
    return jsonRes({ success: true, ...body });
  }

  if (subPath === 'orders/status') {
    if (d1 && body?.order_id && body?.status) {
      const updated = await d1.updateOrderStatus(body.order_id, body.status, {
        pod_media_id: body.pod_media_id,
        pod_image_url: body.pod_image_url
      });
      await audit('ORDER_STATUS_UPDATE', 'ORDER', body.order_id, {
        status: body.status,
        has_pod: Boolean(body.pod_media_id)
      });
      return jsonRes({ success: true, ...updated });
    }
    return jsonRes({ success: true, ...body });
  }

  if (subPath === 'orders/adjust') {
    if (d1) {
      const result = await d1.adjustOrderItem(body || {});
      await audit('ORDER_ITEM_ADJUST', 'ORDER', body?.order_id, {
        product_id: result.product_id,
        prev_qty: result.prev_qty,
        actual_qty: result.actual_qty,
        diff_amount: result.diff_amount
      });
      return jsonRes({ success: true, ...result });
    }
    return jsonRes({ success: true, ...body });
  }

  if (subPath === 'picking' || subPath === 'boxing' || subPath === 'settlements') {
    const url = new URL(request.url);
    const reqDate = url.searchParams.get('delivery_date') || url.searchParams.get('date') || '';
    const range = subPath === 'settlements' ? resolveDateRange(url) : { hasRange: false, start_date: '', end_date: '', error: '' };
    if (range.error) return jsonRes({ success: false, error: range.error }, 400);
    const d1Orders = d1 ? await d1.getOrders({ start_date: range.start_date, end_date: range.end_date }) : [];
    const allOrders = range.hasRange
      ? (d1 ? d1Orders : (martData.orders || []).filter(o => {
          const dd = String(o.delivery_date || '');
          return dd >= range.start_date && dd <= range.end_date;
        }))
      : (d1Orders.length ? d1Orders : (martData.orders || []));
    const cat = d1 ? await d1.getCatalog() : { products: martData.products || [], mart: martData.mart || {} };
    const products = cat.products?.length ? cat.products : (martData.products || []);
    if (subPath === 'picking') return jsonRes({ success: true, ...buildPickingSummary(allOrders, products, reqDate) });
    if (subPath === 'boxing') return jsonRes({ success: true, ...buildBoxingManifest(allOrders, products, reqDate) });
    const martInfo = { ...(martData.mart || {}), ...(cat.mart || {}) };
    return jsonRes({ success: true, start_date: range.start_date, end_date: range.end_date, ...buildSettlementSummary(allOrders, products, martInfo) });
  }

  if (subPath === 'pwa/config') {
    if (d1) {
      const cfg = await d1.getPwaConfig();
      if (cfg) return jsonRes({ success: true, mart: martData.mart, config: cfg });
    }
    return jsonRes({ success: true, mart: martData.mart, config: martData.pwa_config || {} });
  }

  if (subPath === 'pwa/control') {
    if (d1) await d1.updatePwaControl(body);
    return jsonRes({ success: true, config: { ...(martData.pwa_config || {}), ...body } });
  }

  if (subPath === 'marts') {
    return jsonRes({ success: true, marts: martData.marts || [] });
  }

  if (subPath === 'group-buys') {
    if (method === 'GET') return jsonRes({ success: true, group_buys: martData.group_buys || [] });
    return jsonRes({ success: true, campaign: { campaign_id: nextMonotonicId('mgb'), ...body, approval_status: 'PENDING_ADMIN' } }, 201);
  }

  if (subPath === 'group-buys/join') {
    return jsonRes({ success: true, campaign_id: body.campaign_id });
  }

  if (subPath === 'facilities') {
    return jsonRes({ success: true, facilities: martData.facilities || [] });
  }

  if (subPath === 'facilities/register') {
    const name = String(body.facility_name || '').trim();
    const phone = String(body.phone || '').trim();
    const address = String(body.address || '').trim();
    if (!name || !phone || !address) {
      return jsonRes({ success: false, error: '기관명, 연락처, 배송 주소를 모두 입력해 주세요.' }, 400);
    }
    return jsonRes({
      success: true,
      facility: {
        request_id: nextMonotonicId('fapp'),
        facility_id: '',
        facility_name: name,
        facility_type: body.facility_type || 'SENIOR_CENTER',
        phone,
        address,
        status: 'PENDING_APPROVAL'
      }
    }, 201);
  }

  if (subPath === 'facilities/decide') {
    return jsonRes({ success: true, facility: { ...body } });
  }

  if (subPath === 'b2b/login') {
    const list = Array.isArray(martData.facilities) ? martData.facilities : [];
    const fid = String(body.facility_id || '').trim().toUpperCase();
    const normPhone = String(body.phone || '').replace(/[^0-9]/g, '');
    const found = list.find(f =>
      (fid && String(f.facility_id || '').toUpperCase() === fid)
      || (normPhone && String(f.phone || '').replace(/[^0-9]/g, '') === normPhone)
    );
    if (!found) return jsonRes({ success: false, error: '등록된 기관 정보를 찾을 수 없습니다.' }, 400);
    if (found.status === 'PENDING_APPROVAL') return jsonRes({ success: false, error: '마트 관리자 승인 대기 중인 기관입니다.' }, 400);
    if (found.status === 'REJECTED') return jsonRes({ success: false, error: '가입이 반려된 기관입니다.' }, 400);
    return jsonRes({ success: true, facility: found });
  }

  if (subPath === 'prices/batch') {
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const cat = d1 ? await d1.getCatalog() : { products: martData.products || [] };
    const workData = {
      products: (cat.products || []).map(p => ({ ...p, barcode: p.barcode || p.barcode_sku || '' })),
      upload_history: []
    };
    let batchOut;
    try {
      batchOut = applyDailyPriceBatchToData(workData, {
        rows,
        mode: body.mode || 'PARTIAL',
        source_name: body.source_name || 'daily_price.csv'
      });
    } catch (err) {
      return jsonRes({ success: false, error: err?.message || '시세 일괄 처리 오류' }, 400);
    }
    const { shouldSave, result } = batchOut;
    const snapRecord = workData.upload_history[0];
    const snapshotItems = snapRecord?.snapshot_products || [];
    if (d1 && shouldSave) {
      const prevMap = new Map(snapshotItems.map(s => [s.id, s]));
      for (const p of workData.products) {
        const prev = prevMap.get(p.id);
        if (!prev) continue;
        if (prev.cost_price !== p.cost_price || prev.regular_price !== p.regular_price
          || prev.sale_price !== p.sale_price || prev.stock_qty !== p.stock_qty
          || prev.online_publish_status !== p.online_publish_status) {
          await d1.upsertProduct(p);
        }
      }
    }
    let snapshotKey = null;
    if (shouldSave && env?.MEDIA_PRIVATE) {
      snapshotKey = buildPrivateEvidenceKey({
        domain: 'MART',
        tenantUid: tenantMartId,
        evidenceType: 'snapshots',
        mediaId: result.batch_id,
        ext: 'json'
      });
      await env.MEDIA_PRIVATE.put(snapshotKey, JSON.stringify(snapshotItems), {
        httpMetadata: { contentType: 'application/json' }
      });
    }
    if (d1 && shouldSave) {
      await d1.recordPriceUploadBatch({
        batch_id: result.batch_id,
        mode: body.mode || 'PARTIAL',
        total_rows: rows.length,
        updated_count: result.success_count,
        error_count: result.error_count,
        sold_out_count: result.synced_suspended_count,
        snapshot_r2_key: snapshotKey,
        snapshot: snapshotKey ? undefined : snapshotItems
      });
      await audit('PRICE_BATCH_UPLOAD', 'PRICE_BATCH', result.batch_id, {
        mode: body.mode || 'PARTIAL',
        updated_count: result.success_count,
        error_count: result.error_count
      });
    }
    return jsonRes({ success: true, snapshot_r2_key: snapshotKey, ...result });
  }

  if (subPath === 'prices/history') {
    if (d1) {
      const history = await d1.getPriceUploadBatches(20);
      return jsonRes({ success: true, history });
    }
    return jsonRes({ success: true, history: martData.upload_history || [] });
  }

  if (subPath === 'prices/rollback') {
    const batchId = String(body?.batch_id || '').trim();
    if (!batchId) return jsonRes({ success: false, error: 'batch_id가 필요합니다.' }, 400);
    let restoredCount = 0;
    if (d1) {
      const batch = await d1.getPriceUploadBatchById(batchId);
      if (!batch) return jsonRes({ success: false, error: '롤백할 업로드 이력을 찾을 수 없습니다.' }, 404);
      let snap = [];
      if (batch.snapshot_r2_key && env?.MEDIA_PRIVATE) {
        const obj = await env.MEDIA_PRIVATE.get(batch.snapshot_r2_key);
        if (obj) snap = JSON.parse(await obj.text() || '[]');
      } else if (batch.snapshot_json) {
        snap = JSON.parse(batch.snapshot_json || '[]');
      }
      for (const item of (Array.isArray(snap) ? snap : [])) {
        if (!item?.id) continue;
        await d1.upsertProduct(item);
        restoredCount += 1;
      }
      await d1.markPriceUploadBatchRolledBack(batchId);
      await audit('PRICE_BATCH_ROLLBACK', 'PRICE_BATCH', batchId, { restored_count: restoredCount });
    }
    return jsonRes({ success: true, batch_id: batchId, restored_count: restoredCount, rolled_back_at: new Date().toISOString() });
  }

  return null;
}
