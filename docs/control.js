'use strict';

const endpoint = 'https://api.github.com/repos/ssawaftah/tv-stop/contents/screen/settings.json';
const element = id => document.getElementById(id);
const form = element('settings-form');
const tokenInput = element('token');
const status = element('status');
let settingsSha;
let busy = false;

const setStatus = message => { status.textContent = message; };
const encode = data => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data, null, 2) + '\n')));
const decode = raw => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw), char => char.charCodeAt(0))));

function updateBrightness() {
  element('brightness-value').value = element('brightness').value + '%';
}

async function loadSettings() {
  setStatus('جارٍ جلب الإعدادات…');
  element('publish').disabled = true;
  element('fields').disabled = true;
  try {
    const response = await fetch(endpoint + '?ref=main', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const file = await response.json();
    const settings = decode(file.content);
    if (settings.schema !== 1 || !file.sha) throw new Error('Invalid configuration');
    settingsSha = file.sha;
    for (const id of ['city', 'brightness', 'azkar', 'interval']) element(id).value = settings[id] ?? '';
    for (const id of ['weather', 'player']) element(id).checked = settings[id];
    element('dhikr').value = settings.dhikr + 1;
    updateBrightness();
    element('fields').disabled = false;
    element('publish').disabled = false;
    setStatus('الإعدادات الحالية جاهزة للتعديل.');
  } catch (error) {
    setStatus('تعذّر جلب الإعدادات من GitHub. أعد المحاولة.');
  }
}

form.onsubmit = async event => {
  event.preventDefault();
  const token = tokenInput.value.trim();
  if (!token || !settingsSha || busy) return;
  busy = true;
  element('publish').disabled = true;
  element('reload').disabled = true;
  const city = element('city').value;
  const content = {
    schema: 1,
    revision: Date.now(),
    city: city === '' ? null : Number(city),
    brightness: Number(element('brightness').value),
    weather: element('weather').checked,
    player: element('player').checked,
    azkar: element('azkar').value,
    interval: Number(element('interval').value),
    dhikr: Number(element('dhikr').value) - 1
  };
  setStatus('جارٍ نشر الإعدادات…');
  try {
    const response = await fetch(endpoint, {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Update HOME screen settings', branch: 'main', sha: settingsSha, content: encode(content) })
    });
    if (response.status === 409) {
      setStatus('تغيّرت الإعدادات على GitHub. اجلب آخر نسخة ثم أعد التعديل.');
      settingsSha = null;
      return;
    }
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      setStatus('تعذّر النشر بهذا الرمز. تحقّق من وصوله إلى مستودع tv-stop وصلاحية الكتابة.');
      return;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    settingsSha = (await response.json()).content.sha;
    setStatus('نُشرت الإعدادات على GitHub. ستظهر على التلفاز عند التحقق التالي.');
  } catch (error) {
    setStatus('لم يُؤكَّد النشر. اجلب الإعدادات الحالية للتحقق قبل التكرار.');
    settingsSha = null;
  } finally {
    tokenInput.value = '';
    busy = false;
    element('publish').disabled = !settingsSha;
    element('reload').disabled = false;
  }
};

element('brightness').oninput = updateBrightness;
element('reload').onclick = loadSettings;
loadSettings();
