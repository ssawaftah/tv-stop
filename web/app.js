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
const wallpaperPath = name => new URL('assets/backgrounds/' + name, document.baseURI).href;
const defaultBackground = wallpapers[2][0];
const savedBackground = stored('background', defaultBackground);
let background = wallpapers.some(([file]) => file === savedBackground) ? savedBackground : defaultBackground;
const wallpaperIntervals = [10, 30, 60];
const savedInterval = stored('background-interval', 10);
let backgroundInterval = wallpaperIntervals.includes(savedInterval) ? savedInterval : 10;
let rotateBackgrounds = stored('rotate-backgrounds', true) === true;
let fitBackground = stored('fit-background', 'cover') === 'contain' ? 'contain' : 'cover';
const wallpaper = element('wallpaper');
const wallpaperLayers = wallpaper.querySelectorAll('img');
let activeWallpaper = wallpaperLayers[0];
let desiredWallpaper;
let animateBackground = stored('animate-background', false) === true;
let rotationTimer;
let city = cities[stored('city', 0)] || cities[0];
let weatherSequence = 0;
let prayerDay = '';
let prayerTimes = [];
let tomorrowFajr = 0;
let restoreFocus;
let catalogue;
let track;
let selectedRecitation = { reader: 92, edition: 92, chapter: 1 };
const defaultReader = { id: 92, name: 'ياسر الدوسري' };
const defaultEdition = { id: 92, server: 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/' };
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

async function paintBackground(name) {
  const url = wallpaperPath(name);
  if (desiredWallpaper === url) return;
  desiredWallpaper = url;
  if (activeWallpaper.src === url) return;
  const layer = activeWallpaper === wallpaperLayers[0] ? wallpaperLayers[1] : wallpaperLayers[0];
  layer.src = url;
  try {
    await layer.decode();
  } catch (error) {
    if (desiredWallpaper === url) desiredWallpaper = null;
    return;
  }
  if (desiredWallpaper !== url || layer.src !== url) return;
  layer.classList.add('visible');
  activeWallpaper.classList.remove('visible');
  activeWallpaper = layer;
}

function restartRotation() {
  clearInterval(rotationTimer);
  if (!rotateBackgrounds) return;
  rotationTimer = setInterval(() => {
    if (document.hidden || !element('overlay').hidden || !settingsMenu.hidden) return;
    const current = wallpapers.findIndex(([file]) => file === background);
    background = wallpapers[(current + 1) % wallpapers.length][0];
    paintBackground(background);
  }, backgroundInterval * 1000);
}

function setRotation(enabled, file, interval = backgroundInterval) {
  rotateBackgrounds = enabled;
  backgroundInterval = interval;
  background = file;
  save('background', file);
  save('rotate-backgrounds', enabled);
  save('background-interval', interval);
  closePanel();
}

function showPanel(title, opener) {
  restoreFocus = opener;
  text('dialog-title', title);
  text('dialog-body', '');
  element('overlay').classList.remove('recitation-overlay');
  element('overlay').hidden = false;
  element('close').focus();
  return element('dialog-body');
}

function closePanel() {
  if (element('overlay').hidden) return false;
  element('overlay').hidden = true;
  paintBackground(background);
  restartRotation();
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
  paintBackground(background);
  restartRotation();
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
  const body = showPanel('الخلفيات', settingsToggle);
  const modes = node('div');
  modes.className = 'wallpaper-actions';
  const fixed = node('button', 'تثبيت الخلفية');
  fixed.setAttribute('aria-pressed', String(!rotateBackgrounds));
  fixed.onclick = () => setRotation(false, background);
  modes.appendChild(fixed);
  wallpaperIntervals.forEach(seconds => {
    const rotate = node('button', 'تبديل كل ' + arabic.format(seconds) + ' ثوانٍ');
    if (seconds === 30) rotate.textContent = 'تبديل كل ٣٠ ثانية';
    if (seconds === 60) rotate.textContent = 'تبديل كل دقيقة';
    rotate.setAttribute('aria-pressed', String(rotateBackgrounds && seconds === backgroundInterval));
    rotate.onclick = () => setRotation(true, background, seconds);
    modes.appendChild(rotate);
  });
  body.appendChild(modes);

  const appearance = node('div');
  appearance.className = 'wallpaper-actions';
  const fitButtons = [['cover', 'ملء الشاشة'], ['contain', 'عرض الصورة كاملة']].map(([fit, label]) => {
    const button = node('button', label);
    button.setAttribute('aria-pressed', String(fit === fitBackground));
    button.onclick = () => {
      fitBackground = fit;
      wallpaper.classList.toggle('contain', fit === 'contain');
      save('fit-background', fit);
      fitButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    };
    appearance.appendChild(button);
    return button;
  });
  const motion = node('button', 'حركة خفيفة');
  motion.setAttribute('aria-pressed', String(animateBackground));
  motion.onclick = () => {
    animateBackground = !animateBackground;
    wallpaper.classList.toggle('animated', animateBackground);
    motion.setAttribute('aria-pressed', String(animateBackground));
    save('animate-background', animateBackground);
  };
  appearance.appendChild(motion);
  body.appendChild(appearance);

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
    button.onclick = () => setRotation(false, file);
    gallery.appendChild(button);
  });
  modes.onfocusin = appearance.onfocusin = () => paintBackground(background);
  body.appendChild(gallery);
  modes.querySelector('[aria-pressed=true]').focus();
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
if (tv && !dream && location.hostname === 'appassets.androidplatform.net') {
  element('update').hidden = false;
  element('update').onclick = () => {
    closeMenu();
    location.href = '/check-update';
  };
}

function chaptersFor(moshaf) {
  const available = new Set(moshaf.surah_list.split(',').map(Number));
  return catalogue.chapters.filter(item => available.has(item.id));
}

async function showRecitationPicker(opener, chooseReader) {
  const body = showPanel(chooseReader ? 'اختيار القارئ' : 'اختيار السورة', opener);
  element('overlay').classList.add('recitation-overlay');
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
  if (chooseReader) renderReaderPicker(body, selectedRecitation.reader);
  else renderChapterPicker(body);
}

function renderRecitationList(body, items, selectedId, choose, kind, focusId = selectedId) {
  if (!items.length) {
    body.appendChild(node('p', 'لا توجد خيارات متاحة.'));
    return;
  }
  const list = node('div');
  list.className = 'recitation-list ' + kind;
  let focused;
  items.forEach(item => {
    const button = node('button');
    if (kind === 'chapter-list') {
      const number = node('span', arabic.format(item.id));
      number.className = 'chapter-number';
      button.appendChild(number);
    }
    button.appendChild(node('span', item.name));
    if (item.id === selectedId) button.setAttribute('aria-current', 'true');
    if (item.id === focusId) focused = button;
    button.onclick = () => choose(item);
    list.appendChild(button);
  });
  body.appendChild(list);
  (focused || list.firstElementChild).focus();
}

function renderChapterPicker(body) {
  const reader = catalogue.readers.find(item => item.id === selectedRecitation.reader);
  const edition = reader && reader.moshaf.find(item => item.id === selectedRecitation.edition);
  if (!edition) {
    body.appendChild(node('p', 'تعذّر العثور على مصحف القارئ الحالي.'));
    return;
  }
  renderRecitationList(body, chaptersFor(edition), selectedRecitation.chapter, chapter => {
    closePanel();
    loadTrack(reader, edition, chapter.id, true);
  }, 'chapter-list');
}

function renderReaderPicker(body, focusedReader) {
  text('dialog-title', 'اختيار القارئ');
  body.textContent = '';
  const readers = catalogue.readers.filter(item => item.moshaf.length > 0);
  renderRecitationList(body, readers, selectedRecitation.reader, reader => {
    if (reader.moshaf.length === 1) selectReader(reader, reader.moshaf[0]);
    else renderEditionPicker(body, reader);
  }, 'reader-list', focusedReader);
}

function renderEditionPicker(body, reader) {
  text('dialog-title', 'اختيار المصحف');
  body.textContent = '';
  const header = node('div');
  header.className = 'recitation-subheading';
  header.appendChild(node('span', reader.name));
  const back = node('button', 'عودة للقرّاء');
  back.onclick = () => renderReaderPicker(body, reader.id);
  header.appendChild(back);
  body.appendChild(header);
  const currentEdition = selectedRecitation.reader === reader.id ? selectedRecitation.edition : null;
  renderRecitationList(body, reader.moshaf, currentEdition, edition => selectReader(reader, edition), 'edition-list');
}

function selectReader(reader, edition) {
  const chapters = chaptersFor(edition);
  const chapter = chapters.find(item => item.id === selectedRecitation.chapter) || chapters[0];
  if (!chapter) {
    const status = node('p', 'لا توجد سور متاحة لهذا المصحف.');
    status.setAttribute('role', 'status');
    element('dialog-body').prepend(status);
    return;
  }
  const autoplay = !audio.paused;
  closePanel();
  loadTrack(reader, edition, chapter.id, autoplay);
}

element('surah').onclick = () => showRecitationPicker(element('surah'), false);
element('reciter').onclick = () => showRecitationPicker(element('reciter'), true);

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

function showTrack(items, index, playItem, title, reader, url, autoplay) {
  audio.src = url;
  track = { items, index, playItem };
  text('surah', title);
  text('reciter', reader);
  element('previous').disabled = index === 0;
  element('next-track').disabled = index === items.length - 1;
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
  showTrack(chapters, index, playChapter, chapters[index].name, reader.name, url, autoplay);
  selectedRecitation = { reader: reader.id, edition: edition.id, chapter };
}

function loadDefaultRecitation() {
  const fatiha = { id: 1, name: 'الفاتحة' };
  const loadChapter = (chapter, autoplay) => {
    if (chapter.id === 1) {
      showTrack([fatiha, { id: 2 }], 0, loadChapter, fatiha.name, defaultReader.name, trackUrl(defaultEdition, 1), autoplay);
      return;
    }
    getQuran().then(data => {
      catalogue = data;
      const reader = catalogue.readers.find(item => item.id === defaultReader.id);
      const edition = reader && reader.moshaf.find(item => item.id === defaultEdition.id);
      if (edition && track && track.playItem === loadChapter) loadTrack(reader, edition, chapter.id, autoplay);
    }).catch(() => setAudioStatus('تعذّر تحميل السورة التالية.'));
  };
  loadChapter(fatiha, false);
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
  seek.style.setProperty('--progress', (ready ? 100 * audio.currentTime / audio.duration : 0) + '%');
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

loadDefaultRecitation();
if (dream) {
  settings.hidden = true;
  playButton.focus();
} else if (tv) {
  settingsToggle.focus();
}
wallpaper.classList.toggle('animated', animateBackground);
wallpaper.classList.toggle('contain', fitBackground === 'contain');
paintBackground(background);
restartRotation();
tick();
refreshWeather();
setInterval(tick, 1000);
setInterval(refreshWeather, 15 * 60000);
