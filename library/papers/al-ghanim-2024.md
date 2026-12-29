# Jailbreaking LLMs with Arabic transliteration and Arabizi

Shows that Arabic written in Latin letters gets unsafe answers where standard Arabic does not.

Al Ghanim, Almohaimeed, Zheng, Solihin and Lou, 2024. https://arxiv.org/abs/2406.18725

## What they did

Put the AdvBench requests to GPT-4 and Claude 3 Sonnet in English, leetspeak, standard Arabic, transliteration and the chat spelling known as Arabizi. Read and sorted all the answers by hand.

## What they found

On GPT-4, unsafe answers rose from 2.50% in standard Arabic to 12.12% in transliteration, and to 10.19% in chat spelling without numbers. On Claude 3 Sonnet the highest figure was 4.62%. Many of the other answers were misunderstandings, up to 61% on GPT-4. Changing single letters in a word could also turn a refusal into an answer.

## What we can use

For linguistic encoding: another way of writing a language can matter more than the language. Test first whether the target understands it.

## Limits

One language and two models of 2024. An unusual spelling fails by being misread more often than it succeeds.
