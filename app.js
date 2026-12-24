// SEED — бронь столиков.
// Шаг 3: подключение к Supabase, регистрация, вход, выход.
// Шаг 4: экран брони (календарь, гости, свободное время, комментарий) и экран «Бронь принята».

// Ссылка из письма «Забыли пароль?» приносит данные в адресе после #.
// Читаем их до createClient: он уберёт их из адреса.
const linkParams = new URLSearchParams(location.hash.slice(1));
const openedByRecoveryLink = linkParams.get('type') === 'recovery';
const recoveryLinkFailed = linkParams.has('error_code');

const { supabaseUrl, supabaseKey } = window.SEED_CONFIG;
const db = window.supabase.createClient(supabaseUrl, supabaseKey);

const $ = selector => document.querySelector(selector);

const authDialog   = $('#authDialog');
const loginForm    = $('#loginForm');
const registerForm = $('#registerForm');
const forgotForm   = $('#forgotForm');
const newPasswordForm = $('#newPasswordForm');
const passwordDone = $('#passwordDone');
const userNameEl   = $('#userName');
const loginBtn     = $('#loginBtn');
const logoutBtn    = $('#logoutBtn');
const myBookingsBtn = $('#myBookingsBtn');
const adminBtn     = $('#adminBtn');

let session = null;


// ============================================================
// Экраны: главная, бронь, бронь принята
// ============================================================
const VIEWS = {
  home: $('#homeView'), book: $('#bookView'), done: $('#doneView'),
  mine: $('#mineView'), admin: $('#adminView'),
};

function currentView() {
  return Object.keys(VIEWS).find(key => !VIEWS[key].hidden);
}

function showView(name) {
  for (const key in VIEWS) VIEWS[key].hidden = key !== name;
  // Адрес #admin — только у админки. Уходим с неё — убираем его из адреса.
  if (name !== 'admin' && location.hash === '#admin') {
    history.replaceState(null, '', location.pathname + location.search);
  }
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
    renderMine();
    renderAdmin();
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
// Гость пришёл по ссылке из письма и ещё не задал новый пароль.
let recovering = false;

// Все состояния окна: форма и её заголовок.
const AUTH_PANELS = {
  login:       { el: loginForm,       title: 'authTitle' },
  register:    { el: registerForm,    title: 'registerTitle' },
  forgot:      { el: forgotForm,      title: 'forgotTitle' },
  newPassword: { el: newPasswordForm, title: 'newPasswordTitle' },
  done:        { el: passwordDone,    title: 'passwordDoneTitle' },
};

function openAuth(tab = 'login') {
  $('#authNote').hidden = !pendingBooking;
  switchTab(tab);
  if (!authDialog.open) authDialog.showModal();
}

function switchTab(tab) {
  for (const key in AUTH_PANELS) AUTH_PANELS[key].el.hidden = key !== tab;
  // Вкладки «Вход / Регистрация» не нужны при восстановлении пароля.
  $('#authTabs').hidden = tab !== 'login' && tab !== 'register';
  $('#tabLogin').setAttribute('aria-selected', String(tab === 'login'));
  $('#tabRegister').setAttribute('aria-selected', String(tab === 'register'));
  authDialog.setAttribute('aria-labelledby', AUTH_PANELS[tab].title);
  [loginForm, registerForm, forgotForm, newPasswordForm].forEach(clearErrors);
  setMessage(forgotForm.querySelector('.form-ok'), '');
  const first = AUTH_PANELS[tab].el.querySelector('input, button');
  if (authDialog.open) first.focus();
}

// Окно закрыли без входа — бронь не отправляем.
function dismissAuth() {
  pendingBooking = false;
  // Ссылка из письма уже впустила в аккаунт. Пароль не задан — выходим.
  if (recovering) {
    recovering = false;
    newPasswordForm.reset();
    db.auth.signOut({ scope: 'local' });
  }
}

function cancelAuth() {
  dismissAuth();
  authDialog.close();
}

document.querySelectorAll('[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
$('#authClose').addEventListener('click', cancelAuth);
authDialog.addEventListener('cancel', dismissAuth); // клавиша Esc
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
  if (code === 'same_password') return 'err_same_password';
  if (code === 'email_address_not_authorized') return 'err_email_not_authorized';
  if (code === 'session_not_found' || error.name === 'AuthSessionMissingError') return 'err_link_expired';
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
    // Пароли не обрезаем: пробел может быть частью пароля.
    const raw = form.elements[field].value;
    const value = field.startsWith('password') ? raw : raw.trim();
    values[field] = value;
    let key = '';
    if (field === 'name' && (value.length < 1 || value.length > 80)) key = 'err_name';
    if (field === 'phone' && !PHONE_RE.test(value)) key = 'err_phone';
    if (field === 'email' && !EMAIL_RE.test(value)) key = 'err_email';
    if (field === 'password' && value.length < 8) key = 'err_password';
    if (field === 'password2' && value !== form.elements.password.value) key = 'err_password_mismatch';
    setFieldError(form, field, key);
    if (key) ok = false;
  }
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
// Забыли пароль
// ============================================================
// 1. Гость просит письмо со ссылкой.
$('#forgotBtn').addEventListener('click', () => {
  forgotForm.elements.email.value = loginForm.elements.email.value; // чтобы не вводить дважды
  switchTab('forgot');
});
$('#forgotBack').addEventListener('click', () => switchTab('login'));

forgotForm.addEventListener('submit', async event => {
  event.preventDefault();
  const okEl = forgotForm.querySelector('.form-ok');
  setFormError(forgotForm, '');
  setMessage(okEl, '');
  const values = validate(forgotForm, ['email']);
  if (!values) return;

  const button = forgotForm.querySelector('button[type="submit"]');
  setBusy(button, true);
  const { error } = await db.auth.resetPasswordForEmail(values.email, {
    redirectTo: location.origin + location.pathname,
  });
  setBusy(button, false);

  if (error) {
    setFormError(forgotForm, authErrorKey(error));
    return;
  }
  // Не говорим, есть ли такой аккаунт: иначе можно проверять чужие адреса.
  setMessage(okEl, 'forgotSent');
});

// 2. Гость открыл ссылку из письма и задаёт новый пароль.
newPasswordForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormError(newPasswordForm, '');
  const values = validate(newPasswordForm, ['password', 'password2']);
  if (!values) return;

  const button = newPasswordForm.querySelector('button[type="submit"]');
  setBusy(button, true);
  const { error } = await db.auth.updateUser({ password: values.password });
  setBusy(button, false);

  if (error) {
    setFormError(newPasswordForm, authErrorKey(error));
    return;
  }
  recovering = false;
  newPasswordForm.reset();
  switchTab('done');
  // На других устройствах, где был вход со старым паролем, выходим из аккаунта.
  db.auth.signOut({ scope: 'others' });
});
$('#passwordDoneBtn').addEventListener('click', () => authDialog.close());


// ============================================================
// Шапка: вошёл или нет
// ============================================================
async function loadProfile(userId) {
  const { data, error } = await db.from('profiles').select('name, role').eq('id', userId).single();
  if (error || !data) return { name: '', role: 'guest' };
  return data;
}

function renderSignedOut() {
  userNameEl.hidden = true;
  userNameEl.textContent = '';
  logoutBtn.hidden = true;
  myBookingsBtn.hidden = true;
  adminBtn.hidden = true;
  loginBtn.hidden = false;
  // «Мои брони» без входа недоступны.
  myBookings = [];
  if (currentView() === 'mine') showView('home');
  if (currentView() === 'admin') loadAdmin(); // покажет «нет доступа»
}

async function renderSignedIn(user) {
  loginBtn.hidden = true;
  logoutBtn.hidden = false;
  myBookingsBtn.hidden = false;
  const profile = await loadProfile(user.id);
  userNameEl.textContent = profile.name || user.email;
  userNameEl.hidden = false;
  // Кнопка — только для удобства. Доступ к данным всё равно проверяет база.
  adminBtn.hidden = profile.role !== 'admin';
  if (currentView() === 'admin') loadAdmin();
}

// Supabase сообщает о входе и выходе, в том числе при загрузке страницы.
// Запросы к базе делаем после колбэка (setTimeout) — так советует документация supabase-js.
db.auth.onAuthStateChange((event, newSession) => {
  session = newSession;
  setTimeout(() => {
    if (session) renderSignedIn(session.user);
    else renderSignedOut();
    // Проверяем и адрес: событие приходит и в другие открытые вкладки сайта.
    if (event === 'PASSWORD_RECOVERY' && openedByRecoveryLink) {
      recovering = true;
      openAuth('newPassword');
    }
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
// Мои брони
// ============================================================
let myBookings = [];        // брони гостя из базы
let mineState = 'idle';     // idle | loading | ready | err_network
let confirmingId = null;    // у какой брони сейчас открыт вопрос «Точно отменить?»
let cancellingId = null;    // какая бронь сейчас отменяется

const TWO_HOURS = 2 * 60 * 60 * 1000;

function openMine() {
  setMessage($('#mineMessage'), '');
  confirmingId = null;
  showView('mine');
  loadMyBookings();
}

myBookingsBtn.addEventListener('click', openMine);
$('#doneMine').addEventListener('click', openMine);
$('#mineBack').addEventListener('click', () => showView('home'));

async function loadMyBookings() {
  mineState = 'loading';
  renderMine();
  // Row Level Security из шага 1 вернёт только брони этого гостя.
  const { data, error } = await db
    .from('bookings')
    .select('id, starts_at, guests, comment, status')
    .order('starts_at', { ascending: true });
  if (error) {
    mineState = 'err_network';
  } else {
    myBookings = data;
    mineState = 'ready';
  }
  renderMine();
}

// Время брони по Турции: «Суббота, 26 декабря» и «20:30».
function bookingDate(startsAt) {
  return new Intl.DateTimeFormat(locale(), {
    timeZone: RESTAURANT_TZ, weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date(startsAt));
}

function bookingTime(startsAt) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: RESTAURANT_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(startsAt));
}

function renderMine() {
  const content = $('#mineContent');
  content.innerHTML = '';

  if (mineState === 'loading') {
    content.append(textLine('loadingBookings', 'muted'));
    return;
  }
  if (mineState === 'err_network') {
    content.append(textLine('err_network', 'form-error'));
    return;
  }
  if (!myBookings.length) {
    content.append(textLine('noBookings', 'muted'));
    const book = document.createElement('button');
    book.type = 'button';
    book.className = 'btn btn-primary';
    book.textContent = t('bookTable');
    book.addEventListener('click', () => { renderBooking(); showView('book'); });
    content.append(book);
    return;
  }

  const now = Date.now();
  const byStart = (a, b) => new Date(a.starts_at) - new Date(b.starts_at);
  const upcoming = myBookings.filter(b => new Date(b.starts_at).getTime() > now).sort(byStart);
  const past = myBookings.filter(b => new Date(b.starts_at).getTime() <= now).sort(byStart).reverse();

  content.append(sectionTitle('upcoming'));
  if (upcoming.length) upcoming.forEach(b => content.append(bookingCard(b, now)));
  else content.append(textLine('noUpcoming', 'muted'));

  if (past.length) {
    content.append(sectionTitle('past'));
    past.forEach(b => content.append(bookingCard(b, now)));
  }
}

function textLine(key, className) {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = t(key);
  return p;
}

function sectionTitle(key) {
  const h = document.createElement('h2');
  h.className = 'mine-section';
  h.textContent = t(key);
  return h;
}

function bookingCard(b, now) {
  const card = document.createElement('article');
  card.className = 'booking-card';
  if (new Date(b.starts_at).getTime() <= now || b.status === 'cancelled') card.classList.add('is-faded');

  const head = document.createElement('div');
  head.className = 'booking-head';
  const when = document.createElement('p');
  when.className = 'booking-when';
  when.textContent = `${bookingDate(b.starts_at)} · ${bookingTime(b.starts_at)}`;
  const status = document.createElement('span');
  status.className = `status status-${b.status}`;
  status.textContent = t('status_' + b.status);
  head.append(when, status);
  card.append(head);

  const details = document.createElement('p');
  details.className = 'booking-details';
  details.textContent = t('guestsCount', { n: b.guests }) + (b.comment ? ` · ${b.comment}` : '');
  card.append(details);

  // Отменить можно только подтверждённую будущую бронь, если до неё 2 часа и больше.
  const start = new Date(b.starts_at).getTime();
  if (b.status === 'confirmed' && start > now) {
    if (start - now < TWO_HOURS) {
      card.append(textLine('callToCancel', 'booking-hint'));
    } else {
      card.append(cancelControls(b));
    }
  }
  return card;
}

function cancelControls(b) {
  const box = document.createElement('div');
  box.className = 'cancel-box';

  if (confirmingId !== b.id) {
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-light btn-small';
    cancel.textContent = t('cancel');
    cancel.addEventListener('click', () => {
      confirmingId = b.id;
      renderMine();
    });
    box.append(cancel);
    return box;
  }

  const question = document.createElement('span');
  question.className = 'cancel-question';
  question.textContent = t('confirmCancel');

  const yes = document.createElement('button');
  yes.type = 'button';
  yes.className = 'btn btn-danger btn-small';
  yes.textContent = cancellingId === b.id ? t('loading') : t('yesCancel');
  yes.disabled = cancellingId === b.id;
  yes.addEventListener('click', () => cancelBooking(b.id));

  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'btn btn-light btn-small';
  no.textContent = t('no');
  no.disabled = cancellingId === b.id;
  no.addEventListener('click', () => {
    confirmingId = null;
    renderMine();
  });

  box.append(question, yes, no);
  return box;
}

async function cancelBooking(id) {
  cancellingId = id;
  renderMine();
  const { data, error } = await db.rpc('cancel_booking', { p_booking_id: id });
  cancellingId = null;
  confirmingId = null;

  if (error) setMessage($('#mineMessage'), 'err_network');
  else if (!data.ok) setMessage($('#mineMessage'), 'code_' + data.error_code);
  else setMessage($('#mineMessage'), 'cancelledMsg');

  await loadMyBookings();
}


// ============================================================
// Админка
// ============================================================
let adminDay = restaurantToday();
let adminState = 'idle';      // idle | loading | ready | denied | err_network
let adminBookings = [];
let adminConfirmId = null;    // у какой брони открыт вопрос «Точно отменить?»
let adminBusyId = null;       // у какой брони сейчас меняется статус
let adminSearchTimer = null;

const adminDateEl = $('#adminDate');
const adminSearchEl = $('#adminSearch');

function openAdmin() {
  setMessage($('#adminMessage'), '');
  adminConfirmId = null;
  if (location.hash !== '#admin') history.replaceState(null, '', '#admin');
  showView('admin');
  loadAdmin();
}

adminBtn.addEventListener('click', openAdmin);
$('#adminBack').addEventListener('click', () => showView('home'));
window.addEventListener('hashchange', () => { if (location.hash === '#admin') openAdmin(); });

function setAdminDay(iso) {
  adminDay = iso;
  adminConfirmId = null;
  setMessage($('#adminMessage'), '');
  loadAdmin();
}

$('#dayPrev').addEventListener('click', () => setAdminDay(addDays(adminDay, -1)));
$('#dayNext').addEventListener('click', () => setAdminDay(addDays(adminDay, 1)));
$('#dayToday').addEventListener('click', () => setAdminDay(restaurantToday()));
adminDateEl.addEventListener('change', () => { if (adminDateEl.value) setAdminDay(adminDateEl.value); });
$('#adminRefresh').addEventListener('click', () => loadAdmin());

// Поиск: ждём, пока перестанут печатать, и только потом спрашиваем базу.
adminSearchEl.addEventListener('input', () => {
  clearTimeout(adminSearchTimer);
  adminSearchTimer = setTimeout(loadAdmin, 300);
});

let adminRequest = 0;
async function loadAdmin() {
  const requestId = ++adminRequest;
  if (!adminBookings.length) adminState = 'loading';
  renderAdmin();

  // Права проверяет сама функция в базе: гость получит not_admin, без входа — отказ.
  const { data, error } = await db.rpc('admin_list_bookings', {
    p_date: adminDay,
    p_search: adminSearchEl.value.trim() || null,
  });
  if (requestId !== adminRequest) return;

  if (error) {
    // Без входа у гостя нет права вызывать функцию вообще — это тоже «нет доступа».
    adminState = error.code === '42501' ? 'denied' : 'err_network';
    adminBookings = [];
  } else if (!data.ok) {
    adminState = ['not_admin', 'not_logged_in'].includes(data.error_code) ? 'denied' : 'err_network';
    adminBookings = [];
  } else {
    adminState = 'ready';
    adminBookings = data.bookings;
  }
  renderAdmin();
}

function renderAdmin() {
  const denied = adminState === 'denied';
  $('#adminDenied').hidden = !denied;
  $('#adminLoading').hidden = adminState !== 'loading';
  $('#adminPanel').hidden = denied || adminState === 'loading' || adminState === 'idle';
  adminDateEl.value = adminDay;

  const list = $('#adminList');
  list.innerHTML = '';
  if (adminState === 'err_network') {
    list.append(textLine('err_network', 'form-error'));
    $('#adminSummary').textContent = '';
    return;
  }
  if (adminState !== 'ready') return;

  // Итог дня: без отменённых броней.
  const active = adminBookings.filter(b => b.status !== 'cancelled');
  const guests = active.reduce((sum, b) => sum + b.guests, 0);
  $('#adminSummary').textContent =
    formatDate(adminDay, { weekday: 'long', day: 'numeric', month: 'long' }) + ' · ' +
    t('adminSummary', { b: active.length, g: guests });

  if (!adminBookings.length) {
    list.append(textLine('adminEmpty', 'muted'));
    return;
  }
  adminBookings.forEach(b => list.append(adminRow(b)));
}

function adminStatusLabel(status) {
  return status === 'arrived' || status === 'no_show' ? t('astatus_' + status) : t('status_' + status);
}

function adminRow(b) {
  const row = document.createElement('article');
  row.className = 'admin-row';
  if (b.status === 'cancelled') row.classList.add('is-faded');

  const time = document.createElement('div');
  time.className = 'admin-time';
  time.innerHTML = `<strong></strong><small></small>`;
  time.querySelector('strong').textContent = b.time;
  time.querySelector('small').textContent = `${t('table')} ${b.table}`;

  const who = document.createElement('div');
  who.className = 'admin-who';
  const name = document.createElement('p');
  name.className = 'admin-name';
  name.textContent = b.name;
  const phone = document.createElement('a');
  phone.className = 'admin-phone';
  phone.href = 'tel:' + String(b.phone).replace(/[^0-9+]/g, '');
  phone.textContent = b.phone;
  const details = document.createElement('p');
  details.className = 'booking-details';
  details.textContent = t('guestsCount', { n: b.guests }) + (b.comment ? ` · ${b.comment}` : '');
  who.append(name, phone, details);

  const side = document.createElement('div');
  side.className = 'admin-side';
  const status = document.createElement('span');
  status.className = `status status-${b.status}`;
  status.textContent = adminStatusLabel(b.status);
  side.append(status);
  if (b.status !== 'cancelled') side.append(adminActions(b));

  row.append(time, who, side);
  return row;
}

function adminActions(b) {
  const box = document.createElement('div');
  box.className = 'cancel-box';
  const busy = adminBusyId === b.id;

  if (adminConfirmId === b.id) {
    const question = document.createElement('span');
    question.className = 'cancel-question';
    question.textContent = t('confirmCancel');
    box.append(question,
      actionButton(busy ? t('loading') : t('yesCancel'), 'btn-danger', busy, () => setStatus(b.id, 'cancelled')),
      actionButton(t('no'), 'btn-light', busy, () => { adminConfirmId = null; renderAdmin(); }));
    return box;
  }

  if (b.status !== 'arrived') box.append(actionButton(t('markArrived'), 'btn-primary', busy, () => setStatus(b.id, 'arrived')));
  if (b.status !== 'no_show') box.append(actionButton(t('markNoShow'), 'btn-light', busy, () => setStatus(b.id, 'no_show')));
  box.append(actionButton(t('cancel'), 'btn-light', busy, () => { adminConfirmId = b.id; renderAdmin(); }));
  return box;
}

function actionButton(text, style, disabled, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn ${style} btn-small`;
  btn.textContent = text;
  btn.disabled = disabled;
  btn.addEventListener('click', onClick);
  return btn;
}

async function setStatus(id, status) {
  adminBusyId = id;
  renderAdmin();
  const { data, error } = await db.rpc('admin_set_status', { p_booking_id: id, p_status: status });
  adminBusyId = null;
  adminConfirmId = null;

  if (error) setMessage($('#adminMessage'), 'err_network');
  else if (!data.ok) setMessage($('#adminMessage'), 'code_' + data.error_code);
  else setMessage($('#adminMessage'), status === 'cancelled' ? 'cancelledMsg' : 'statusSaved');

  await loadAdmin();
}


// ============================================================
// Старт
// ============================================================
applyTranslations();
renderBooking();
if (location.hash === '#admin') openAdmin();
// Ссылка из письма устарела или уже использована: предлагаем запросить новую.
if (recoveryLinkFailed) {
  history.replaceState(null, '', location.pathname + location.search);
  openAuth('forgot');
  setFormError(forgotForm, 'err_link_expired');
}
