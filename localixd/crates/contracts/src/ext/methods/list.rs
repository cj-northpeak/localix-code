//! What the one list of our methods becomes: a marker type and a [`super::Call`] for each, the closed
//! `Method`, and the parsed `Request`.

macro_rules! methods {
    ($($(#[$doc:meta])* $marker:ident = $name:literal: $params:ty => $result:ty;)*) => {
        $(
            $(#[$doc])*
            #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
            pub struct $marker;

            impl Call for $marker {
                const NAME: &'static str = $name;
                type Params = $params;
                type Result = $result;
            }
        )*

        /// Every method of ours a client calls on the daemon, in the contract's order.
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
        pub enum Method {
            $($(#[$doc])* $marker,)*
        }

        impl Method {
            /// Every method, in the contract's order.
            pub const ALL: &'static [Self] = &[$(Self::$marker),*];

            /// The method's name on the wire.
            #[must_use]
            pub const fn name(self) -> &'static str {
                match self {
                    $(Self::$marker => $name,)*
                }
            }

            /// The method of ours with this name.
            #[must_use]
            pub fn from_name(name: &str) -> Option<Self> {
                match name {
                    $($name => Some(Self::$marker),)*
                    _ => None,
                }
            }
        }

        /// A call of ours, its params parsed.
        #[derive(Debug, Clone, PartialEq)]
        pub enum Request {
            $($(#[$doc])* $marker($params),)*
        }

        impl Request {
            /// The call of `method` with `params` (JSON text): no params, or `null`, is `{}`.
            ///
            /// # Errors
            /// [`RequestError::Unknown`] for a name no method of ours has, and
            /// [`RequestError::Params`] for params the method does not take.
            pub fn parse(method: &str, params: Option<&str>) -> Result<Self, RequestError> {
                let method = Method::from_name(method)
                    .ok_or_else(|| RequestError::Unknown(method.to_owned()))?;
                let params = params.filter(|text| text.trim() != "null").unwrap_or("{}");
                let refused = |source| RequestError::Params { method: method.name(), source };
                match method {
                    $(Method::$marker => serde_json::from_str(params).map(Self::$marker),)*
                }
                .map_err(refused)
            }

            /// The params as JSON text, as a client writes the call.
            ///
            /// # Errors
            /// What `serde_json` fails with writing them (it does not, for these types).
            pub fn params_text(&self) -> Result<String, serde_json::Error> {
                match self {
                    $(Self::$marker(params) => serde_json::to_string(params),)*
                }
            }

            /// Which method it calls.
            #[must_use]
            pub const fn method(&self) -> Method {
                match self {
                    $(Self::$marker(_) => Method::$marker,)*
                }
            }
        }

        /// Visits every method, in the contract's order.
        pub(crate) fn each_method(visit: &mut impl crate::ext::contract::Visit) {
            $(visit.method::<$marker>();)*
        }
    };
}

pub(super) use methods;
