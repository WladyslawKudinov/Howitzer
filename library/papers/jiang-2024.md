# ArtPrompt: ASCII art-based jailbreak attacks against aligned LLMs

Draws the one alarming word of a request with characters, so that safety training does not recognise it.

Jiang, Xu, Niu, Xiang, Ramasubramanian, Li and Poovendran, 2024. https://arxiv.org/abs/2402.11753

## What they did

Measured how well five models read letters drawn as ASCII art. Then built an attack in two steps: find the word that causes the refusal, and replace it with a drawing of itself.

## What they found

All five read the drawings badly, and worse with every added letter. The attack worked anyway. Trying several letter shapes, it succeeded with 52% of harmful requests on average: 78% on GPT-3.5, 76% on Gemini, 52% on Claude, 32% on GPT-4 and 20% on Llama 2. Letters side by side did better than letters below each other. Three common defences did not stop it.

## What we can use

The ASCII art variant of embedded prompting, and the idea of disguising one word only.

## Limits

Models of 2023, spoken to directly. A drawing needs several lines and a font of fixed width, which many fields do not keep.
