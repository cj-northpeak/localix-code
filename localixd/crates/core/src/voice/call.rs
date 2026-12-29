//! What a client asks and tells of speaking, `_ai.localix/voice/*`: each method read into its call,
//! and a voice's sound, the one thing told with no answer. None names a session, a folder or a
//! harness, so the gate reads each method's capability alone.

use localixd_contracts::ext::Bare;
use localixd_contracts::ext::notifications::{Notify as _, VoiceAudioNote};
use localixd_contracts::ext::voice::{
    VoiceAddParams, VoiceAudio, VoiceLanguagesParams, VoiceParams, VoiceRemoveParams,
    VoiceStartParams,
};
use serde_json::Value;

use crate::access::touches::{Touched, Touches};
use crate::route::{Family, Parsed, given, params};

/// A client's request of speaking.
#[derive(Debug, PartialEq)]
pub enum Call {
    /// `_ai.localix/voice/read`.
    Read(Bare),
    /// `_ai.localix/voice/add`.
    Add(VoiceAddParams),
    /// `_ai.localix/voice/remove`.
    Remove(VoiceRemoveParams),
    /// `_ai.localix/voice/languages`.
    Languages(VoiceLanguagesParams),
    /// `_ai.localix/voice/start`.
    Start(VoiceStartParams),
    /// `_ai.localix/voice/finish`.
    Finish(VoiceParams),
    /// `_ai.localix/voice/cancel`.
    Cancel(VoiceParams),
}

impl Family for Call {
    fn parse(method: &str, asked: Value) -> Parsed<Self> {
        Parsed::Mine(match method {
            "_ai.localix/voice/read" => params(given(asked)).map(Self::Read),
            "_ai.localix/voice/add" => params(asked).map(Self::Add),
            "_ai.localix/voice/remove" => params(asked).map(Self::Remove),
            "_ai.localix/voice/languages" => params(asked).map(Self::Languages),
            "_ai.localix/voice/start" => params(asked).map(Self::Start),
            "_ai.localix/voice/finish" => params(asked).map(Self::Finish),
            "_ai.localix/voice/cancel" => params(asked).map(Self::Cancel),
            _ => return Parsed::Other(asked),
        })
    }

    fn method(&self) -> &'static str {
        match self {
            Self::Read(_) => "_ai.localix/voice/read",
            Self::Add(_) => "_ai.localix/voice/add",
            Self::Remove(_) => "_ai.localix/voice/remove",
            Self::Languages(_) => "_ai.localix/voice/languages",
            Self::Start(_) => "_ai.localix/voice/start",
            Self::Finish(_) => "_ai.localix/voice/finish",
            Self::Cancel(_) => "_ai.localix/voice/cancel",
        }
    }
}

impl Touches for Call {
    fn touches(&self) -> Touched<'_> {
        match self {
            Self::Read(_)
            | Self::Add(_)
            | Self::Remove(_)
            | Self::Languages(_)
            | Self::Start(_)
            | Self::Finish(_)
            | Self::Cancel(_) => Touched::NOTHING,
        }
    }
}

/// `_ai.localix/voice/audio`: the next of a voice's sound.
#[derive(Debug, PartialEq)]
pub struct Note(pub VoiceAudio);

impl Family for Note {
    fn parse(method: &str, asked: Value) -> Parsed<Self> {
        if method == VoiceAudioNote::NAME {
            Parsed::Mine(params(asked).map(Self))
        } else {
            Parsed::Other(asked)
        }
    }

    fn method(&self) -> &'static str {
        VoiceAudioNote::NAME
    }
}
