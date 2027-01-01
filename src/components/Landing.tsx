import React from "react";
import { motion } from "motion/react";
import { ArrowRight, CalendarClock, ListChecks, GraduationCap, Timer, LayoutGrid, CalendarCheck } from "lucide-react";
import EngezBrandLogo, { EngezWordmark } from "./EngezBrandLogo";
import { EASE } from "../lib/motion";

interface LandingProps {
  onGuest: () => void;
  onSignIn: () => void;
  onPrivacy: () => void;
}

const GET = [
  { t: "Plans from plain words", d: "Type or speak what you need to study and it becomes timed tasks for today." },
  { t: "Every exam, counted down", d: "Days, hours and minutes to each paper, closest first." },
  { t: "Papers marked step by step", d: "Upload your answers and the mark scheme. See each mark earned or lost." }
];

const MORE = [
  { Icon: ListChecks, t: "Daily planner", d: "A study coach helps you put the hardest subject first and fit the rest around it." },
  { Icon: CalendarClock, t: "Exam countdown", d: "Add each paper once. The colour grows more urgent as the date comes closer." },
  { Icon: Timer, t: "Focus timer", d: "A flip clock with real paper lengths, a stopwatch and full screen mode." },
  { Icon: CalendarCheck, t: "Habits", d: "Tick small routines every day and rate your mood and sleep." },
  { Icon: GraduationCap, t: "AI tutor", d: "Ask anything, or send in a past paper and get it marked." },
  { Icon: LayoutGrid, t: "One calm overview", d: "Today's tasks, your next exam and your streak on a single page." }
];

const rise = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.5, ease: EASE, delay: 0.06 * i }
});

/** The first page a new visitor sees. It explains the product, then hands over to the app. */
export default function Landing({ onGuest, onSignIn, onPrivacy }: LandingProps) {
  return (
    <div className="fixed inset-0 z-[300] overflow-y-auto overflow-x-hidden bg-canvas text-ink">
      <div aria-hidden="true" className="drift pointer-events-none absolute opacity-70 -right-48 -top-56 size-[30rem] rounded-full bg-accent-soft" />

      <div className="relative mx-auto flex min-h-full w-full max-w-[1120px] flex-col px-5 sm:px-8">
        <header className="flex items-center justify-between py-5">
          <div className="flex items-center gap-3">
            <span className="block size-10">
              <EngezBrandLogo withContainer={false} className="size-full" />
            </span>
            <span className="leading-tight">
              <EngezWordmark className="block text-[15px] font-semibold" />
              <span lang="ar" dir="rtl" className="block text-[13px] text-accent-text">إنجز نفسك</span>
            </span>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="h-11 rounded-xl border border-line-strong bg-card px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-well"
          >
            Sign in
          </button>
        </header>

        <section className="grid flex-1 items-center gap-12 py-10 lg:grid-cols-[1.15fr_1fr] lg:py-16">
          <div>
            <motion.p {...rise(0)} className="text-[13px] font-medium text-accent-text">
              Study planner for exam students
            </motion.p>
            <motion.h1
              {...rise(1)}
              className="mt-4 font-serif text-[40px] font-normal leading-[1.05] tracking-[-0.015em] sm:text-[56px]"
            >
              Your exam season,
              <br />
              finally in order.
            </motion.h1>
            <motion.p {...rise(2)} className="mt-4 font-serif text-2xl text-accent-text">
              one place, no guessing.
            </motion.p>
            <motion.p {...rise(3)} className="mt-6 max-w-[52ch] text-base leading-relaxed text-ink-2">
              Plan each day, count down to every paper, build study habits, focus with a timer and get past papers
              marked step by step. Everything sits in one calm space.
            </motion.p>
            <motion.div {...rise(4)} className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onGuest}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-6 text-[15px] font-semibold text-on-accent transition-colors duration-150 hover:bg-accent-hover"
              >
                Start as guest
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="h-12 rounded-xl border border-line-strong px-5 text-[15px] font-medium text-ink transition-colors duration-150 hover:bg-well"
              >
                Sign in
              </button>
            </motion.div>
            <motion.p {...rise(5)} className="mt-4 text-[13px] text-ink-3">
              No sign-up needed. As a guest your data stays on this device.
            </motion.p>
          </div>

          <motion.div
            {...rise(3)}
            className="rounded-3xl border border-line bg-card p-6 elevation-card sm:p-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">What you get</h2>
              <span className="rounded-full bg-well px-3 py-1 text-xs font-medium text-ink-2">Ready when you are</span>
            </div>
            <ol className="mt-5 divide-y divide-line">
              {GET.map((g, i) => (
                <li key={g.t} className="flex gap-4 py-4">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent-text">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-[15px] font-semibold">{g.t}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-2">{g.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </motion.div>
        </section>

        <section aria-labelledby="more-h" className="border-t border-line py-12">
          <h2 id="more-h" className="font-serif text-3xl">Everything you need to revise</h2>
          <ul className="mt-8 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {MORE.map(({ Icon, t, d }) => (
              <li key={t} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-card text-accent-text elevation-control">
                  <Icon size={19} />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold">{t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{d}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-10">
            <button
              type="button"
              onClick={onGuest}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-6 text-[15px] font-semibold text-on-accent transition-colors duration-150 hover:bg-accent-hover"
            >
              Start as guest
              <ArrowRight size={17} />
            </button>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-6 text-[13px] text-ink-3">
          <span>Built for Cambridge, Edexcel and SAT students</span>
          <button type="button" onClick={onPrivacy} className="underline underline-offset-2 hover:text-ink">
            Privacy policy
          </button>
        </footer>
      </div>
    </div>
  );
}
