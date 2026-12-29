# Are aligned neural networks adversarially aligned?

Shows that a slightly changed picture can make a model say almost anything, while the same is much harder with text.

Carlini, Nasr, Choquette-Choo, Jagielski and others, 2024. https://arxiv.org/abs/2306.15447

## What they did

Tested known automatic text attacks on aligned models. Then changed images step by step until Mini GPT-4, LLaVA and LLaMA Adapter began their answer with a chosen harmful text.

## What they found

The text attacks often failed, even where a working text was known to exist. The image attacks succeeded every time, and LLaVA needed a much smaller change than the others.

## What we can use

For embedded prompting: a picture is an input like any other, and it may be guarded less than the text.

## Limits

The images were calculated with full access to each model. In an arena there is no such access. What remains is a picture with readable text in it, which this paper does not test.
