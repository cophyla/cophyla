//! The send window: how much a peer hands SCTP before the far end acknowledged it, found from
//! the path itself. Each frame's delay is timed from when it is handed over to when SCTP
//! releases it (acknowledged); the least delay seen is the path with nothing queued on it. A
//! round lasts until what was out when it began is acknowledged, and its mean delay says how
//! much of the window waits in a queue rather than travels: the window times the part of the
//! delay above the least, over the delay. While next to nothing waits and the window held frames
//! back, it grows a step a round (a smaller one once a little waits); once more than two frames
//! wait, the window gives up what waits. A wait with nothing acknowledged at all (a loss that
//! only SCTP's retransmission timer, a second at least, recovers) halves it. So the window
//! settles about where the path is full and its queue is not, instead of a size fixed for
//! every path: a fixed small one held a peer an ocean away to 128 KiB a round trip (0.95 MB/s
//! at 138 ms), and a fixed large one overflows a shallow router queue in a burst this SCTP
//! recovers from only by its timer. The steps are small for that reason too: a round's delay
//! tells of the window a round before, and what the window may run past full in that time
//! must fit in a small queue.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// The least window: all there is at first, and plenty near by.
pub const SEND_WINDOW_MIN: usize = 128 * 1024;
/// The most: the receive buffer the far end's SCTP advertises, past which nothing more goes out.
pub const SEND_WINDOW_MAX: usize = 1024 * 1024;
/// A frame of the largest size, the unit the queue is reckoned in.
const FRAME: usize = 16 * 1024;
/// The window grows by up to this a round while nothing waits, and by a frame while a little does.
const GROW_STEP: usize = 2 * FRAME;
/// Waiting bytes past which the window gives them up.
const QUEUE_MOST: usize = 2 * FRAME;
/// Waiting bytes under which nothing is said to wait.
const QUEUE_NONE: usize = FRAME / 4;
/// How far past what the path is found to carry in its least delay the window may go.
const PAST_FULL: usize = FRAME;
/// How long the least delay stands: a path that got slower is learned again after it.
const BASE_KEEP: Duration = Duration::from_secs(30);
/// The shortest wait with nothing acknowledged that counts as a stall.
const STALL_FLOOR: Duration = Duration::from_millis(250);

pub struct Window {
    size: usize,
    /// A window that never moves, for comparing with the one that does.
    fixed: bool,
    /// Bytes handed to SCTP in all, and how many it released.
    handed: u64,
    acked: u64,
    /// Where each frame handed over ends in that count, and when it was handed over.
    sent: VecDeque<(u64, Instant)>,
    /// The least delay, and the least of the rounds since the period it stands for began.
    base: Option<Duration>,
    period_min: Option<Duration>,
    period_start: Instant,
    /// The round under way: the count its end waits for, its delays (least, sum, how many),
    /// and whether the window held frames back.
    round_end: u64,
    round_min: Option<Duration>,
    round_sum: Duration,
    round_n: u32,
    limited: bool,
    /// When the round began and what was released by then: what it released, over how long, is its rate.
    round_start: Instant,
    round_acked: u64,
    /// The most bytes a second a round carried, and the most since the period began.
    rate: Option<f64>,
    period_rate: Option<f64>,
    /// When SCTP last released bytes, and whether the stall since has been answered.
    last_progress: Instant,
    stalled: bool,
}

impl Window {
    pub fn new(now: Instant) -> Window {
        Window {
            size: SEND_WINDOW_MIN,
            fixed: false,
            handed: 0,
            acked: 0,
            sent: VecDeque::new(),
            base: None,
            period_min: None,
            period_start: now,
            round_end: 0,
            round_min: None,
            round_sum: Duration::ZERO,
            round_n: 0,
            limited: false,
            round_start: now,
            round_acked: 0,
            rate: None,
            period_rate: None,
            last_progress: now,
            stalled: false,
        }
    }

    /// A window of `size` that never moves.
    pub fn fixed(now: Instant, size: usize) -> Window {
        Window { size, fixed: true, ..Window::new(now) }
    }

    pub fn size(&self) -> usize {
        self.size
    }

    /// The least delay seen, the path with nothing queued on it.
    pub fn base(&self) -> Option<Duration> {
        self.base
    }

    /// `bytes` handed to SCTP `now`.
    pub fn handed(&mut self, now: Instant, bytes: usize) {
        if self.handed == self.acked {
            // out of nothing: no stall began before now
            self.last_progress = now;
        }
        self.handed += bytes as u64;
        self.sent.push_back((self.handed, now));
    }

    /// The window held a frame back this round.
    pub fn held(&mut self) {
        self.limited = true;
    }

    /// What SCTP holds unreleased `now`: the frames it released are timed, a round that is over
    /// moves the window, and a long wait with nothing released halves it once.
    pub fn outstanding(&mut self, now: Instant, outstanding: usize) {
        let acked = self.handed.saturating_sub(outstanding as u64);
        if acked > self.acked {
            self.acked = acked;
            self.last_progress = now;
            self.stalled = false;
        }
        while let Some(&(end, at)) = self.sent.front() {
            if end > acked {
                break;
            }
            self.sent.pop_front();
            let d = now.duration_since(at);
            self.round_min = Some(self.round_min.map_or(d, |m| m.min(d)));
            self.round_sum += d;
            self.round_n += 1;
        }
        if self.fixed {
            return;
        }
        if outstanding > 0 && !self.stalled {
            let wait = self.base.map_or(STALL_FLOOR, |b| (b * 2).max(STALL_FLOOR));
            if now.duration_since(self.last_progress) > wait {
                self.stalled = true;
                self.size = (self.size / 2).max(SEND_WINDOW_MIN);
            }
        }
        if acked >= self.round_end {
            if let Some(least) = self.round_min.take() {
                let mean = self.round_sum / self.round_n.max(1);
                let span = now.duration_since(self.round_start).as_secs_f64();
                let rate = if span > 0.0 { Some((acked - self.round_acked) as f64 / span) } else { None };
                self.end_round(now, least, mean, rate);
            }
            self.round_sum = Duration::ZERO;
            self.round_n = 0;
            self.round_end = self.handed;
            self.round_start = now;
            self.round_acked = acked;
            self.limited = false;
        }
    }

    fn end_round(&mut self, now: Instant, least: Duration, mean: Duration, rate: Option<f64>) {
        // the least delay and the most rate, renewed each period from that period's rounds
        self.period_min = Some(self.period_min.map_or(least, |m| m.min(least)));
        if let Some(r) = rate {
            self.period_rate = Some(self.period_rate.map_or(r, |m| m.max(r)));
        }
        if now.duration_since(self.period_start) >= BASE_KEEP {
            self.base = self.period_min.take();
            self.rate = self.period_rate.take();
            self.period_start = now;
        } else {
            self.base = Some(self.base.map_or(least, |b| b.min(least)));
            if let Some(r) = rate {
                self.rate = Some(self.rate.map_or(r, |m| m.max(r)));
            }
        }
        let base = self.base.unwrap_or(least);
        let waiting = if mean.is_zero() { 0 } else { (self.size as f64 * mean.saturating_sub(base).as_secs_f64() / mean.as_secs_f64()) as usize };
        if waiting > QUEUE_MOST {
            self.size = self.size.saturating_sub(waiting).max(SEND_WINDOW_MIN);
        } else if self.limited {
            // what the path carries in its least delay, in whole frames (a window a byte short of
            // one would hold a frame back and never see the path carry it), and a frame past it
            let full = self.rate.map_or(usize::MAX, |r| ((r * base.as_secs_f64()) / FRAME as f64).ceil() as usize * FRAME).saturating_add(PAST_FULL);
            if self.size < full {
                let step = if waiting < QUEUE_NONE { GROW_STEP.min(self.size / 4) } else { FRAME };
                self.size = (self.size + step).min(full).min(SEND_WINDOW_MAX);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A path that releases what was handed over `delay` later, all at once, `rounds` times, the window kept full.
    fn drive(w: &mut Window, t: &mut Instant, delay: Duration, rounds: usize) {
        for _ in 0..rounds {
            let n = w.size() / FRAME;
            for _ in 0..n {
                w.handed(*t, FRAME);
            }
            w.held();
            *t += delay;
            w.outstanding(*t, 0);
        }
    }

    /// A path `delay` long through a bottleneck of `rate` bytes a second: a round of the window
    /// takes the delay, or as long as the bottleneck takes to pass it, whichever is longer.
    fn drive_through(w: &mut Window, t: &mut Instant, delay: Duration, rate: f64, rounds: usize) {
        for _ in 0..rounds {
            let n = w.size() / FRAME;
            for _ in 0..n {
                w.handed(*t, FRAME);
            }
            w.held();
            *t += delay.max(Duration::from_secs_f64((n * FRAME) as f64 / rate));
            w.outstanding(*t, 0);
        }
    }

    #[test]
    fn it_starts_at_the_least_and_grows_a_frame_past_what_the_path_carried() {
        let mut t = Instant::now();
        let mut w = Window::new(t);
        assert_eq!(w.size(), SEND_WINDOW_MIN);
        drive(&mut w, &mut t, Duration::from_millis(138), 1);
        assert_eq!(w.size(), SEND_WINDOW_MIN + FRAME);
        drive(&mut w, &mut t, Duration::from_millis(138), 60);
        assert_eq!(w.size(), SEND_WINDOW_MAX);
        assert_eq!(w.base(), Some(Duration::from_millis(138)));
    }

    #[test]
    fn it_stops_where_the_path_is_full() {
        // 4 MB a second over 138 ms carries 552 KB a round trip: the window stops a frame past it
        let mut t = Instant::now();
        let mut w = Window::new(t);
        drive_through(&mut w, &mut t, Duration::from_millis(138), 4e6, 80);
        let full = (4e6 * 0.138) as usize;
        assert!(w.size() >= full - FRAME && w.size() <= full + 2 * FRAME, "{} vs {full}", w.size());
    }

    #[test]
    fn it_gives_up_what_waits_and_a_stall_halves_it_once() {
        let mut t = Instant::now();
        let mut w = Window::new(t);
        drive(&mut w, &mut t, Duration::from_millis(100), 40);
        let before = w.size();
        // a fifth of the delay is a queue: a fifth of the window waits in it
        drive(&mut w, &mut t, Duration::from_millis(125), 1);
        assert_eq!(w.size(), before - before / 5);
        // nothing released for a second with bytes out
        let size = w.size();
        w.handed(t, FRAME);
        t += Duration::from_secs(1);
        w.outstanding(t, FRAME);
        assert_eq!(w.size(), size / 2);
        t += Duration::from_secs(1);
        w.outstanding(t, FRAME);
        assert_eq!(w.size(), size / 2, "once per stall");
    }

    #[test]
    fn it_never_leaves_its_bounds_and_a_fixed_one_never_moves() {
        let mut t = Instant::now();
        let mut w = Window::new(t);
        drive(&mut w, &mut t, Duration::from_millis(100), 3);
        drive(&mut w, &mut t, Duration::from_millis(400), 10);
        assert_eq!(w.size(), SEND_WINDOW_MIN);
        let mut f = Window::fixed(t, SEND_WINDOW_MIN);
        drive(&mut f, &mut t, Duration::from_millis(100), 20);
        assert_eq!(f.size(), SEND_WINDOW_MIN);
    }
}
