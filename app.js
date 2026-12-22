// SEED — бронь столиков.
// Шаг 3: подключение к Supabase, регистрация, вход, выход.
// Шаг 4: экран брони (календарь, гости, свободное время, комментарий) и экран «Бронь принята».

const { supabaseUrl, supabaseKey } = window.SEED_CONFIG;
const db = window.supabase.createClient(supabaseUrl, supabaseKey);

const $ = selector => document.querySelector(selector);

const authDialog   = $('#authDialog');
const loginForm    = $('#loginForm');
const registerForm = $('#registerForm');
const userNameEl   = $('#userName');
const loginBtn     = $('#loginBtn');
const logoutBtn    = $('#logoutBtn');

let session = null;


// ============================================================
// Экраны: главная, бронь, бронь принята
// ============================================================
const VIEWS = { home: $('#homeView'), book: $('#bookView'), done: $('#doneView') };

function showView(name) {
  for (const key in VIEWS) VIEWS[key].hidden = key !== name;
  window.scrollTo(0, 0);
  const title = VIEWS[name].querySelector('.view-title');
  if (title) title.focus({ preventScroll: true });
}

document.querySelector('.brand').addEventListener('click', event => {
  event.preventDefault();
  showView('home');
});


// ============================================================
// Язык
// ============================================================
document.querySelectorAll('[data-lang]').forEach(btn => {
  btn.addEventListener('click', () => {
    setLang(btn.dataset.lang);
    retranslateMessages();
    renderBooking();
    renderDone();
  });
});

// Сообщения хранят ключ текста в data-error-key, поэтому при смене языка переводятся заново.
function retranslateMessages() {
  document.querySelectorAll('[data-error-key]').forEach(el => {
    el.textContent = el.dataset.errorKey ? t(el.dataset.errorKey) : '';
  });
}

function setMessage(el, key) {
  el.dataset.errorKey = key || '';
  el.textContent = key ? t(key) : '';
}


// ============================================================
// Окно входа
// ============================================================
// Гость нажал «Подтвердить» без входа: после входа бронь отправится сама.
let pendingBooking = false;

function openAuth(tab = 'login') {
  $('#authNote').hidden = !pendingBooking;
  switchTab(tab);
  authDialog.showModal();
}

function switchTab(tab) {
  const isLogin = tab === 'login';
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  $('#tabLogin').setAttribute('aria-selected', String(isLogin));
  $('#tabRegister').setAttribute('aria-selected', String(!isLogin));
  clearErrors(loginForm);
  clearErrors(registerForm);
  const firstInput = (isLogin ? loginForm : registerForm).querySelector('input');
  if (authDialog.open) firstInput.focus();
}

// Окно закрыли без входа — бронь не отправляем.
function cancelAuth() {
  pendingBooking = false;
  authDialog.close();
}

document.querySelectorAll('[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
$('#authClose').addEventListener('click', cancelAuth);
authDialog.addEventListener('cancel', () => { pendingBooking = false; }); // клавиша Esc
loginBtn.addEventListener('click', () => { pendingBooking = false; openAuth('login'); });

// После успешного входа или регистрации: если гость ждал бронь — отправляем её.
function afterAuth() {
  authDialog.close();
  if (pendingBooking) {
    pendingBooking = false;
    submitBooking();
  }
}


// ============================================================
// Ошибки в формах входа
// ============================================================
function setFieldError(form, field, key) {
  const input = form.elements[field];
  const errorEl = form.querySelector(`.field-error[data-for="${field}"]`);
  setMessage(errorEl, key);
  input.setAttribute('aria-invalid', key ? 'true' : 'false');
}

function setFormError(form, key) {
  setMessage(form.querySelector('.form-error'), key);
}

function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach(el => setFieldError(form, el.dataset.for, ''));
  setFormError(form, '');
}

// Переводим ошибку Supabase в ключ понятного текста.
function authErrorKey(error) {
  const code = error.code || '';
  const message = (error.message || '').toLowerCase();
  if (code === 'invalid_credentials' || message.includes('invalid login')) return 'err_invalid_credentials';
  if (code === 'user_already_exists' || code === 'email_exists' || message.includes('already registered')) return 'err_user_exists';
  if (code === 'weak_password') return 'err_weak_password';
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || error.status === 429) return 'err_rate_limit';
  if (code === 'email_not_confirmed') return 'err_email_not_confirmed';
  if (code === 'email_address_invalid') return 'err_email';
  if (message.includes('fetch') || message.includes('network')) return 'err_network';
  return 'err_unknown';
}


// ============================================================
// Проверка полей входа на странице
// ============================================================
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+\-()\s]{7,30}$/;

function validate(form, fields) {
  let ok = true;
  const values = {};
  for (const field of fields) {
    const value = form.elements[field].value.trim();
    values[field] = value;
    let key = '';
    if (field === 'name' && (value.length < 1 || value.length > 80)) key = 'err_name';
    if (field === 'phone' && !PHONE_RE.test(value)) key = 'err_phone';
    if (field === 'email' && !EMAIL_RE.test(value)) key = 'err_email';
    if (field === 'password' && form.elements.password.value.length < 8) key = 'err_password';
    setFieldError(form, field, key);
    if (key) ok = false;
  }
  values.password = form.elements.password.value; // пароль не обрезаем
  return ok ? values : null;
}

function setBusy(button, busy) {
  button.disabled = busy;
  button.textContent = busy ? t('loading') : t(button.dataset.i18n);
}


// ============================================================
// Вход, регистрация, выход
// ============================================================
loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormError(loginForm, '');
  const values = validate(loginForm, ['email', 'password']);
  if (!values) return;

  const button = loginForm.querySelector('button[type="submit"]');
  setBusy(button, true);
  const { error } = await db.auth.signInWithPassword({ email: values.email, password: values.password });
  setBusy(button, false);

  if (error) {
    setFormError(loginForm, authErrorKey(error));
    return;
  }
  loginForm.reset();
  afterAuth();
});

registerForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormError(registerForm, '');
  const values = validate(registerForm, ['name', 'phone', 'email', 'password']);
  if (!values) return;

  const button = registerForm.querySelector('button[type="submit"]');
  setBusy(button, true);
  // Имя и телефон уходят вместе с регистрацией — база сама создаст профиль (шаг 1).
  const { data, error } = await db.auth.signUp({
    email: values.email,
    password: values.password,
    options: { data: { name: values.name, phone: values.phone } },
  });
  setBusy(button, false);

  if (error) {
    setFormError(registerForm, authErrorKey(error));
    return;
  }
  // Если в Supabase включено подтверждение почты, сессии ещё нет.
  if (!data.session) {
    setFormError(registerForm, 'confirmEmail');
    return;
  }
  registerForm.reset();
  afterAuth();
});

logoutBtn.addEventListener('click', async () => {
  await db.auth.signOut();
});


// ============================================================
// Шапка: вошёл или нет
// ============================================================
async function loadProfileName(userId) {
  const { data, error } = await db.from('profiles').select('name').eq('id', userId).single();
  if (error || !data) return '';
  return data.name;
}

function renderSignedOut() {
  userNameEl.hidden = true;
  userNameEl.textContent = '';
  logoutBtn.hidden = true;
  loginBtn.hidden = false;
}

async function renderSignedIn(user) {
  loginBtn.hidden = true;
  logoutBtn.hidden = false;
  const name = await loadProfileName(user.id);
  userNameEl.textContent = name || user.email;
  userNameEl.hidden = false;
}

// Supabase сообщает о входе и выходе, в том числе при загрузке страницы.
// Запросы к базе делаем после колбэка (setTimeout) — так советует документация supabase-js.
db.auth.onAuthStateChange((event, newSession) => {
  session = newSession;
  setTimeout(() => {
    if (session) renderSignedIn(session.user);
    else renderSignedOut();
  }, 0);
});


// ============================================================
// Даты: «сегодня» считаем по времени Фетхие, а не по часам гостя
// ============================================================
const RESTAURANT_TZ = 'Europe/Istanbul';
const BOOKING_DAYS = 30;   // можно бронировать на 30 дней вперёд
const CLOSED_WEEKDAY = 2;  // вторник (0 — воскресенье)

// 'YYYY-MM-DD' сегодняшнего дня в Фетхие.
function restaurantToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: RESTAURANT_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

// Дата 'YYYY-MM-DD' → объект Date в полночь UTC (чтобы не мешал часовой пояс гостя).
function toUtcDate(iso) {
  return new Date(iso + 'T00:00:00Z');
}

function addDays(iso, days) {
  const date = toUtcDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDate(iso, options) {
  return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...options }).format(toUtcDate(iso));
}


// ============================================================
// Экран брони
// ============================================================
const booking = { date: null, guests: 2, time: null, times: [], timesState: 'idle' };
let timesRequest = 0; // номер последнего запроса, чтобы старый ответ не перезаписал новый

$('#bookBtn').addEventListener('click', () => {
  setMessage($('#bookError'), '');
  renderBooking();
  showView('book');
});
$('#bookBack').addEventListener('click', () => showView('home'));

// --- Календарь ---
function renderCalendar() {
  const calendar = $('#calendar');
  calendar.innerHTML = '';
  const today = restaurantToday();

  // Шапка: Пн … Вс на выбранном языке (1 января 2024 — понедельник).
  for (let i = 0; i < 7; i++) {
    const head = document.createElement('span');
    head.className = 'cal-head';
    head.textContent = formatDate(addDays('2024-01-01', i), { weekday: 'short' });
    calendar.append(head);
  }

  // Пустые клетки, чтобы первый день встал под свой день недели.
  const firstWeekday = (toUtcDate(today).getUTCDay() + 6) % 7; // понедельник = 0
  for (let i = 0; i < firstWeekday; i++) calendar.append(document.createElement('span'));

  for (let i = 0; i <= BOOKING_DAYS; i++) {
    const iso = addDays(today, i);
    const day = toUtcDate(iso);
    const closed = day.getUTCDay() === CLOSED_WEEKDAY;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cal-day';
    btn.disabled = closed;
    btn.setAttribute('aria-pressed', String(booking.date === iso));
    btn.setAttribute('aria-label', formatDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }));

    // Над первым днём и над 1-м числом пишем месяц.
    if (i === 0 || day.getUTCDate() === 1) {
      const month = document.createElement('small');
      month.textContent = formatDate(iso, { month: 'short' });
      btn.append(month);
    }
    btn.append(String(day.getUTCDate()));

    btn.addEventListener('click', () => {
      booking.date = iso;
      booking.time = null;
      renderBooking();
      loadTimes();
    });
    calendar.append(btn);
  }
}

// --- Гости ---
function renderGuests() {
  const chips = $('#guestChips');
  chips.innerHTML = '';
  for (let n = 1; n <= 6; n++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.textContent = n;
    btn.setAttribute('aria-pressed', String(booking.guests === n));
    btn.setAttribute('aria-label', t('guestsCount', { n }));
    btn.addEventListener('click', () => {
      booking.guests = n;
      booking.time = null;
      renderBooking();
      loadTimes();
    });
    chips.append(btn);
  }
}

// --- Свободное время ---
async function loadTimes() {
  if (!booking.date || !booking.guests) return;
  const requestId = ++timesRequest;
  booking.timesState = 'loading';
  booking.times = [];
  renderTimes();

  const { data, error } = await db.rpc('get_available_times', {
    p_date: booking.date,
    p_guests: booking.guests,
  });
  if (requestId !== timesRequest) return; // пришёл ответ на старый запрос

  if (error) {
    booking.timesState = 'err_network';
  } else if (!data.ok) {
    booking.timesState = 'code_' + data.error_code;
  } else {
    booking.times = data.times;
    booking.timesState = data.times.length ? 'ready' : 'noTimes';
  }
  if (booking.time && !booking.times.includes(booking.time)) booking.time = null;
  renderBooking();
}

function renderTimes() {
  const chips = $('#timeChips');
  chips.innerHTML = '';
  for (const time of booking.times) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip chip-time';
    btn.textContent = time;
    btn.setAttribute('aria-pressed', String(booking.time === time));
    btn.addEventListener('click', () => {
      booking.time = time;
      setMessage($('#bookError'), '');
      renderBooking();
    });
    chips.append(btn);
  }

  const status = $('#timeStatus');
  if (!booking.date) setMessage(status, 'pickDateGuests');
  else if (booking.timesState === 'loading') setMessage(status, 'loadingTimes');
  else if (booking.timesState === 'ready') setMessage(status, '');
  else setMessage(status, booking.timesState); // noTimes, err_network или code_…
}

// --- Комментарий ---
const commentEl = $('#comment');
commentEl.addEventListener('input', () => {
  $('#commentCount').textContent = commentEl.value.length;
});

// --- Итог и кнопка ---
function renderSummary() {
  const parts = [];
  if (booking.date) parts.push(formatDate(booking.date, { weekday: 'short', day: 'numeric', month: 'long' }));
  if (booking.time) parts.push(booking.time);
  if (booking.guests) parts.push(t('guestsCount', { n: booking.guests }));
  $('#summary').textContent = parts.join(' · ');
  $('#confirmBtn').disabled = !(booking.date && booking.guests && booking.time);
}

function renderBooking() {
  renderCalendar();
  renderGuests();
  renderTimes();
  renderSummary();
}

// --- Подтверждение ---
$('#confirmBtn').addEventListener('click', () => {
  if (!session) {
    pendingBooking = true; // выбор остаётся, после входа бронь уйдёт сама
    openAuth('login');
    return;
  }
  submitBooking();
});

async function submitBooking() {
  const button = $('#confirmBtn');
  const errorEl = $('#bookError');
  setMessage(errorEl, '');
  setBusy(button, true);

  const comment = commentEl.value.trim();
  const { data, error } = await db.rpc('create_booking', {
    p_date: booking.date,
    p_time: booking.time,
    p_guests: booking.guests,
    p_comment: comment || null,
  });
  setBusy(button, false);
  renderSummary();

  if (error) {
    setMessage(errorEl, 'err_network');
    return;
  }
  if (!data.ok) {
    setMessage(errorEl, 'code_' + data.error_code);
    if (data.error_code === 'not_logged_in') {
      pendingBooking = true;
      openAuth('login');
    }
    if (data.error_code === 'slot_taken') {
      booking.time = null;
      loadTimes(); // занятое время исчезнет из списка
    }
    return;
  }

  // Бронь принята.
  lastBooking = { date: booking.date, time: booking.time, guests: booking.guests, comment };
  booking.date = null;
  booking.time = null;
  booking.times = [];
  booking.timesState = 'idle';
  commentEl.value = '';
  $('#commentCount').textContent = '0';
  renderDone();
  showView('done');
}


// ============================================================
// Экран «Бронь принята»
// ============================================================
let lastBooking = null;

function renderDone() {
  if (!lastBooking) return;
  $('#doneDate').textContent = formatDate(lastBooking.date, { weekday: 'long', day: 'numeric', month: 'long' });
  $('#doneTime').textContent = lastBooking.time;
  $('#doneGuests').textContent = lastBooking.guests;
  $('#doneComment').textContent = lastBooking.comment || '—';
}

$('#doneHome').addEventListener('click', () => showView('home'));
$('#doneAgain').addEventListener('click', () => {
  setMessage($('#bookError'), '');
  renderBooking();
  showView('book');
});


// ============================================================
// Старт
// ============================================================
applyTranslations();
renderBooking();
