//! A Mac's microphone, through Core Audio. macOS asks the person the first time, with the reason
//! written inside the program (`crates/localixd/macos/Info.plist`); one it keeps from us gives
//! exact zeros, which `start.rs` knows for a refusal.

use std::sync::mpsc::SyncSender;

use cpal::traits::{DeviceTrait as _, HostTrait as _, StreamTrait as _};
use cpal::{Device, ErrorKind, InputCallbackInfo, Stream, StreamConfig};
use localixd_contracts::ext::voice::VoiceEnd;

use super::pieces::Pieces;
use super::{Microphone, OnFall};
use crate::hearing::Part;

/// The microphone while it is open; dropped, it is let go.
pub(crate) struct Recording {
    _stream: Stream,
}

fn chosen() -> Option<Device> {
    cpal::default_host().default_input_device()
}

/// Why a voice cannot go on after `error`; none for one that takes nothing from it but a moment.
fn ends(error: &cpal::Error) -> Option<VoiceEnd> {
    let kind = error.kind();
    let passes = [
        ErrorKind::Xrun,
        ErrorKind::DeviceChanged,
        ErrorKind::RealtimeDenied,
    ];
    if passes.contains(&kind) {
        None
    } else if kind == ErrorKind::PermissionDenied {
        Some(VoiceEnd::MicrophoneRefused)
    } else {
        Some(VoiceEnd::NoMicrophone)
    }
}

/// The channels of each moment as one.
fn mono(sound: &[f32], channels: u16) -> impl Iterator<Item = f32> {
    let share = 1.0 / f32::from(channels);
    let moments = sound.chunks(usize::from(channels));
    moments.map(move |all| all.iter().sum::<f32>() * share)
}

impl Microphone for Recording {
    fn present() -> bool {
        chosen().is_some()
    }

    fn open(to: SyncSender<Part>, fell: impl OnFall) -> Result<Self, VoiceEnd> {
        let why = |error: cpal::Error| ends(&error).unwrap_or(VoiceEnd::NoMicrophone);
        let device = chosen().ok_or(VoiceEnd::NoMicrophone)?;
        let config: StreamConfig = device.default_input_config().map_err(why)?.into();
        let channels = config.channels.max(1);
        let (gone, wake) = (fell.clone(), to.clone());
        // The stream owns it and drops it once the system calls no more, before its own drop returns.
        let mut pieces = Pieces::new(config.sample_rate, to, fell);
        // Both run on a thread of the system's that may not wait.
        let heard = move |sound: &[f32], _: &InputCallbackInfo| pieces.hear(mono(sound, channels));
        let failed = move |error: cpal::Error| {
            if let Some(why) = ends(&error) {
                gone(why);
                // The voice may be waiting for a sound that will not come.
                drop(wake.try_send(Part::Finish));
            }
        };
        let stream = device.build_input_stream(config, heard, failed, None);
        let stream = stream.map_err(why)?;
        stream.play().map_err(why)?;
        Ok(Self { _stream: stream })
    }
}
