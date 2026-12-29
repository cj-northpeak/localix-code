//! The one method the daemon calls on a client.

use crate::access::{AccessAskParams, AccessAskResult};
use crate::ext::methods::Call;

/// `_ai.localix/access/ask`, the one method the daemon calls on a client (one that manages
/// devices): whether another device may do what its grant says to ask about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct AccessAsk;

impl Call for AccessAsk {
    const NAME: &'static str = "_ai.localix/access/ask";
    type Params = AccessAskParams;
    type Result = AccessAskResult;
}
