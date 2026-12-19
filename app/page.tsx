import Link from "next/link";

const TG_LINK = "https://t.me/fastdirekt";

export default function LandingPage() {
  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="lp-container lp-header-inner">
          <Link href="/" className="lp-brand">
            <span className="lp-brand-dot" aria-hidden="true" />
            <span>FastDirect</span>
          </Link>
          <nav className="lp-nav" aria-label="Навигация">
            <a href="#how">Как работает</a>
            <a href="#pricing">Тарифы</a>
            <a href="#faq">FAQ</a>
          </nav>
          <Link href="/login" className="ghost lp-login-btn">
            Войти в кабинет
          </Link>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-container lp-hero-grid">
            <div className="lp-hero-copy">
              <p className="eyebrow">Официальный Meta API · Reels, Direct и Stories</p>
              <h1>Автоответы в Instagram 24/7 — превращайте комментарии под Reels в заявки на автопилоте</h1>
              <p className="lp-hero-lead">
                Пока вы спите, снимаете контент или отдыхаете, FastDirect за 2 секунды отвечает под
                комментарием и отправляет ссылку, гайд или оффер прямо в Direct. Без сложных схем,
                VPN и зарубежных карт.
              </p>
              <div className="lp-cta-row">
                <a href={TG_LINK} target="_blank" rel="noopener noreferrer" className="primary lp-btn-lg">
                  Подключить в Telegram
                </a>
                <a href="#pricing" className="ghost lp-btn-lg">
                  Смотреть тарифы
                </a>
              </div>
              <ul className="lp-chips">
                <li>24/7 без VPN и зарубежных карт</li>
                <li>Оплата картой РФ</li>
                <li>Прощает опечатки и регистр</li>
                <li>Антиспам-пауза</li>
                <li>Личная админка</li>
              </ul>
            </div>

            <div className="lp-demo-card" aria-label="Пример работы FastDirect">
              <div className="lp-demo-head">
                <span className="pill on">Бот активен · 24/7</span>
                <span className="meta">Ответ за 2 сек</span>
              </div>
              <div className="lp-chat">
                <div className="lp-bubble user">
                  <span className="lp-bubble-tag">Комментарий под Reels</span>
                  <p>Хочу гайд!! ПХУКЭТ</p>
                </div>
                <div className="lp-bubble bot-public">
                  <span className="lp-bubble-tag">Публичный ответ под комментом</span>
                  <p>Загляни в Директ, уже отправили ссылку ✨</p>
                </div>
                <div className="lp-bubble bot-dm">
                  <span className="lp-bubble-tag">Сообщение в Direct</span>
                  <p>
                    Привет! Ловите доступ к гайду и полезным материалам по ссылке ниже 👇
                    <br />
                    <strong>t.me/ваш_бот_или_сайт</strong>
                  </p>
                </div>
              </div>
              <div className="lp-demo-foot">
                <span>Распознана опечатка «ПХУКЭТ» → правило «Гайд»</span>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="lp-section">
          <div className="lp-container">
            <p className="eyebrow">Как это работает</p>
            <h2>3 простых шага к заявкам на автопилоте</h2>
            <div className="lp-steps-grid">
              <article className="lp-card">
                <span className="lp-step-num">01</span>
                <h3>Зритель пишет кодовое слово</h3>
                <p>
                  Подписчик оставляет слово-триггер под вашим Reels, отвечает на Stories или пишет в
                  Direct — в любом регистре и даже с опечатками.
                </p>
              </article>
              <article className="lp-card">
                <span className="lp-step-num">02</span>
                <h3>Бот отвечает за 2 секунды</h3>
                <p>
                  FastDirect автоматически оставляет живой ответ под комментарием (с ротацией фраз,
                  чтобы не повторяться) и отправляет ссылку или гайд в Direct.
                </p>
              </article>
              <article className="lp-card">
                <span className="lp-step-num">03</span>
                <h3>Вы получаете горячие заявки 24/7</h3>
                <p>
                  Подписчики переходят в ваш Telegram, на сайт или в воронку продаж сразу на пике
                  интереса — без ручной рутины и потерянных лидов.
                </p>
              </article>
            </div>
          </div>
        </section>

        <section id="pricing" className="lp-section">
          <div className="lp-container">
            <p className="eyebrow">Тарифы</p>
            <h2>Прозрачные цены с оплатой картой РФ</h2>
            <p className="lp-section-sub">
              Без скрытых комиссий, зарубежных сервисов и ограничений по количеству кодовых слов.
            </p>
            <div className="lp-pricing-grid">
              <article className="lp-price-card">
                <div className="lp-price-top">
                  <h3>Самостоятельный</h3>
                  <p className="lp-price">
                    1 990 ₽<span>/мес</span>
                  </p>
                  <p className="meta">Для тех, кто хочет быстро подключить бота самостоятельно</p>
                </div>
                <ul className="lp-features">
                  <li>Личный кабинет 24/7</li>
                  <li>Безлимит кодовых слов (Reels, Direct, Stories)</li>
                  <li>Защита от спама и пауза на повторные ответы</li>
                  <li>Распознавание опечаток и любого регистра</li>
                  <li>Пошаговая инструкция подключения за 5 минут</li>
                </ul>
                <a href={TG_LINK} target="_blank" rel="noopener noreferrer" className="ghost lp-price-cta">
                  Подключить в Telegram
                </a>
              </article>

              <article className="lp-price-card featured">
                <span className="lp-badge">Популярный</span>
                <div className="lp-price-top">
                  <h3>Под ключ</h3>
                  <p className="lp-price">
                    9 900 ₽<span> запуск</span>
                  </p>
                  <p className="meta">Полный запуск за вас + первый месяц обслуживания включён</p>
                </div>
                <ul className="lp-features">
                  <li>Полное подключение аккаунта Instagram и Meta за вас</li>
                  <li>Настройка первых воронок, текстов и кодовых слов</li>
                  <li>Личный кабинет с полным контролем правил и логов</li>
                  <li>Первый месяц обслуживания включён в стоимость</li>
                  <li>Далее продление всего 1 990 ₽/мес</li>
                </ul>
                <a href={TG_LINK} target="_blank" rel="noopener noreferrer" className="primary lp-price-cta">
                  Заказать под ключ
                </a>
              </article>

              <article className="lp-price-card">
                <div className="lp-price-top">
                  <h3>Годовой</h3>
                  <p className="lp-price">
                    17 900 ₽<span>/год</span>
                  </p>
                  <p className="meta">~1 490 ₽/мес — выгода почти 6 000 ₽ за год</p>
                </div>
                <ul className="lp-features">
                  <li>Всё из тарифа «Самостоятельный» на 12 месяцев</li>
                  <li>Без ежемесячных списаний и напоминаний</li>
                  <li>Безлимит правил, кодовых слов и автоответов 24/7</li>
                  <li>Личный кабинет, симулятор и журнал событий</li>
                  <li>Приоритетная поддержка в Telegram</li>
                </ul>
                <a href={TG_LINK} target="_blank" rel="noopener noreferrer" className="ghost lp-price-cta">
                  Оформить на год
                </a>
              </article>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-section">
          <div className="lp-container">
            <p className="eyebrow">Частые вопросы</p>
            <h2>Ответы на главные вопросы</h2>
            <div className="lp-faq-grid">
              <article className="lp-card">
                <h3>Как происходит оплата? Можно ли картой РФ?</h3>
                <p>
                  Да, оплата принимается обычной российской картой или по СБП (официальный чек от
                  самозанятого). Никаких зарубежных карт и посредников не требуется.
                </p>
              </article>
              <article className="lp-card">
                <h3>Это безопасно для аккаунта Instagram?</h3>
                <p>
                  Да. FastDirect работает через официальный Meta Instagram Messaging API без
                  передачи вашего логина и пароля от Instagram, а встроенная антиспам-пауза защищает
                  от повторных сообщений одному человеку.
                </p>
              </article>
              <article className="lp-card">
                <h3>Сработает ли бот, если пишут капсом или с опечатками?</h3>
                <p>
                  Да! Бот не чувствителен к регистру («ГАЙД», «Гайд», «гайд») и сам распознаёт
                  частые опечатки и словоформы, при этом не реагируя случайно на чужие слова.
                </p>
              </article>
              <article className="lp-card">
                <h3>Сколько правил и кодовых слов можно добавить?</h3>
                <p>
                  Количество правил и кодовых слов не ограничено — вы можете сделать отдельные
                  воронки под каждый Reels, гайд, продукт или консультацию в одном личном кабинете.
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div>
            <strong className="lp-brand-text">FastDirect</strong>
            <p className="meta" style={{ margin: "6px 0 0" }}>
              Автоответчик для Instagram 24/7 · Поддержка:{" "}
              <a href={TG_LINK} target="_blank" rel="noopener noreferrer">
                @fastdirekt
              </a>
            </p>
          </div>
          <div className="lp-footer-links">
            <Link href="/privacy">Политика конфиденциальности</Link>
            <Link href="/terms">Пользовательское соглашение</Link>
            <Link href="/login">Войти в кабинет</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
