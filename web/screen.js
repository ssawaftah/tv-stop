'use strict';

const azkarGroups = {
  general: ['أذكار متنوعة', 'miscellaneous_azkar'],
  morning: ['أذكار الصباح', 'morning_azkar'],
  evening: ['أذكار المساء', 'evening_azkar'],
  prayer: ['أذكار بعد الصلاة', 'prayer_later_azkar']
};
const azkarFallback = [
  { text: 'سبحان الله وبحمده\nسبحان الله العظيم', source: 'صحيح البخاري 6406 وصحيح مسلم 2694' },
  { text: 'لا حول ولا قوة إلا بالله', source: 'صحيح البخاري 6384 وصحيح مسلم 2704' },
  { text: 'أستغفر الله وأتوب إليه', source: 'صحيح البخاري 6307' }
];
const defaultScreen = { city: null, brightness: 100, weather: true, player: true, azkar: 'general', interval: 25, dhikr: 0, revision: 0 };
const screenConfigUrl = 'https://raw.githubusercontent.com/ssawaftah/tv-stop/main/screen/settings.json';
let screenConfig = defaultScreen;
let azkarIndex = 0;
let dhikrPage = 0;
let dhikrPages = [];
let azkarTimer;
let azkarData = stored('azkar-data', {});
let screenRequest;

function readScreenSettings(raw) {
  if (!raw || raw.schema !== 1) return null;
  return {
    city: Number.isInteger(raw.city) && cities[raw.city] ? raw.city : null,
    brightness: Number.isInteger(raw.brightness) && raw.brightness >= 55 && raw.brightness <= 100 ? raw.brightness : 100,
    weather: raw.weather !== false,
    player: raw.player !== false,
    azkar: Object.prototype.hasOwnProperty.call(azkarGroups, raw.azkar) ? raw.azkar : 'general',
    interval: [15, 25, 45, 60, 0].includes(raw.interval) ? raw.interval : 25,
    dhikr: Number.isInteger(raw.dhikr) && raw.dhikr >= 0 && raw.dhikr < 1000 ? raw.dhikr : 0,
    revision: typeof raw.revision === 'number' ? raw.revision : 0
  };
}

function currentAzkar() {
  const [label, group] = azkarGroups[screenConfig.azkar];
  const items = azkarData[group];
  return items?.length ? { label, cards: items } : { label: 'أذكار مختارة', cards: azkarFallback };
}

function fitDhikr(value) {
  const target = element('dhikr-text');
  target.classList.remove('compact');
  target.textContent = value;
  const fits = () => target.scrollHeight <= target.clientHeight;
  if (fits()) return [value];

  target.classList.add('compact');
  if (fits()) return [value];

  const words = value.match(/\S+\s*/gu) || [value];
  const pages = [];
  for (let offset = 0; offset < words.length;) {
    let first = 1;
    let last = words.length - offset;
    let count = 1;
    while (first <= last) {
      const test = Math.floor((first + last) / 2);
      target.textContent = words.slice(offset, offset + test).join('').trim();
      if (fits()) {
        count = test;
        first = test + 1;
      } else {
        last = test - 1;
      }
    }
    pages.push(words.slice(offset, offset + count).join('').trim());
    offset += count;
  }
  return pages;
}

function renderDhikr(lastPage = false) {
  const { label, cards } = currentAzkar();
  const card = cards[azkarIndex % cards.length];
  dhikrPages = fitDhikr(card.text);
  dhikrPage = lastPage ? dhikrPages.length - 1 : Math.min(dhikrPage, dhikrPages.length - 1);
  text('dhikr-category', label);
  text('dhikr-text', dhikrPages[dhikrPage]);
  const detail = card.source || (card.count > 1 ? 'التكرار ' + arabic.format(card.count) : '');
  const page = dhikrPages.length > 1 ? arabic.format(dhikrPage + 1) + ' / ' + arabic.format(dhikrPages.length) : '';
  text('dhikr-meta', [detail, page].filter(Boolean).join(' · '));
  element('previous-dhikr').setAttribute('aria-label', dhikrPage > 0 ? 'الصفحة السابقة من الذكر' : 'الذكر السابق');
  element('next-dhikr').setAttribute('aria-label', dhikrPage + 1 < dhikrPages.length ? 'الصفحة التالية من الذكر' : 'الذكر التالي');
}

function stepDhikr(change) {
  const page = dhikrPage + change;
  if (page >= 0 && page < dhikrPages.length) {
    dhikrPage = page;
    renderDhikr();
    return;
  }
  const { cards } = currentAzkar();
  azkarIndex = (azkarIndex + change + cards.length) % cards.length;
  dhikrPage = 0;
  renderDhikr(change < 0);
}

function applyScreenSettings(raw) {
  const next = readScreenSettings(raw);
  if (!next || JSON.stringify(next) === JSON.stringify(screenConfig)) return;
  if (next.city !== null && (next.city !== screenConfig.city || next.revision !== screenConfig.revision) && city !== cities[next.city]) {
    city = cities[next.city];
    tick();
    refreshWeather();
  }
  const playerHidden = !next.player;
  if (playerHidden && !audio.paused) audio.pause();
  const main = document.querySelector('main');
  const focusInPlayer = document.querySelector('.player').contains(document.activeElement);
  main.classList.toggle('hide-player', playerHidden);
  main.classList.toggle('hide-weather', !next.weather);
  if (playerHidden && focusInPlayer) element('next-dhikr').focus();
  document.documentElement.style.setProperty('--shade', next.brightness / 100);
  const changeDhikr = next.azkar !== screenConfig.azkar || next.dhikr !== screenConfig.dhikr || next.revision !== screenConfig.revision;
  const changeInterval = next.interval !== screenConfig.interval;
  screenConfig = next;
  if (changeDhikr) {
    azkarIndex = next.dhikr;
    dhikrPage = 0;
    renderDhikr();
  }
  if (changeInterval) restartDhikrTimer();
}

function restartDhikrTimer() {
  clearInterval(azkarTimer);
  if (!screenConfig.interval) return;
  azkarTimer = setInterval(() => {
    if (!document.hidden && element('overlay').hidden) stepDhikr(1);
  }, screenConfig.interval * 1000);
}

async function refreshAzkar() {
  try {
    const data = await json('https://quran.yousefheiba.com/api/azkar');
    const normalized = {};
    for (const [, key] of Object.values(azkarGroups)) {
      const items = Array.isArray(data[key]) ? data[key] : [];
      normalized[key] = items.filter(item => typeof item?.text === 'string' && item.text.trim()).map(item => ({
        text: item.text.trim(),
        count: Number(item.count) || 1
      }));
    }
    if (!Object.values(normalized).some(items => items.length)) return;
    normalized.miscellaneous_azkar.unshift(...azkarFallback);
    azkarData = normalized;
    dhikrPage = 0;
    save('azkar-data', azkarData);
    renderDhikr();
  } catch (error) { /* The cached or bundled collection remains available. */ }
}

function refreshScreenControl() {
  if (screenRequest) return;
  screenRequest = json(screenConfigUrl + '?period=' + Math.floor(Date.now() / 15000), { cache: 'no-store' }).then(raw => {
    if (!readScreenSettings(raw)) return;
    applyScreenSettings(raw);
    save('screen-settings', raw);
  }).catch(() => {}).finally(() => { screenRequest = null; });
}

function startScreenControls() {
  applyScreenSettings(stored('screen-settings', null));
  renderDhikr();
  restartDhikrTimer();
  element('previous-dhikr').onclick = () => { stepDhikr(-1); restartDhikrTimer(); };
  element('next-dhikr').onclick = () => { stepDhikr(1); restartDhikrTimer(); };
  window.addEventListener('resize', () => renderDhikr());
  if (document.fonts) document.fonts.ready.then(() => renderDhikr());
  refreshAzkar();
  refreshScreenControl();
  setInterval(refreshScreenControl, 15000);
}
