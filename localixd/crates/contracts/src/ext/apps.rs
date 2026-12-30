//! The program a session is at work in on this machine, and the pictures of such programs
//! (`_ai.localix/session/app`, `_ai.localix/apps/icon`). A client that lets a chat work in another
//! program says which; the daemon keeps it with the session and tells it in the list, so any other
//! device can show it. The daemon looks for no program itself and does nothing with one.
//!
//! A picture is kept once for each program, apart from the sessions: a list of many sessions in one
//! program carries its name alone, and a device asks for the picture when it first draws it.

use serde::{Deserialize, Serialize};

use crate::ids::SessionId;
use crate::wire::base64::Base64;
use crate::wire::{Meta, WireError, chars_within, nullable, present, text};

/// The most bytes of a program's picture (S6).
pub const APP_ICON_BYTES: usize = 24 * 1024;

/// The most programs whose pictures are kept (S6): past it those no session is in go first, and of
/// them the one whose picture was given longest ago.
pub const APP_ICONS_MOST: usize = 128;

/// How every PNG file begins.
const PNG: [u8; 8] = [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n'];

/// A letter or a digit, then up to 127 of letters, digits, `.`, `_` and `-`.
fn app_id(text: &str) -> Option<&str> {
    let (first, rest) = text.as_bytes().split_first()?;
    let safe = |byte: &u8| byte.is_ascii_alphanumeric() || b"._-".contains(byte);
    (first.is_ascii_alphanumeric() && rest.len() <= 127 && rest.iter().all(safe)).then_some(text)
}

text!(
    /// A program as its system names it for good: a bundle id. Compared, never read as anything.
    AppId,
    "a program's id (1 to 128 letters, digits, `.`, `_` and `-`, from a letter or a digit)",
    app_id
);

text!(
    /// A program's name, to show: one line of 1 to 64 characters.
    AppName,
    "a program's name (one line of 1 to 64 characters)",
    |text| (chars_within(text, 1, 64) && !text.contains(|c: char| c.is_ascii_control()))
        .then_some(text)
);

/// A program's picture: a PNG of at most [`APP_ICON_BYTES`], base64 on the wire. A client draws it as
/// an image; the daemon reads its first bytes alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(try_from = "Base64", into = "Base64")]
pub struct AppIcon(Base64);

impl AppIcon {
    /// The file's bytes.
    #[must_use]
    pub fn as_bytes(&self) -> &[u8] {
        self.0.as_bytes()
    }
}

impl TryFrom<Base64> for AppIcon {
    type Error = WireError;

    fn try_from(bytes: Base64) -> Result<Self, Self::Error> {
        if bytes.as_bytes().starts_with(&PNG) && bytes.as_bytes().len() <= APP_ICON_BYTES {
            return Ok(Self(bytes));
        }
        // How long it is and nothing of what it holds (S7).
        let was = format!("{} bytes", bytes.as_bytes().len());
        Err(WireError::new("a PNG of at most 24 KiB", &was))
    }
}

impl From<AppIcon> for Base64 {
    fn from(icon: AppIcon) -> Self {
        icon.0
    }
}

/// `ai.localix/app` on a session of the list: the program it is at work in.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct AppMeta {
    /// Its id, which its picture is asked by.
    pub id: AppId,
    /// Its name.
    pub name: AppName,
}

/// A program as a client says it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct SessionApp {
    /// Its id.
    pub id: AppId,
    /// Its name.
    pub name: AppName,
    /// Its picture, over any kept for the id; absent: the one kept stays.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub icon: Option<AppIcon>,
}

/// `_ai.localix/session/app`'s params.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
#[serde(rename_all = "camelCase")]
pub struct SessionAppParams {
    /// The session.
    pub session_id: SessionId,
    /// The program it is at work in from now; `null`: none.
    #[serde(deserialize_with = "nullable")]
    pub app: Option<SessionApp>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// `_ai.localix/apps/icon`'s params.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct AppsIconParams {
    /// The program.
    pub id: AppId,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// `_ai.localix/apps/icon`'s result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct AppsIconResult {
    /// Its picture; `null` when none is kept.
    #[serde(deserialize_with = "nullable")]
    pub icon: Option<AppIcon>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

crate::wire::objects!(
    AppMeta,
    SessionApp,
    SessionAppParams,
    AppsIconParams,
    AppsIconResult,
);

#[cfg(test)]
mod tests {
    use super::{APP_ICON_BYTES, AppIcon, PNG};
    use crate::wire::base64::Base64;

    #[test]
    fn a_picture_is_a_png_within_its_bytes() {
        let icon = |bytes: Vec<u8>| AppIcon::try_from(Base64::new(bytes));
        let of = |length: usize| {
            let mut bytes = PNG.to_vec();
            bytes.resize(length, 7);
            bytes
        };
        assert!(icon(of(APP_ICON_BYTES)).is_ok());
        assert!(icon(of(APP_ICON_BYTES + 1)).is_err());
        assert!(icon(b"<svg onload=alert(1)>".to_vec()).is_err());
        assert!(icon(Vec::new()).is_err());
    }
}
