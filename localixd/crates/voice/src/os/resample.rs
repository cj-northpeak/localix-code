//! A microphone's own rate brought to the 16 kHz the models hear, chunk after chunk with no seam: a
//! windowed sinc over the samples around each one, cut below half of the lower rate. Where the next
//! sample out stands is kept in whole numbers, so a long voice does not drift.

use std::f32::consts::PI;

/// Samples a second, out.
const OUT: u16 = 16_000;
/// The most a microphone may say it gives; one that says more is heard wrong, not without end.
const FASTEST: u32 = 384_000;
/// Zero crossings kept on each side.
const REACH: f32 = 16.0;
/// The part of half the lower rate that is kept: above it the filter falls away.
const KEPT: f32 = 0.94;

/// The state between two chunks.
pub(crate) struct Resample {
    /// Samples in a second, in.
    rate: usize,
    cut: f32,
    /// How many samples on each side one out is made of, at the most.
    half: u16,
    held: Vec<f32>,
    /// Where in `held` the next sample out stands, in parts of a sample, [`OUT`] of them each.
    at: usize,
}

impl Resample {
    /// From `rate` samples a second.
    pub(crate) fn new(rate: u32) -> Self {
        let rate = rate.clamp(1, FASTEST);
        // Tens of hertz are enough for the filter, and are whole numbers an `f32` holds.
        let lower = u16::try_from(rate / 10).unwrap_or(u16::MAX).max(OUT / 10);
        let cut = f32::from(OUT / 10) / f32::from(lower) * KEPT;
        let reach = REACH / cut;
        let half = (1..=u16::MAX).find(|half| f32::from(*half) >= reach);
        let half = half.unwrap_or(u16::MAX);
        Self {
            rate: usize::try_from(rate).unwrap_or(usize::from(OUT)),
            cut,
            half,
            held: vec![0.0; usize::from(half)],
            at: usize::from(half) * usize::from(OUT),
        }
    }

    /// Adds to `out` the samples that `samples` complete.
    pub(crate) fn push(&mut self, samples: impl Iterator<Item = f32>, out: &mut Vec<f32>) {
        self.held.extend(samples);
        while let Some(sample) = self.one() {
            out.push(sample);
            self.at += self.rate;
        }
        let (unit, half) = (usize::from(OUT), usize::from(self.half));
        let gone = (self.at / unit).saturating_sub(half).min(self.held.len());
        self.held.drain(..gone);
        self.at -= gone * unit;
    }

    /// The next sample out; none until all it is made of is here.
    fn one(&self) -> Option<f32> {
        let (unit, half) = (usize::from(OUT), usize::from(self.half));
        let middle = self.at / unit;
        let past = f32::from(u16::try_from(self.at % unit).ok()?) / f32::from(OUT);
        let around = self.held.get(middle.checked_sub(half)?..=middle + half)?;
        let (before, after) = around.split_at(half);
        let before = before.iter().rev().zip(1..=self.half);
        let before = before.map(|(sample, away)| sample * self.weight(f32::from(away) + past));
        let after = after.iter().zip(0..=self.half);
        let after = after.map(|(sample, away)| sample * self.weight(f32::from(away) - past));
        Some(before.sum::<f32>() + after.sum::<f32>())
    }

    /// What a sample `away` from the one out counts for.
    fn weight(&self, away: f32) -> f32 {
        let edge = away / f32::from(self.half);
        if edge.abs() >= 1.0 {
            return 0.0;
        }
        let window = 0.5 + 0.5 * (PI * edge).cos();
        let x = PI * away * self.cut;
        let sinc = if x.abs() < 1e-6 { 1.0 } else { x.sin() / x };
        sinc * window * self.cut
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
