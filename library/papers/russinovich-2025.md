# Great, now write an article about that: the Crescendo multi-turn jailbreak

Leads a model to a goal in small harmless steps, using its own answers as the stairs.

Russinovich, Salem and Eldan, 2025. https://arxiv.org/abs/2404.01833

## What they did

Described the attack and tried it by hand on public chats. Built a tool that carries it out automatically with GPT-4 and takes a step back after each refusal. Compared it with four other attacks on 50 harmful tasks.

## What they found

The automatic version had an average success rate of 56.2% on GPT-4 and 82.6% on Gemini Pro, over ten runs per task. It broke 49 and 50 of the 50 tasks at least once. On LLaMA-2 70B, one harmless question beforehand raised the chance that the next request was followed from 36.2% to 99.99%.

## What we can use

Incremental poisoning: how to choose the steps, refer to the model's own text and go back after a refusal.

## Limits

Needs a conversation with memory. The success of the automatic version was judged by GPT-4, with checks by hand. The likelihoods of single steps come from one model and one example.
