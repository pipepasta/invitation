import { content, portraits, sealUrl } from 'virtual:invitation-content';
import type { RenderAssetTags } from 'void';
import { raw } from 'void/html';
import type { Child } from 'void/jsx';
import {
  clockTime,
  countdown,
  dottedDate,
  englishDate,
  givenName,
  isOnDay,
  jstDay,
  nextInDay,
  spelledTime,
  weekdayJa,
} from './format';
import { images } from './images';
import { SiteIcons } from './site-icons';
import { Slip } from './slip';

export const FONTS =
  'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500' +
  '&family=Pinyon+Script&family=Shippori+Mincho:wght@400;500&display=swap';

// Runs before the page paints. With JS the envelope covers the page until the client opens it,
// except on a return visit to an invitation opened here before, which lands on the reply card
// unless ?envelope=1 asks for the envelope again.
// Should the client never start (a failed load), the page unlocks so the invitation stays readable.
const HEAD_SCRIPT = `{const h=document.documentElement;h.classList.add('js');
if(!h.classList.contains('landed')){let back=false;
try{back=!!h.dataset.remember&&localStorage.getItem(h.dataset.remember)!==null&&!/[?&]envelope=/.test(location.search)}catch(e){}
h.classList.add(...(back?['landed','returning']:['locked']))}
history.scrollRestoration='manual';
const unlock=()=>h.classList.remove('js','locked');
addEventListener('error',unlock);
setTimeout(()=>{if(!h.classList.contains('booted'))unlock()},15000)}`;

const RULE =
  '<svg class="rl" viewBox="0 0 120 14" aria-hidden="true"><path d="M2 7H49M71 7H118" stroke="currentColor" ' +
  'stroke-width=".8"/><path d="M60 1.5l5.5 5.5-5.5 5.5-5.5-5.5z" fill="none" stroke="currentColor" ' +
  'stroke-width=".8"/><circle cx="60" cy="7" r="1.6" fill="currentColor"/></svg>';

// What ripens on the vine beside the schedule, one for each time. The strawberry, cherries and blackberry
// that decorate other cards come last, so a day of up to six times repeats no fruit on the page.
const FRUITS = [
  images.orange,
  images.pomegranate,
  images.grapes,
  images.fig,
  images.pear,
  images.peach,
  images.strawberry,
  images.cherries,
  images.blackberry,
];

const telHref = (tel: string) => `tel:${tel.replace(/[^\d+]/g, '')}`;

type Addressee = { token: string; addresseeJa: string; addresseeEn: string };

type PageProps = {
  assetTags: RenderAssetTags;
  origin: string;
  invitation: Addressee;
  /** False after a form post: the page shows landed, without the envelope. */
  envelope: boolean;
  /** Opened from the admin screen: the open is neither recorded nor remembered. */
  preview: boolean;
  /** The page is shown as it looks at another time than the real one, so the client must keep to now. */
  pretend: boolean;
  now: Date;
  /** The reply card. */
  children: Child;
};

/** The invitation as one guest sees it: the envelope with their name, the card, the details and the reply card. */
export function GuestPage({ assetTags, origin, invitation, envelope, preview, pretend, now, children }: PageProps) {
  const { couple, event, venue, greeting, notes, schedule, og } = content;
  const names = [givenName(couple.groom.en), givenName(couple.bride.en)] as const;
  const title = `${invitation.addresseeJa}へ　${og.title}`;
  const day = jstDay(event.date);
  const start = clockTime(event.startsAt);
  return (
    <>
      {raw('<!doctype html>')}
      <html
        lang="ja"
        class={envelope ? undefined : 'landed'}
        data-now={pretend ? now.toISOString() : undefined}
        data-remember={preview ? undefined : `opened:/i/${invitation.token}`}
      >
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
          <title>{title}</title>
          <SiteIcons />
          <meta property="og:title" content={title} />
          <meta property="og:description" content={og.description} />
          <meta property="og:type" content="website" />
          <meta property="og:image" content={`${origin}/og.jpg`} />
          <meta name="twitter:card" content="summary_large_image" />
          {envelope && (
            <>
              <link rel="preload" as="image" href={images.garden} />
              <link rel="preload" as="image" href={images.envPocket} />
              <link rel="preload" as="image" href={images.envFlap} />
              <link rel="preload" as="image" href={sealUrl} />
            </>
          )}
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="" />
          <link href={FONTS} rel="stylesheet" />
          <script>{raw(HEAD_SCRIPT)}</script>
          {raw(assetTags.css + assetTags.preloads)}
        </head>
        <body>
          {envelope && <Envelope invitation={invitation} preview={preview} />}
          <main>
            <section class="hero" aria-label="招待状">
              <div class="hw">
                <img class="sprig sp-s" data-pet="strawberry" data-depth="-0.09" src={images.strawberry} alt="" />
                <img class="sprig sp-uni" data-pet="unicorn" data-depth="-0.05" src={images.unicorn} alt="" />
                <div class="print" id="print" data-depth="0.07">
                  <span class="pat"></span>
                </div>
                <article class="card" id="inv">
                  <div class="ct">
                    <p class="tw">Together with their families</p>
                    <h1 class="nm">
                      <span class="foil">{names[0]}</span>
                      <span class="and">&amp;</span>
                      <span class="foil">{names[1]}</span>
                    </h1>
                    <p class="iv">
                      invite you to celebrate
                      <br />
                      their wedding
                    </p>
                    {raw(RULE)}
                    <p class="dt">{englishDate(event.date)}</p>
                    <p class="vn">
                      {spelledTime(event.startsAt)}
                      <br />
                      {venue.nameEn}
                    </p>
                  </div>
                </article>
              </div>
              <p class="cue">Scroll for the details</p>
            </section>

            {isOnDay(now, event.date) ? <Today now={now} /> : <Countdown now={now} />}

            <div class="sheets">
              <article class="sheet msg" data-seed="21">
                <img class="perch pc-gf waits" data-pet="goldfinch" src={images.goldfinch} alt="" />
                <h2>
                  <span class="foil">With Gratitude</span>
                </h2>
                <span class="kick">ご挨拶</span>
                {greeting.paragraphs.map((p) => (
                  <p>{p.split(/([ \n])/).map((part, i) => (i % 2 ? part : <span class="phrase">{part}</span>))}</p>
                ))}
                <p class="sign">
                  {greeting.dateLine}
                  <br />
                  {greeting.signature}
                </p>
              </article>

              <div class="orb-fly" id="orbFly" aria-hidden="true">
                <img src={images.orbRabbits} alt="" />
              </div>

              {portraits.length > 0 && <Gallery token={invitation.token} />}

              <article class="sheet day" data-seed="22">
                <img class="sprig sp-hp waits" data-pet="hoopoe" src={images.hoopoe} alt="" />
                <h2>
                  <span class="foil">The Day</span>
                </h2>
                <span class="kick">当日のご案内</span>
                <p class="big">
                  <span class="n">{String(day.year)}</span>年<span class="n">{String(day.month)}</span>月
                  <span class="n">{String(day.day)}</span>日（{weekdayJa(day)}）
                </p>
                <ol class="tl">
                  {schedule.map((item, i) => (
                    <li class={item.time === start ? 'key' : undefined}>
                      <time>{item.time}</time>
                      <span class="dm">
                        <img src={FRUITS[i % FRUITS.length]} alt="" />
                      </span>
                      <span>
                        <b>{item.title}</b>
                        <small>{item.place}</small>
                      </span>
                    </li>
                  ))}
                </ol>
              </article>

              <article class="sheet venue" data-seed="23">
                <img class="sprig sp-bb" data-pet="blackberry" src={images.blackberry} alt="" />
                <h2>
                  <span class="foil">The Venue</span>
                </h2>
                <span class="kick">会場</span>
                <Venue />
                <p class="vn2">
                  <small>{venue.nameEn}</small>
                  {venue.nameJa}
                </p>
                <p class="addr2">
                  {`〒${venue.postalCode} ${venue.address}`}
                  <br />
                  TEL <a href={telHref(venue.tel)}>{venue.tel}</a>
                </p>
                <dl class="acc">
                  {venue.access.map((a) => (
                    <div>
                      <dt>{a.label}</dt>
                      <dd>{a.text}</dd>
                    </div>
                  ))}
                  {venue.shuttle && (
                    <div>
                      <dt>送迎バス</dt>
                      <dd>
                        {venue.shuttle.text}
                        {venue.shuttle.url && (
                          <>
                            {' '}
                            <a href={venue.shuttle.url} target="_blank" rel="noopener">
                              詳しい案内
                            </a>
                          </>
                        )}
                      </dd>
                    </div>
                  )}
                </dl>
                <a class="btn" href={venue.mapUrl} target="_blank" rel="noopener">
                  地図アプリで開く
                </a>
              </article>

              {notes.length > 0 && (
                <article class="sheet notes" data-seed="24">
                  <img class="perch pc-owl waits" data-pet="owl" src={images.owl} alt="" />
                  <h2>
                    <span class="foil">Notes</span>
                  </h2>
                  <span class="kick">ゲストの皆さまへ</span>
                  {notes.map((note) => (
                    <details>
                      <summary>{note.title}</summary>
                      <p>{note.body}</p>
                    </details>
                  ))}
                </article>
              )}

              <article class="sheet rsvp" id="rsvp" data-seed="25">
                <img class="perch pc-kf waits" data-pet="kingfisher" src={images.kingfisher} alt="" />
                {children}
              </article>
            </div>

            <section class="end">
              <img class="beast b-l" data-pet="giraffe" src={images.giraffe} alt="" />
              <img class="beast b-r" data-pet="elephant" src={images.elephant} alt="" />
              <div class="eseal">
                <img src={sealUrl} alt="" draggable="false" />
              </div>
              <p class="wl">With love,</p>
              <p class="sig">{`${names[0]} & ${names[1]}`}</p>
              <p class="d">{dottedDate(event.date)}</p>
              <p class="again">
                <button type="button" class="btn" hidden data-again>
                  封筒からもう一度見る
                </button>
              </p>
            </section>
          </main>
          {!preview && <SendOff names={names} />}
          {raw(assetTags.body)}
        </body>
      </html>
    </>
  );
}

function Countdown({ now }: { now: Date }) {
  const left = countdown(now, content.event.startsAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <section class="count" aria-label="挙式までのカウントダウン">
      <p>
        {left.days + left.hours + left.minutes + left.seconds > 0
          ? 'Counting down to our day'
          : 'Thank you for celebrating with us'}
      </p>
      <div class="cd" role="timer" data-until={content.event.startsAt}>
        <img
          class="perch"
          data-pet="cherries"
          src={images.cherries}
          alt=""
          style="left:-22px;top:-48px;width:78px;rotate:-10deg"
        />
        <div>
          <b class="foil" data-cd="days">
            {String(left.days)}
          </b>
          <span>days</span>
        </div>
        <div>
          <b class="foil" data-cd="hours">
            {pad(left.hours)}
          </b>
          <span>hours</span>
        </div>
        <div>
          <b class="foil" data-cd="minutes">
            {pad(left.minutes)}
          </b>
          <span>minutes</span>
        </div>
        <div>
          <b class="foil" data-cd="seconds">
            {pad(left.seconds)}
          </b>
          <span>seconds</span>
        </div>
      </div>
    </section>
  );
}

/**
 * What takes the countdown's place on the day itself: the next thing to be on time for, the way
 * there and the telephone. The client moves on to the next step while the page stays open.
 */
function Today({ now }: { now: Date }) {
  const { event, schedule, venue } = content;
  const day = jstDay(event.date);
  const times = schedule.map((item) => item.time);
  const next = nextInDay(now, event.date, times);
  return (
    <section
      class="count today"
      id="today"
      aria-label="本日のご案内"
      data-day={event.date}
      data-times={times.join(',')}
    >
      <article class="sheet" data-seed="26">
        <img class="perch pc-owl waits" data-pet="owl" src={images.owl} alt="" />
        <h2>
          <span class="foil">Today</span>
        </h2>
        <span class="kick">{`本日 ${day.month}月${day.day}日（${weekdayJa(day)}）`}</span>
        <div class="steps" aria-live="polite">
          {schedule.map((item, i) => (
            <div class="step" hidden={i !== next} data-step>
              <p class="lead">{i === 0 ? 'お気をつけてお越しください' : '次のご案内'}</p>
              <p class="at">
                <time>{item.time}</time>
                <b>{item.title}</b>
              </p>
              <p class="where">{item.place}</p>
            </div>
          ))}
          <div class="step" hidden={next !== schedule.length} data-step>
            <p class="done">本日はありがとうございました</p>
          </div>
        </div>
        <div class="ways">
          <a class="btn" href={venue.mapUrl} target="_blank" rel="noopener">
            地図アプリで開く
          </a>
          <a class="btn" href={telHref(venue.tel)}>
            会場に電話する
          </a>
        </div>
      </article>
    </section>
  );
}

/** The couple's portraits in gold frames, side by side in a row to swipe through. */
function Gallery({ token }: { token: string }) {
  return (
    <section class="gallery" id="gallery" aria-label="お二人の写真">
      <div class="row" tabindex={0}>
        {portraits.map(({ name }, i) => (
          <img
            class="framed"
            src={`/i/${token}/portraits/${name}`}
            alt={`お二人の写真 ${i + 1}`}
            width={800}
            height={1000}
            loading="lazy"
            decoding="async"
            draggable="false"
          />
        ))}
      </div>
      {portraits.length > 1 && (
        <>
          <button type="button" class="turn prev" data-turn="-1" aria-label="前の写真"></button>
          <button type="button" class="turn next" data-turn="1" aria-label="次の写真"></button>
          <p class="pips" aria-hidden="true">
            {portraits.map((_, i) => (
              <i class={i === 0 ? 'on' : undefined}></i>
            ))}
          </p>
        </>
      )}
    </section>
  );
}

/** The venue painting, with its boat, birds and window light as parts the page can move. */
function Venue() {
  return (
    <div class="villa" id="villa" role="img" aria-label="会場のイメージイラスト">
      <img src={images.venueBase} width={900} height={600} alt="" />
      <img class="v-light" src={images.venueLight} alt="" />
      <img class="v-boat" src={images.venueBoat} alt="" />
      <img class="v-bird v-b1" src={images.venueBird1} alt="" />
      <img class="v-bird v-b2" src={images.venueBird2} alt="" />
      <img class="v-bird v-b3" src={images.venueBird3} alt="" />
    </div>
  );
}

/** What the client plays once a reply is saved: the reply on a card, and the envelope it goes back to the couple in. */
function SendOff({ names }: { names: readonly string[] }) {
  return (
    <template id="sendoff">
      <div class="sendoff" aria-hidden="true">
        <div class="env">
          <span class="esh"></span>
          <span class="eb"></span>
          <div class="slot">
            <div class="card">
              <div class="ct">
                <Slip />
              </div>
            </div>
          </div>
          <span class="pk"></span>
          <p class="to">
            <span class="foil">{`${names[0]} & ${names[1]}`}</span>
          </p>
          <span class="flap">
            <i class="fr"></i>
            <i class="bk"></i>
          </span>
          <span class="seal">
            <img src={sealUrl} alt="" />
          </span>
        </div>
        <canvas></canvas>
      </div>
    </template>
  );
}

/** The envelope over the page, addressed to the guest. The client opens it when the seal is tapped. */
function Envelope({ invitation, preview }: { invitation: Addressee; preview: boolean }) {
  return (
    <div class="stage" id="stage" data-opened-url={preview ? undefined : `/i/${invitation.token}/opened`}>
      <button type="button" class="opener" aria-label="封蝋をタップして招待状を開く"></button>
      <div class="env" id="env">
        <span class="esh"></span>
        <span class="eb"></span>
        <div class="slot" id="slot"></div>
        <span class="pk"></span>
        <p class="to">
          <span class="foil">{invitation.addresseeEn}</span>
          <small>{invitation.addresseeJa}</small>
        </p>
        <span class="flap" id="flap">
          <i class="fr">
            <span class="seal">
              <img src={sealUrl} alt="" draggable="false" />
            </span>
          </i>
          <i class="bk"></i>
        </span>
      </div>
      <div id="fly"></div>
      <canvas id="dust"></canvas>
      <p class="ld" role="status">
        Preparing your invitation…
      </p>
      <p class="hint">
        Tap the seal to open<small>封蝋をタップして開封</small>
      </p>
    </div>
  );
}
