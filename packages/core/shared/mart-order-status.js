/**
 * AITIP Mart - Order & Delivery Status SSOT (Single Source of Truth, ESM)
 * 주문(orders.js) · 피킹(picking.js) · 포장/배송(boxing.js) · 소비자 PWA · 기관 B2B 공통 규격
 * 상태 추가/변경 시 이 파일 1곳만 수정하면 전사 마트 화면에 일관 반영됩니다.
 */

export const MART_ORDER_STATUS = {
  REQUESTED: {
    code: 'REQUESTED',
    label: '신규 접수',
    pill: 'mc-pill-amber',
    tone: '#b45309',
    next: 'PICKING',
    nextLabel: '피킹 시작',
    stepIndex: 0
  },
  PICKING: {
    code: 'PICKING',
    label: '피킹 중',
    pill: 'mc-pill-blue',
    tone: '#0369a1',
    next: 'PACKED',
    nextLabel: '포장 완료',
    stepIndex: 1
  },
  PACKED: {
    code: 'PACKED',
    label: '포장 완료',
    pill: 'mc-pill-green',
    tone: '#007749',
    next: 'DISPATCHED',
    nextLabel: '배송 출발',
    stepIndex: 2
  },
  DISPATCHED: {
    code: 'DISPATCHED',
    label: '배송 중',
    pill: 'mc-pill-blue',
    tone: '#1d4ed8',
    next: 'DELIVERED',
    nextLabel: '배송 완료',
    stepIndex: 2
  },
  DELIVERED: {
    code: 'DELIVERED',
    label: '배송 완료',
    pill: 'mc-pill-gray',
    tone: '#475569',
    next: '',
    nextLabel: '',
    stepIndex: 3
  },
  CANCELLED: {
    code: 'CANCELLED',
    label: '주문 취소',
    pill: 'mc-pill-red',
    tone: '#b91c1c',
    next: '',
    nextLabel: '',
    stepIndex: -1
  }
};

export const MART_ORDER_TIMELINE = ['REQUESTED', 'PICKING', 'PACKED', 'DISPATCHED', 'DELIVERED'];

export function getMartOrderStatusMeta(status = '') {
  const raw = String(status || '').toUpperCase();
  const key = raw === 'BOXING' ? 'PACKED' : raw === 'COMPLETED' ? 'DELIVERED' : raw;
  return MART_ORDER_STATUS[key] || {
    code: key || 'UNKNOWN',
    label: key || '확인 필요',
    pill: 'mc-pill-gray',
    tone: '#64748b',
    next: '',
    nextLabel: '',
    stepIndex: 0
  };
}
