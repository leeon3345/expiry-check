import { toISO, parseExpiry, daysLeft, bucket, cleanBarcode, isCode, last4, findName, prune, parseCorners, DEFAULT_CORNERS } from './core.js';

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
// 코너 목록이 없던 때의 기록에 있는 코너도 목록에 넣는다.
state.corners ??= parseCorners([...DEFAULT_CORNERS, ...state.items.map((i) => i.corner)].join('\n'));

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
}

/** 고른 코너는 다음 상품에도 유지한다. 다시 누르면 선택 해제. */
function renderCorners() {
  if (!state.corners.includes(state.corner)) state.corner = '';
  $('corners').replaceChildren(...state.corners.map((corner, index) => {
    const chip = el('button', `${index + 1} ${corner}`);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(corner === state.corner));
    chip.addEventListener('click', () => {
      state.corner = state.corner === corner ? '' : corner;
      save();
      renderCorners();
    });
    return chip;
  }));
}

function onBarcode() {
  const code = cleanBarcode($('barcode').value);
  $('last4').textContent = isCode(code) ? `끝 4자리 ${last4(code)}` : '';
  $('name').value = findName(state.products, code);
}

// 스캔 도구는 누를 때 불러온다. 실패해도 직접 입력은 계속 된다.
const DETECTOR_URL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.6/ponyfill/+esm';
let detectorPromise = null;

function getDetector() {
  detectorPromise ??= import(DETECTOR_URL)
    .then(({ BarcodeDetector }) => new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }))
    .catch((error) => { detectorPromise = null; throw error; });
  return detectorPromise;
}

function accept(code) {
  $('barcode').value = code;
  onBarcode();
  navigator.vibrate?.(80);
  const known = $('name').value;
  say(known ? `${known} · 소비기한을 입력해 주세요.` : '처음 보는 상품이에요. 이름을 한 번만 입력해 주세요.');
  $(known ? 'expiry' : 'name').focus();
}

let session = null; // 켜져 있는 카메라 하나

/** 지원하는 기기에서만 자동 초점과 확대를 켠다. 확대하면 떨어져서 찍을 수 있어 초점이 잘 맞는다. */
async function tuneCamera(track) {
  const can = track.getCapabilities?.() ?? {};
  const apply = (setting) => track.applyConstraints({ advanced: [setting] });
  if (can.focusMode?.includes('continuous')) await apply({ focusMode: 'continuous' }).catch(() => {});
  if (!can.zoom || can.zoom.max < 2) return;
  const button = $('zoom');
  let zoom = 1;
  const set = async (next) => {
    try {
      await apply({ zoom: next });
      zoom = next;
    } catch { /* 확대를 못 하면 그대로 둔다 */ }
    button.textContent = zoom === 2 ? '확대 끄기' : '2배 확대';
  };
  await set(2);
  button.onclick = () => set(zoom === 2 ? 1 : 2);
  button.hidden = false;
}

function stopScan() {
  session?.stream?.getTracks().forEach((track) => track.stop());
  session = null;
  $('video').srcObject = null;
  $('camera').hidden = true;
  $('zoom').hidden = true;
  $('scan').hidden = false;
}

async function startScan() {
  if (session) return;
  const current = {};
  session = current;
  $('scan').hidden = true;
  $('camera').hidden = false;
  say('카메라를 준비하고 있어요.');
  try {
    const detector = await getDetector();
    if (session !== current) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    if (session !== current) return stream.getTracks().forEach((track) => track.stop());
    current.stream = stream;
    const video = $('video');
    video.srcObject = stream;
    await video.play();
    await tuneCamera(stream.getVideoTracks()[0]);
    if (session !== current) return;
    say('15~25cm 떨어뜨리고, 반사되면 살짝 기울여 주세요.');
    while (session === current) {
      const [found] = await detector.detect(video);
      if (session !== current) return;
      if (found) {
        stopScan();
        return accept(found.rawValue);
      }
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  } catch {
    if (session !== current) return;
    stopScan();
    say('실시간 스캔을 시작할 수 없어요. 사진으로 찍거나 번호를 직접 입력해 주세요.');
  }
}

async function scanPhoto() {
  const file = $('photo').files[0];
  $('photo').value = '';
  if (!file) return;
  stopScan();
  say('사진에서 바코드를 찾고 있어요.');
  try {
    const [found] = await (await getDetector()).detect(file);
    if (found) return accept(found.rawValue);
    say('바코드를 못 찾았어요. 다시 찍거나 끝 4자리를 직접 입력해 주세요.');
  } catch {
    say('사진을 읽지 못했어요. 번호를 직접 입력해 주세요.');
  }
}

$('scan').addEventListener('click', startScan);
$('stop').addEventListener('click', () => { stopScan(); say(''); });
$('photo').addEventListener('change', scanPhoto);
document.addEventListener('visibilitychange', () => { if (document.hidden) stopScan(); });
$('barcode').addEventListener('input', onBarcode);
$('picker').addEventListener('change', () => { $('expiry').value = $('picker').value; });
$('search').addEventListener('input', render);

$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const barcode = cleanBarcode($('barcode').value);
  const name = $('name').value.trim();
  const corner = state.corner;
  const expiry = parseExpiry($('expiry').value);
  if (!isCode(barcode)) return say('바코드 전체 번호(8~14자리)나 끝 4자리를 입력해 주세요.');
  if (!name) return say('상품명을 입력해 주세요.');
  if (!expiry) return say('소비기한을 확인해 주세요. 예: 270115');
  if (state.items.some((i) => i.barcode === barcode && i.expiry === expiry && i.corner === corner)) {
    return say('같은 상품과 날짜가 이미 있어요.');
  }

  state.products[barcode] = name;
  state.items.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, barcode, name, corner, expiry });
  if (!save()) return;

  for (const id of ['barcode', 'name', 'expiry', 'picker']) $(id).value = '';
  $('last4').textContent = '';
  say(`저장했어요: ${name} ${expiry}`);
  render();
});

$('cornerSave').addEventListener('click', () => {
  state.corners = parseCorners($('cornerText').value);
  renderCorners();
  if (save()) say('코너를 저장했어요.');
  $('cornerText').value = state.corners.join('\n');
  $('cornerText').closest('details').open = false;
});

$('cornerText').value = state.corners.join('\n');
renderCorners();
save();
render();
