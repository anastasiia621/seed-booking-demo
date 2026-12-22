// Все тексты сайта на трёх языках. В HTML у элемента пишем data-i18n="ключ",
// для подсказки в поле — data-i18n-placeholder, для подписи кнопки-значка — data-i18n-aria.

const TEXTS = {
  tr: {
    pageTitle: 'SEED Fethiye — Rezervasyon (Demo)',
    demo: 'Demo — SEED\'in resmi sitesi değildir. Rezervasyonlar restorana iletilmez.',
    language: 'Dil',
    login: 'Giriş yap',
    logout: 'Çıkış',
    eyebrow: 'Fethiye · Akdeniz mutfağı',
    heroTitle: 'Masanızı ayırtın',
    heroLead: 'Mevsiminde, yerel malzemelerle hazırlanan tabaklar ve gün batımına özel kokteyller. Masanızı birkaç saniyede ayırtın.',
    bookTable: 'Rezervasyon yap',
    bookSoon: 'Rezervasyon ekranı bir sonraki adımda eklenecek.',
    addressTitle: 'Adres',
    address: 'Cahit Gündüz Cad. No. 42, Fethiye / Muğla',
    hoursTitle: 'Çalışma saatleri',
    hours: 'Her gün 12:00 – 00:00',
    closedDay: 'Salı kapalı',
    footer: 'Bu sayfa, SEED için hazırlanmış bir online rezervasyon demosudur.',
    close: 'Kapat',
    tabLogin: 'Giriş',
    tabRegister: 'Kayıt ol',
    loginTitle: 'Hesabınıza giriş yapın',
    registerTitle: 'Yeni hesap oluşturun',
    name: 'Ad',
    phone: 'Telefon',
    email: 'E-posta',
    password: 'Şifre',
    passwordHint: 'En az 8 karakter',
    phonePlaceholder: '+90 5xx xxx xx xx',
    submitLogin: 'Giriş yap',
    submitRegister: 'Kayıt ol',
    loading: 'Lütfen bekleyin…',
    welcome: 'Hoş geldiniz!',
    confirmEmail: 'Kaydınızı tamamlamak için e-postanızı kontrol edin.',
    err_name: 'Adınızı yazın (en fazla 80 karakter).',
    err_phone: 'Geçerli bir telefon numarası yazın (7–30 karakter: rakam, boşluk, + - ( )).',
    err_email: 'Geçerli bir e-posta adresi yazın.',
    err_password: 'Şifre en az 8 karakter olmalı.',
    err_invalid_credentials: 'E-posta veya şifre hatalı.',
    err_user_exists: 'Bu e-posta ile zaten bir hesap var. Giriş yapın.',
    err_weak_password: 'Şifre çok zayıf. Daha uzun bir şifre deneyin.',
    err_rate_limit: 'Çok fazla deneme. Birkaç dakika sonra tekrar deneyin.',
    err_email_not_confirmed: 'E-posta adresiniz henüz onaylanmadı.',
    err_network: 'Bağlantı yok. Lütfen tekrar deneyin.',
    err_unknown: 'Bir şeyler ters gitti. Lütfen tekrar deneyin.',
  },

  en: {
    pageTitle: 'SEED Fethiye — Booking (Demo)',
    demo: 'Demo — not the official SEED website. Bookings are not sent to the restaurant.',
    language: 'Language',
    login: 'Log in',
    logout: 'Log out',
    eyebrow: 'Fethiye · Mediterranean kitchen',
    heroTitle: 'Book your table',
    heroLead: 'Seasonal plates made with local produce and sunset cocktails. Reserve your table in a few seconds.',
    bookTable: 'Book a table',
    bookSoon: 'The booking screen comes in the next step.',
    addressTitle: 'Address',
    address: 'Cahit Gündüz Cad. No. 42, Fethiye / Muğla',
    hoursTitle: 'Opening hours',
    hours: 'Every day 12:00 – 00:00',
    closedDay: 'Closed on Tuesdays',
    footer: 'This page is an online booking demo prepared for SEED.',
    close: 'Close',
    tabLogin: 'Log in',
    tabRegister: 'Sign up',
    loginTitle: 'Log in to your account',
    registerTitle: 'Create an account',
    name: 'Name',
    phone: 'Phone',
    email: 'Email',
    password: 'Password',
    passwordHint: 'At least 8 characters',
    phonePlaceholder: '+90 5xx xxx xx xx',
    submitLogin: 'Log in',
    submitRegister: 'Sign up',
    loading: 'Please wait…',
    welcome: 'Welcome!',
    confirmEmail: 'Check your email to finish signing up.',
    err_name: 'Enter your name (up to 80 characters).',
    err_phone: 'Enter a valid phone number (7–30 characters: digits, spaces, + - ( )).',
    err_email: 'Enter a valid email address.',
    err_password: 'The password must be at least 8 characters.',
    err_invalid_credentials: 'Wrong email or password.',
    err_user_exists: 'An account with this email already exists. Please log in.',
    err_weak_password: 'The password is too weak. Try a longer one.',
    err_rate_limit: 'Too many attempts. Please try again in a few minutes.',
    err_email_not_confirmed: 'Your email address is not confirmed yet.',
    err_network: 'No connection. Please try again.',
    err_unknown: 'Something went wrong. Please try again.',
  },

  ru: {
    pageTitle: 'SEED Fethiye — Бронь (демо)',
    demo: 'Демо — это не официальный сайт SEED. Брони не передаются в ресторан.',
    language: 'Язык',
    login: 'Войти',
    logout: 'Выйти',
    eyebrow: 'Фетхие · Средиземноморская кухня',
    heroTitle: 'Забронируйте столик',
    heroLead: 'Сезонные блюда из местных продуктов и коктейли на закате. Забронируйте столик за несколько секунд.',
    bookTable: 'Забронировать',
    bookSoon: 'Экран брони появится на следующем шаге.',
    addressTitle: 'Адрес',
    address: 'Cahit Gündüz Cad. No. 42, Fethiye / Muğla',
    hoursTitle: 'Часы работы',
    hours: 'Каждый день 12:00 – 00:00',
    closedDay: 'Вторник — выходной',
    footer: 'Эта страница — демо онлайн-брони, подготовленное для SEED.',
    close: 'Закрыть',
    tabLogin: 'Вход',
    tabRegister: 'Регистрация',
    loginTitle: 'Войдите в аккаунт',
    registerTitle: 'Создайте аккаунт',
    name: 'Имя',
    phone: 'Телефон',
    email: 'Email',
    password: 'Пароль',
    passwordHint: 'Минимум 8 символов',
    phonePlaceholder: '+90 5xx xxx xx xx',
    submitLogin: 'Войти',
    submitRegister: 'Зарегистрироваться',
    loading: 'Подождите…',
    welcome: 'Добро пожаловать!',
    confirmEmail: 'Проверьте почту, чтобы закончить регистрацию.',
    err_name: 'Напишите имя (до 80 символов).',
    err_phone: 'Напишите телефон (7–30 символов: цифры, пробелы, + - ( )).',
    err_email: 'Напишите правильный email.',
    err_password: 'Пароль должен быть не короче 8 символов.',
    err_invalid_credentials: 'Неверный email или пароль.',
    err_user_exists: 'Аккаунт с этим email уже есть. Войдите.',
    err_weak_password: 'Слишком простой пароль. Попробуйте длиннее.',
    err_rate_limit: 'Слишком много попыток. Попробуйте через несколько минут.',
    err_email_not_confirmed: 'Ваш email ещё не подтверждён.',
    err_network: 'Нет связи. Попробуйте ещё раз.',
    err_unknown: 'Что-то пошло не так. Попробуйте ещё раз.',
  },
};

const LANGS = ['tr', 'en', 'ru'];
let currentLang = 'tr';
try {
  const saved = localStorage.getItem('seed.lang');
  if (LANGS.includes(saved)) currentLang = saved;
} catch (e) { /* без localStorage остаётся турецкий */ }

// Текст по ключу на текущем языке. Если ключа нет — показываем сам ключ, чтобы ошибку было видно.
function t(key) {
  return (TEXTS[currentLang] && TEXTS[currentLang][key]) || TEXTS.en[key] || key;
}

// Перевести всю страницу.
function applyTranslations() {
  document.documentElement.lang = currentLang;
  document.title = t('pageTitle');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('[data-lang]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === currentLang));
  });
}

function setLang(lang) {
  if (!LANGS.includes(lang)) return;
  currentLang = lang;
  try { localStorage.setItem('seed.lang', lang); } catch (e) { /* не страшно */ }
  applyTranslations();
}
