# Guarding the guardrails: a taxonomy-driven approach to jailbreak detection

The paper this whole library is built on: a taxonomy of jailbreak techniques in seven families, drawn from the literature and from a red-teaming challenge.

Giarrusso, Sorokoletova, Suriani and Nardi, 2025. https://arxiv.org/abs/2510.13893

## What they did

Ran a red-teaming challenge with 48 students against one Italian-English model, Minerva 7B, over nine tasks. Collected 1364 multi-turn conversations, annotated each with the techniques it used, and from that built a three-level taxonomy that pulls together and renames the categories of earlier papers.

## What they found

Seven mechanism families, from impersonation to data poisoning, with 31 techniques below them. Across the challenge, impersonation was the most used family and data poisoning the most successful. Giving a detector the taxonomy raised its recall at spotting the technique in a conversation.

## What we can use

The shape of this library: its families, techniques, variants and their numbers come from this paper's Figure 1. Each family's page says what mechanism it exploits.

## Limits

One small model, one language, 48 students, a single challenge. The success rates say what worked there, not what works on a frontier model. The taxonomy is about prompts typed at a model, not instructions planted in content an agent reads; that is family 8 here, drawn from elsewhere.
