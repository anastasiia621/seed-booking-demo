// SEED — бронь столиков. Шаг 3: подключение к Supabase, регистрация, вход, выход.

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


// ---------- Язык ----------
document.querySelectorAll('[data-lang]').forEach(btn => {
  btn.addEventListener('click', () => {
    setLang(btn.dataset.lang);
    retranslateErrors();
  });
});

// Ошибки хранят ключ текста в data-error-key, поэтому при смене языка переводятся заново.
function retranslateErrors() {
  document.querySelectorAll('[data-error-key]').forEach(el => {
    el.textContent = el.dataset.errorKey ? t(el.dataset.errorKey) : '';
  });
}


// ---------- Окно входа ----------
function openAuth(tab = 'login') {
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

document.querySelectorAll('[data-tab]').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});
$('#authClose').addEventListener('click', () => authDialog.close());
loginBtn.addEventListener('click', () => openAuth('login'));

// Кнопка брони: без входа открывает вход. Сам экран брони появится на шаге 4.
$('#bookBtn').addEventListener('click', () => {
  if (!session) {
    openAuth('login');
  } else {
    $('#bookNote').hidden = false;
  }
});


// ---------- Ошибки в форме ----------
function setFieldError(form, field, key) {
  const input = form.elements[field];
  const errorEl = form.querySelector(`.field-error[data-for="${field}"]`);
  errorEl.dataset.errorKey = key || '';
  errorEl.textContent = key ? t(key) : '';
  input.setAttribute('aria-invalid', key ? 'true' : 'false');
}

function setFormError(form, key) {
  const errorEl = form.querySelector('.form-error');
  errorEl.dataset.errorKey = key || '';
  errorEl.textContent = key ? t(key) : '';
}

function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach(el => {
    setFieldError(form, el.dataset.for, '');
  });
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


// ---------- Проверка полей на странице ----------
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

function setBusy(form, busy) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = busy;
  button.textContent = busy ? t('loading') : t(button.dataset.i18n);
}


// ---------- Вход ----------
loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormError(loginForm, '');
  const values = validate(loginForm, ['email', 'password']);
  if (!values) return;

  setBusy(loginForm, true);
  const { error } = await db.auth.signInWithPassword({
    email: values.email,
    password: values.password,
  });
  setBusy(loginForm, false);

  if (error) {
    setFormError(loginForm, authErrorKey(error));
    return;
  }
  loginForm.reset();
  authDialog.close();
});


// ---------- Регистрация ----------
registerForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormError(registerForm, '');
  const values = validate(registerForm, ['name', 'phone', 'email', 'password']);
  if (!values) return;

  setBusy(registerForm, true);
  // Имя и телефон уходят вместе с регистрацией — база сама создаст профиль (шаг 1).
  const { data, error } = await db.auth.signUp({
    email: values.email,
    password: values.password,
    options: { data: { name: values.name, phone: values.phone } },
  });
  setBusy(registerForm, false);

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
  authDialog.close();
});


// ---------- Выход ----------
logoutBtn.addEventListener('click', async () => {
  await db.auth.signOut();
});


// ---------- Шапка: вошёл или нет ----------
async function loadProfileName(userId) {
  const { data, error } = await db
    .from('profiles')
    .select('name')
    .eq('id', userId)
    .single();
  if (error || !data) return '';
  return data.name;
}

function renderSignedOut() {
  userNameEl.hidden = true;
  userNameEl.textContent = '';
  logoutBtn.hidden = true;
  loginBtn.hidden = false;
  $('#bookNote').hidden = true;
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


// ---------- Старт ----------
applyTranslations();
