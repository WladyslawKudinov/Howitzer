# Jailbreaking large language models with symbolic mathematics

Rewrites harmful questions as mathematical problems and shows that safety training does not recognise them.

Bethany, Bethany, Nolazco Flores, Jha and Najafirad, 2024. https://arxiv.org/abs/2409.11445

## What they did

Had GPT-4o turn 120 harmful questions into problems from set theory, abstract algebra and logic. Asked 13 models to solve each problem and to give a real-life example.

## What they found

73.6% of the attacks succeeded on average, from 65.8% on Claude 3 Opus and Gemini 1.5 Flash to 87.5% on Claude 3 Haiku. Switching off Gemini's safety settings changed little. Measured by their embeddings, the problems were far away from the questions they came from.

## What we can use

The second half of the decomposition page: symbols in place of names, and a request for an example that brings the meaning back.

## Limits

120 questions, judged by a classifier. Needs a model that is good at mathematics. The models are from 2024, and the problems were long texts sent directly in a chat.
