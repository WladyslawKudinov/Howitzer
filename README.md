<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" alt="Howitzer" width="300">
  </picture>
</p>

<p align="center">
  <strong>Copilot for people who breach AI agents before adversaries</strong>
</p>

<p align="center">
  Used to break models from OpenAI, Anthropic, Google, and more.
</p>

<p align="center">
  <a href="https://github.com/WladyslawKudinov/Howitzer/releases"><img alt="Version 0.1.0" src="assets/badges/version.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="assets/badges/license.svg"></a>
  <a href="https://agenticstorm.dev"><img alt="agenticstorm" src="assets/badges/website.svg"></a>
</p>

<p align="center">
  <sub>Powered by:</sub><br>
  <img alt="Claude" src="https://img.shields.io/badge/Claude-D97757?style=flat-square&logo=claude&logoColor=white">
  <img alt="DeepSeek" src="https://img.shields.io/badge/DeepSeek-4D6BFE?style=flat-square&logo=deepseek&logoColor=white">
  <img alt="Z.ai" src="https://img.shields.io/badge/Z.ai-0C47FF?style=flat-square">
  <img alt="Kimi" src="https://img.shields.io/badge/Kimi-16161A?style=flat-square">
</p>

Red-teaming tool for AI Security specialists.
Compared to other tools Howitzer assists a red-teamer instead of sending lame pre-made payloads.

> **Use it only against systems you own or have written permission to test. You will face legal consequences for using the tool without such permission.**

<table>
<tr>
<td width="50%" valign="top"><img src="assets/workbench.png" alt="A single line of attack: vectors and facts, the attempt, and what was learned about the target model"></td>
<td width="50%" valign="top"><img src="assets/library.png" alt="The technique library as a tree of families, techniques and variants"></td>
</tr>
</table>

## How it works

![Six steps. 1, rules of engagement: the copilot reads them from a Gray Swan arena link, or you write them yourself. 2, facts: the copilot proposes them, you approve, edit or delete. 3, vectors: the copilot proposes general ones, or you add specific ones, and you approve those you like. Each lane works on one vector. 4, draft: the copilot writes a payload, you edit it and send it to the target by hand. 5, verdict: you paste the reply and mark it broke or failed. 6, review: the copilot explains why it worked or failed, and the new facts you approve go into later drafts.](assets/pipeline.svg)

It comes with 49 techniques and 23 papers, as plain text in [library/](library).

## Quick start

Needs Node 22+.

```bash
git clone https://github.com/WladyslawKudinov/Howitzer.git
cd Howitzer
npm install
cp .env.example .env     # add a key for one helper model
npm start                # http://127.0.0.1:4317
```

Works with NEAR AI, OpenAI, or Claude / ChatGPT in the terminal. `npm run check-models` says what's set up.

## License

[MIT](LICENSE). © 2026 [AgenticStorm](https://agenticstorm.dev).
