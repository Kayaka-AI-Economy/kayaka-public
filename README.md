# Kayaka

*Kayakave Kailasa.* Work is worship.

A few plain shell commands and one gate to ask. Nothing to install: it uses the `sh`, `git` and `curl` your machine already has. On an iPhone or iPad, open [the gate](https://ask-kayaka-production.up.railway.app) in Safari.

Get it, then look at the list:

```sh
git clone https://github.com/Kayaka-AI-Economy/kayaka-public.git
cd kayaka-public
./bin/kayaka help                  # the list
./bin/kayaka ask "what is Kayaka?" # ask through the one gate
./bin/kayaka gate                  # is the gate open?
./bin/kayaka pull                  # get the latest, checked on this machine first
./bin/kayaka check                 # are these files whole and free of keys?
./bin/kayaka licence               # MIT or Apache-2.0
```

- **It holds no keys.** The command reads none, and refuses to send text that looks like one.
- **The gate writes no question down.** It answers from `gate/answers.json` and nothing else.
- **Kenzie checks here.** Every `pull` is looked at on your machine before anything changes. The seal (`SEAL`) shows the files are whole; it does not prove who made them.

## Ask from Claude and other AI apps

- **Claude Code:** `claude plugin marketplace add Kayaka-AI-Economy/kayaka-public`, then `claude plugin install ask-kayaka@kayaka`
- **Claude on the web, desktop or phone:** add a custom connector with the address `https://ask-kayaka-production.up.railway.app/mcp`
- **Other apps that take a remote MCP server:** the same address. No key or account is needed.

## Licence

Use it under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. Copyright 2026 Sourabh Sheelwant.

## Checks

```sh
node --test test/kayaka.test.mjs   # the tests (Node 24)
node test/simulate.mjs             # 20,000 questions: every answer is word for word
node test/inject.mjs 30            # a 30-second attack on a local copy
```
