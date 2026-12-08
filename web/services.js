'use strict';

const cities = [
  { name: 'مادبا', lat: 31.7167, lon: 35.8 },
  { name: 'عمّان', lat: 31.95, lon: 35.93 },
  { name: 'إربد', lat: 32.56, lon: 35.85 },
  { name: 'العقبة', lat: 29.53, lon: 35.01 }
];

const prayerNames = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const dayMs = 86400000;

function prayerMinutes(date, city) {
  const rad = Math.PI / 180;
  const days = date.getTime() / dayMs - 10957;
  const anomaly = (357.529 + 0.98560028 * days) * rad;
  const meanLongitude = (280.459 + 0.98564736 * days) % 360;
  const longitude = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * rad;
  const tilt = (23.439 - 0.00000036 * days) * rad;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(longitude));
  const rightAscension = Math.atan2(Math.cos(tilt) * Math.sin(longitude), Math.cos(longitude)) / rad;
  const equation = ((meanLongitude - rightAscension + 540) % 360) - 180;
  const latitude = city.lat * rad;
  const noon = 900 - 4 * (city.lon + equation);
  const angle = altitude => 4 * Math.acos((Math.sin(altitude) - Math.sin(latitude) * Math.sin(declination)) /
    (Math.cos(latitude) * Math.cos(declination))) / rad;
  const twilight = angle(-18 * rad);
  const asr = Math.atan(1 / (1 + Math.tan(Math.abs(latitude - declination))));
  return [noon - twilight, noon, noon + angle(asr), noon + angle(-0.833 * rad) + 6, noon + twilight].map(Math.round);
}

function stored(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : JSON.parse(value);
  } catch (error) {
    return fallback;
  }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* Storage can be disabled. */ }
}

async function json(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function getWeather(city) {
  return json('https://api.open-meteo.com/v1/forecast?latitude=' + city.lat + '&longitude=' + city.lon +
    '&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Asia%2FAmman&forecast_days=5');
}

function describeWeather(code, isDay) {
  if (code === 0) return [isDay === 0 ? '☾' : '☀', 'صافٍ'];
  if (code < 3) return ['⛅', 'غائم جزئيًا'];
  if (code === 3) return ['☁', 'غائم'];
  if (code < 50) return ['≋', 'ضباب'];
  if (code >= 95) return ['ϟ', 'عواصف رعدية'];
  if ((code >= 71 && code <= 77) || code >= 85) return ['❄', 'ثلوج'];
  return ['☂', 'أمطار'];
}

let quranRequest;
function getQuran() {
  if (!quranRequest) {
    const base = 'https://www.mp3quran.net/api/v3/';
    quranRequest = Promise.all([json(base + 'reciters?language=ar'), json(base + 'suwar?language=ar')])
      .then(([readers, chapters]) => {
        if (!readers.reciters.length || !chapters.suwar.length) throw new Error('Empty Quran catalogue');
        const catalogue = { readers: readers.reciters, chapters: chapters.suwar };
        save('quran-catalogue', catalogue);
        return catalogue;
      })
      .catch(error => {
        quranRequest = null;
        const cached = stored('quran-catalogue', null);
        if (cached) return cached;
        throw error;
      });
  }
  return quranRequest;
}

function trackUrl(moshaf, chapter) {
  const server = new URL(moshaf.server);
  if (server.protocol !== 'https:') throw new Error('Invalid audio server');
  return server.href.replace(/\/?$/, '/') + String(chapter).padStart(3, '0') + '.mp3';
}
