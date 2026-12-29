The localixd executable is free software: you may redistribute it and change it under the terms of
the GNU General Public License, version 3 or, at your option, any later version. It comes with no
warranty. It is so because it links tinyasr, which hears a voice; localixd's own code is under the
MIT License. The source of each version is at https://github.com/localixai/localix-code, folder
localixd, tag localixd-v<version>; its Cargo.lock names the exact source of every crate below.

It holds the code of the crates below, each under its own licence. Each licence's text, the GNU
General Public License's too, follows once, with every crate that ships it under that text.
SQLite, compiled into the binary through libsqlite3-sys, is in the public domain.

To hear a voice it downloads files it does not hold, when a person adds a pack of languages, from
https://huggingface.co/TelegramMessenger/TinyASR: the packs and tinylid.bin, GPL-3.0-or-later,
trained on YODAS v3 (CC BY 3.0); and silero_vad.onnx, Silero VAD, MIT, Copyright (c) 2020-present
Silero Team (https://github.com/snakers4/silero-vad).
{{#each licenses}}

== {{{name}}} ({{{id}}})
{{#each used_by}}
- {{{crate.name}}} {{{crate.version}}}
{{/each}}

{{{text}}}
{{/each}}
