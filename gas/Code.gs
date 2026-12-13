/**
 * morning-bus 프록시 (Google Apps Script 웹 앱)
 *
 * 1) 아래 SERVICE_KEY 에 공공데이터포털 "디코딩(Decoding)" 키를 붙여넣거나,
 *    [프로젝트 설정 > 스크립트 속성]에 SERVICE_KEY 이름으로 저장하세요(권장).
 * 2) [배포 > 새 배포 > 유형: 웹 앱] / 실행: 나 / 액세스: 모든 사용자 → 배포
 * 3) 발급된 .../exec URL 을 index.html 의 GAS_URL 에 넣으세요.
 */

const SERVICE_KEY = 'PASTE_YOUR_DECODING_KEY_HERE';
const DEFAULT_ARS_ID = '24441';
const DEFAULT_ROUTES = ['231', '3313'];
const CACHE_SECONDS = 30; // 1분 간격 조회 기준, 여러 기기가 동시에 조회해도 API 호출을 줄이기 위한 캐시

function getKey_() {
  const prop = PropertiesService.getScriptProperties().getProperty('SERVICE_KEY');
  return (prop && prop.trim()) || SERVICE_KEY;
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const arsId = String(p.arsId || DEFAULT_ARS_ID).replace(/[^0-9]/g, '');
  const routes = p.routes ? String(p.routes).split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_ROUTES;
  const cacheKey = 'st_' + arsId + '_' + routes.join('_');
  const cache = CacheService.getScriptCache();

  const cached = cache.get(cacheKey);
  if (cached) return json_(cached);

  let out;
  try {
    out = JSON.stringify(fetchArrivals_(arsId, routes));
    cache.put(cacheKey, out, CACHE_SECONDS);
  } catch (err) {
    out = JSON.stringify({ ok: false, error: String(err && err.message || err), ts: Date.now() });
  }
  return json_(out);
}

function fetchArrivals_(arsId, routes) {
  const key = getKey_();
  if (!key || key.indexOf('PASTE_') === 0) throw new Error('SERVICE_KEY 미설정');

  const url = 'http://ws.bus.go.kr/api/rest/stationinfo/getStationByUid'
    + '?serviceKey=' + encodeURIComponent(key)
    + '&arsId=' + arsId
    + '&resultType=json';

  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const code = res.getResponseCode();
  const text = res.getContentText('UTF-8');
  if (code !== 200) throw new Error('API HTTP ' + code);

  let data;
  try { data = JSON.parse(text); }
  catch (e) { throw new Error('API 응답 파싱 실패: ' + text.slice(0, 200)); }

  const header = data.msgHeader || {};
  if (String(header.headerCd) !== '0' && String(header.headerCd) !== '4') {
    // 0: 정상, 4: 결과 없음
    throw new Error('API 오류(' + header.headerCd + '): ' + header.headerMsg);
  }

  let items = (data.msgBody && data.msgBody.itemList) || [];
  if (!Array.isArray(items)) items = [items];

  const buses = items
    .filter(it => routes.indexOf(String(it.rtNm)) !== -1)
    .map(it => ({
      rtNm: String(it.rtNm),
      stNm: it.stNm,
      staOrd: num_(it.staOrd),
      first: vehicle_(it, '1'),
      second: vehicle_(it, '2')
    }));

  return { ok: true, ts: Date.now(), arsId: arsId, buses: buses };
}

function vehicle_(it, n) {
  return {
    arrmsg: it['arrmsg' + n] || '',
    stationNm: it['stationNm' + n] || '',
    traTime: num_(it['traTime' + n]),   // 도착예정 (초)
    vehId: it['vehId' + n] || '',
    plainNo: it['plainNo' + n] || '',
    sectOrd: num_(it['sectOrd' + n]),
    isArrive: it['isArrive' + n] || '0',
    isLast: it['isLast' + n] || '0'
  };
}

function num_(v) {
  const n = parseInt(v, 10);
  return isNaN(n) ? null : n;
}

function json_(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

/** 편집기에서 실행해 동작 확인용 */
function testFetch() {
  Logger.log(JSON.stringify(fetchArrivals_(DEFAULT_ARS_ID, DEFAULT_ROUTES), null, 2));
}
