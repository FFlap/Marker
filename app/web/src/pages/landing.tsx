import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Pause, Play } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button, IconButton } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn, posterUrl } from "@/lib/utils";
import libraryShot from "@/assets/landing/library.webp";
import libraryShotSmall from "@/assets/landing/library-small.webp";
import libraryGlow from "@/assets/landing/library-glow.webp";
import episodesShot from "@/assets/landing/episodes.webp";
import episodesPhoneShot from "@/assets/landing/episodes-phone.webp";
import titleShot from "@/assets/landing/title.webp";
import titlePhoneShot from "@/assets/landing/title-phone.webp";
import tagsShot from "@/assets/landing/tags.webp";
import tagsPhoneShot from "@/assets/landing/tags-phone.webp";
import phoneLibraryShot from "@/assets/landing/phone-library.webp";
import phoneEpisodesShot from "@/assets/landing/phone-episodes.webp";

/** TMDB poster paths for the drifting rows under the hero. */
const POSTER_ROWS = [
  [
    "/dqZENchTd7lp5zht7BdlqM7RBhD.jpg",
    "/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg",
    "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg",
    "/6qfZAOEUFIrbUH3JvePclx1nXzz.jpg",
    "/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg",
    "/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg",
    "/vfJFJPepRKapMd5G2ro7klIRysq.jpg",
    "/6izwz7rsy95ARzTR3poZ8H6c5pp.jpg",
    "/sJZcy8QsOPuRPiCfoCWVB3r9Ohg.jpg",
    "/xDiXDfZwC6XYC6fxHI1jl3A3Ill.jpg",
    "/k3waqVXSnvCZWfJYNtdamTgTtTA.jpg",
    "/vUHlpA5c1NXkds59reY3HMb4Abs.jpg",
    "/tvUHVSTJV9ITON3oyHaWp7oaAc8.jpg",
  ],
  [
    "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg",
    "/npdB6eFzizki0WaZ1OvKcJrWe97.jpg",
    "/eKfVzzEazSIjJMrw9ADa2x8ksLz.jpg",
    "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
    "/7NAvPYPAu7MeHwP8E9sn81PqsRh.jpg",
    "/khZqmwHQicTYoS7Flreb9EddFZC.jpg",
    "/5ZFUEOULaVml7pQuXxhpR2SmVUw.jpg",
    "/pEzNVQfdzYDzVK0XqxERIw2x2se.jpg",
    "/9t3DYdGxK3i4WRzKvIZwJd4kBnr.jpg",
    "/qoW507a8RoGbpILCxt2N87USn8H.jpg",
    "/nHJljo2Pi7XimYEgV9hvRchQWmg.jpg",
    "/fXm3JT4WLQVnwukdvghtAblc1wc.jpg",
    "/4GKye5dR4uJyYbcyTveSue1gATD.jpg",
  ],
];

/** The favorites the ranking demo reorders, in their starting order. */
const RANKED = [
  { title: "Interstellar", poster: "/yQvGrMoipbRoddT0ZR8tPoR7NfX.jpg" },
  { title: "Arcane", poster: "/87C0wecB8bHb1PsrKBI4kJiEkgV.jpg" },
  { title: "Your Name.", poster: "/vfJFJPepRKapMd5G2ro7klIRysq.jpg" },
  { title: "Spirited Away", poster: "/jUo8cNmU400WtZiJss45HNXlQ2e.jpg" },
  { title: "Frieren", poster: "/dqZENchTd7lp5zht7BdlqM7RBhD.jpg" },
];
/** Each step lifts the poster in one place and sets it down in another. */
const RANK_MOVES = [
  { from: 4, to: 0 },
  { from: 4, to: 1 },
  { from: 0, to: 3 },
  { from: 2, to: 4 },
  { from: 3, to: 0 },
];

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** Tailwind's `sm`: below it, the page shows the phone layout's screenshots. */
const WIDE = "(min-width: 640px)";

/**
 * Whether the element is on screen. With `once` (reveals), it turns true a little way into the
 * screen, or once the element is anywhere above that line, and stays true; without it (live
 * animations), it follows the whole screen.
 */
function useInView(ref: RefObject<Element | null>, once = false) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        // A reveal needs only one report of the element arriving; a live animation follows the
        // latest report, which is where the element is now.
        const intersecting = once
          ? entries.some((entry) => entry.isIntersecting)
          : entries[entries.length - 1]?.isIntersecting;
        if (intersecting) {
          setInView(true);
          if (once) observer.disconnect();
        } else if (!once) setInView(false);
      },
      // A reveal's area reaches far above the screen, so a section skipped past in one jump
      // (the End key, a restored scroll position) is already shown when scrolled back to.
      { rootMargin: once ? "100000px 0px -12% 0px" : "0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, once]);
  return inView;
}

/**
 * Writes how far the element has scrolled, from 0 to 1, to a CSS variable on it, while it is
 * on screen. Under reduced motion it does nothing, and the styles that read the variable
 * (`landing-tilt`, `landing-parallax`) hold still.
 */
function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  progress: (rect: DOMRect, viewport: number) => number,
) {
  const still = useMediaQuery(REDUCED_MOTION);
  useEffect(() => {
    const node = ref.current;
    if (!node || still) return undefined;
    let frame = 0;
    let listening = false;
    const update = () => {
      // Settling at once (as the element leaves or returns) drops a frame still queued.
      cancelAnimationFrame(frame);
      frame = 0;
      const value = progress(node.getBoundingClientRect(), window.innerHeight);
      node.style.setProperty(
        "--progress",
        Math.min(1, Math.max(0, value)).toFixed(3),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // An entrance animation on a parent moves the element without a scroll, so its end
    // counts as one too.
    const settle = (event: AnimationEvent) => {
      if (event.target instanceof Node && event.target.contains(node))
        schedule();
    };
    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      if (on) {
        window.addEventListener("scroll", schedule, { passive: true });
        window.addEventListener("resize", schedule);
        document.addEventListener("animationend", settle);
      } else {
        window.removeEventListener("scroll", schedule);
        window.removeEventListener("resize", schedule);
        document.removeEventListener("animationend", settle);
      }
      // Settle on the final value as it leaves, and catch up as it returns.
      update();
    };
    update();
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) =>
            // The latest report is where the element is now.
            listen(entries[entries.length - 1]?.isIntersecting ?? false),
          );
    if (observer) observer.observe(node);
    else listen(true);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("animationend", settle);
    };
  }, [ref, progress, still]);
}

/** The hero screenshot lies flat once its top has risen into the upper part of the screen. */
const heroProgress = (rect: DOMRect, viewport: number) =>
  1 - (rect.top - viewport * 0.15) / (viewport * 0.45);
/** 0 as the element enters from below, 1 as it leaves at the top. */
const passProgress = (rect: DOMRect, viewport: number) =>
  (viewport - rect.top) / (viewport + rect.height);

/**
 * Settles its children in, once, as they scroll into view. Text arrives out of a soft blur;
 * `media` (screenshots, phones) only fades and rises, since blurring a large image is costly.
 */
function Reveal({
  children,
  className,
  delay = 0,
  media = false,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  media?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, true);
  // Keyboard focus can reach a section before it scrolls far enough in; it stays shown after.
  const [focused, setFocused] = useState(false);
  return (
    <div
      ref={ref}
      onFocus={() => setFocused(true)}
      className={cn("landing-reveal", className)}
      data-shown={inView || focused ? "" : undefined}
      data-media={media ? "" : undefined}
      style={
        delay
          ? ({ "--reveal-delay": `${delay}ms` } as CSSProperties)
          : undefined
      }
    >
      {children}
    </div>
  );
}

/** A link to the sign-up or sign-in form; it takes a button's styling through `asChild`. */
function AuthLink({
  flow,
  ...props
}: { flow: "signIn" | "signUp" } & Omit<ComponentPropsWithRef<"a">, "href">) {
  return <Link to="/login" search={{ flow }} {...props} />;
}

function GetStarted() {
  return (
    <Button asChild size="lg" className="group">
      <AuthLink flow="signUp">
        Get started
        <ArrowRight className="transition-transform duration-base ease-out group-hover:translate-x-0.5" />
      </AuthLink>
    </Button>
  );
}

/** Pauses an animation that would otherwise loop; hidden when the system asks for less motion. */
function PauseButton({
  paused,
  label,
  onToggle,
}: {
  paused: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <IconButton
      tone="muted"
      edge="end"
      aria-label={`${paused ? "Play" : "Pause"} ${label}`}
      onClick={onToggle}
      className="motion-reduce:hidden"
    >
      {paused ? <Play /> : <Pause />}
    </IconButton>
  );
}

function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color] duration-base ease-out",
        scrolled
          ? "border-line bg-bg/80 backdrop-blur-xl"
          : "border-transparent",
      )}
    >
      <div className="mx-auto flex h-header max-w-showcase items-center justify-between gap-4 px-5 sm:px-8">
        <Link to="/" aria-label="Marker home" className="rounded-sm">
          <Brand />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1.5">
          <Button asChild variant="ghost" size="sm">
            <AuthLink flow="signIn">Log in</AuthLink>
          </Button>
          <Button asChild size="sm">
            <AuthLink flow="signUp">Sign up</AuthLink>
          </Button>
        </nav>
      </div>
    </header>
  );
}

/** The library screenshot leaning back in 3D, flattening as the page scrolls. */
function HeroShowcase() {
  const tilt = useRef<HTMLDivElement>(null);
  useScrollProgress(tilt, heroProgress);
  return (
    <>
      <img
        src={libraryGlow}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute left-[10%] top-[8%] h-3/4 w-4/5 object-cover opacity-35 blur-3xl"
      />
      <div ref={tilt} className="landing-tilt relative">
        <div className="rounded-xl border border-line-strong bg-fg/[0.03] p-2">
          <img
            src={libraryShot}
            srcSet={`${libraryShotSmall} 1200w, ${libraryShot} 2400w`}
            sizes="(min-width: 1200px) 1118px, calc(100vw - 82px)"
            width={2400}
            height={1500}
            fetchPriority="high"
            alt="Marker's library: posters for Frieren, Spirited Away, Arcane, Interstellar and more, beside the app's navigation."
            className="block h-auto w-full rounded-lg"
          />
        </div>
        {/* Inside the tilt, so the fade stays on the screenshot's lower edge at every angle. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-px -bottom-px h-1/3 rounded-b-xl bg-gradient-to-t from-bg via-bg/80 to-transparent"
        />
      </div>
    </>
  );
}

function Hero() {
  const wide = useMediaQuery(WIDE);
  // Keyboard focus can reach "Get started" during its entrance delay: from then on it skips the
  // entrance for good, so leaving it never replays the animation.
  const [ctaFocused, setCtaFocused] = useState(false);
  return (
    <section className="relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-header h-[640px] bg-[radial-gradient(ellipse_60%_55%_at_50%_0%,rgb(var(--fg)/0.09),transparent)]"
      />
      <div className="relative mx-auto max-w-content px-5 pt-16 text-center sm:px-8 sm:pt-24 lg:pt-28">
        <h1 className="animate-landing-in text-balance text-headline text-fg sm:text-display lg:text-hero">
          Keep score of everything{" "}
          <span className="text-fg-muted">you watch.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl animate-landing-in text-balance text-lead text-fg-secondary motion-safe:[animation-delay:120ms] sm:mt-6">
          Rate what you’ve seen, rank your favorites and always know which
          episode is next.
        </p>
        <div
          onFocus={() => setCtaFocused(true)}
          className={cn(
            "mt-9 flex justify-center",
            !ctaFocused &&
              "animate-landing-in motion-safe:[animation-delay:240ms]",
          )}
        >
          <GetStarted />
        </div>
      </div>
      <div className="relative mx-auto mt-14 max-w-showcase animate-landing-rise px-5 [perspective:2000px] motion-safe:[animation-delay:300ms] sm:mt-20 sm:px-8">
        {wide ? (
          <HeroShowcase />
        ) : (
          // Phones see the library as it looks on a phone, where its text stays legible.
          <div className="relative flex justify-center">
            <img
              src={libraryGlow}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full object-cover opacity-35 blur-3xl"
            />
            <Phone
              src={phoneLibraryShot}
              priority
              className="relative w-60"
              alt="Marker's library on a phone: a grid of posters under a search field, above the bottom tabs."
            />
          </div>
        )}
      </div>
    </section>
  );
}

function PosterMarquee() {
  const rows = useRef<HTMLDivElement>(null);
  const visible = useInView(rows);
  const wide = useMediaQuery(WIDE);
  const [paused, setPaused] = useState(false);
  return (
    // Positioned, so the caption paints above the glow and shadow around the hero's phone.
    <section className="relative pb-16 pt-14 sm:pb-24 sm:pt-8">
      <div className="relative mx-auto max-w-showcase px-5 sm:px-8">
        <p className="mx-auto max-w-content text-balance px-10 text-center text-body text-fg-muted">
          Search for a title and add it. Posters, cast and episodes are filled
          in for you.
        </p>
        <div className="absolute inset-y-0 right-5 flex items-center sm:right-8">
          <PauseButton
            paused={paused}
            label="posters"
            onToggle={() => setPaused((current) => !current)}
          />
        </div>
      </div>
      <div
        ref={rows}
        aria-hidden="true"
        className="group mx-auto mt-8 grid max-w-marquee gap-3 sm:mt-10 [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]"
      >
        {/* Phones get one row, so the first feature comes into view sooner. */}
        {POSTER_ROWS.slice(0, wide ? 2 : 1).map((row, index) => (
          <div key={row[0]} className="overflow-hidden">
            <div
              className={cn(
                "flex w-max animate-marquee group-hover:[animation-play-state:paused]",
                index === 1 && "[animation-direction:reverse]",
                // Off screen or paused, the rows stop drifting.
                (!visible || paused) && "[animation-play-state:paused]",
              )}
            >
              {/* Two copies, so the row loops seamlessly after drifting by half its width. */}
              {["first", "second"].flatMap((copy) =>
                row.map((path) => (
                  <img
                    key={`${copy}${path}`}
                    src={posterUrl(path, "w342")}
                    alt=""
                    fetchPriority="low"
                    decoding="async"
                    width={342}
                    height={513}
                    className="mr-3 aspect-[2/3] h-auto w-24 rounded-sm bg-elevated object-cover sm:w-36"
                  />
                )),
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Favorites rearranging themselves the way they do when dragged in the app. */
function RankingDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const still = useMediaQuery(REDUCED_MOTION);
  const [paused, setPaused] = useState(false);
  const [order, setOrder] = useState(() => RANKED.map((_, index) => index));
  const [lifted, setLifted] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const orderRef = useRef(order);
  // Where the loop is, so pausing or scrolling away holds the current frame and the demo
  // carries on from it.
  const stepRef = useRef(0);
  const phaseRef = useRef<"resting" | "lifted" | "moved">("resting");

  useEffect(() => {
    if (!visible || still || paused) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const advance = () => {
      const move = RANK_MOVES[stepRef.current % RANK_MOVES.length]!;
      if (phaseRef.current === "resting") {
        phaseRef.current = "lifted";
        setLifted(orderRef.current[move.from]!);
        timer = setTimeout(advance, 450);
      } else if (phaseRef.current === "lifted") {
        const poster = orderRef.current[move.from]!;
        const next = orderRef.current.filter((index) => index !== poster);
        next.splice(move.to, 0, poster);
        orderRef.current = next;
        phaseRef.current = "moved";
        setOrder(next);
        timer = setTimeout(advance, 900);
      } else {
        stepRef.current += 1;
        phaseRef.current = "resting";
        setLifted(null);
        timer = setTimeout(advance, 1700);
      }
    };
    // Picking up mid-loop waits as long as that step would have, so a slide finishes first.
    timer = setTimeout(
      advance,
      { resting: 700, lifted: 450, moved: 900 }[phaseRef.current],
    );
    return () => clearTimeout(timer);
  }, [visible, still, paused]);

  // Pausing also freezes a slide or lift already under way, and Play lets it carry on; under
  // reduced motion a frozen move settles at once. Nothing changes state while paused, so no new
  // transition starts until Play.
  useEffect(() => {
    const node = track.current;
    if (!node || !("getAnimations" in node)) return;
    for (const animation of node.getAnimations({ subtree: true })) {
      if (still) animation.finish();
      else if (paused) animation.pause();
      else animation.play();
    }
  }, [paused, still]);

  return (
    <div
      ref={ref}
      className="rounded-xl border border-line-strong bg-bg p-4 shadow-lg sm:p-7"
    >
      <p className="sr-only">
        An example of five watched titles being put in order, one move at a
        time.
      </p>
      <div className="flex min-h-icon-md items-center justify-between gap-3">
        <p aria-hidden="true" className="text-section-title text-fg">
          Watched
        </p>
        <PauseButton
          paused={paused}
          label="the ranking"
          onToggle={() => setPaused((current) => !current)}
        />
      </div>
      <div
        aria-hidden="true"
        className="mt-4 [--gap:theme(spacing.2)] sm:[--gap:theme(spacing.3)]"
      >
        <div className="grid grid-cols-5 gap-[var(--gap)]">
          {RANKED.map((_, slot) => slot + 1).map((rank) => (
            <p key={rank} className="text-label tabular-nums text-fg-muted">
              {rank}
            </p>
          ))}
        </div>
        <div
          ref={track}
          className="relative mt-5 grid grid-cols-5 gap-[var(--gap)]"
        >
          {/* Holds the row's height; the posters float above it. */}
          <div className="invisible">
            <div className="aspect-[2/3]" />
            <p className="mt-2 hidden text-meta sm:block">&nbsp;</p>
          </div>
          {RANKED.map((title, index) => {
            const slot = order.indexOf(index);
            // Under reduced motion, nothing stays lifted.
            const isLifted = !still && lifted === index;
            return (
              <div
                key={title.title}
                className={cn(
                  "absolute left-0 top-0 w-[calc((100%-4*var(--gap))/5)] transition-transform duration-reveal ease-out",
                  isLifted && "z-10",
                )}
                style={
                  {
                    "--slot": slot,
                    transform: `translateX(calc(var(--slot) * (100% + var(--gap))))`,
                  } as CSSProperties
                }
              >
                <div
                  className={cn(
                    "-m-1 rounded-md border p-1 transition-[transform,background-color,border-color,box-shadow] duration-slow ease-out",
                    isLifted
                      ? "-translate-y-1 scale-[1.025] border-fg bg-elevated shadow-lg"
                      : "border-transparent",
                  )}
                >
                  <img
                    src={posterUrl(title.poster, "w342")}
                    alt=""
                    width={342}
                    height={513}
                    className="block aspect-[2/3] h-auto w-full rounded-sm bg-elevated object-cover"
                  />
                  <p className="mt-2 hidden truncate text-meta text-fg sm:block">
                    {title.title}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Point({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-4">
      <h3 className="text-row-title text-fg">{title}</h3>
      <p className="mt-1 text-balance text-body text-fg-secondary">
        {children}
      </p>
    </div>
  );
}

function Feature({
  title,
  lead,
  points,
  visual,
  flip = false,
}: {
  title: string;
  lead: ReactNode;
  points: ReactNode;
  visual: ReactNode;
  flip?: boolean;
}) {
  return (
    <section
      className={cn(
        "mx-auto grid max-w-showcase items-center gap-10 px-5 sm:px-8 lg:gap-20",
        flip ? "lg:grid-cols-[7fr_5fr]" : "lg:grid-cols-[5fr_7fr]",
      )}
    >
      <Reveal className={cn(flip && "lg:order-last")}>
        <h2 className="text-balance text-screen-title text-fg sm:text-headline">
          {title}
        </h2>
        <p className="mt-4 max-w-xl text-pretty text-lead text-fg-secondary">
          {lead}
        </p>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {points}
        </div>
      </Reveal>
      <Reveal media delay={120}>
        {visual}
      </Reveal>
    </section>
  );
}

type Shot = { src: string; width: number; height: number };

/** An app screenshot in a frame; phones get a capture of the phone layout, whose text stays legible. */
function Screenshot({
  shot,
  phone,
  alt,
}: {
  shot: Shot;
  phone: Shot;
  alt: string;
}) {
  return (
    <div className="rounded-xl border border-line-strong bg-fg/[0.03] p-1.5 shadow-lg sm:p-2">
      <picture>
        <source
          media="(max-width: 639px)"
          srcSet={phone.src}
          width={phone.width}
          height={phone.height}
        />
        <img
          src={shot.src}
          width={shot.width}
          height={shot.height}
          alt={alt}
          loading="lazy"
          className="block h-auto w-full rounded-lg"
        />
      </picture>
    </div>
  );
}

function Phone({
  src,
  alt,
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  /** The hero's phone loads first; the rest wait until they're near the screen. */
  priority?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-device border-8 border-black shadow-lg ring-1 ring-line-strong",
        className,
      )}
    >
      <img
        src={src}
        width={780}
        height={1688}
        alt={alt}
        loading={priority ? undefined : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        className="block h-auto w-full"
      />
    </div>
  );
}

/**
 * Phones skip this section: the screenshots above are already of the phone layout. It is hidden
 * with CSS rather than left out, so a passing change in the width query can't rebuild it (and
 * hide its revealed content again); hidden, its phones never load and it never scrolls into view.
 */
function Devices() {
  const ref = useRef<HTMLDivElement>(null);
  useScrollProgress(ref, passProgress);
  return (
    <section className="mx-auto hidden max-w-showcase px-8 text-center sm:block">
      <Reveal>
        <h2 className="mx-auto max-w-2xl text-balance text-screen-title text-fg sm:text-headline">
          Works on your phone, too.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-balance text-lead text-fg-secondary">
          Update your library on one device and it’s up to date on the others.
        </p>
      </Reveal>
      <div
        ref={ref}
        className="relative mt-20 flex items-start justify-center gap-10 lg:gap-16"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/4 h-1/2 bg-[radial-gradient(ellipse_50%_50%_at_50%_50%,rgb(var(--fg)/0.08),transparent)]"
        />
        <div className="landing-parallax [--depth:-56px]">
          <Reveal media>
            <Phone
              src={phoneLibraryShot}
              className="w-64 lg:w-72"
              alt="The library on a phone, with posters in a grid above the bottom tabs."
            />
          </Reveal>
        </div>
        <div className="landing-parallax mt-28 [--depth:56px]">
          <Reveal media delay={120}>
            <Phone
              src={phoneEpisodesShot}
              className="w-64 lg:w-72"
              alt="The episodes tab on a phone, listing the next episode of each show being watched."
            />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Extras() {
  return (
    <section className="mx-auto max-w-showcase px-5 sm:px-8">
      <Reveal>
        <h2 className="mx-auto max-w-2xl text-balance text-center text-screen-title text-fg sm:text-headline">
          What else Marker does.
        </h2>
      </Reveal>
      <div className="mt-10 grid gap-8 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
        <Reveal>
          <Point title="Three lists">
            Sort titles into Watched, Watching and Watchlist.
          </Point>
        </Reveal>
        <Reveal delay={100}>
          <Point title="Automatic tracking">
            The Chrome extension marks episodes watched as you finish them on
            Crunchyroll and Netflix.
          </Point>
        </Reveal>
        <Reveal delay={200}>
          <Point title="Friends">
            See what people you follow finish and rate. Go private to approve
            your own followers.
          </Point>
        </Reveal>
        <Reveal delay={300}>
          <Point title="Episode ratings">
            Rate and tag a single episode when you mark it watched.
          </Point>
        </Reveal>
      </div>
    </section>
  );
}

function FinalCall() {
  return (
    <section className="relative overflow-hidden px-5 py-28 text-center sm:px-8 sm:py-40">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_40%_at_50%_65%,rgb(var(--fg)/0.08),transparent)]"
      />
      <Reveal className="relative">
        <h2 className="mx-auto max-w-[14ch] text-balance text-headline text-fg sm:text-display">
          Start tracking what you watch.
        </h2>
        <div className="mt-9 flex justify-center">
          <GetStarted />
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto grid max-w-showcase gap-6 px-5 py-10 sm:grid-cols-[1fr_auto] sm:px-8 sm:[align-items:last_baseline]">
        <div>
          <Brand />
          <p className="mt-4 max-w-md text-caption text-fg-muted">
            This product uses the TMDB API but is not endorsed or certified by
            TMDB.
          </p>
        </div>
        <div className="flex items-center gap-5 text-meta text-fg-secondary sm:justify-end">
          <AuthLink
            flow="signIn"
            className="inline-flex min-h-10 items-center rounded-sm transition-colors duration-fast hover:text-fg"
          >
            Log in
          </AuthLink>
          <AuthLink
            flow="signUp"
            className="inline-flex min-h-10 items-center rounded-sm transition-colors duration-fast hover:text-fg"
          >
            Sign up
          </AuthLink>
          <span className="text-fg-muted">© {new Date().getFullYear()}</span>
        </div>
      </div>
    </footer>
  );
}

/** What someone who isn't signed in sees at `/`. */
export function LandingPage() {
  return (
    <div className="landing-page min-h-dvh bg-bg">
      <LandingHeader />
      <main className="overflow-x-clip">
        <Hero />
        <PosterMarquee />
        <div className="grid gap-20 sm:gap-40">
          <Feature
            title="Rank everything you’ve watched."
            lead="Drag your Watched list into order. Two shows can both get five stars, but only one can be first."
            points={
              <>
                <Point title="Rank your tags">
                  Every tag has its own order, separate from your Watched list.
                </Point>
                <Point title="Show your favorites">
                  Put your favorite movies, shows and anime on your profile.
                </Point>
              </>
            }
            visual={<RankingDemo />}
          />
          <Feature
            flip
            title="See which episode is next."
            lead="Get the next episode of every show you’re watching in one list. Mark it watched and the one after it appears."
            points={
              <>
                <Point title="Airing calendar">
                  See when new episodes of your shows come out.
                </Point>
                <Point title="Whole seasons">
                  Mark a full season watched at once.
                </Point>
              </>
            }
            visual={
              <Screenshot
                shot={{ src: episodesShot, width: 1536, height: 1027 }}
                phone={{ src: episodesPhoneShot, width: 780, height: 1028 }}
                alt="The episodes tab, listing the next episode of Severance, The Apothecary Diaries, Delicious in Dungeon and more."
              />
            }
          />
          <Feature
            title="Every detail on one page."
            lead="Read the synopsis, browse every season and see your own rating and tags beside them."
            points={
              <>
                <Point title="Your entry">
                  Edit your status, rating, times watched and tags together.
                </Point>
                <Point title="Full cast">
                  See who’s in it and who they play.
                </Point>
              </>
            }
            visual={
              <Screenshot
                shot={{ src: titleShot, width: 1600, height: 1307 }}
                phone={{ src: titlePhoneShot, width: 780, height: 1296 }}
                alt="The page for Frieren: Beyond Journey's End, with your entry (watched, rated 5.0, tagged Cozy) and its cast."
              />
            }
          />
          <Feature
            flip
            title="Organize titles with your own tags."
            lead={
              <>
                Create tags like Cozy,{" "}
                <span className="whitespace-nowrap">Mind-bending</span> or
                Rewatch, then open one to see everything in it.
              </>
            }
            points={
              <>
                <Point title="More than one tag">
                  Add up to 20 tags to the same title.
                </Point>
                <Point title="Share a tag">
                  Make a tag public and it shows on your profile and in Explore.
                </Point>
              </>
            }
            visual={
              <Screenshot
                shot={{ src: tagsShot, width: 1600, height: 1141 }}
                phone={{ src: tagsPhoneShot, width: 780, height: 930 }}
                alt="Tags such as Cozy, Mind-bending, Comfort and Late night, each a small stack of posters."
              />
            }
          />
          <Devices />
          <Extras />
        </div>
        <FinalCall />
      </main>
      <Footer />
    </div>
  );
}
