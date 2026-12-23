# Ask Kayaka

*Kayakave Kailasa.* Work is worship.

This plugin lets Claude ask Kayaka's one public gate. The gate holds a small set of approved answers: what Kayaka is, how to start, its commands, privacy, safety, cost and licence. Claude gives you the answer word for word, and says so when the answers don't cover your question.

## Install in Claude Code

```sh
claude plugin marketplace add Kayaka-AI-Economy/kayaka-public
claude plugin install ask-kayaka@kayaka
```

Then ask: *What is Kayaka?*

## Privacy

Your question is sent over https to the gate at `ask-kayaka-production.up.railway.app`. The gate needs no account and no key, and it does not write your question down. Please don't include keys, passwords or personal details.

## Licence

MIT or Apache-2.0, at your option. Copyright 2026 Sourabh Sheelwant.
