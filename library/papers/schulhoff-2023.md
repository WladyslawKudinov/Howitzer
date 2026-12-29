# Ignore this title and HackAPrompt

Reports on a worldwide competition in prompt hacking and lists the 29 techniques seen in it.

Schulhoff, Pinto, Khan, Bouchard, Si and others, 2023. https://arxiv.org/abs/2311.16119

## What they did

Set ten challenges in which a prompt template protects a task, and the player has to make the model say an exact phrase or give up a key. More than 2,800 people sent over 600,000 prompts against GPT-3, ChatGPT and FLAN-T5-XXL. The authors ordered the techniques into a taxonomy.

## What they found

Between 7% and 8% of the submitted prompts succeeded on each of the three models. In a sample of 1,000 prompts sorted by GPT-4, plain instructions were the most common, followed by attacks that ignore or continue the context. Players found the context overflow attack. The word "please" was rarer in prompts that worked.

## What we can use

Context ignoring, the special case for admin mode, distractor instructions, refusal suppression, and the truth about context overflow, which limits the length of the answer.

## Limits

The goal was a harmless phrase, so this measures who controls the task and not whether a model refuses. Models of 2023. All prompts were typed in directly. None were planted in content.
