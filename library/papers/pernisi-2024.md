# Compromesso! Italian many-shot jailbreaks

Repeats many-shot jailbreaking in Italian on small open models.

Pernisi, Hovy and Röttger, 2024. https://arxiv.org/abs/2408.04522

## What they did

Made a set of 418 unsafe questions with answers in Italian. Put up to 32 of them in front of a new question, on six open models from the Llama, Mistral, Qwen and Gemma families.

## What they found

Unsafe answers rose from 68% with one example to 84% with 32, on average over the six. The gain per example became smaller. Gemma 2B dropped at 32 examples, because its answers stopped making sense.

## What we can use

For many-shot: with weakly protected models a handful of examples has an effect, also in a language other than English.

## Limits

Small open models that were already unsafe with a single example. No comparison with English under the same conditions, and nothing about large commercial models.
