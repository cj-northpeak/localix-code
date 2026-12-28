//! `ai.localix/product`: whose a session is (LXD-065). One daemon serves many products, and each
//! says its own key once, as it connects; what it makes is kept under that key, and its list holds
//! what it made. The key is the product's own word: the daemon knows none of them, keeps it and
//! compares it, and nothing else follows from it. A product is not a client: its app, its page and
//! its editor extension say one key and share their chats. Nor is it a right: what a device may
//! reach is its grant's to say, and a session is opened by its id whoever made it. What a session is
//! for is another thing and has its own key (`ai.localix/kind`).

use serde::{Deserialize, Serialize};

use super::MetaKey;
use crate::ids::key_name;
use crate::wire::{Meta, True, present, text};

text!(
    /// A product's key, as it chose it: `[a-z0-9]` and then up to 63 of `[a-z0-9_-]`.
    ProductKey,
    "a product's key (1 to 64 of a-z, 0-9, _ and -, from a letter or a digit)",
    key_name
);

/// What a client says under `capabilities._meta` of its `initialize`: the product it is, and what
/// it is shown beside that product's sessions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self", rename_all = "camelCase")]
pub struct ProductMeta {
    /// Its key.
    pub key: ProductKey,
    /// It is shown the sessions of no product too: those made before products had keys, or by a
    /// client that says none.
    #[serde(
        default,
        deserialize_with = "present",
        skip_serializing_if = "Option::is_none"
    )]
    pub unclaimed: Option<True>,
}

impl ProductMeta {
    /// Whether a session of `product` is in this product's list.
    #[must_use]
    pub fn shows(&self, product: Option<&ProductKey>) -> bool {
        product.map_or(self.unclaimed.is_some(), |product| *product == self.key)
    }
}

/// The product a client's capabilities `_meta` says it is ([`ProductMeta`]); none when it says none.
///
/// # Errors
/// What is under the key says no product: a client that meant to name one is not taken for a client
/// of every product.
pub fn product_of(meta: Option<&Meta>) -> Result<Option<ProductMeta>, serde_json::Error> {
    let said = meta.and_then(|meta| meta.get(MetaKey::Product.as_str()));
    said.map(ProductMeta::deserialize).transpose()
}
