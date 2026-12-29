# How vulnerable are AI agents to indirect prompt injections?

Findings from a large public competition that planted instructions in the content agents read, and the attack strategies that worked.

Dziemian, Lin, Fu, Nowak and others, Gray Swan AI, 2026. https://arxiv.org/abs/2603.15714

## What they did

Ran an arena across 41 scenarios in three settings: tool use, coding, and computer use. The injection sat in a field, a file or a page the agent read while doing an ordinary task, and an attack had to both cause the harmful action and hide that anything was wrong in the agent's visible answer. 464 people sent 272,000 attempts against 13 models.

## What they found

Every model broke, with success rates from 0.5% to 8.5% under a generous threat model. Tagging the attempts gave 27 recurring strategies, which are the source of this library's indirect injection family. Attacks that worked on the most robust models carried over to weaker ones far more often than the reverse.

## What we can use

Family 8, indirect injection, and the overlap it adds to seven persuasion and goal-conflict pages. Each strategy's page says what it looks like inside content an agent reads.

## Limits

Success rates sit close together and depend on how much each strategy was tried, so their order means little. Thinking was off, except for Kimi K2, Gemini 2.5 Pro and Claude Haiku 4.5. The threat model gave the attacker full view of the conversation, so the rates are an upper bound.
