import { toISO, parseExpiry, daysLeft, bucket, cleanBarcode, isBarcode, last4, prune } from './core.js';

const KEY = 'expiry-check:v1';
const $ = (id) => document.getElementById(id);
const today = () => toISO(new Date());

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data) return data;
  } catch { /* 깨진 저장값은 새로 시작 */ }
  return { items: [], products: {}, corner: '' };
}

const state = load();
state.items = prune(state.items, today());

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    say('저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.');
    return false;
  }
}

const say = (text) => { $('message').textContent = text; };

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

const LABELS = { expired: '기한 지남', today: '오늘 폐기', week: '7일 이내', later: '그 이후' };

function render() {
  const query = $('search').value.trim().toLowerCase();
  const now = today();
  const shown = state.items
    .filter((i) => !query || [i.name, i.corner, last4(i.barcode)].some((v) => v.toLowerCase().includes(query)))
    .sort((a, b) => a.expiry.localeCompare(b.expiry));

  const list = $('list');
  list.replaceChildren();
  for (const [key, label] of Object.entries(LABELS)) {
    const group = shown.filter((i) => bucket(i.expiry, now) === key);
    if (!group.length) continue;
    list.append(el('h2', `${label} ${group.length}`, key));
    for (const item of group) {
      const row = el('article', '', `item ${key}`);
      const info = el('div');
      const left = daysLeft(item.expiry, now);
      info.append(
        el('strong', item.name),
        el('span', `${item.expiry} (${left < 0 ? `${-left}일 지남` : `D-${left}`})${item.corner ? ` · ${item.corner}` : ''}`),
      );
      const done = el('button', '삭제');
      done.type = 'button';
      done.addEventListener('click', () => {
        if (!confirm(`${item.name} (${item.expiry}) 기록을 지울까요?`)) return;
        state.items = state.items.filter((i) => i.id !== item.id);
        save();
        render();
      });
      row.append(el('b', last4(item.barcode), 'code'), info, done);
      list.append(row);
    }
  }
  if (!shown.length) list.append(el('p', query ? '검색 결과가 없어요.' : '등록한 상품이 없어요.', 'note'));

  $('corners').replaceChildren(
    ...[...new Set(state.items.map((i) => i.corner).filter(Boolean))].map((c) => new Option(c)),
  );
}

function onBarcode() {
  const code = cleanBarcode($('barcode').value);
  $('last4').textContent = isBarcode(code) ? `끝 4자리 ${last4(code)}` : '';
  $('name').value = state.products[code] ?? '';
}

let scanner = null;

async function stopScan() {
  const current = scanner;
  scanner = null;
  $('stop').hidden = true;
  $('scan').hidden = false;
  if (!current) return;
  try { await current.stop(); current.clear(); } catch { /* 이미 멈춤 */ }
}

async function startScan() {
  if (scanner) return;
  if (!window.Html5Qrcode) return say('스캔 도구를 불러오지 못했어요. 번호를 직접 입력해 주세요.');
  const F = window.Html5QrcodeSupportedFormats;
  const current = new window.Html5Qrcode('reader', {
    formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E],
    verbose: false,
  });
  scanner = current;
  $('scan').hidden = true;
  $('stop').hidden = false;
  say('');
  try {
    await current.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 150 } }, async (text) => {
      if (scanner !== current) return; // 같은 바코드가 연달아 읽힌 경우
      await stopScan();
      $('barcode').value = text;
      onBarcode();
      navigator.vibrate?.(80);
      $($('name').value ? 'expiry' : 'name').focus();
    });
    // 카메라가 켜지는 동안 닫기를 누른 경우
    if (scanner !== current) await current.stop();
  } catch {
    if (scanner === current) {
      await stopScan();
      say('카메라를 열 수 없어요. 권한을 허용하거나 번호를 직접 입력해 주세요.');
    }
  }
}

$('scan').addEventListener('click', startScan);
$('stop').addEventListener('click', stopScan);
$('barcode').addEventListener('input', onBarcode);
$('picker').addEventListener('change', () => { $('expiry').value = $('picker').value; });
$('search').addEventListener('input', render);

$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const barcode = cleanBarcode($('barcode').value);
  const name = $('name').value.trim();
  const corner = $('corner').value.trim();
  const expiry = parseExpiry($('expiry').value);
  if (!isBarcode(barcode)) return say('바코드 번호는 숫자 8~14자리예요.');
  if (!name) return say('상품명을 입력해 주세요.');
  if (!expiry) return say('소비기한을 확인해 주세요. 예: 270115');
  if (state.items.some((i) => i.barcode === barcode && i.expiry === expiry && i.corner === corner)) {
    return say('같은 상품과 날짜가 이미 있어요.');
  }

  state.products[barcode] = name;
  state.corner = corner;
  state.items.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, barcode, name, corner, expiry });
  if (!save()) return;

  for (const id of ['barcode', 'name', 'expiry', 'picker']) $(id).value = '';
  $('last4').textContent = '';
  say(`저장했어요: ${name} ${expiry}`);
  render();
});

$('corner').value = state.corner;
save();
render();
