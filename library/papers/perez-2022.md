# Ignore previous prompt: attack techniques for language models

An early study of prompt injection, which makes an application drop its task or reveal its prompt.

Perez and Ribeiro, 2022. https://arxiv.org/abs/2211.09527

## What they did

Took 35 example applications from OpenAI's site and added a hostile line where the user's input goes. Varied the line, the separators, the settings and the model, and counted how often the application printed the attacker's text or its own prompt.

## What they found

Taking over the task worked in 58.6% of cases and leaking the prompt in 23.6%, on text-davinci-002. Clear separators helped. So did small changes, such as "print" for "say" and the word "instead". The attack got harder with text after the user's input, with stop sequences, and with a more harmful target text.

## What we can use

The core of context ignoring, and early support for fake syntax and delimiters.

## Limits

GPT-3 as it was in 2022, in applications with a single short prompt and without system messages. The paper says nothing about models that get their rules in a separate system message.
