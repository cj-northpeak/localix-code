//! A harness with three models, a level two of them have (each model's own default when it is
//! chosen) and a mode, and what a client asks of the one session these tests have.

use std::collections::BTreeMap;

use localixd_contracts::frame::ReqId;
use localixd_core::{ConnId, Ended, HarnessEvent, Input};
use serde_json::{Value, json};

use crate::rig::{CWD, Got, Rig};

/// What a session has when the harness opens it: its own defaults, whatever it had before.
#[derive(Debug, Clone, PartialEq)]
struct Has {
    model: String,
    level: String,
    mode: String,
}

impl Default for Has {
    fn default() -> Self {
        Self {
            model: "quick".to_owned(),
            level: "high".to_owned(),
            mode: "ask".to_owned(),
        }
    }
}

/// The harness.
#[derive(Debug)]
pub(crate) struct Agent {
    sessions: BTreeMap<String, Has>,
    /// The value it refuses.
    pub(crate) refuses: Option<&'static str>,
    /// It says its options in an update before it answers a set, as some do.
    pub(crate) says_first: bool,
    /// It took a prompt under another option than was chosen, as a test expects of it.
    pub(crate) otherwise: bool,
    /// The category it gives its level.
    pub(crate) level_category: &'static str,
}

impl Default for Agent {
    fn default() -> Self {
        Self {
            sessions: BTreeMap::new(),
            refuses: None,
            says_first: false,
            otherwise: false,
            level_category: "thought_level",
        }
    }
}

fn select(id: &str, category: &str, now: &str, values: &[&str]) -> Value {
    let values: Vec<Value> = (values.iter())
        .map(|value| json!({ "value": value, "name": value }))
        .collect();
    json!({ "configId": id, "category": category, "name": id, "type": "select",
        "currentValue": now, "options": values })
}

impl Has {
    fn options(&self, level_category: &str) -> Value {
        let mut options = vec![select(
            "llm",
            "model",
            &self.model,
            &["quick", "deep", "small"],
        )];
        if self.model != "small" {
            let levels = ["low", "high", "max"];
            options.push(select("level", level_category, &self.level, &levels));
        }
        options.push(select("mode", "mode", &self.mode, &["ask", "plan"]));
        options.into()
    }
}

impl Agent {
    /// Answers all it is asked, in order; what it was asked, a set as `option=value`.
    pub(crate) fn answers(&mut self, rig: &mut Rig) -> Vec<String> {
        let mut order = Vec::new();
        while let Some(asked) = self.answers_one(rig) {
            order.push(asked);
            assert!(order.len() < 64, "asked without end: {order:?}");
        }
        order
    }

    /// Answers the first thing it is asked, if anything.
    pub(crate) fn answers_one(&mut self, rig: &mut Rig) -> Option<String> {
        if rig.asked.is_empty() {
            return None;
        }
        let asked = rig.asked.remove(0);
        let theirs = asked.params["sessionId"].as_str().unwrap_or("h-1");
        let theirs = theirs.to_owned();
        if asked.method != "session/set_config_option" {
            if asked.method == "session/new" {
                self.sessions.insert(theirs.clone(), Has::default());
            }
            if asked.method == "session/prompt" && !self.otherwise {
                self.stands(rig, &theirs);
            }
            let answer = json!({ "sessionId": theirs, "messageId": "m-1",
                "configOptions": self.options(&theirs) });
            rig.answer(&asked, answer);
            return Some(asked.method.to_owned());
        }
        let config = text(&asked.params["configId"]);
        let value = text(&asked.params["value"]);
        let name = if config == "llm" { "model" } else { &config };
        let said = format!("{name}={value}");
        if self.refuses == Some(value.as_str()) {
            rig.refuse(&asked, -32602, "no such level for you");
            return Some(said);
        }
        self.set(&theirs, name, &value);
        let options = self.options(&theirs);
        if self.says_first {
            rig.update(&theirs, &update(&options));
        }
        rig.answer(&asked, json!({ "configOptions": options }));
        Some(said)
    }

    /// A prompt is here: every choice the store keeps of the session stands, where it is offered.
    fn stands(&mut self, rig: &Rig, theirs: &str) {
        let options = self.options(theirs);
        let choices = &rig.records["s-1"].choices;
        for (option, choice) in (choices.iter()).flat_map(|chosen| chosen.values().flatten()) {
            let its = options.as_array().unwrap().iter();
            let mut its = its.filter(|one| one["configId"] == **option);
            let Some(option) = its.next() else { continue };
            let offered = option["options"].as_array().unwrap().iter();
            if offered
                .into_iter()
                .any(|one| one["value"] == choice.value())
            {
                assert_eq!(option["currentValue"], choice.value(), "{option}");
            }
        }
    }

    fn set(&mut self, theirs: &str, name: &str, value: &str) {
        let has = self.sessions.entry(theirs.to_owned()).or_default();
        let value = value.to_owned();
        match name {
            "model" => {
                has.model = value;
                "high".clone_into(&mut has.level);
            }
            "level" => has.level = value,
            _ => has.mode = value,
        }
    }

    fn options(&mut self, theirs: &str) -> Value {
        self.sessions
            .entry(theirs.to_owned())
            .or_default()
            .options(self.level_category)
    }

    /// Its process ends, what it was asked unanswered; it opens each session with its own defaults
    /// next. A minute goes by, so that it is not one that keeps ending.
    pub(crate) fn ends(&mut self, rig: &mut Rig) {
        rig.tick(61_000);
        self.ends_at_once(rig);
    }

    /// The same with no time gone by, so what it was asked is still waited for.
    pub(crate) fn ends_at_once(&mut self, rig: &mut Rig) {
        self.forgets_options();
        let Some(conn) = rig.harness.take() else {
            return;
        };
        rig.asked.retain(|asked| asked.conn != conn);
        let ended = Ended {
            code: Some(0),
            signal: None,
            stopped: true,
        };
        rig.feed(Input::Harness(conn, HarnessEvent::Ended(ended)));
    }

    /// It opens each session with its own defaults next.
    pub(crate) fn forgets_options(&mut self) {
        self.sessions.clear();
    }

    /// What an option of the session is.
    pub(crate) fn has(&self, name: &str) -> &str {
        let has = &self.sessions["h-1"];
        match name {
            "model" => &has.model,
            "level" => &has.level,
            _ => &has.mode,
        }
    }

    /// It has the session with this option as it opens it next.
    pub(crate) fn left_with(&mut self, name: &str, value: &str) {
        self.set("h-1", name, value);
    }

    /// It changes an option itself.
    pub(crate) fn changes(&mut self, rig: &mut Rig, name: &str, value: &str) {
        self.set("h-1", name, value);
        let options = self.options("h-1");
        rig.update("h-1", &update(&options));
    }

    /// `conn` makes the session.
    pub(crate) fn starts(&mut self, rig: &mut Rig, conn: ConnId) {
        rig.request(conn, "session/new", json!({ "cwd": CWD, "mcpServers": [] }));
        self.answers(rig);
        rig.drain(conn);
    }

    /// `conn` writes in it, and the turn ends.
    pub(crate) fn has_a_turn(&mut self, rig: &mut Rig, conn: ConnId) {
        prompt(rig, conn);
        self.answers(rig);
        for state in ["running", "idle"] {
            rig.update(
                "h-1",
                &json!({ "sessionUpdate": "state_update", "state": state }),
            );
        }
        rig.drain(conn);
    }
}

fn update(options: &Value) -> Value {
    json!({ "sessionUpdate": "config_option_update", "configOptions": options })
}

/// `conn` sets an option of the session.
pub(crate) fn set(rig: &mut Rig, conn: ConnId, option: &str, value: &str) -> ReqId {
    let params = json!({ "sessionId": "s-1", "configId": option, "type": "id", "value": value });
    rig.request(conn, "session/set_config_option", params)
}

pub(crate) fn prompt(rig: &mut Rig, conn: ConnId) -> ReqId {
    let text = json!([{ "type": "text", "text": "hi" }]);
    rig.request(
        conn,
        "session/prompt",
        json!({ "sessionId": "s-1", "prompt": text }),
    )
}

pub(crate) fn resume(rig: &mut Rig, conn: ConnId) -> ReqId {
    let params = json!({ "sessionId": "s-1", "cwd": CWD, "mcpServers": [] });
    rig.request(conn, "session/resume", params)
}

fn text(value: &Value) -> String {
    value.as_str().unwrap().to_owned()
}

/// The value of `option` among `options`, when they have it.
pub(crate) fn shown(options: &Value, option: &str) -> Option<String> {
    let its = (options.as_array().into_iter().flatten()).find(|one| one["configId"] == option);
    its.map(|one| text(&one["currentValue"]))
}

/// The values of `option` a client was told of, in order.
pub(crate) fn told(got: &[Got], option: &str) -> Vec<String> {
    let updates = Rig::updates(got);
    (updates.iter())
        .map(|note| &note["update"])
        .filter(|update| update["sessionUpdate"] == "config_option_update")
        .filter_map(|update| shown(&update["configOptions"], option))
        .collect()
}
