//! The send window over long paths, simulated: two peers' connections driven on a virtual
//! clock, every datagram carried by a wire with a one-way delay, a bottleneck's rate and its
//! queue (a datagram that finds the queue full is lost) and random loss. A frame of the largest
//! size is kept waiting at one end, as cophylad keeps a record of megabytes there, and the other
//! end counts what arrives. A peer held to the least window (128 KiB), as every peer was before
//! the window followed the path, is compared with one whose window does: on a clean path 138 ms
//! there and back the least window carries 0.95 MB/s and the moving one several times that;
//! through a bottleneck with a shallow queue that drops what overflows it, one with a deep queue,
//! and random loss, the moving window carries no less and never stalls for SCTP's retransmission
//! timer the way a large fixed window does. A channel opened again on the same path, its window
//! resumed from what the last one learned, is fast from its first seconds, where a new one is
//! still growing.

use std::cmp::Reverse;
use std::collections::BinaryHeap;
use std::net::SocketAddr;
use std::time::{Duration, Instant};

use bytes::BytesMut;
use net_core::peer::{Out, Peer};
use net_core::window::{Memory, RECEIVE_WINDOW, SEND_WINDOW_MAX, SEND_WINDOW_MIN};
use net_proto::{IceTimeouts, MAX_FRAME};
use rtc::peer_connection::transport::{CandidateConfig, CandidateHostConfig, RTCIceCandidate};
use rtc::shared::{TaggedBytesMut, TransportContext, TransportProtocol};

/// One direction of the path.
struct Wire {
    delay: Duration,
    /// Bytes a second through the bottleneck, and the most its queue holds.
    rate: f64,
    queue: f64,
    loss: f64,
    free_at: Instant,
    seed: u64,
    /// Datagrams lost, at random or to a full queue.
    lost: usize,
}

impl Wire {
    fn new(p: &Path, now: Instant, seed: u64) -> Wire {
        Wire { delay: Duration::from_millis(p.delay_ms), rate: p.rate, queue: p.queue, loss: p.loss, free_at: now, seed, lost: 0 }
    }

    fn random(&mut self) -> f64 {
        // xorshift64: the same losses every run
        self.seed ^= self.seed << 13;
        self.seed ^= self.seed >> 7;
        self.seed ^= self.seed << 17;
        (self.seed >> 11) as f64 / (1u64 << 53) as f64
    }

    /// When a datagram of `size` bytes sent `now` arrives, or none when it is lost.
    fn carry(&mut self, now: Instant, size: usize) -> Option<Instant> {
        if self.loss > 0.0 && self.random() < self.loss {
            self.lost += 1;
            return None;
        }
        let start = self.free_at.max(now);
        if start.duration_since(now).as_secs_f64() * self.rate > self.queue {
            self.lost += 1;
            return None;
        }
        self.free_at = start + Duration::from_secs_f64(size as f64 / self.rate);
        Some(self.free_at + self.delay)
    }
}

struct Path {
    delay_ms: u64,
    rate: f64,
    queue: f64,
    loss: f64,
}

/// The sending peer's window: held where it starts, or free to move.
#[derive(Clone, Copy)]
enum Send {
    Fixed(usize),
    Moving,
}

/// What a run measured once the channel was open: bytes a second that arrived, the longest
/// wait between two frames, and where the window ended.
struct Run {
    rate: f64,
    stall: Duration,
    window: usize,
    memory: Memory,
    /// What the core keeps the sender's memory by: the far end's address on a direct pair.
    key: Option<std::net::IpAddr>,
}

const MB: f64 = 1024.0 * 1024.0;

fn host(peer: &mut Peer, addr: SocketAddr) -> net_proto::Candidate {
    let c = CandidateHostConfig { base_config: CandidateConfig { network: "udp".into(), address: addr.ip().to_string(), port: addr.port(), component: 1, ..Default::default() }, ..Default::default() }
        .new_candidate_host()
        .unwrap();
    let init = RTCIceCandidate::from(&c).to_json().unwrap();
    peer.add_local(format!("host {addr}"), init).expect("a new candidate")
}

/// Sends for `seconds` of the virtual clock once the channel is open, over `path` both ways.
fn run(path: &Path, send: Send, seconds: u64) -> Run {
    run_from(path, send, seconds, None)
}

/// As `run`, the sender's window resumed, once the channel opens, from what one learned before.
fn run_from(path: &Path, send: Send, seconds: u64, resume: Option<Memory>) -> Run {
    run_to(path, send, seconds, resume, RECEIVE_WINDOW)
}

/// As `run_from`, the far end's SCTP taking `far_receive` bytes unacknowledged.
fn run_to(path: &Path, send: Send, seconds: u64, resume: Option<Memory>, far_receive: usize) -> Run {
    let t0 = Instant::now();
    let addrs: [SocketAddr; 2] = ["10.0.0.1:5000".parse().unwrap(), "10.0.0.2:6000".parse().unwrap()];
    let mut peers = [Peer::new("to-b", 0, IceTimeouts::default(), t0).unwrap(), Peer::with_receive_window("to-a", 0, IceTimeouts::default(), t0, far_receive).unwrap()];
    if let Send::Fixed(size) = send {
        peers[0].fix_window(t0, size);
    }
    let mut wires = [Wire::new(path, t0, 0x9e37_79b9_7f4a_7c15), Wire::new(path, t0, 0xd1b5_4a32_d192_ed03)];

    let offer = peers[0].offer(t0).unwrap();
    let answer = peers[1].answer(t0, offer).unwrap();
    peers[0].accept(t0, answer).unwrap();
    let ca = host(&mut peers[0], addrs[0]);
    let cb = host(&mut peers[1], addrs[1]);
    peers[1].add_remote(Some(ca));
    peers[0].add_remote(Some(cb));
    peers[0].end_local();
    peers[1].end_local();

    // datagrams on the wire: when they arrive, in what order they were sent, to which peer, from where
    let mut flight: BinaryHeap<Reverse<(Instant, u64, usize, SocketAddr, Vec<u8>)>> = BinaryHeap::new();
    let mut seq = 0u64;
    let mut now = t0;
    let mut opened: Option<Instant> = None;
    let mut last_frame: Option<Instant> = None;
    let mut stall = Duration::ZERO;
    let mut received = 0usize;
    let frame = "x".repeat(MAX_FRAME);
    let mut outs = Vec::new();
    let mut next_trace = t0;
    let end_by = t0 + Duration::from_secs(seconds + 30);

    loop {
        // what arrived by now
        while flight.peek().is_some_and(|Reverse((at, ..))| *at <= now) {
            let Reverse((at, _, to, from, data)) = flight.pop().unwrap();
            let msg = TaggedBytesMut { now: at, transport: TransportContext { local_addr: addrs[to], peer_addr: from, ecn: None, transport_protocol: TransportProtocol::UDP }, message: BytesMut::from(&data[..]) };
            peers[to].handle_read(msg);
        }
        for i in 0..2 {
            if peers[i].poll_timeout().is_some_and(|t| t <= now) {
                peers[i].handle_timeout(now);
            }
            peers[i].drain(now, &mut outs);
            for o in outs.drain(..) {
                match o {
                    Out::Datagram(d) => {
                        let to = if d.transport.peer_addr == addrs[0] { 0 } else { 1 };
                        // IP and UDP headers ride along
                        if let Some(at) = wires[i].carry(now, d.message.len() + 28) {
                            seq += 1;
                            flight.push(Reverse((at, seq, to, addrs[i], d.message.to_vec())));
                        }
                    }
                    Out::Open if i == 0 => {
                        if opened.is_none() {
                            if let Some(m) = resume {
                                peers[0].resume_window(m);
                            }
                        }
                        opened = opened.or(Some(now));
                    }
                    Out::Data(text) => {
                        if opened.is_some_and(|o| now >= o) {
                            received += text.len();
                            if let Some(l) = last_frame {
                                stall = stall.max(now.duration_since(l));
                            }
                            last_frame = Some(now);
                        }
                    }
                    _ => {}
                }
            }
        }
        // LONG_PATH_TRACE=1: the window and what arrived, every 250 ms of the clock
        if std::env::var_os("LONG_PATH_TRACE").is_some() && now >= next_trace {
            let (size, base) = peers[0].window();
            println!("  t={:>6} ms window={:>5} KiB base={:?} received={:.2} MB lost={}", now.duration_since(t0).as_millis(), size / 1024, base, received as f64 / MB, wires[0].lost);
            next_trace = now + Duration::from_millis(250);
        }
        // the sender always has a record waiting, as cophylad keeps one there
        if peers[0].open {
            while peers[0].buffered() < 4 * 1024 * 1024 {
                peers[0].send(now, frame.clone()).unwrap();
            }
        }
        if opened.is_some_and(|o| now >= o + Duration::from_secs(seconds)) {
            break;
        }
        assert!(now < end_by, "the channel never opened");
        // on to the next thing that happens
        let mut next = flight.peek().map(|Reverse((at, ..))| *at);
        for p in peers.iter_mut() {
            if let Some(t) = p.poll_timeout() {
                next = Some(next.map_or(t, |n| n.min(t)));
            }
        }
        let next = next.unwrap_or(now + Duration::from_millis(1));
        now = if next > now { next } else { now + Duration::from_micros(100) };
    }
    Run { rate: received as f64 / seconds as f64, stall, window: peers[0].window().0, memory: peers[0].window_memory(), key: peers[0].memory_key() }
}

fn say(name: &str, what: &str, r: &Run) {
    println!("{name}: {what} {:.2} MB/s, longest stall {} ms, window {} KiB", r.rate / MB, r.stall.as_millis(), r.window / 1024);
}

/// The least window and the moving one over `path`, for `seconds` once the channel is open.
fn compare(name: &str, path: &Path, seconds: u64) -> (Run, Run) {
    let least = run(path, Send::Fixed(SEND_WINDOW_MIN), seconds);
    let moving = run(path, Send::Moving, seconds);
    say(name, "least window", &least);
    say(name, "moving window", &moving);
    (least, moving)
}

#[test]
fn an_ocean_away_the_window_grows_to_several_times_the_least() {
    // 138 ms there and back, 100 Mbit/s, a deep queue, nothing lost
    let (least, moving) = compare("clean, 138 ms", &Path { delay_ms: 69, rate: 12.5e6, queue: 2e6, loss: 0.0 }, 12);
    assert!(least.rate < 1.1 * MB, "{}", least.rate / MB);
    assert!(moving.rate > 4.0 * least.rate, "{} vs {}", moving.rate / MB, least.rate / MB);
}

#[test]
fn through_a_shallow_queue_it_stops_short_of_overflowing_it() {
    // 32 Mbit/s with a queue of 64 KB, as at a home router: a burst past it is lost, and a large
    // fixed window loses bursts and waits on SCTP's retransmission timer
    let path = Path { delay_ms: 69, rate: 4e6, queue: 64e3, loss: 0.0 };
    let (least, moving) = compare("4 MB/s, 64 KB queue", &path, 12);
    let large = run(&path, Send::Fixed(SEND_WINDOW_MAX), 12);
    say("4 MB/s, 64 KB queue", "large fixed window", &large);
    assert!(large.stall >= Duration::from_millis(900), "the large fixed window should stall: {:?}", large.stall);
    assert!(moving.rate >= least.rate, "{} vs {}", moving.rate / MB, least.rate / MB);
    assert!(moving.stall < Duration::from_millis(900), "{:?}", moving.stall);
}

#[test]
fn through_a_deep_queue_and_random_loss_it_carries_no_less_and_stalls_no_longer() {
    // the same bottleneck with a megabyte of queue: the delay rises long before anything is lost
    let (least, moving) = compare("4 MB/s, 1 MB queue", &Path { delay_ms: 69, rate: 4e6, queue: 1e6, loss: 0.0 }, 12);
    assert!(moving.rate >= least.rate, "{} vs {}", moving.rate / MB, least.rate / MB);
    assert!(moving.stall < Duration::from_millis(900), "{:?}", moving.stall);
    // one datagram in two hundred lost, at random
    let (least, moving) = compare("0.5% loss", &Path { delay_ms: 69, rate: 12.5e6, queue: 2e6, loss: 0.005 }, 12);
    assert!(moving.rate >= least.rate * 0.95, "{} vs {}", moving.rate / MB, least.rate / MB);
    assert!(moving.stall <= least.stall.max(Duration::from_millis(1500)), "{:?} vs {:?}", moving.stall, least.stall);
}

#[test]
fn nearer_by_it_carries_no_less() {
    // 60 ms there and back, as to the MacBook; and 2 ms, as across a city
    let (least, moving) = compare("clean, 60 ms", &Path { delay_ms: 30, rate: 12.5e6, queue: 2e6, loss: 0.0 }, 6);
    assert!(moving.rate >= least.rate, "{} vs {}", moving.rate / MB, least.rate / MB);
    let (least, moving) = compare("clean, 2 ms", &Path { delay_ms: 1, rate: 12.5e6, queue: 256e3, loss: 0.0 }, 6);
    assert!(moving.rate >= least.rate * 0.95, "{} vs {}", moving.rate / MB, least.rate / MB);
}

#[test]
fn a_channel_opened_again_on_the_same_path_is_fast_from_its_first_seconds() {
    // 138 ms there and back, 100 Mbit/s: the first five seconds of a new channel, and of one
    // resumed from what the last learned (its first second is the new channel's SCTP starting,
    // which no window skips)
    let clean = Path { delay_ms: 69, rate: 12.5e6, queue: 2e6, loss: 0.0 };
    let learned = run(&clean, Send::Moving, 12);
    assert!(learned.key.is_some(), "a direct pair's far end is what its memory is kept by");
    assert!(learned.memory.size > SEND_WINDOW_MIN, "{:?}", learned.memory);
    let fresh = run(&clean, Send::Moving, 5);
    let resumed = run_from(&clean, Send::Moving, 5, Some(learned.memory));
    say("clean, 138 ms, first 5 s", "new channel", &fresh);
    say("clean, 138 ms, first 5 s", "resumed channel", &resumed);
    assert!(resumed.rate > 1.2 * fresh.rate, "{} vs {}", resumed.rate / MB, fresh.rate / MB);
    // through the shallow queue, resumed where it was full: still no stall, and no slower
    let shallow = Path { delay_ms: 69, rate: 4e6, queue: 64e3, loss: 0.0 };
    let learned = run(&shallow, Send::Moving, 12);
    let fresh = run(&shallow, Send::Moving, 6);
    let resumed = run_from(&shallow, Send::Moving, 6, Some(learned.memory));
    say("4 MB/s, 64 KB queue, first 6 s", "new channel", &fresh);
    say("4 MB/s, 64 KB queue, first 6 s", "resumed channel", &resumed);
    assert!(resumed.stall < Duration::from_millis(900), "{:?}", resumed.stall);
    assert!(resumed.rate >= fresh.rate, "{} vs {}", resumed.rate / MB, fresh.rate / MB);
}

#[test]
fn to_an_older_helper_that_takes_1_mib_it_carries_what_1_mib_does_and_no_more_waits() {
    // 138 ms there and back, 100 Mbit/s: 1 MiB a round trip is the most an older far end takes
    let clean = Path { delay_ms: 69, rate: 12.5e6, queue: 2e6, loss: 0.0 };
    let old = run_to(&clean, Send::Fixed(1024 * 1024), 12, None, 1024 * 1024);
    let moving = run_to(&clean, Send::Moving, 12, None, 1024 * 1024);
    let new = run(&clean, Send::Moving, 12);
    say("clean, 138 ms, to a 1 MiB far end", "1 MiB fixed window", &old);
    say("clean, 138 ms, to a 1 MiB far end", "moving window", &moving);
    say("clean, 138 ms, to a 4 MiB far end", "moving window", &new);
    assert!(moving.window <= 1024 * 1024 + 4 * 16 * 1024, "{}", moving.window);
    assert!(moving.stall < Duration::from_millis(900), "{:?}", moving.stall);
    assert!(new.rate >= moving.rate, "{} vs {}", new.rate / MB, moving.rate / MB);
}
