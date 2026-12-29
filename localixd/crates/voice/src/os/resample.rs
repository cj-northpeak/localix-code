//! A microphone's own rate brought to the 16 kHz the models hear, chunk after chunk with no seam: a
//! windowed sinc over the samples around each one, cut below half of the lower rate. Where the next
//! sample out stands is kept in whole numbers, so a long voice does not drift, and falls on one of a
//! few places between two samples in: what each sample counts for there is worked out once, before
//! the system's own thread begins to give sound.

use std::f32::consts::PI;

/// Samples a second, out.
const OUT: u16 = 16_000;
/// The most a microphone may say it gives; one that says more is heard wrong, not without end.
const FASTEST: u32 = 384_000;
/// Every rate a microphone has is a number of these; any other is taken for the next that is, so the
/// table never has more than 640 rows.
const STEP: u32 = 25;
/// Zero crossings kept on each side.
const REACH: f32 = 16.0;
/// The part of half the lower rate that is kept: above it the filter falls away.
const KEPT: f32 = 0.94;

/// The state between two chunks.
pub(super) struct Resample {
    /// Samples in a second, in.
    rate: usize,
    /// How many samples on each side one out is made of.
    half: usize,
    /// What each of the samples around one out counts for, a row for each place it may stand at.
    weights: Vec<f32>,
    /// How far apart two such places are, in parts of a sample, [`OUT`] of them each.
    apart: usize,
    held: Vec<f32>,
    /// Where in `held` the next sample out stands, in the same parts.
    at: usize,
}

const fn common(one: usize, other: usize) -> usize {
    if other == 0 {
        one
    } else {
        common(other, one % other)
    }
}

/// What a sample `away` from the one out counts for, of `half` on each side.
fn weight(away: f32, half: u16, cut: f32) -> f32 {
    let edge = away / f32::from(half);
    if edge.abs() >= 1.0 {
        return 0.0;
    }
    let window = 0.5 + 0.5 * (PI * edge).cos();
    let x = PI * away * cut;
    let sinc = if x.abs() < 1e-6 { 1.0 } else { x.sin() / x };
    sinc * window * cut
}

impl Resample {
    /// From `rate` samples a second.
    pub(super) fn new(rate: u32) -> Self {
        let rate = rate.clamp(1, FASTEST).next_multiple_of(STEP);
        // Tens of hertz are enough for the filter, and are whole numbers an `f32` holds.
        let lower = u16::try_from(rate / 10).unwrap_or(u16::MAX).max(OUT / 10);
        let cut = f32::from(OUT / 10) / f32::from(lower) * KEPT;
        let reach = REACH / cut;
        let half = (1..=u16::MAX).find(|half| f32::from(*half) >= reach);
        let half = half.unwrap_or(u16::MAX);
        let (unit, rate) = (usize::from(OUT), usize::try_from(rate).unwrap_or(1));
        let apart = common(unit, rate);
        let places = (0..OUT).step_by(apart);
        let weights = places.flat_map(|place| {
            let past = f32::from(place) / f32::from(OUT);
            let before = (1..=half).rev().map(move |away| f32::from(away) + past);
            let after = (0..=half).map(move |away| f32::from(away) - past);
            before.chain(after).map(move |away| weight(away, half, cut))
        });
        let weights = weights.collect();
        let half = usize::from(half);
        Self {
            rate,
            half,
            weights,
            apart,
            held: vec![0.0; half],
            at: half * unit,
        }
    }

    /// Adds to `out` the samples that `samples` complete.
    pub(super) fn push(&mut self, samples: impl Iterator<Item = f32>, out: &mut Vec<f32>) {
        self.held.extend(samples);
        while let Some(sample) = self.one() {
            out.push(sample);
            self.at += self.rate;
        }
        let unit = usize::from(OUT);
        let gone = (self.at / unit).saturating_sub(self.half);
        let gone = gone.min(self.held.len());
        self.held.drain(..gone);
        self.at -= gone * unit;
    }

    /// Adds to `out` the last samples, which wait for what would come after them.
    pub(super) fn end(&mut self, out: &mut Vec<f32>) {
        self.push(std::iter::repeat_n(0.0, self.half), out);
    }

    /// The next sample out; none until all it is made of is here.
    fn one(&self) -> Option<f32> {
        let unit = usize::from(OUT);
        let from = (self.at / unit).checked_sub(self.half)?;
        let around = 2 * self.half + 1;
        let sound = self.held.get(from..from + around)?;
        let row = self.at % unit / self.apart * around;
        let weights = self.weights.get(row..row + around)?;
        Some(sound.iter().zip(weights).map(|(one, of)| one * of).sum())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A second of a tone.
    fn tone(hertz: f32, rate: u16) -> Vec<f32> {
        let turn = 2.0 * PI * hertz / f32::from(rate);
        (0..rate).map(|at| (turn * f32::from(at)).sin()).collect()
    }

    fn brought(sound: &[f32], rate: u16, chunk: usize) -> Vec<f32> {
        let (mut resample, mut out) = (Resample::new(rate.into()), Vec::new());
        for part in sound.chunks(chunk) {
            resample.push(part.iter().copied(), &mut out);
        }
        out
    }

    #[test]
    fn a_tone_stays_itself_at_any_rate_and_chunk() {
        let wanted = tone(440.0, OUT);
        for rate in [8_000, 11_025, 16_000, 44_100, 48_000] {
            for chunk in [1, 137, 512, 4_096] {
                let out = brought(&tone(440.0, rate), rate, chunk);
                let whole = (15_900..=16_000).contains(&out.len());
                assert!(whole, "{rate} {chunk}: {}", out.len());
                let differ = out.iter().zip(&wanted).skip(200);
                let worst = differ.map(|(got, wanted)| (got - wanted).abs());
                let worst = worst.fold(0.0, f32::max);
                assert!(worst < 0.01, "{rate} {chunk}: {worst}");
            }
        }
    }

    #[test]
    fn what_16_khz_cannot_hold_is_gone() {
        let out = brought(&tone(12_000.0, 48_000), 48_000, 480);
        assert!(out.iter().skip(200).all(|sample| sample.abs() < 0.01));
    }

    #[test]
    fn a_rate_no_microphone_has_is_no_panic_and_no_endless_work() {
        for rate in [0, 1, u32::MAX] {
            let mut out = Vec::new();
            Resample::new(rate).push(std::iter::repeat_n(0.5, 64), &mut out);
            assert!(out.len() <= 64 * usize::from(OUT));
        }
    }
}
