// 화면과 분리한 날짜·바코드 계산. 날짜는 'YYYY-MM-DD' 문자열(기기 현지 날짜)로 다룬다.

const pad = (n) => String(n).padStart(2, '0');

export const toISO = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** '261231', '2026.12.31' 같은 입력을 'YYYY-MM-DD'로. 없는 날짜면 null. */
export function parseExpiry(input) {
  const digits = String(input).replace(/\D/g, '');
  if (digits.length !== 6 && digits.length !== 8) return null;
  const full = digits.length === 6 ? `20${digits}` : digits;
  const y = Number(full.slice(0, 4));
  const m = Number(full.slice(4, 6));
  const d = Number(full.slice(6, 8));
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toISO(date);
}

export function daysLeft(expiry, today) {
  const utc = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(expiry) - utc(today)) / 86400000);
}

/** 목록에서 묶는 기준 */
export function bucket(expiry, today) {
  const n = daysLeft(expiry, today);
  if (n < 0) return 'expired';
  if (n === 0) return 'today';
  if (n <= 7) return 'week';
  return 'later';
}

export const cleanBarcode = (input) => String(input).replace(/\D/g, '');
export const isBarcode = (code) => /^\d{8,14}$/.test(code);
/** 바코드가 안 찍힐 때는 끝 4자리만으로도 등록한다. */
export const isCode = (code) => code.length === 4 ? /^\d{4}$/.test(code) : isBarcode(code);
export const last4 = (code) => code.slice(-4);

/** 저장해 둔 상품명. 끝 4자리 입력은 이름이 하나로 좁혀질 때만 채운다. */
export function findName(products, code) {
  if (products[code]) return products[code];
  if (code.length !== 4) return '';
  const names = new Set(Object.keys(products).filter((k) => k.endsWith(code)).map((k) => products[k]));
  return names.size === 1 ? [...names][0] : '';
}

export const DEFAULT_CORNERS = ['유제품', '음료', '간편식', '라면', '과자', '껌·사탕', '기타'];

/** 한 줄에 하나씩 적은 코너 목록. 순서가 곧 번호다. */
export const parseCorners = (text) => [...new Set(text.split('\n').map((c) => c.trim()).filter(Boolean))];

/** 소비기한이 2개월 넘게 지난 기록은 지운다. */
export function prune(items, today) {
  const [y, m, d] = today.split('-').map(Number);
  // 2개월 전 달에 같은 날짜가 없으면 그 달의 말일
  const lastDay = new Date(y, m - 2, 0).getDate();
  const cutoff = toISO(new Date(y, m - 3, Math.min(d, lastDay)));
  return items.filter((item) => item.expiry >= cutoff);
}
