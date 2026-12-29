//! The models in the daemon's folder: each read by the first voice that needs it, the others that
//! need it waiting for that one read, and shared until they are let go. The shelf has one owner and
//! no lock: a voice is given its places on it, and what they hold lives as long as either (P2).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use localixd_contracts::hearing::Spoken;
use tinyasr::{Vad, lid};

use crate::fault::Fell;

/// What tells speech from silence; every other model hears through it.
const PAUSES: &str = "silero_vad.onnx";
/// What tells one language from another.
const LANGUAGES: &str = "tinylid.bin";

/// A model's place: empty until it is read, then the model or why it could not be.
type Place<T> = Arc<OnceLock<Result<T, String>>>;

/// What is asked before a language's own recogniser is.
pub(crate) struct Listener {
    /// Tells speech from noise.
    pub(crate) speech: Vad,
    /// Tells which language speech is in. It is given nothing else, so it looks for none itself.
    pub(crate) languages: lid::Model,
}

/// The places of the models one voice needs.
#[derive(Clone, Default)]
pub(crate) struct Models {
    folder: PathBuf,
    listener: Place<Listener>,
    /// By their files' names.
    recognizers: BTreeMap<String, Place<tinyasr::Models>>,
}

fn read<T>(place: &Place<T>, model: impl FnOnce() -> Result<T, String>) -> Result<&T, Fell> {
    place
        .get_or_init(model)
        .as_ref()
        .map_err(|why| Fell::broken(why.as_str()))
}

/// On how many threads one step of a recogniser is worked out: half of the cores, for the fast ones
/// are about that many, and four at most, for more only wait for the slowest.
fn threads() -> usize {
    std::thread::available_parallelism().map_or(1, |cores| (cores.get() / 2).clamp(1, 4))
}

impl Models {
    /// What tells which language is spoken, and speech from noise.
    pub(crate) fn listener(&self) -> Result<&Listener, Fell> {
        read(&self.listener, || {
            let pauses = std::fs::read(self.folder.join(PAUSES))
                .map_err(|error| format!("{PAUSES}: {error}"))?;
            Ok(Listener {
                speech: Vad::from_onnx(&pauses)?,
                languages: lid::Model::from_file(self.folder.join(LANGUAGES))?,
            })
        })
    }

    /// The recogniser of a language.
    pub(crate) fn recognizer(&self, spoken: &Spoken) -> Result<&tinyasr::Models, Fell> {
        let place = self.recognizers.get(&spoken.file);
        let place = place.ok_or_else(|| Fell::broken("a language with no model"))?;
        read(place, || {
            let name = Path::new(&spoken.file);
            if name.file_name() != Some(name.as_os_str()) {
                return Err("a model's name is a file's name alone".to_owned());
            }
            let file = self.folder.join(name);
            let mut model = tinyasr::Models::load_file(file, self.folder.join(PAUSES))
                .map_err(|why| format!("{}: {why}", spoken.file))?;
            model.set_threads(threads());
            Ok(model)
        })
    }
}

/// Every model in memory.
pub(crate) struct Shelf(Models);

/// Empties a place whose model could not be read, so that the next voice tries again.
fn renew<T>(place: &mut Place<T>) {
    if matches!(place.get(), Some(Err(_))) {
        *place = Place::default();
    }
}

impl Shelf {
    /// Over `folder`; nothing is read yet.
    pub(crate) fn new(folder: PathBuf) -> Self {
        Self(Models {
            folder,
            ..Models::default()
        })
    }

    /// The places of what `languages` need.
    pub(crate) fn places(&mut self, languages: &[Spoken]) -> Models {
        renew(&mut self.0.listener);
        let needed = languages.iter().map(|spoken| {
            let place = self.0.recognizers.entry(spoken.file.clone()).or_default();
            renew(place);
            (spoken.file.clone(), Arc::clone(place))
        });
        let recognizers = needed.collect();
        Models {
            folder: self.0.folder.clone(),
            listener: Arc::clone(&self.0.listener),
            recognizers,
        }
    }

    /// Lets go of every model; a voice heard still keeps its own until its end.
    pub(crate) fn let_go(&mut self) {
        let folder = std::mem::take(&mut self.0.folder);
        *self = Self::new(folder);
    }
}
