'use strict';

const element = id => document.getElementById(id);
const tv = location.search.indexOf('tv=1') !== -1;
const dream = location.search.indexOf('dream=1') !== -1;
const wallpapers = [
  ['IMG_3395.jpeg', 'القمر الكبير'],
  ['IMG_3393.jpeg', 'رحلة إلى الوادي'],
  ['IMG_3394.jpeg', 'كوخ البحيرة'],
  ['IMG_3392.jpeg', 'قطط تحت السماء'],
  ['IMG_3387.jpeg', 'الفارس وحقل الخزامى'],
  ['IMG_3391.jpeg', 'تخييم تحت النجوم']
];
const wallpaperPath = name => 'assets/backgrounds/' + name;
let background = wallpapers.some(item => item[0] === stored('background', '')) ? stored('background', '') : wallpapers[2][0];
let city = cities[stored('city', 0)] || cities[0];
let weatherSequence = 0;
let prayerDay = '';
let prayerTimes = [];
let tomorrowFajr = 0;
let restoreFocus;
let onClose;
let catalogue;
let track;
const defaultRecitation = { reader: 92, edition: 92, chapter: 1 };
const fatihaVerses = [1, 2, 3, 4, 5, 6, 7];
const audio = element('audio');
const playButton = element('play');
const seek = element('seek');
const audioStatus = element('audio-status');
const arabic = new Intl.NumberFormat('ar-JO', { useGrouping: false });
const dateFormat = new Intl.DateTimeFormat('ar-JO', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const weekdayFormat = new Intl.DateTimeFormat('ar-JO', { timeZone: 'UTC', weekday: 'short' });

function node(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}

function text(id, value) {
  element(id).textContent = value;
}

function timeLabel(minutes) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

function tick() {
  const now = new Date(Date.now() + 3 * 3600000);
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  const key = city.name + midnight;
  text('clock', timeLabel(minute));
  if (key !== prayerDay) {
    prayerDay = key;
    text('date', dateFormat.format(now));
    text('place', city.name + '، الأردن');
    prayerTimes = prayerMinutes(new Date(midnight), city);
    tomorrowFajr = prayerMinutes(new Date(midnight + dayMs), city)[0];
    const list = element('prayers');
    list.textContent = '';
    prayerTimes.forEach((time, index) => {
      const item = node('div', prayerNames[index]);
      const label = node('b', timeLabel(time));
      label.dir = 'ltr';
      item.appendChild(label);
      list.appendChild(item);
    });
  }
  const upcoming = prayerTimes.findIndex(time => time > minute);
  const remaining = upcoming < 0 ? 1440 + tomorrowFajr - minute : prayerTimes[upcoming] - minute;
  const index = upcoming < 0 ? 0 : upcoming;
  const hours = Math.floor(remaining / 60);
  text('next', 'باقي على ' + prayerNames[index] + ' · ' + (hours ? arabic.format(hours) + ' س ' : '') + arabic.format(remaining % 60) + ' د');
  Array.from(element('prayers').children).forEach((item, i) => item.classList.toggle('upcoming', i === index));
}

function paintWeather(data, cached) {
  const current = data.current;
  const daily = data.daily;
  const [symbol, label] = describeWeather(current.weather_code, current.is_day);
  text('weather-icon', symbol);
  text('temp', Math.round(current.temperature_2m) + '°');
  text('condition', label + (cached ? ' · آخر تحديث محفوظ' : ''));
  const metrics = element('metrics');
  metrics.textContent = '';
  metrics.appendChild(node('span', 'الرطوبة ' + arabic.format(current.relative_humidity_2m) + '٪'));
  metrics.appendChild(node('span', 'الرياح ' + arabic.format(Math.round(current.wind_speed_10m)) + ' كم/س'));
  const forecast = element('forecast');
  forecast.textContent = '';
  daily.time.forEach((date, index) => {
    const item = node('div', weekdayFormat.format(new Date(date + 'T12:00:00Z')));
    const [icon, condition] = describeWeather(daily.weather_code[index]);
    const iconLabel = node('span', icon);
    iconLabel.className = 'symbol';
    iconLabel.setAttribute('aria-label', condition);
    item.appendChild(iconLabel);
    const degrees = node('span', Math.round(daily.temperature_2m_max[index]) + '° / ' + Math.round(daily.temperature_2m_min[index]) + '°');
    degrees.dir = 'ltr';
    item.appendChild(degrees);
    forecast.appendChild(item);
  });
}

async function refreshWeather() {
  const sequence = ++weatherSequence;
  const key = 'weather-' + city.name;
  const cached = stored(key, null);
  text('metrics', '');
  text('forecast', '');
  text('temp', '—');
  text('weather-icon', '☁');
  text('condition', 'جارٍ تحديث الطقس…');
  if (cached) paintWeather(cached, true);
  try {
    const data = await getWeather(city);
    if (sequence !== weatherSequence) return;
    paintWeather(data, false);
    save(key, data);
  } catch (error) {
    if (sequence === weatherSequence && !cached) text('condition', 'الطقس غير متاح حاليًا');
  }
}

function paintBackground(name) {
  element('wallpaper').style.backgroundImage = 'url("' + wallpaperPath(name) + '")';
}

function showPanel(title, opener, cleanup) {
  restoreFocus = opener;
  onClose = cleanup;
  text('dialog-title', title);
  text('dialog-body', '');
  element('overlay').hidden = false;
  element('close').focus();
  return element('dialog-body');
}

function closePanel() {
  if (element('overlay').hidden) return false;
  element('overlay').hidden = true;
  if (onClose) onClose();
  if (restoreFocus) restoreFocus.focus();
  return true;
}

const settings = element('settings');
const settingsToggle = element('settings-toggle');
const settingsMenu = element('settings-menu');

function closeMenu() {
  if (settingsMenu.hidden) return false;
  settingsMenu.hidden = true;
  settingsToggle.setAttribute('aria-expanded', 'false');
  settingsToggle.focus();
  return true;
}

function dismissPanel() {
  return closePanel() || closeMenu();
}

element('close').onclick = closePanel;
window.dismissTvPanel = dismissPanel;
settingsToggle.onclick = () => {
  if (closeMenu()) return;
  settingsMenu.hidden = false;
  settingsToggle.setAttribute('aria-expanded', 'true');
  element('backgrounds').focus();
};
document.addEventListener('click', event => {
  if (!settings.contains(event.target) && !settingsMenu.hidden) {
    closeMenu();
  }
});

element('backgrounds').onclick = () => {
  closeMenu();
  const body = showPanel('الخلفيات', settingsToggle, () => paintBackground(background));
  const gallery = node('div');
  gallery.className = 'gallery';
  wallpapers.forEach(([file, label]) => {
    const button = node('button');
    const image = node('img');
    image.src = wallpaperPath(file);
    image.alt = '';
    button.appendChild(image);
    button.appendChild(node('span', label));
    button.setAttribute('aria-pressed', String(file === background));
    button.onfocus = () => paintBackground(file);
    button.onmouseenter = () => paintBackground(file);
    button.onclick = () => {
      background = file;
      save('background', file);
      closePanel();
    };
    gallery.appendChild(button);
  });
  body.appendChild(gallery);
  gallery.querySelector('[aria-pressed=true]').focus();
};

element('cities').onclick = () => {
  closeMenu();
  const body = showPanel('المدينة', settingsToggle);
  const list = node('div');
  list.className = 'city-list';
  cities.forEach((choice, index) => {
    const button = node('button', choice.name);
    button.setAttribute('aria-pressed', String(choice === city));
    button.onclick = () => {
      city = choice;
      save('city', index);
      tick();
      refreshWeather();
      closePanel();
    };
    list.appendChild(button);
  });
  body.appendChild(list);
  list.querySelector('[aria-pressed=true]').focus();
};

function updateFullscreen() {
  text('fullscreen', document.fullscreenElement ? 'إنهاء ملء الشاشة' : 'ملء الشاشة');
}

element('fullscreen').onclick = () => {
  closeMenu();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
};
document.addEventListener('fullscreenchange', updateFullscreen);
element('fullscreen').hidden = tv || !document.fullscreenEnabled;
if (tv && !dream && window.MadabaUpdate) {
  element('update').hidden = false;
  element('update').onclick = () => {
    closeMenu();
    window.MadabaUpdate.check();
  };
}

function options(select, items, value, label) {
  select.textContent = '';
  items.forEach(item => {
    const option = node('option', label(item));
    option.value = value(item);
    select.appendChild(option);
  });
}

function selector(form, title, id) {
  const label = node('label', title);
  const select = node('select');
  select.id = id;
  label.appendChild(select);
  form.appendChild(label);
  return select;
}

function chaptersFor(moshaf) {
  const available = new Set(moshaf.surah_list.split(',').map(Number));
  return catalogue.chapters.filter(item => available.has(item.id));
}

element('library').onclick = async () => {
  const body = showPanel('القرّاء والسور', element('library'));
  const status = node('p', 'جارٍ تحميل قائمة التلاوات…');
  status.setAttribute('role', 'status');
  body.appendChild(status);
  try {
    catalogue = await getQuran();
    if (!status.isConnected || element('overlay').hidden) return;
  } catch (error) {
    if (status.isConnected) status.textContent = 'تعذّر تحميل القائمة. تحقق من الاتصال ثم أعد فتحها.';
    return;
  }
  status.remove();
  const form = node('form');
  form.className = 'selector';
  const reader = selector(form, 'القارئ', 'reader-select');
  const edition = selector(form, 'المصحف', 'edition-select');
  const chapter = selector(form, 'السورة', 'chapter-select');
  const submit = node('button', 'تشغيل التلاوة');
  submit.type = 'submit';
  form.appendChild(submit);
  const readers = catalogue.readers.filter(item => item.moshaf.length > 0);
  options(reader, readers, item => item.id, item => item.name);
  const chosenReader = () => readers.find(item => String(item.id) === reader.value);
  const chosenEdition = () => chosenReader().moshaf.find(item => String(item.id) === edition.value);
  function updateChapters(preferred) {
    options(chapter, chaptersFor(chosenEdition()), item => item.id, item => item.name);
    if (Array.from(chapter.options).some(item => item.value === String(preferred))) chapter.value = String(preferred);
    submit.disabled = !chapter.value;
  }
  function updateEditions(preferred, preferredChapter) {
    options(edition, chosenReader().moshaf, item => item.id, item => item.name);
    if (Array.from(edition.options).some(item => item.value === String(preferred))) edition.value = String(preferred);
    updateChapters(preferredChapter);
  }
  const saved = stored('last-track', defaultRecitation);
  if (readers.some(item => item.id === saved.reader)) reader.value = String(saved.reader);
  updateEditions(saved.edition, saved.chapter);
  reader.onchange = () => updateEditions();
  edition.onchange = () => updateChapters();
  form.onsubmit = event => {
    event.preventDefault();
    if (!chapter.value) return;
    closePanel();
    loadTrack(chosenReader(), chosenEdition(), Number(chapter.value), true);
  };
  body.appendChild(form);
  reader.focus();
};

function setAudioStatus(message) {
  audioStatus.textContent = message;
  audioStatus.hidden = !message;
}

function startAudio() {
  setAudioStatus('');
  audio.play().catch(error => {
    if (error.name !== 'AbortError') setAudioStatus('تعذّر التشغيل. تحقق من الاتصال ثم حاول مجددًا.');
  });
}

function showTrack(items, index, playItem, title, reader, unit, url, autoplay) {
  audio.src = url;
  track = { items, index, playItem };
  text('surah', title);
  text('reciter', reader);
  element('previous').disabled = index === 0;
  element('next-track').disabled = index === items.length - 1;
  element('previous').setAttribute('aria-label', unit === 'verse' ? 'الآية السابقة' : 'السورة السابقة');
  element('next-track').setAttribute('aria-label', unit === 'verse' ? 'الآية التالية' : 'السورة التالية');
  playButton.disabled = false;
  setAudioStatus('');
  updateTimeline();
  if (autoplay) startAudio();
}

function loadTrack(reader, edition, chapter, autoplay) {
  const chapters = chaptersFor(edition);
  const index = chapters.findIndex(item => item.id === chapter);
  if (index < 0) return;
  let url;
  try {
    url = trackUrl(edition, chapter);
  } catch (error) {
    setAudioStatus('رابط التلاوة غير متاح.');
    return;
  }
  const playChapter = (item, shouldPlay) => loadTrack(reader, edition, item.id, shouldPlay);
  showTrack(chapters, index, playChapter, chapters[index].name, reader.name, 'chapter', url, autoplay);
  save('last-track', { reader: reader.id, edition: edition.id, chapter });
}

function loadFatihaVerse(verse, autoplay) {
  const url = 'https://everyayah.com/data/Yasser_Ad-Dussary_128kbps/001' + String(verse).padStart(3, '0') + '.mp3';
  showTrack(fatihaVerses, verse - 1, loadFatihaVerse, 'الفاتحة · الآية ' + arabic.format(verse), 'ياسر الدوسري', 'verse', url, autoplay);
}

function stepTrack(direction) {
  if (!track) return;
  const item = track.items[track.index + direction];
  if (item !== undefined) track.playItem(item, true);
}

function seconds(value) {
  const n = Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

function updateTimeline() {
  const ready = Number.isFinite(audio.duration) && audio.duration > 0;
  seek.disabled = !ready;
  seek.max = ready ? audio.duration : 1;
  seek.value = ready ? audio.currentTime : 0;
  text('elapsed', seconds(audio.currentTime));
  text('duration', seconds(audio.duration));
}

function syncPlay() {
  playButton.setAttribute('aria-label', audio.paused ? 'تشغيل' : 'إيقاف مؤقت');
}

element('previous').onclick = () => stepTrack(-1);
element('next-track').onclick = () => stepTrack(1);
playButton.onclick = () => audio.paused ? startAudio() : audio.pause();
seek.oninput = () => { audio.currentTime = Number(seek.value); };
['timeupdate', 'loadedmetadata', 'durationchange', 'emptied'].forEach(event => audio.addEventListener(event, updateTimeline));
['play', 'pause', 'ended'].forEach(event => audio.addEventListener(event, syncPlay));
audio.addEventListener('playing', () => setAudioStatus(''));
audio.addEventListener('error', () => setAudioStatus('تعذّر تحميل التلاوة.'));
audio.addEventListener('ended', () => stepTrack(1));

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && dismissPanel()) { event.preventDefault(); return; }
  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const direction = directions[event.key];
  const overlay = element('overlay');
  let root = document.querySelector('main');
  if (!overlay.hidden) root = overlay;
  else if (!settingsMenu.hidden) root = settings;
  const buttons = Array.from(root.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled)')).filter(item => item.getClientRects().length);
  const active = document.activeElement;
  if (event.key === 'Tab' && root !== document.querySelector('main')) {
    if ((!event.shiftKey && active === buttons[buttons.length - 1]) || (event.shiftKey && active === buttons[0])) {
      event.preventDefault();
      buttons[event.shiftKey ? buttons.length - 1 : 0].focus();
    }
    return;
  }
  if (!direction || (active.tagName === 'INPUT' && direction[0]) || (active.tagName === 'SELECT' && direction[1])) return;
  if (!buttons.length) return;
  event.preventDefault();
  if (buttons.indexOf(active) < 0) { buttons[0].focus(); return; }
  const center = item => {
    const rect = item.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };
  const origin = center(active);
  let best;
  let score = Infinity;
  buttons.forEach(item => {
    const [x, y] = center(item);
    const forward = (x - origin[0]) * direction[0] + (y - origin[1]) * direction[1];
    const side = Math.abs((y - origin[1]) * direction[0] + (x - origin[0]) * direction[1]);
    if (forward > 2 && forward + side * 3 < score) {
      score = forward + side * 3;
      best = item;
    }
  });
  if (best) best.focus();
});

if (dream) {
  settings.hidden = true;
  element('library').hidden = true;
  element('duration').parentElement.hidden = true;
  document.querySelector('.transport').hidden = true;
  text('surah', 'التلاوات متاحة عند فتح التطبيق');
} else {
  loadFatihaVerse(1, false);
  if (tv) settingsToggle.focus();
}
paintBackground(background);
tick();
refreshWeather();
setInterval(tick, 1000);
setInterval(refreshWeather, 15 * 60000);
