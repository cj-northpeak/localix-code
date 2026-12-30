//! What a person chose over random runs (V1): options set by two clients, the harness changing them
//! itself, its process ending and forgetting them, a new daemon, prompts, and answers that come late.
//! The agent holds each prompt to the store's choices as it takes it (`Agent::stands`); every request
//! is answered, and nothing is asked without end. Seeded, so a failure repeats.

use proptest::prelude::*;
use proptest::test_runner::{Config, RngSeed};

use crate::agent::{Agent, prompt, resume, set};
use crate::rig::{Got, Rig};
use crate::unrecorded::another;

const OPTIONS: &[(&str, &[&str])] = &[
    ("model", &["quick", "deep", "small"]),
    ("level", &["low", "high", "max"]),
    ("mode", &["ask", "plan"]),
];

#[derive(Debug, Clone)]
enum Op {
    /// One of the two clients sets an option.
    Set(bool, usize, usize),
    /// The harness changes one itself.
    Changes(usize, usize),
    Prompt(bool),
    /// It answers one request.
    Answer,
    /// Its process ends, and it opens the session with its own defaults next.
    Ends,
    /// A new daemon on the same folder.
    Restart,
}

fn op() -> impl Strategy<Value = Op> {
    let option = || (0..OPTIONS.len(), 0..3_usize);
    prop_oneof![
        4 => (any::<bool>(), option()).prop_map(|(who, (o, v))| Op::Set(who, o, v)),
        2 => option().prop_map(|(o, v)| Op::Changes(o, v)),
        2 => any::<bool>().prop_map(Op::Prompt),
        5 => Just(Op::Answer),
        1 => Just(Op::Ends),
        1 => Just(Op::Restart),
    ]
}

/// `unrecorded`: the session is one made before choices were kept, beside another with all of its
/// options chosen, and the daemon starts on it.
fn run(ops: &[Op], (says_first, unrecorded): (bool, bool)) {
    let mut agent = Agent::default();
    agent.says_first = says_first;
    let mut rig = Rig::new();
    let mut two = [rig.client(), rig.client()];
    agent.starts(&mut rig, two[0]);
    agent.has_a_turn(&mut rig, two[0]);
    resume(&mut rig, two[1]);
    agent.answers(&mut rig);
    if unrecorded {
        rig.records.get_mut("s-1").unwrap().choices = None;
        let others = [("level", "max"), ("mode", "plan"), ("llm", "deep")];
        another(&mut rig, "s-9", u64::MAX, &others);
        rig = rig.restarted();
        two = [rig.client(), rig.client()];
        agent.forgets_options();
        for conn in two {
            resume(&mut rig, conn);
        }
    }
    let mut waiting = Vec::new();
    for op in ops {
        match op {
            Op::Set(who, option, value) => {
                let (option, values) = OPTIONS[*option];
                let value = values[value % values.len()];
                let value = if option == "model" {
                    format!("fake/{value}")
                } else {
                    value.to_owned()
                };
                let conn = two[usize::from(*who)];
                waiting.push((conn, set(&mut rig, conn, option, &value)));
            }
            // The session with nothing recorded has a harness that changes one only while nothing is
            // asked of it: a prompt already in its hands would run as it then is, whatever the
            // daemon sets after.
            Op::Changes(..) if unrecorded && !rig.asked.is_empty() => {}
            Op::Changes(option, value) if rig.harness.is_some() => {
                let (option, values) = OPTIONS[*option];
                agent.changes(&mut rig, option, values[value % values.len()]);
            }
            Op::Changes(..) => {}
            Op::Prompt(who) => {
                let conn = two[usize::from(*who)];
                waiting.push((conn, prompt(&mut rig, conn)));
            }
            Op::Answer => {
                agent.answers_one(&mut rig);
            }
            Op::Ends => {
                agent.ends(&mut rig);
            }
            Op::Restart => {
                rig = rig.restarted();
                two = [rig.client(), rig.client()];
                agent.forgets_options();
                for conn in two {
                    resume(&mut rig, conn);
                }
                waiting.clear();
            }
        }
    }
    agent.answers(&mut rig);
    let got = two.map(|conn| rig.drain(conn));
    for (conn, req) in waiting {
        let answered = |got: &Got| matches!(got, Got::Answer(of, _) if *of == req);
        let got = &got[usize::from(conn != two[0])];
        assert!(got.iter().any(answered), "{req:?} of {ops:?}");
    }
    // Whatever happened, the session is as chosen for the next prompt.
    prompt(&mut rig, two[0]);
    agent.answers(&mut rig);
    // Nothing but the level came from the other session.
    let touched = |name: usize| {
        (ops.iter()).any(|op| matches!(op, Op::Set(_, of, _) | Op::Changes(of, _) if *of == name))
    };
    assert!(touched(2) || agent.has("mode") == "ask", "{ops:?}");
    assert!(touched(0) || agent.has("model") == "quick", "{ops:?}");
}

proptest! {
    #![proptest_config(Config {
        cases: 512,
        rng_seed: RngSeed::Fixed(20_261_230),
        failure_persistence: None,
        ..Config::default()
    })]

    #[test]
    fn no_prompt_goes_under_an_option_the_person_did_not_choose(
        ops in proptest::collection::vec(op(), 1..24),
        says_first in any::<bool>(),
    ) {
        run(&ops, (says_first, false));
    }

    #[test]
    fn a_session_with_nothing_recorded_takes_the_level_alone_and_keeps_what_is_chosen(
        ops in proptest::collection::vec(op(), 1..24),
        says_first in any::<bool>(),
    ) {
        run(&ops, (says_first, true));
    }
}
